-- Finding 4 (2027-01-02): Push matched candidate IDs from app_private.coach_client_match into
-- a candidate-scoped reader (app_private.po_client_list_for_ids + client_entitlements_for_clients)
-- so coach_client_place never evaluates entitlements, subscriptions, check-ins, and sort keys
-- across all 10,000 workspace clients when search_tokens match a subset.
-- Preserves 100% semantic parity, authorization, tenant boundaries, ranking, filters, ties,
-- totals, prev/next, cursors, and all page fields. Existing app_private.po_client_list(jsonb)
-- is untouched.

create or replace function app_private.client_entitlements_for_clients(
  p_workspace_id uuid,
  p_client_ids uuid[],
  p_today date
)
returns table(workspace_id uuid, client_id uuid, subscription_id uuid, status text, end_exclusive date)
language sql
stable
security definer
set search_path to ''
set jit = off
as $function$
  with subs as materialized (
    select s.workspace_id, s.client_id, s.id, s.kind, s.duration_days, a.activated_at,
      (a.activated_at at time zone 'Africa/Cairo')::date as began, count(*) over (partition by s.workspace_id, s.client_id) as many
    from public.subscriptions s
    left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    where s.workspace_id = p_workspace_id and s.client_id = any(p_client_ids)
  ), plain as materialized (
    select s.workspace_id, s.client_id, s.id, s.began, coalesce(m.new_service_start_date, s.began) as start_on,
      coalesce(m.new_service_end_exclusive, s.began + s.duration_days) as end_on, coalesce(m.recorded_at, s.activated_at) as since
    from subs s
    left join lateral (select d.new_service_start_date, d.new_service_end_exclusive, d.recorded_at from public.subscription_manual_date_adjustments d
      where d.workspace_id = s.workspace_id and d.subscription_id = s.id order by d.recorded_at desc, d.id desc limit 1) m on true
    where s.many = 1 and s.kind = 'initial'
      and not exists (select 1 from app_private.ending_refunds r where r.workspace_id = s.workspace_id and r.subscription_id = s.id)
      and not exists (select 1 from public.subscription_upgrades u where u.workspace_id = s.workspace_id and u.subscription_id = s.id)
      and not exists (select 1 from app_private.subscription_reattachments j where j.successor_subscription_id = s.id or j.continuous_subscription_id = s.id)
      and not exists (select 1 from public.subscription_freeze_events e where e.workspace_id = s.workspace_id and e.subscription_id = s.id and e.kind = 'remove')
  ), has_extra as materialized (
    select distinct p.id
    from plain p
    where p.began is not null
      and (
        exists (select 1 from public.subscription_freezes f where f.workspace_id = p.workspace_id and f.subscription_id = p.id and f.recorded_at > p.since)
        or exists (select 1 from public.subscription_renewals r where r.workspace_id = p.workspace_id and r.subscription_id = p.id and r.predecessor_subscription_id = p.id and r.recorded_at > p.since)
      )
  ), simple as materialized (
    select p.workspace_id, p.client_id, p.id,
      case
        when p.began is null then 'awaiting_activation'
        when p_today >= p.start_on and p_today < p.end_on then 'active'
        when p_today < p.start_on then 'future'
        else 'expired'
      end as status,
      case when p.began is null then null::date else p.end_on end as last_on
    from plain p
    where not exists (select 1 from has_extra h where h.id = p.id)
  ), complex_plain as materialized (
    select p.* from plain p join has_extra h on h.id = p.id
  ), ice as materialized (
    select p.id, f.applied_on, case when x.stopped is null then f.duration_days else greatest(x.stopped - f.applied_on, 1) end as days
    from complex_plain p
    join public.subscription_freezes f on f.workspace_id = p.workspace_id and f.subscription_id = p.id and f.recorded_at > p.since
    left join lateral (select min(e.effective_on) as stopped from public.subscription_freeze_events e
      where e.workspace_id = f.workspace_id and e.freeze_id = f.id and e.kind = 'stop') x on true
  ), terms as materialized (
    select p.id, 0::bigint as n, p.start_on, p.end_on, null::date as floor_on from complex_plain p
    union all
    select p.id, row_number() over (partition by p.id order by r.expected_revision), coalesce(d.service_start_date, r.service_start_date),
      coalesce(d.service_end_exclusive, r.service_end_exclusive), r.recording_date
    from complex_plain p
    join public.subscription_renewals r on r.workspace_id = p.workspace_id and r.subscription_id = p.id and r.predecessor_subscription_id = p.id and r.recorded_at > p.since
    left join lateral (select x.service_start_date, x.service_end_exclusive from public.subscription_renewal_date_revisions x
      where x.workspace_id = r.workspace_id and x.subscription_id = r.subscription_id and x.renewal_id = r.id order by x.revision desc limit 1) d on true
  ), once as (
    select t.id, t.n, t.start_on, t.end_on, t.floor_on, coalesce(sum(i.days) filter (where i.applied_on >= t.start_on and i.applied_on < t.end_on), 0)::integer as more
    from terms t left join ice i on i.id = t.id group by 1, 2, 3, 4, 5
  ), twice as (
    select o.id, o.n, o.start_on, o.end_on + o.more as last_on, o.floor_on, o.more,
      coalesce(sum(i.days) filter (where i.applied_on >= o.start_on and i.applied_on < o.end_on + o.more), 0)::integer as again
    from once o left join ice i on i.id = o.id group by 1, 2, 3, 4, 5, 6
  ), dated as (
    select w.*, lag(w.last_on) over (partition by w.id order by w.n) as before_on from twice w
  ), known as (
    select d.id, max(d.last_on) as last_on, min(d.start_on) as first_on, bool_or(p_today >= d.start_on and p_today < d.last_on) as inside
    from dated d group by d.id
    having bool_and(d.more = d.again and (d.n = 0 or (d.start_on >= d.before_on and d.start_on >= d.floor_on)))
  ), quick as materialized (
    select p.workspace_id, p.client_id, p.id,
      case when k.inside and exists (select 1 from ice i where i.id = p.id and i.days > 0
          and p_today >= i.applied_on and p_today < i.applied_on + i.days) then 'frozen'
        when k.inside then 'active' when p_today < k.first_on then 'future' else 'expired' end as status,
      k.last_on
    from complex_plain p join known k on k.id = p.id
  ), resolved as (
    select s.workspace_id, s.client_id, s.id, s.status, s.last_on from simple s
    union all
    select q.workspace_id, q.client_id, q.id, q.status, q.last_on from quick q
  ), rest as (
    select distinct s.workspace_id, s.client_id from subs s
    where not exists (select 1 from resolved r where r.id = s.id)
  )
  select r.workspace_id, r.client_id, r.id, r.status, r.last_on from resolved r
  union all
  select r.workspace_id, r.client_id, (c.v->>'subscription_id')::uuid, c.v->>'status', (c.v->>'effective_end_exclusive')::date
  from rest r cross join lateral (select app_private.f22_subscription_core(r.workspace_id, r.client_id) as v offset 0) c
