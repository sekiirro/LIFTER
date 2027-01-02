-- The clients list of a big gym in a third of the time (W04-14). One line of app_private.po_client_list is different, in the step
-- `checkin`: who has a running subscription is collected once and looked up, instead of being compared again for every week.
-- The planner expected 5 people there and met 5,000. A client belongs to one gym, so the client alone says who it is.
-- Same rows, same order, same rights; the signature, owner and grants stay as they are.
CREATE OR REPLACE FUNCTION app_private.po_client_list(p_query jsonb)
 RETURNS TABLE(id uuid, workspace_id uuid, workspace_name text, name text, first_name text, last_name text, approval_state text, created_at timestamp with time zone, username_normalized text, telegram_username text, lifecycle_state text, end_exclusive date, expiry_seconds bigint, elapsed_seconds bigint, resumption_date date, version_id uuid, package_name text, tier_rank smallint, purchased_duration integer, trainer_user_id uuid, trainer_name text, initial_workout_delivered_at timestamp with time zone, initial_nutrition_delivered_at timestamp with time zone, urgency text, pending_activation boolean, urgency_kind text, urgency_due_at timestamp with time zone, urgency_remaining_seconds bigint, urgency_source_assignment_id uuid, urgency_revision integer, sort_key text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  query_filters jsonb := p_query->'filters';
  words text[] := array(select lower(normalize(value, NFKC)) from jsonb_array_elements_text(p_query->'search_tokens'));
  sort_field text := p_query->'sort'->>'field';
  include_unassigned boolean := coalesce((p_query->'filters'->>'includeUnassigned')::boolean, false);
  expiring_hours integer := coalesce((p_query->'filters'->>'expiringHours')::integer, 72);
  requested_workspaces uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'workspaceIds', '[]'))::uuid);
  requested_status text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'status', '[]')));
  requested_packages uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'packageVersionIds', '[]'))::uuid);
  requested_trainers uuid[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'trainerIds', '[]'))::uuid);
  requested_expiry text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'expiryBuckets', '[]')));
  requested_urgency text[] := array(select jsonb_array_elements_text(coalesce(p_query->'filters'->'urgency', '[]')));
