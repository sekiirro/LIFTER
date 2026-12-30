-- Undo of 20270330032000_bell_counts_what_priorities_counts.sql: the four functions exactly as they were, the shared one gone. Read marks stay valid.
BEGIN;
CREATE OR REPLACE FUNCTION app_private.wo_priorities_feed(p_workspace_id uuid, p_actor uuid, p_include_activities boolean DEFAULT false)
 RETURNS TABLE(event_key text, kind text, vkind text, client_id uuid, source_ref text, created_at timestamp with time zone, due_at text, read_at timestamp with time zone, activities jsonb, display_name text, display_href text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  can_approve boolean := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_coach boolean := app_private.has_workspace_access(p_workspace_id, 'coaching_work');
  can_ws boolean := app_private.has_workspace_access(p_workspace_id, null);
begin
  return query
  with read_states as materialized (
    select s.event_key, s.read_at
    from app_private.priority_read_states s
    where s.recipient_user_id = p_actor and s.workspace_id = p_workspace_id
  ), latest_pay as materialized (
    select distinct on (e.obligation_id)
      e.obligation_id,
      case when e.kind = 'collection' then e.amount_minor else 0 end as paid_minor
    from public.payment_events e
    where can_ws and e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled_obs as materialized (
    select c.obligation_id
    from public.subscription_obligation_cancellations c
    where can_ws and c.workspace_id = p_workspace_id
  ), plan_due as materialized (
    select distinct on (a.client_id)
      a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at))
    order by a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.client_id, a.id, a.client_deadline_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.client_id) d.client_id, d.due_at, d.assignment_id, d.revision
    from (
      select u.client_id, u.due_at, u.assignment_id, null::integer as revision
      from app_private.wo_priorities_unsent(p_workspace_id, sampled) u
      union all
      select w.client_id, w.submitted_at + interval '24 hours' as due_at, w.id as assignment_id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = p_workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes disp
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
          where disp.workspace_id = p_workspace_id and disp.assignment_id = w.id and res.id is null)
    ) d
    order by d.client_id, (d.revision is null), d.due_at, d.assignment_id
  ), urgency_rows as materialized (
    select c.id as client_id, c.name,
      case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then 'plan' else 'review' end as kind,
      case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.assignment_id else k.assignment_id end as source_assignment,
      case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.revision else k.revision end as source_revision,
      case when p.due_at is null then k.due_at when k.due_at is null then p.due_at when p.due_at <= k.due_at then p.due_at else k.due_at end as due_at
    from public.clients c
    left join plan_due p on p.client_id = c.id
    left join checkin k on k.client_id = c.id
    where c.workspace_id = p_workspace_id
      and (p.due_at is not null or k.due_at is not null)
  ), urgency_with_key as materialized (
    select u.client_id, u.name, u.kind, u.source_assignment, u.due_at,
      case when u.source_revision is not null
        then app_private.po_submission_revision_identifier(p_workspace_id, u.source_assignment, u.source_revision)
        else null::uuid end as source_submission
    from urgency_rows u
  ), urgency_activities as materialized (
    select u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none') as event_key,
      coalesce(jsonb_agg(jsonb_build_object(
        'assignmentId', i.source_assignment_id, 'submissionId', u.source_submission,
        'stage', i.stage, 'createdAt', i.created_at, 'readAt', i.read_at
      ) order by i.created_at, i.delivery_id) filter (where i.source_assignment_id is not null), '[]'::jsonb) as activities
    from urgency_with_key u
    left join app_private.form_alert_inbox i
      on i.workspace_id = p_workspace_id and i.recipient_user_id = p_actor
      and i.source_assignment_id = u.source_assignment
      and app_private.f15_alert_recipient_authorized(i.workspace_id, p_actor, i.stage)
      and i.stage in ('client_owners_immediate','client_trainer_24h','client_owners_24h','client_owners_48h','trainer_initial','trainer_owners_24h')
      and (i.stage <> 'client_trainer_24h' or app_private.f15_alert_trainer_assignment_visible(i.workspace_id, i.source_assignment_id, p_actor))
      and (u.source_submission is null or exists (
        select 1 from app_private.form_submissions fs
        where fs.workspace_id = i.workspace_id and fs.assignment_id = i.source_assignment_id
          and app_private.po_submission_revision_identifier(fs.workspace_id, fs.assignment_id, fs.revision) = u.source_submission))
    where p_include_activities
    group by u.kind, u.source_assignment, u.source_submission
  ), stands as materialized (
    select s.client_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
    where exists (
      select 1 from app_private.staff_inbox_notices n
      where n.workspace_id = p_workspace_id and n.recipient_user_id = p_actor
        and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired'))
  )
  select
    ('approval:' || c.id::text)::text as event_key,
    'approval'::text as kind,
    'approval'::text as vkind,
    c.id as client_id,
    c.id::text as source_ref,
    c.created_at,
    null::text as due_at,
    rs.read_at,
    '[]'::jsonb as activities,
    c.name as display_name,
    ('/registration-approvals/' || c.id::text)::text as display_href
  from public.clients c
  left join read_states rs on rs.event_key = 'approval:' || c.id::text
  where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'

  union all

  select
    ('payment:' || p.installment_id::text)::text,
    'payment'::text,
    'payment'::text,
    p.client_id,
    p.installment_id::text,
    coalesce(p.due_on::timestamp at time zone 'Africa/Cairo', sampled),
    case when p.due_on is null then null else app_private.f23_cairo_date_start(p.due_on)::text end,
    rs.read_at,
    '[]'::jsonb,
    c.name,
    ('/payments/' || p.subscription_id::text || '?workspace=' || p_workspace_id::text || '&client=' || p.client_id::text)::text
  from (
    select s.id as subscription_id, s.client_id, i.id as installment_id, i.amount_minor,
      case when i.source_kind = 'renewal_schedule' then i.due_on
        when i.seq = 1 or a.activated_at is null then null
        else ((a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset) end as due_on,
      coalesce(lp.paid_minor, 0) as paid_minor
    from public.subscriptions s
    join public.subscription_installments i on i.workspace_id = s.workspace_id and i.subscription_id = s.id
    left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join latest_pay lp on lp.obligation_id = i.id
    left join cancelled_obs co on co.obligation_id = i.id
    where can_ws and s.workspace_id = p_workspace_id and co.obligation_id is null
  ) p
  join public.clients c on c.workspace_id = p_workspace_id and c.id = p.client_id
  left join read_states rs on rs.event_key = 'payment:' || p.installment_id::text
  where p.due_on <= today and greatest(p.amount_minor - p.paid_minor, 0) > 0

  union all

  select
    (u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none'))::text,
    u.kind::text,
    u.kind::text,
    u.client_id,
    (u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none'))::text,
    coalesce(u.due_at, sampled),
    u.due_at::text,
    rs.read_at,
    coalesce(ua.activities, '[]'::jsonb),
    u.name,
    ('/clients/' || u.client_id::text)::text
  from urgency_with_key u
  left join read_states rs on rs.event_key = u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none')
  left join urgency_activities ua on p_include_activities and ua.event_key = u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none')

  union all

  select
    ('replacement:' || n.source_key::text)::text,
    'replacement'::text,
    'replacement'::text,
    q.client_id,
    n.source_key::text,
    n.created_at,
    null::text,
    n.read_at,
    '[]'::jsonb,
    c.name,
    ('/clients/' || c.id::text)::text
  from app_private.staff_inbox_notices n
  join public.food_replacement_requests q on q.workspace_id = n.workspace_id and q.id = n.source_key and q.status = 'open'
  join public.clients c on c.workspace_id = q.workspace_id and c.id = q.client_id
  where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = p_actor
    and n.notice_kind = 'food_replacement_open'

  union all

  select
    ('notice:' || n.id::text)::text,
    'notice'::text,
    case when n.notice_kind = 'subscription_expired' then 'expired'::text else 'exp_soon'::text end,
    n.client_id,
    n.source_key::text,
    n.created_at,
    app_private.f23_cairo_date_start(n.source_revision::date)::text,
    n.read_at,
    '[]'::jsonb,
    c.name,
    ('/clients/' || c.id::text)::text
  from app_private.staff_inbox_notices n
  join public.subscriptions s on s.workspace_id = n.workspace_id and s.id = n.source_key and s.client_id = n.client_id
  join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
  join stands st on st.client_id = n.client_id
  where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = p_actor
    and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
    and n.source_revision = st.end_exclusive::text
    and ((n.notice_kind = 'subscription_expired' and st.status = 'expired')
      or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead') and st.status = 'active'));
end $function$;

CREATE OR REPLACE FUNCTION app_private.wo_priorities_rows(p_workspace_id uuid, p_actor uuid, p_search text, p_unread_only boolean)
 RETURNS TABLE(row_key text, kind text, hands text, coach_id uuid, client_id uuid, name text, handle text, ref uuid, event_key text, at timestamp with time zone, is_unread boolean, minor bigint, currency text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  sampled timestamptz := statement_timestamp();
  can_approve boolean := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_pay boolean := app_private.f12_u5_authorized(p_workspace_id, 'record_payment');
  needle text := nullif(btrim(app_private.normalize_search_text_v2(btrim(coalesce(p_search, '')))), '');
begin
  return query
  with feed as materialized (
    select f.* from app_private.wo_priorities_feed(p_workspace_id, p_actor, false) f
  ), read_states as materialized (
    select s.event_key, s.read_at
    from app_private.priority_read_states s
    where s.recipient_user_id = p_actor and s.workspace_id = p_workspace_id
  ), active_trainers as materialized (
    select m.user_id as trainer_id
    from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id and p.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id and m.revoked_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = m.user_id)
  ), client_coach as materialized (
    select distinct on (a.client_id) a.client_id, a.trainer_user_id as trainer_id
    from public.client_trainer_assignments a
    join active_trainers t on t.trainer_id = a.trainer_user_id
    where a.workspace_id = p_workspace_id and a.ended_at is null
    order by a.client_id, a.assigned_at desc, a.id desc
  ), work as materialized (
    (select distinct on (a.client_id)
      'plan'::text as kind, a.client_id, a.id as ref, submission.submitted_at as at,
      submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission
      on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla
      on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= submission.submitted_at))
    order by a.client_id, submission.submitted_at, a.id)

    union all

    (select distinct on (a.client_id)
      'checkin'::text, a.client_id, a.id, submission.submitted_at, submission.revision
    from app_private.form_assignment_policies policy
    join public.form_assignments a
      on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    join app_private.form_submissions submission
      on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
      and not exists (select 1 from app_private.workforce_checkin_transitions tr
        where tr.workspace_id = p_workspace_id and tr.assignment_id = a.id and tr.status = 'Followed Up')
      and not exists (select 1 from app_private.workforce_checkin_disputes disp
        left join app_private.workforce_checkin_dispute_resolutions res
          on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
        where disp.workspace_id = p_workspace_id and disp.assignment_id = a.id and res.id is null)
    order by a.client_id, submission.submitted_at, a.id)

    union all

    (select distinct on (q.client_id)
      'swap'::text, q.client_id, q.id, q.created_at, null::integer
    from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.status = 'open'
    order by q.client_id, q.created_at, q.id)
  ), swap_notices as materialized (
    select n.source_key, max(n.read_at) as read_at
    from app_private.staff_inbox_notices n
    where n.workspace_id = p_workspace_id and n.recipient_user_id = p_actor
      and n.notice_kind = 'food_replacement_open'
    group by n.source_key
  ), keyed as (
    select w.kind, w.client_id, w.ref, w.at,
      case w.kind
        when 'swap' then 'replacement:' || w.ref::text
        else case w.kind when 'plan' then 'plan:' else 'review:' end || w.ref::text || ':'
          || coalesce(app_private.po_submission_revision_identifier(p_workspace_id, w.ref, w.revision)::text, 'none')
      end as event_key
    from work w
  ), everything as (
    select
      k.kind,
      case when cc.trainer_id is null or cc.trainer_id = p_actor then 'you' else 'coach' end as hands,
      case when cc.trainer_id is distinct from p_actor then cc.trainer_id end as coach_id,
      k.client_id, k.ref, k.event_key, k.at,
      coalesce(sn.read_at, rs.read_at) is null as is_unread,
      null::bigint as minor, null::text as currency
    from keyed k
    left join client_coach cc on cc.client_id = k.client_id
    left join read_states rs on rs.event_key = k.event_key
    left join swap_notices sn on k.kind = 'swap' and sn.source_key = k.ref

    union all

    select 'registration', 'you', null, f.client_id, f.client_id, f.event_key, f.created_at,
      f.read_at is null,
      coalesce(rli.amount_minor, rl.price_minor, mci.amount_minor, m.price_minor)::bigint,
      coalesce(rl.currency::text, m.currency::text)
    from feed f
    join public.clients c on c.workspace_id = p_workspace_id and c.id = f.client_id
    left join public.registration_links rl on rl.workspace_id = c.workspace_id and rl.id = c.registration_link_id
    left join public.registration_link_installments rli
      on rli.workspace_id = c.workspace_id and rli.link_id = c.registration_link_id and rli.seq = 1
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join app_private.manual_client_installments mci
      on mci.workspace_id = c.workspace_id and mci.client_id = c.id and mci.seq = 1
    where can_approve and f.vkind = 'approval'

    union all

    select 'overdue', 'you', null, f.client_id, i.id, f.event_key, f.created_at,
      f.read_at is null,
      (i.amount_minor - coalesce(paid.minor, 0))::bigint, i.currency::text
    from feed f
    join public.subscription_installments i on i.workspace_id = p_workspace_id and i.id = f.source_ref::uuid
    left join lateral (
      select case when e.kind = 'collection' then e.amount_minor else 0 end as minor
      from public.payment_events e
      where e.workspace_id = p_workspace_id and e.obligation_id = i.id
      order by e.revision desc limit 1
    ) paid on true
    where can_pay and f.vkind = 'payment'

    union all

    (select distinct on (f.client_id, f.vkind)
      case f.vkind when 'expired' then 'ended' else 'ending' end, 'client', null, f.client_id,
      split_part(f.event_key, ':', 2)::uuid, f.event_key,
      -- An ending stands at its last moment, one that has ended at the moment after.
      f.due_at::timestamptz - case f.vkind when 'expired' then interval '0' else interval '1 millisecond' end,
      f.read_at is null, null, null
    from feed f
    where f.vkind in ('exp_soon', 'expired')
    order by f.client_id, f.vkind, f.due_at desc, f.event_key)
  ), named as (
    select e.*, c.name, c.username_normalized,
      count(*) over (partition by lower(btrim(c.name)))
        - count(*) over (partition by lower(btrim(c.name)), e.client_id) > 0 as shared_name
    from everything e
    join public.clients c on c.workspace_id = p_workspace_id and c.id = e.client_id
  )
  select
    n.kind || ':' || coalesce(n.coach_id::text, n.hands),
    n.kind, n.hands, n.coach_id, n.client_id, n.name,
    case when n.shared_name then n.username_normalized end,
    n.ref, n.event_key, n.at, n.is_unread, n.minor, n.currency
  from named n
  where (not coalesce(p_unread_only, false) or n.is_unread)
    and (needle is null
      or position(needle in app_private.normalize_search_text_v2(n.name)) > 0
      or position(needle in app_private.normalize_search_text_v2(coalesce(n.username_normalized, ''))) > 0);
end $function$;

CREATE OR REPLACE FUNCTION public.set_priority_read_state(p_workspace_id uuid, p_event_key text, p_is_read boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  page_result jsonb;
  page_cursor text := null;
  cursor_json jsonb := null;
  current_item jsonb;
  valid_item boolean := false;
  source_id uuid;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null or not app_private.has_workspace_access(p_workspace_id,'coaching_work')
    or p_event_key is null or char_length(p_event_key)>256 or p_is_read is null
    or split_part(p_event_key,':',1) not in ('approval','payment','plan','review','replacement','notice') then
    return jsonb_build_object('status','not_found');
  end if;
  -- Validate against the same authorized, current feed to reject forged, stale,
  -- foreign-workspace and resolved keys without leaking existence.
  loop
    page_result := public.read_priorities(p_workspace_id,cursor_json,100);
    if page_result->>'status' <> 'ok' then return jsonb_build_object('status','not_found'); end if;
    for current_item in select value from jsonb_array_elements(page_result->'items') loop
      if current_item->>'event_key'=p_event_key then valid_item := true; exit; end if;
    end loop;
    exit when valid_item or nullif(page_result->>'next_cursor','') is null;
    page_cursor := page_result->>'next_cursor';
    cursor_json := convert_from(decode(replace(replace(page_cursor,'-','+'),'_','/') ||
      repeat('=',(4-length(page_cursor)%4)%4),'base64'),'UTF8')::jsonb;
  end loop;
  if not valid_item then return jsonb_build_object('status','not_found'); end if;
  if split_part(p_event_key,':',1) in ('replacement','notice') then
    if split_part(p_event_key,':',1)='replacement' then
      source_id := split_part(p_event_key,':',2)::uuid;
      update app_private.staff_inbox_notices set read_at=case when p_is_read
        then coalesce(read_at,clock_timestamp()) else null end
        where workspace_id=p_workspace_id and recipient_user_id=actor and source_key=source_id
          and notice_kind='food_replacement_open';
    else
      source_id := split_part(p_event_key,':',2)::uuid;
      update app_private.staff_inbox_notices set read_at=case when p_is_read
        then coalesce(read_at,clock_timestamp()) else null end
        where workspace_id=p_workspace_id and recipient_user_id=actor and id=source_id
          and notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired');
    end if;
    if not found then return jsonb_build_object('status','not_found'); end if;
    return jsonb_build_object('status','ok');
  end if;
  insert into app_private.priority_read_states(recipient_user_id,workspace_id,event_key,read_at,updated_at)
  values(actor,p_workspace_id,p_event_key,case when p_is_read then clock_timestamp() else null end,clock_timestamp())
  on conflict(recipient_user_id,workspace_id,event_key) do update
    set read_at=case when p_is_read then coalesce(app_private.priority_read_states.read_at,clock_timestamp()) else null end,
        updated_at=clock_timestamp();
  return jsonb_build_object('status','ok');
exception when others then
  if sqlstate='42501' then return jsonb_build_object('status','not_found'); end if;
  raise exception 'priority_state_unavailable' using errcode='P0001';
end
$function$;

CREATE OR REPLACE FUNCTION public.mark_all_priorities_read(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  page_result jsonb;
  page_cursor text := null;
  cursor_json jsonb := null;
  all_items jsonb := '[]'::jsonb;
  item jsonb;
  v_event_key text;
  prefix text;
  source_id uuid;
  changed integer;
  affected integer := 0;
begin
  if actor is null
    or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    return jsonb_build_object('status','not_permitted');
  end if;
  -- Snapshot the complete canonical item set before changing read state so cursor
  -- movement cannot skip items as the unread set shrinks.
  loop
    page_result := public.read_priorities(p_workspace_id,cursor_json,100);
    if page_result->>'status' <> 'ok' then
      if page_result->>'status' = 'not_permitted' then
        return jsonb_build_object('status','not_permitted');
      end if;
      raise exception 'priority_source_unavailable' using errcode='P0001';
    end if;
    all_items := all_items || coalesce(page_result->'items','[]'::jsonb);
    page_cursor := nullif(page_result->>'next_cursor','');
    exit when page_cursor is null;
    cursor_json := convert_from(decode(
      replace(replace(page_cursor,'-','+'),'_','/') ||
      repeat('=',(4-length(page_cursor)%4)%4),'base64'),'UTF8')::jsonb;
  end loop;

  for item in select value from jsonb_array_elements(all_items) loop
    if item->>'read_at' is not null then continue; end if;
    v_event_key := item->>'event_key';
    prefix := split_part(v_event_key,':',1);
    changed := 0;
    if prefix in ('replacement','notice') then
      source_id := split_part(v_event_key,':',2)::uuid;
      if prefix='replacement' then
        update app_private.staff_inbox_notices
          set read_at=clock_timestamp()
          where workspace_id=p_workspace_id and recipient_user_id=actor
            and source_key=source_id and notice_kind='food_replacement_open'
            and read_at is null;
      else
        update app_private.staff_inbox_notices
          set read_at=clock_timestamp()
          where workspace_id=p_workspace_id and recipient_user_id=actor
            and id=source_id
            and notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
            and read_at is null;
      end if;
      get diagnostics changed = row_count;
    else
      insert into app_private.priority_read_states(
        recipient_user_id,workspace_id,event_key,read_at,updated_at
      ) values(actor,p_workspace_id,v_event_key,clock_timestamp(),clock_timestamp())
      on conflict(recipient_user_id,workspace_id,event_key) do update
        set read_at=coalesce(app_private.priority_read_states.read_at,clock_timestamp()),
            updated_at=clock_timestamp()
        where app_private.priority_read_states.read_at is null
      returning 1 into changed;
      changed := coalesce(changed,0);
    end if;
    affected := affected + changed;
  end loop;
  return jsonb_build_object('status','ok','affected_count',affected);
exception when others then
  if sqlstate='42501' then return jsonb_build_object('status','not_permitted'); end if;
  raise exception 'priority_state_unavailable' using errcode='P0001';
end
$function$;

DROP FUNCTION IF EXISTS app_private.wo_priorities_work(uuid);
DELETE FROM supabase_migrations.schema_migrations WHERE version = '20270330032000';
COMMIT;
NOTIFY pgrst, 'reload schema';