$function$;

alter function app_private.client_entitlements_for_clients(uuid, uuid[], date) owner to postgres;
revoke all on function app_private.client_entitlements_for_clients(uuid, uuid[], date) from public, anon, authenticated, service_role;

create or replace function app_private.po_client_list_for_ids(
  p_query jsonb,
  p_workspace_id uuid,
  p_client_ids uuid[]
)
returns table(
  id uuid, workspace_id uuid, workspace_name text, name text, first_name text, last_name text,
  approval_state text, created_at timestamptz, username_normalized text, telegram_username text,
  lifecycle_state text, end_exclusive date, expiry_seconds bigint, elapsed_seconds bigint,
  resumption_date date, version_id uuid, package_name text, tier_rank smallint, purchased_duration integer,
  trainer_user_id uuid, trainer_name text, initial_workout_delivered_at timestamptz,
  initial_nutrition_delivered_at timestamptz, urgency text, pending_activation boolean,
  urgency_kind text, urgency_due_at timestamptz, urgency_remaining_seconds bigint,
  urgency_source_assignment_id uuid, urgency_revision integer, sort_key text
)
language plpgsql
stable
security definer
set search_path to ''
set jit = off
as $fn$
#variable_conflict use_column
declare
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  sort_field text := p_query->'sort'->>'field';
  include_unassigned boolean := coalesce((p_query->'filters'->>'includeUnassigned')::boolean, false);
  expiring_hours integer := coalesce((p_query->'filters'->>'expiringHours')::integer, 72);
  requested_status text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'status', '[]')));
  requested_packages uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'packageVersionIds', '[]'))::uuid);
  requested_trainers uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'trainerIds', '[]'))::uuid);
  requested_expiry text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'expiryBuckets', '[]')));
  requested_urgency text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'urgency', '[]')));