begin
  return query
  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.deletion_state = 'active' and (cardinality(requested_workspaces) = 0 or c.workspace_id = any(requested_workspaces))
      and not exists (select 1 from unnest(words) word where position(word in lower(normalize(concat_ws(chr(1), c.name, c.username_normalized, c.telegram_username), NFKC))) = 0)
  ), stands as materialized (
    select * from app_private.client_entitlements(requested_workspaces, today)
  ), written as materialized (
    -- The package in force: the last terms that have begun, not the first ones ever bought.
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id, case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid, r.package_version_id, r.recorded_at, r.id, coalesce((
          select d.service_start_date from public.subscription_renewal_date_revisions d where d.workspace_id = r.workspace_id
            and d.subscription_id = r.subscription_id and d.renewal_id = r.id order by d.revision desc limit 1), r.service_start_date) as start_on
        from public.subscription_renewals r left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
        where cardinality(requested_workspaces) = 0 or r.workspace_id = any(requested_workspaces)
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id), u.package_version_id, u.recorded_at, u.id, u.service_start_date
        from public.subscription_upgrades u where cardinality(requested_workspaces) = 0 or u.workspace_id = any(requested_workspaces)
      union all
      select g.workspace_id, app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id), g.package_version_id, g.recorded_at, g.id, g.effective_on
        from public.subscription_package_changes g where cardinality(requested_workspaces) = 0 or g.workspace_id = any(requested_workspaces)) x
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id) a.workspace_id, a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
    join app_private.form_submission_slas sla on sla.workspace_id=a.workspace_id and sla.assignment_id=a.id
    where a.occurrence_key in ('initial:'||a.client_id::text,'initial')
      and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id=a.workspace_id and delivery.client_id=a.client_id
          and delivery.plan_kind='workout' and delivery.delivered_at>=submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id=a.workspace_id and delivery.client_id=a.client_id
          and delivery.plan_kind='nutrition' and delivery.delivered_at>=submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key='initial:'||a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, a.occurrence_key, submission.revision, submission.submitted_at,
      row_number() over (partition by a.workspace_id, a.client_id order by a.occurrence_key desc) as back
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id=policy.workspace_id and a.policy_id=policy.id
    left join app_private.form_submissions submission on submission.workspace_id=a.workspace_id and submission.assignment_id=a.id
    where policy.trigger_kind='weekly_checkin' and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.* from (
      -- Still to be sent by the client: the newest one only, and only while the subscription runs. A week that went by is history, not work.
      select w.workspace_id, w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.back = 1 and w.submitted_at is null and w.client_deadline_at > sampled
        and w.client_id = any (array(select s.client_id from stands s where s.status = 'active'))
      union all
      select w.workspace_id, w.client_id, w.submitted_at + interval '24 hours', w.id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions transition
          where transition.workspace_id=w.workspace_id and transition.assignment_id=w.id and transition.status='Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions resolution
            on resolution.workspace_id=dispute.workspace_id and resolution.dispute_id=dispute.id
          where dispute.workspace_id=w.workspace_id and dispute.assignment_id=w.id and resolution.id is null)
    ) d order by d.workspace_id, d.client_id, (d.revision is null), d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id) a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.ended_at is null and (cardinality(requested_workspaces) = 0 or a.workspace_id = any(requested_workspaces))
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id, min(d.delivered_at) filter (where d.plan_kind='workout') as workout_at, min(d.delivered_at) filter (where d.plan_kind='nutrition') as nutrition_at
    from public.plan_deliveries d where cardinality(requested_workspaces) = 0 or d.workspace_id = any(requested_workspaces) group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, w.name as workspace_name, c.name, c.approval_state, c.created_at, c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state='pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive, coalesce(s.status,'')='awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name, version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date, v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    join public.workspaces w on w.id = c.workspace_id
    left join stands s on s.workspace_id=c.workspace_id and s.client_id=c.id
    left join public.subscriptions sub on sub.workspace_id=c.workspace_id and sub.id=s.subscription_id
    left join written y on y.workspace_id=c.workspace_id and y.sid=s.subscription_id
    left join public.package_versions version on version.workspace_id=c.workspace_id and version.id=coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id=version.workspace_id and offer.id=version.offer_id
    left join coached t on t.workspace_id=c.workspace_id and t.client_id=c.id
    left join plan_due p on p.workspace_id=c.workspace_id and p.client_id=c.id
    left join checkin k on k.workspace_id=c.workspace_id and k.client_id=c.id
    left join delivered v on v.workspace_id=c.workspace_id and v.client_id=c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status='frozen' and f.workspace_id=c.workspace_id and f.subscription_id=any(app_private.subscription_family(c.workspace_id, s.subscription_id))
        and app_private.f13_freeze_contribution(c.workspace_id,s.subscription_id,f.id)>0 and today >= f.applied_on
        and today < f.applied_on + app_private.f13_freeze_contribution(c.workspace_id,s.subscription_id,f.id)
      order by f.applied_on desc,f.id desc limit 1
    ) freeze_data on true
  ), projected as (
    select source.*,
      case
        when source.approval_state='pending-approval' then 'pending_approval'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status='active' and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + make_interval(hours => expiring_hours) then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state='pending-approval' then 'other'
        when source.source_status='awaiting_activation' then 'awaiting_activation'
        when source.source_status='expired' then 'expired'
        when source.source_status='frozen' then 'frozen'
        when source.source_status in ('active','future') and source.end_exclusive is not null
          and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + interval '72 hours' then 'expiring_72h'
        when source.source_status in ('active','future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null
          and source.source_status in ('active','future','expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive)-sampled)))::bigint
        else null end as expiry_seconds,
      case when source.source_status='expired' and source.end_exclusive is not null
        then greatest(0,(extract(epoch from (sampled-app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status='frozen' and source.freeze_started_at is not null
        then greatest(0,(extract(epoch from (sampled-source.freeze_started_at)))::bigint)
        else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz))='infinity'::timestamptz then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '24 hours' then 'HIGH'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) <= sampled + interval '72 hours' then 'MID'
        else 'LOW' end as urgency,
      case when source.next_plan_due_at is null then source.next_checkin_due_at
        when source.next_checkin_due_at is null then source.next_plan_due_at
        when source.next_plan_due_at <= source.next_checkin_due_at then source.next_plan_due_at
        else source.next_checkin_due_at end as urgency_due_at,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then 'plan'
        when source.next_checkin_due_at is not null then 'review' else null end as urgency_kind,
      case when source.next_plan_due_at is null and source.next_checkin_due_at is null then null
        else (extract(epoch from (least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz))-sampled)))::bigint end as urgency_remaining_seconds,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_assignment_id
        else source.review_assignment_id end as urgency_source_assignment_id,
      case when source.next_plan_due_at is not null and (source.next_checkin_due_at is null
          or source.next_plan_due_at <= source.next_checkin_due_at) then source.plan_revision
        else source.review_revision end as urgency_revision
    from client_source source
  ), prepared as (
    select projected.*,
      case sort_field
        when 'status' then (case when approval_state='pending-approval' then '0' else '1' end)||':'||lifecycle_state
        when 'package' then lpad((4-coalesce(tier_rank,0))::text,2,'0')||':'||coalesce(package_name,'')
        when 'expiry' then case when end_exclusive is null then '9:99999999999999'
          else '0:'||to_char(app_private.f23_cairo_date_start(end_exclusive) at time zone 'UTC','YYYYMMDDHH24MISSUS') end
        when 'urgency' then (case urgency when 'HIGH' then '0' when 'MID' then '1' else '2' end)||':'||
          coalesce(lpad((extract(epoch from urgency_due_at)*1000000)::numeric(20,0)::text,20,'0'),repeat('9',20))
      end as sort_key,
      case when name ~ '\s' then split_part(name,' ',1) else name end as first_name,
      case when name ~ '\s' then regexp_replace(name,'^\S+\s*','') else null end as last_name
    from projected
  ), filtered as (
    select prepared.* from prepared
    where (cardinality(requested_status)=0 or exists (
        select 1 from unnest(requested_status) wanted(value)
        where (wanted.value='pending-approval' and lifecycle_state='pending_approval')
          or (wanted.value='active' and lifecycle_state in ('active','future'))
          or (wanted.value in ('expiring','expired','frozen','awaiting_activation','refunded')
            and wanted.value=lifecycle_state)
          or (wanted.value='other' and lifecycle_state not in
            ('pending_approval','active','future','expiring','expired','frozen','awaiting_activation','refunded'))))
      and (cardinality(requested_packages)=0 or version_id=any(requested_packages))
      and ((cardinality(requested_trainers)=0 and not include_unassigned) or trainer_user_id=any(requested_trainers) or (include_unassigned and trainer_user_id is null and approval_state='approved'))
      and (cardinality(requested_expiry)=0 or expiry_bucket=any(requested_expiry))
      and (cardinality(requested_urgency)=0 or urgency=any(requested_urgency))
  )
  select f.id, f.workspace_id, f.workspace_name, f.name, f.first_name, f.last_name, f.approval_state, f.created_at, f.username_normalized, f.telegram_username,
    f.lifecycle_state, f.end_exclusive, f.expiry_seconds, f.elapsed_seconds, f.resumption_date, f.version_id, f.package_name, f.tier_rank, f.purchased_duration,
    f.trainer_user_id, f.trainer_name, f.initial_workout_delivered_at, f.initial_nutrition_delivered_at, f.urgency, f.pending_activation, f.urgency_kind,
    f.urgency_due_at, f.urgency_remaining_seconds, f.urgency_source_assignment_id, f.urgency_revision, f.sort_key
  from filtered f;
end $function$;