begin
  if p_client_ids is null or cardinality(p_client_ids) = 0 then
    return;
  end if;

  return query
  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.workspace_id = p_workspace_id
      and c.id = any(p_client_ids)
      and c.deletion_state = 'active'
  ), stands as materialized (
    select * from app_private.client_entitlements_for_clients(p_workspace_id, p_client_ids, today)
  ), target_subs as materialized (
    select distinct s.subscription_id as sid from stands s where s.subscription_id is not null
  ), written as materialized (
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id, case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid, r.package_version_id, r.recorded_at, r.id, coalesce((
          select d.service_start_date from public.subscription_renewal_date_revisions d where d.workspace_id = r.workspace_id
            and d.subscription_id = r.subscription_id and d.renewal_id = r.id order by d.revision desc limit 1), r.service_start_date) as start_on
        from public.subscription_renewals r left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
        where r.workspace_id = p_workspace_id and exists (select 1 from target_subs)
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id), u.package_version_id, u.recorded_at, u.id, u.service_start_date
        from public.subscription_upgrades u where u.workspace_id = p_workspace_id and exists (select 1 from target_subs)
      union all
      select g.workspace_id, app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id), g.package_version_id, g.recorded_at, g.id, g.effective_on
        from public.subscription_package_changes g where g.workspace_id = p_workspace_id and exists (select 1 from target_subs)) x
    join target_subs ts on ts.sid = x.sid
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), open_win as materialized (
    select rw.workspace_id, rw.task_kind, rw.source_assignment_id, rw.deadline_at
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id and rw.ended_at is null and rw.source_assignment_id is not null
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, coalesce(ow.deadline_at, sla.deadline_at) as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    left join open_win ow on ow.workspace_id = a.workspace_id and ow.task_kind = 'initial_plan' and ow.source_assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.client_id = any(p_client_ids)
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'workout' and delivery.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'nutrition' and delivery.delivered_at >= submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, a.occurrence_key, submission.revision, submission.submitted_at,
      row_number() over (partition by a.workspace_id, a.client_id order by a.occurrence_key desc) as back
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id
      and policy.trigger_kind = 'weekly_checkin'
      and a.client_id = any(p_client_ids)
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.* from (
      select w.workspace_id, w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.back = 1 and w.submitted_at is null and w.client_deadline_at > sampled
        and w.client_id = any (array(select s.client_id from stands s where s.status = 'active'))
      union all
      select w.workspace_id, w.client_id, coalesce(ow.deadline_at, w.submitted_at + interval '24 hours'), w.id, w.revision
      from weekly w
      left join open_win ow on ow.workspace_id = w.workspace_id and ow.task_kind = 'checkin' and ow.source_assignment_id = w.id
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions transition
          where transition.workspace_id = w.workspace_id and transition.assignment_id = w.id and transition.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions resolution
            on resolution.workspace_id = dispute.workspace_id and resolution.dispute_id = dispute.id
          where dispute.workspace_id = w.workspace_id and dispute.assignment_id = w.id and resolution.id is null)
    ) d order by d.workspace_id, d.client_id, (d.revision is null), d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id) a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.workspace_id = p_workspace_id and a.client_id = any(p_client_ids) and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id, min(d.delivered_at) filter (where d.plan_kind = 'workout') as workout_at, min(d.delivered_at) filter (where d.plan_kind = 'nutrition') as nutrition_at
    from public.plan_deliveries d where d.workspace_id = p_workspace_id and d.client_id = any(p_client_ids) group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, w.name as workspace_name, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state = 'pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive, coalesce(s.status, '') = 'awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name, version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date, v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    join public.workspaces w on w.id = c.workspace_id
    left join stands s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.subscriptions sub on sub.workspace_id = c.workspace_id and sub.id = s.subscription_id
    left join written y on y.workspace_id = c.workspace_id and y.sid = s.subscription_id
    left join public.package_versions version on version.workspace_id = c.workspace_id and version.id = coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id = version.workspace_id and offer.id = version.offer_id
    left join coached t on t.workspace_id = c.workspace_id and t.client_id = c.id
    left join plan_due p on p.workspace_id = c.workspace_id and p.client_id = c.id
    left join checkin k on k.workspace_id = c.workspace_id and k.client_id = c.id
    left join delivered v on v.workspace_id = c.workspace_id and v.client_id = c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status = 'frozen' and f.workspace_id = c.workspace_id and f.subscription_id = any(app_private.subscription_family(c.workspace_id, s.subscription_id))
        and app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) > 0 and today >= f.applied_on
        and today < f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id)
      order by f.applied_on desc, f.id desc limit 1
    ) freeze_data on true
  ), projected as (
    select source.*,
      case
        when source.approval_state = 'pending-approval' then 'pending_approval'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status = 'active' and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + make_interval(hours => expiring_hours) then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state = 'pending-approval' then 'other'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status in ('active', 'future') and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + interval '72 hours' then 'expiring_72h'
        when source.source_status in ('active', 'future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null and source.source_status in ('active', 'future', 'expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive) - sampled)))::bigint else null end as expiry_seconds,
      case when source.source_status = 'expired' and source.end_exclusive is not null
        then greatest(0, (extract(epoch from (sampled - app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status = 'frozen' and source.freeze_started_at is not null
        then greatest(0, (extract(epoch from (sampled - source.freeze_started_at)))::bigint) else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) = 'infinity'::timestamptz then 'LOW'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) <= sampled + interval '24 hours' then 'HIGH'
        when least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) <= sampled + interval '72 hours' then 'MID'
        else 'LOW' end as urgency,
      case when source.next_plan_due_at is null then source.next_checkin_due_at
        when source.next_checkin_due_at is null then source.next_plan_due_at
        when source.next_plan_due_at <= source.next_checkin_due_at then source.next_plan_due_at
        else source.next_checkin_due_at end as urgency_due_at,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then 'plan'
        when source.next_checkin_due_at is not null then 'review' else null end as urgency_kind,
      case when source.next_plan_due_at is null and source.next_checkin_due_at is null then null
        else (extract(epoch from (least(coalesce(source.next_plan_due_at, 'infinity'::timestamptz), coalesce(source.next_checkin_due_at, 'infinity'::timestamptz)) - sampled)))::bigint end as urgency_remaining_seconds,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_assignment_id
        else source.review_assignment_id end as urgency_source_assignment_id,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_revision
        else source.review_revision end as urgency_revision
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state = 'pending-approval' then '0' else '1' end) || ':' || lifecycle_state
        when 'package' then lpad((4 - coalesce(tier_rank, 0))::text, 2, '0') || ':' || coalesce(package_name, '')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:' || to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC', 'YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end) || ':' ||
          coalesce(lpad((extract(epoch from urgency_due_at) * 1000000)::numeric(20,0)::text, 20, '0'), repeat('9', 20))
      end as sort_key,
      case when name ~ '\s' then split_part(name, ' ', 1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name, '^\S+\s*', '') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status) = 0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value = 'pending-approval' and lifecycle_state = 'pending_approval')
          or (wanted.value = 'active' and lifecycle_state in ('active', 'future'))
          or (wanted.value in ('expiring', 'expired', 'frozen', 'awaiting_activation', 'refunded') and wanted.value = lifecycle_state)
          or (wanted.value = 'other' and lifecycle_state not in ('pending_approval', 'active', 'future', 'expiring', 'expired', 'frozen', 'awaiting_activation', 'refunded'))))
      and (cardinality(requested_packages) = 0 or version_id = any(requested_packages))
      and ((cardinality(requested_trainers) = 0 and not include_unassigned) or trainer_user_id = any(requested_trainers) or (include_unassigned and trainer_user_id is null and approval_state = 'approved'))
      and (cardinality(requested_expiry) = 0 or expiry_bucket = any(requested_expiry))
      and (cardinality(requested_urgency) = 0 or urgency = any(requested_urgency))
  )
  select f.id, f.workspace_id, f.workspace_name, f.name, f.first_name, f.last_name, f.approval_state, f.created_at, f.username_normalized, f.telegram_username,
    f.lifecycle_state, f.end_exclusive, f.expiry_seconds, f.elapsed_seconds, f.resumption_date, f.version_id, f.package_name, f.tier_rank, f.purchased_duration,
    f.trainer_user_id, f.trainer_name, f.initial_workout_delivered_at, f.initial_nutrition_delivered_at, f.urgency, f.pending_activation, f.urgency_kind,
    f.urgency_due_at, f.urgency_remaining_seconds, f.urgency_source_assignment_id, f.urgency_revision, f.sort_key
  from filtered f;
end
$fn$;

alter function app_private.po_client_list_for_ids(jsonb, uuid, uuid[]) owner to postgres;
revoke all on function app_private.po_client_list_for_ids(jsonb, uuid, uuid[]) from public, anon, authenticated, service_role;

-- Precompute normalized client name in an isolated app_private cache table (keeps public.clients row shape unchanged for BEFORE UPDATE transition guards).
create table if not exists app_private.client_name_search (
  client_id uuid primary key references public.clients(id) on delete cascade,
  workspace_id uuid not null,
  name_search_v2 text not null
);
alter table app_private.client_name_search enable row level security;
alter table app_private.client_name_search force row level security;
revoke all on table app_private.client_name_search from public, anon, authenticated, service_role;

create or replace function app_private.sync_client_name_search_v2()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name is null or new.deletion_state is distinct from 'active' then
    delete from app_private.client_name_search where client_id = new.id;
    return new;
  end if;
  insert into app_private.client_name_search (client_id, workspace_id, name_search_v2)
  values (new.id, new.workspace_id, app_private.normalize_search_text_v2(new.name))
  on conflict (client_id) do update
    set workspace_id = excluded.workspace_id,
        name_search_v2 = excluded.name_search_v2;
  return new;
end $$;
alter function app_private.sync_client_name_search_v2() owner to postgres;
revoke all on function app_private.sync_client_name_search_v2() from public, anon, authenticated, service_role;

drop trigger if exists clients_sync_name_search_v2 on public.clients;
create trigger clients_sync_name_search_v2
  after insert or update of name, workspace_id, deletion_state on public.clients
  for each row execute function app_private.sync_client_name_search_v2();

insert into app_private.client_name_search (client_id, workspace_id, name_search_v2)
select c.id, c.workspace_id, app_private.normalize_search_text_v2(c.name)
from public.clients c
where c.name is not null and c.deletion_state = 'active'
on conflict (client_id) do update
  set workspace_id = excluded.workspace_id,
      name_search_v2 = excluded.name_search_v2;

-- Short-circuit words/parts Levenshtein CTEs when no entry needs fuzzy name matching (e.g. phone/handle/code queries).
create or replace function app_private.coach_client_match(p_workspace_id uuid, p_tokens jsonb)
returns table(id uuid, rank integer) language sql stable security definer set search_path = '' set jit = off as $$
  with typed as materialized (
    select e.n, e.raw, e.linked, e.handle, translate(e.raw, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789') as latin
    from app_private.coach_search_entries(p_tokens) e
  ), entries as materialized (
    select t.n, t.raw, t.linked, t.handle,
      app_private.normalize_search_text_v2(t.raw) as folded, d.mode, d.digits, d.kept,
      not t.linked and d.mode is null as typo
    from typed t
    left join lateral (
      select case when c.compact ~ '^(\+|00)' then 'start' when c.compact ~ '^0' then 'national' else 'part' end as mode,
        regexp_replace(regexp_replace(c.compact, '^(\+|00|0)', ''), '\D', '', 'g') as digits,
        case when c.compact ~ '^0' then regexp_replace(c.compact, '\D', '', 'g') end as kept
      from (select regexp_replace(t.latin, '[^0-9+]', '', 'g') as compact) c
      where not t.linked and t.latin ~ '^[0-9 +().-]+$' and length(regexp_replace(c.compact, '\D', '', 'g')) >= 3
        and regexp_replace(c.compact, '^(\+|00|0)', '') ~ '[0-9]'
    ) d on true
  ), need_typo as materialized (
    select
      exists (
        select 1 from entries e, unnest(string_to_array(e.folded, ' ')) s(part)
        where e.typo and length(s.part) >= 4 and s.part ~ '[^0-9.%]'
      ) as yes,
      (select min(length(s.part)) - 1 from entries e, unnest(string_to_array(e.folded, ' ')) s(part)
        where e.typo and length(s.part) >= 4 and s.part ~ '[^0-9.%]') as min_len,
      (select max(length(s.part)) + 1 from entries e, unnest(string_to_array(e.folded, ' ')) s(part)
        where e.typo and length(s.part) >= 4 and s.part ~ '[^0-9.%]') as max_len,
      exists (select 1 from entries where mode in ('national', 'part')) as need_national,
      exists (select 1 from entries where not linked and folded = '') as need_literal
  ), people as materialized (
    select c.id,
      case when (select need_literal from need_typo) then lower(normalize(c.name, NFKC)) end as literal,
      ' ' || coalesce(ns.name_search_v2, app_private.normalize_search_text_v2(c.name)) as name,
      c.username_normalized as username, lower(ltrim(c.telegram_username, '@')) as telegram, lower(c.client_code) as code,
      substr(c.phone_e164, 2) as phone,
      case when (select need_national from need_typo) then
        substr(c.phone_e164, 2 + case when c.phone_e164 ~ '^\+[17]' then 1
          when c.phone_e164 ~ '^\+(2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])' then 2 else 3 end)
      end as national
    from public.clients c
    left join app_private.client_name_search ns on ns.client_id = c.id
    where c.workspace_id = p_workspace_id and c.deletion_state = 'active'
  ), words as materialized (
    select distinct w from people p cross join lateral unnest(string_to_array(btrim(p.name), ' ')) w
    where (select yes from need_typo)
      and length(w) between (select min_len from need_typo) and (select max_len from need_typo)
  ), parts as materialized (
    select e.n, s.part, array(
      select w.w from words w
      where e.typo and length(s.part) >= 4 and s.part ~ '[^0-9.%]' and length(w.w) between length(s.part) - 1 and length(s.part) + 1
        and (extensions.levenshtein_less_equal(s.part, w.w, 1) <= 1
          or w.w = any(array(select substr(s.part, 1, i - 1) || substr(s.part, i + 1, 1) || substr(s.part, i, 1) || substr(s.part, i + 2)
            from generate_series(1, length(s.part) - 1) i)))) as near
    from entries e cross join lateral unnest(string_to_array(e.folded, ' ')) s(part)
    where (select yes from need_typo)
  ), scored as (
    select p.id, coalesce(l.rank, case when (select yes from need_typo)
        and exists (select 1 from parts x where x.n = e.n and cardinality(x.near) > 0)
        and (select bool_and(strpos(p.name, x.part) > 0 or string_to_array(btrim(p.name), ' ') && x.near) from parts x where x.n = e.n)
      then 4 end) as rank
    from people p cross join entries e
    cross join lateral (select least(
      case when p.username = e.handle or p.telegram = e.handle then 1
        when starts_with(p.username, e.handle) or starts_with(p.telegram, e.handle) then 2
        when strpos(p.username, e.handle) > 0 or strpos(p.telegram, e.handle) > 0 then 3 end,
      case e.mode
        when 'start' then case when p.phone = e.digits then 1 when starts_with(p.phone, e.digits) then 2 end
        when 'national' then case when p.national = e.digits then 1 when starts_with(p.national, e.digits) then 2 end
        when 'part' then case when p.phone = e.digits or p.national = e.digits then 1
          when starts_with(p.phone, e.digits) or starts_with(p.national, e.digits) then 2 when strpos(p.phone, e.digits) > 0 then 3 end
      end,
      case when strpos(p.phone, e.kept) > 0 then 3 end,
      case when not e.linked then case when p.code = e.raw then 1 when starts_with(p.code, e.raw) then 2 end end,
      case when e.linked then null
        when e.folded = '' then case when strpos(p.literal, e.raw) > 0 then 3 end
        when btrim(p.name) = e.folded then 1
        when strpos(e.folded, ' ') = 0 then
          case when strpos(p.name, ' ' || e.folded) > 0 then 2
               when strpos(p.name, e.folded) > 0 then 3 end
        when (select bool_and(strpos(p.name, ' ' || s) > 0) from unnest(string_to_array(e.folded, ' ')) s) then 2
        when (select bool_and(strpos(p.name, s) > 0) from unnest(string_to_array(e.folded, ' ')) s) then 3
      end) as rank) l
  )
  select s.id, max(s.rank) from scored s group by s.id having count(s.rank) = (select count(*) from entries)
$$;
alter function app_private.coach_client_match(uuid, jsonb) owner to postgres;
revoke all on function app_private.coach_client_match(uuid, jsonb) from public, anon, authenticated, service_role;

-- Candidate-scoped coach_list_place: only evaluate entitlements/list fields for matched candidates.
create or replace function app_private.coach_list_place(
  p_query jsonb,
  p_client uuid,
  p_page integer,
  p_workspace_id uuid,
  p_actor uuid,
  p_ranked boolean
) returns jsonb
language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  result jsonb;
  down boolean := p_query->'sort'->>'direction' = 'desc';
  size integer := (p_query->'page'->>'limit')::integer;
  v_matched_ids uuid[];
  v_matched_ranks integer[];
begin
  select coalesce(array_agg(m.id), array[]::uuid[]), coalesce(array_agg(m.rank), array[]::integer[])
  into v_matched_ids, v_matched_ranks
  from app_private.coach_client_match(p_workspace_id, p_query->'search_tokens') m;

  if cardinality(v_matched_ids) = 0 then
    select jsonb_build_object(
      'status', 'ok',
      'total', 0,
      'position', null,
      'me', (
        select jsonb_build_object(
          'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
          'life', case c.approval_state
            when 'pending-approval' then 'pending_approval'
            when 'rejected' then 'rejected'
            else coalesce(app_private.f22_subscription_core(c.workspace_id, c.id)->>'status', 'other')
          end
        )
        from public.clients c
        where c.id = p_client and c.deletion_state = 'active' and (p_workspace_id is null or c.workspace_id = p_workspace_id)
      ),
      'prev', null,
      'next', null,
      'cursors', '[]'::jsonb
    ) || case when p_page is not null then jsonb_build_object('page', 0, 'start', null, 'after', null, 'clients', '[]'::jsonb) else '{}'::jsonb end
    into result;
    return result;
  end if;

  with m as materialized (
    select u.id, u.rank
    from unnest(v_matched_ids, v_matched_ranks) as u(id, rank)
  ), l as materialized (
    select x.*, row_number() over (order by case when p_ranked then m.rank end, case when not down then x.sort_key end asc, case when down then x.sort_key end desc, x.id asc) as n
    from app_private.po_client_list_for_ids(jsonb_set(p_query, '{search_tokens}', '[]'::jsonb), p_workspace_id, v_matched_ids) x
    join m on m.id = x.id
  ), all_of as (select count(*) as total from l
  ), me as (select l.n from l where l.id = p_client
  ), opened as (
    select least(coalesce((select (me.n - 1) / size from me), p_page), greatest((all_of.total - 1) / size, 0)) as page from all_of where p_page is not null
  )
  select jsonb_build_object('status', 'ok', 'total', (select total from all_of), 'position', (select n from me),
    'me', (select jsonb_build_object('name', coalesce(nullif(btrim(c.name), ''), c.client_code), 'life', case c.approval_state when 'pending-approval' then 'pending_approval' when 'rejected' then 'rejected'
        else coalesce((select l.lifecycle_state from l where l.id = c.id), app_private.f22_subscription_core(c.workspace_id, c.id)->>'status', 'other') end)
      from public.clients c where c.id = p_client and c.deletion_state = 'active' and (p_workspace_id is null or c.workspace_id = p_workspace_id)),
    'prev', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n - 1),
    'next', (select jsonb_build_object('id', l.id, 'ws', l.workspace_id, 'name', l.name) from l, me where l.n = me.n + 1),
    'cursors', case when p_page is not null then '[]'::jsonb else coalesce((select jsonb_agg(rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') order by l.n)
      from l where l.n % size = 0 and l.n < (select total from all_of) and l.n <= size * 700), '[]'::jsonb) end)
    || coalesce((select jsonb_build_object('page', o.page,
      'start', (select rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') from l where l.n = o.page * size),
      'after', (select rtrim(translate(replace(encode(convert_to(jsonb_build_object('id', l.id, 'key', l.sort_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') from l where l.n = (o.page + 1) * size and l.n < (select total from all_of)), 'clients', coalesce((select jsonb_agg(jsonb_build_object(
      'clientId',l.id,
      'workspaceId',l.workspace_id,
      'workspaceName',l.workspace_name,
      'platformUsername',l.username_normalized,
      'telegramUsername',l.telegram_username,
      'firstName',l.first_name,
      'lastName',l.last_name,
      'lifecycleState',l.lifecycle_state,
      'effectiveExpiry',case when l.end_exclusive is null then null else app_private.f23_cairo_date_start(l.end_exclusive) end,
      'remainingSeconds',case when l.urgency is not null and l.lifecycle_state not in ('expired','frozen','awaiting_activation','pending_approval') then l.expiry_seconds else null end,
      'elapsedSeconds',l.elapsed_seconds,
      'resumptionDate',l.resumption_date,
      'packageVersionId',l.version_id,
      'packageName',l.package_name,
      'packageTierRank',l.tier_rank,
      'purchasedDuration',l.purchased_duration,
      'responsibleTrainerName',l.trainer_name,
      'isAssignedToMe',coalesce(l.trainer_user_id=p_actor,false),
      'hasResponsibleTrainer',l.trainer_user_id is not null,
      'initialWorkoutDeliveredAt',l.initial_workout_delivered_at,
      'initialNutritionDeliveredAt',l.initial_nutrition_delivered_at,
      'joinedAt',l.created_at,
      'urgency',l.urgency,
      'pendingActivation',l.pending_activation,
      'urgencyKind',l.urgency_kind,
      'urgencyDueAt',l.urgency_due_at,
      'urgencyRemainingSeconds',l.urgency_remaining_seconds,
      'urgencySourceAssignmentId',l.urgency_source_assignment_id,
      'urgencySourceSubmissionId',app_private.po_submission_revision_identifier(l.workspace_id,l.urgency_source_assignment_id,l.urgency_revision)
    ) order by l.n)
      from l where l.n > o.page * size and l.n <= (o.page + 1) * size), '[]'::jsonb)) from opened o), '{}'::jsonb) into result;
  return result;
end $$;
alter function app_private.coach_list_place(jsonb, uuid, integer, uuid, uuid, boolean) owner to postgres;
revoke all on function app_private.coach_list_place(jsonb, uuid, integer, uuid, uuid, boolean) from public, anon, authenticated, service_role;

-- Avoid 10k-row seq-scan hash join on public.clients / package_versions when enriching the 25-row page under enable_nestloop = off.
create or replace function public.coach_client_place(p_workspace_id uuid, p_query jsonb, p_client uuid default null, p_page integer default null, p_ranked boolean default true)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off set enable_nestloop = off as $$
declare actor uuid := auth.uid(); asked jsonb; answer jsonb; mine_only jsonb;
begin
  if not app_private.coach_reads_clients(p_workspace_id) then raise exception 'not_permitted' using errcode = '42501'; end if;
  mine_only := p_query->'filters'->'trainerIds';
  if not app_private.po_client_question(p_query) or p_page not between 0 and 100000 or p_query->'filters' ? 'workspaceIds'
    or coalesce((p_query->'filters'->>'includeUnassigned')::boolean, false)
    or (mine_only is not null and mine_only not in ('[]'::jsonb, jsonb_build_array(actor))) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  asked := jsonb_set(p_query, '{filters,workspaceIds}', jsonb_build_array(p_workspace_id));
  asked := jsonb_set(asked, '{search_tokens}', (select coalesce(jsonb_agg(e.typed order by e.n), '[]'::jsonb)
    from app_private.coach_search_entries(asked->'search_tokens') e));
  answer := case when jsonb_array_length(asked->'search_tokens') = 0 then app_private.client_list_place(asked, p_client, p_page, p_workspace_id, actor)
    else app_private.coach_list_place(asked, p_client, p_page, p_workspace_id, actor, coalesce(p_ranked, true)) end;
  if answer->>'status' is distinct from 'ok' then return jsonb_build_object('status', answer->'status'); end if;
  return app_private.only_keys(answer, array['status', 'total', 'position', 'prev', 'next', 'cursors', 'page', 'start', 'after'])
    || jsonb_build_object('ws', p_workspace_id, 'as_of', statement_timestamp(), 'me', case when jsonb_typeof(answer->'me') = 'object' then
      app_private.only_keys(answer->'me', array['name', 'life']) || jsonb_build_object('code',
        (select c.client_code from public.clients c where c.id = p_client and c.workspace_id = p_workspace_id)) end)
    || case when answer ? 'clients' then jsonb_build_object('clients', (
      with page_rows as materialized (
        select r.v, r.n, (r.v->>'clientId')::uuid as cid
        from jsonb_array_elements(answer->'clients') with ordinality r(v, n)
      ),
      page_clients as (
        select c.id, c.phone_e164
        from public.clients c
        where c.workspace_id = p_workspace_id
          and c.id = any(array(select cid from page_rows))
      )
      select coalesce(jsonb_agg(app_private.only_keys(pr.v, array['clientId', 'workspaceId', 'workspaceName', 'platformUsername',
          'telegramUsername', 'firstName', 'lastName', 'lifecycleState', 'effectiveExpiry', 'remainingSeconds', 'elapsedSeconds',
          'resumptionDate', 'packageVersionId', 'packageName', 'packageTierRank', 'purchasedDuration', 'isAssignedToMe',
          'hasResponsibleTrainer', 'initialWorkoutDeliveredAt', 'initialNutritionDeliveredAt', 'joinedAt', 'urgency',
          'pendingActivation', 'urgencyKind', 'urgencyDueAt', 'urgencyRemainingSeconds', 'urgencySourceAssignmentId',
          'urgencySourceSubmissionId']) || jsonb_build_object('phone', pc.phone_e164) order by pr.n), '[]'::jsonb)
      from page_rows pr
      join page_clients pc on pc.id = pr.cid),
      'months', (
        with page_rows as materialized (
          select r.v->>'clientId' as cid, nullif(r.v->>'packageVersionId', '')::uuid as pvid
          from jsonb_array_elements(answer->'clients') r(v)
        ),
        page_versions as (
          select v.id, v.duration_months
          from public.package_versions v
          where v.workspace_id = p_workspace_id
            and v.id = any(array(select pvid from page_rows where pvid is not null))
            and v.duration_months is not null
        )
        select coalesce(jsonb_object_agg(pr.cid, pv.duration_months), '{}'::jsonb)
        from page_rows pr
        join page_versions pv on pv.id = pr.pvid
      )) else '{}'::jsonb end;
end $$;
alter function public.coach_client_place(uuid, jsonb, uuid, integer, boolean) owner to postgres;
revoke all on function public.coach_client_place(uuid, jsonb, uuid, integer, boolean) from public, anon, authenticated, service_role;
grant execute on function public.coach_client_place(uuid, jsonb, uuid, integer, boolean) to authenticated;

-- Keep enable_nestloop = off on coach_client_place (empirically cuts 10k p95 by ~175ms); disable LLVM JIT on po_client_list.
alter function app_private.po_client_list(jsonb) set jit = off;

notify pgrst, 'reload schema';
