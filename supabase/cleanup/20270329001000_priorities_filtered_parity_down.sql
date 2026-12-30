-- Rollback for 20270329001000_priorities_filtered_parity.sql
-- Restores read_priorities, read_priorities_summary, and read_priorities_filtered
-- to their exact 20270329000000 definitions and drops app_private.wo_priorities_feed.

CREATE OR REPLACE FUNCTION public.read_priorities(p_workspace_id uuid, p_cursor jsonb DEFAULT NULL::jsonb, p_page_size integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  actor uuid := auth.uid();
  cursor_created timestamptz;
  cursor_key text;
  encoded_cursor text;
  page_items jsonb;
  unread_total integer := 0;
  exact_total integer := 0;
  has_more boolean := false;
  last_created timestamptz;
  last_key text;
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  can_approve boolean;
  can_coach boolean;
  can_ws boolean;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status','not_permitted');
  end if;
  if p_page_size is null or p_page_size not between 1 and 100
    or (p_cursor is not null and (
      jsonb_typeof(p_cursor) is distinct from 'object'
      or (select count(*) from jsonb_object_keys(p_cursor)) <> 2
      or not p_cursor ?& array['created_at','event_key']
      or jsonb_typeof(p_cursor->'created_at') is distinct from 'string'
      or jsonb_typeof(p_cursor->'event_key') is distinct from 'string'
    )) then
    return jsonb_build_object('status','invalid_input');
  end if;
  if p_cursor is not null then
    begin
      cursor_created := (p_cursor->>'created_at')::timestamptz;
      cursor_key := p_cursor->>'event_key';
      if not isfinite(cursor_created) or char_length(cursor_key) > 256 then
        return jsonb_build_object('status','invalid_input');
      end if;
    exception when others then
      return jsonb_build_object('status','invalid_input');
    end;
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_coach := app_private.has_workspace_access(p_workspace_id, 'coaching_work');
  can_ws := app_private.has_workspace_access(p_workspace_id, null);

  with read_states as materialized (
    select s.event_key, s.read_at
    from app_private.priority_read_states s
    where s.recipient_user_id = actor and s.workspace_id = p_workspace_id
  ), latest_pay as materialized (
    select distinct on (e.obligation_id)
      e.obligation_id,
      case when e.kind = 'collection' then e.amount_minor else 0 end as paid_minor
    from public.payment_events e
    where e.workspace_id = p_workspace_id
    order by e.obligation_id, e.revision desc
  ), cancelled_obs as materialized (
    select c.obligation_id
    from public.subscription_obligation_cancellations c
    where c.workspace_id = p_workspace_id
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
      select w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.submitted_at is null and w.client_deadline_at is not null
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
    order by d.client_id, d.due_at, d.assignment_id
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
      on i.workspace_id = p_workspace_id and i.recipient_user_id = actor
      and i.source_assignment_id = u.source_assignment
      and app_private.f15_alert_recipient_authorized(i.workspace_id, actor, i.stage)
      and i.stage in ('client_owners_immediate','client_trainer_24h','client_owners_24h','client_owners_48h','trainer_initial','trainer_owners_24h')
      and (i.stage <> 'client_trainer_24h' or app_private.f15_alert_trainer_assignment_visible(i.workspace_id, i.source_assignment_id, actor))
      and (u.source_submission is null or exists (
        select 1 from app_private.form_submissions fs
        where fs.workspace_id = i.workspace_id and fs.assignment_id = i.source_assignment_id
          and app_private.po_submission_revision_identifier(fs.workspace_id, fs.assignment_id, fs.revision) = u.source_submission))
    group by u.kind, u.source_assignment, u.source_submission
  ), stands as materialized (
    select s.client_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
    where exists (
      select 1 from app_private.staff_inbox_notices n
      where n.workspace_id = p_workspace_id and n.recipient_user_id = actor
        and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired'))
  ), feed as materialized (
    select 'approval:' || c.id::text as event_key, 'approval'::text as kind, c.id::text as source_ref,
      c.created_at, null::text as due_at, rs.read_at, '[]'::jsonb as activities,
      c.name as display_name, '/registration-approvals/' || c.id::text as display_href
    from public.clients c
    left join read_states rs on rs.event_key = 'approval:' || c.id::text
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'

    union all

    select 'payment:' || p.installment_id::text, 'payment', p.installment_id::text,
      coalesce(p.due_on::timestamp at time zone 'Africa/Cairo', sampled),
      case when p.due_on is null then null else app_private.f23_cairo_date_start(p.due_on)::text end,
      rs.read_at, '[]'::jsonb,
      c.name, '/payments/' || p.subscription_id::text || '?workspace=' || p_workspace_id::text || '&client=' || p.client_id::text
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

    select u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none'),
      u.kind,
      u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none'),
      coalesce(u.due_at, sampled),
      u.due_at::text,
      rs.read_at,
      coalesce(ua.activities, '[]'::jsonb),
      u.name,
      '/clients/' || u.client_id::text
    from urgency_with_key u
    left join read_states rs on rs.event_key = u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none')
    left join urgency_activities ua on ua.event_key = u.kind || ':' || u.source_assignment::text || ':' || coalesce(u.source_submission::text, 'none')

    union all

    select 'replacement:' || n.source_key::text, 'replacement', n.source_key::text,
      n.created_at, null::text, n.read_at, '[]'::jsonb,
      c.name, '/clients/' || c.id::text
    from app_private.staff_inbox_notices n
    join public.food_replacement_requests q on q.workspace_id = n.workspace_id and q.id = n.source_key and q.status = 'open'
    join public.clients c on c.workspace_id = q.workspace_id and c.id = q.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind = 'food_replacement_open'

    union all

    select 'notice:' || n.id::text, 'notice', n.source_key::text,
      n.created_at, app_private.f23_cairo_date_start(n.source_revision::date)::text, n.read_at, '[]'::jsonb,
      c.name, '/clients/' || c.id::text
    from app_private.staff_inbox_notices n
    join public.subscriptions s on s.workspace_id = n.workspace_id and s.id = n.source_key and s.client_id = n.client_id
    join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    join stands st on st.client_id = n.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
      and n.source_revision = st.end_exclusive::text
      and ((n.notice_kind = 'subscription_expired' and st.status = 'expired')
        or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead') and st.status = 'active'))
  ), counts as (
    select count(*)::integer as total_c, count(*) filter (where read_at is null)::integer as unread_c
    from feed
  ), paged as (
    select f.*, row_number() over (order by f.created_at desc, f.event_key asc) as rn
    from feed f
    where cursor_created is null
      or f.created_at < cursor_created
      or (f.created_at = cursor_created and f.event_key > cursor_key)
    order by f.created_at desc, f.event_key asc
    limit p_page_size + 1
  ), visible as (
    select * from paged where rn <= p_page_size
  )
  select
    (select total_c from counts),
    (select unread_c from counts),
    (select count(*) > p_page_size from paged),
    coalesce((select jsonb_agg(jsonb_build_object(
      'event_key', v.event_key,
      'workspace_id', p_workspace_id,
      'kind', v.kind,
      'source_ref', v.source_ref,
      'created_at', v.created_at,
      'due_at', v.due_at,
      'read_at', v.read_at,
      'work_state', 'open',
      'activities', v.activities,
      'display', jsonb_build_object('name', v.display_name, 'href', v.display_href)
    ) order by v.rn) from visible v), '[]'::jsonb),
    (select v.created_at from visible v order by v.rn desc limit 1),
    (select v.event_key from visible v order by v.rn desc limit 1)
  into exact_total, unread_total, has_more, page_items, last_created, last_key;

  if has_more and last_key is not null then
    encoded_cursor := rtrim(translate(replace(encode(convert_to(jsonb_build_object(
      'created_at', last_created, 'event_key', last_key)::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=');
  else
    encoded_cursor := null;
  end if;

  return jsonb_build_object('status', 'ok', 'items', page_items, 'next_cursor', encoded_cursor,
    'unread_count', unread_total, 'total_count', exact_total);
exception when others then
  if sqlstate = '42501' then return jsonb_build_object('status', 'not_permitted'); end if;
  raise exception 'priority_source_unavailable' using errcode = 'P0001';
end $function$

;
CREATE OR REPLACE FUNCTION public.read_priorities_filtered(p_workspace_id uuid, p_cursor jsonb DEFAULT NULL::jsonb, p_page_size integer DEFAULT 50, p_unread_only boolean DEFAULT false, p_kind text DEFAULT NULL::text, p_search text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  actor uuid := auth.uid();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  cursor_created_at timestamptz;
  cursor_event_key text;
  can_approve boolean;
  can_coach boolean;
  can_ws boolean;
  needle text;
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_page_size is null or p_page_size < 1 or p_page_size > 100
    or (p_kind is not null and p_kind not in ('approval','payment','plan','review','replacement','exp_soon','expired')) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_cursor is not null then
    begin
      cursor_created_at := nullif(btrim(p_cursor->>'created_at'), '')::timestamptz;
      cursor_event_key := nullif(btrim(p_cursor->>'event_key'), '');
    exception when others then
      return jsonb_build_object('status', 'invalid_input');
    end;
    if cursor_created_at is null or cursor_event_key is null then
      return jsonb_build_object('status', 'invalid_input');
    end if;
  end if;
  needle := nullif(btrim(p_search), '');
  if needle is not null then
    needle := '%' || replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_coach := app_private.has_workspace_access(p_workspace_id, 'coaching_work');
  can_ws := app_private.has_workspace_access(p_workspace_id, null);

  with read_states as materialized (
    select s.event_key, s.read_at
    from app_private.priority_read_states s
    where s.recipient_user_id = actor and s.workspace_id = p_workspace_id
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
      a.client_id, a.id as assignment_id, submission.revision, sla.deadline_at as due_at,
      coalesce(submission.submitted_at, a.created_at) as created_at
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
    select a.client_id, a.id, a.client_deadline_at, a.created_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.client_id) d.client_id, d.assignment_id, d.revision, d.due_at, d.created_at
    from (
      select w.client_id, w.id as assignment_id, null::integer as revision, w.client_deadline_at as due_at, w.created_at
      from weekly w where w.submitted_at is null and w.client_deadline_at is not null
      union all
      select w.client_id, w.id as assignment_id, w.revision, w.submitted_at + interval '24 hours' as due_at, w.submitted_at as created_at
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = p_workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes disp
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = disp.workspace_id and res.dispute_id = disp.id
          where disp.workspace_id = p_workspace_id and disp.assignment_id = w.id and res.id is null)
    ) d
    order by d.client_id, d.due_at, d.assignment_id
  ), stands as materialized (
    select s.client_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
    where exists (
      select 1 from app_private.staff_inbox_notices n
      where n.workspace_id = p_workspace_id and n.recipient_user_id = actor
        and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired'))
  ), all_events as materialized (
    select
      'approval:' || c.id::text as event_key, 'approval'::text as kind, 'approval'::text as vkind,
      c.id as client_id, c.id::text as source_ref, c.created_at, null::timestamptz as due_at,
      rs.read_at, '[]'::jsonb as activities,
      jsonb_build_object('title', 'Pending registration approval', 'name', coalesce(nullif(btrim(c.name), ''), c.client_code), 'href', '/registration-approvals/' || c.id::text || '?workspace=' || p_workspace_id::text) as display
    from public.clients c
    left join read_states rs on rs.event_key = 'approval:' || c.id::text
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'

    union all

    select
      'payment:' || p.installment_id::text, 'payment', 'payment', p.client_id, p.installment_id::text,
      p.created_at, (p.due_on::timestamp at time zone 'Africa/Cairo'), rs.read_at, '[]'::jsonb,
      jsonb_build_object('title', 'Payment follow-up', 'name', p.client_name, 'href', '/payments/' || p.subscription_id::text || '?workspace=' || p_workspace_id::text || '&client=' || p.client_id::text)
    from (
      select i.id as installment_id, s.id as subscription_id, s.client_id,
        coalesce(nullif(btrim(c.name), ''), c.client_code) as client_name,
        s.created_at, i.amount_minor, coalesce(lp.paid_minor, 0) as paid_minor,
        case when i.source_kind = 'renewal_schedule' then i.due_on
          when i.seq = 1 or a.activated_at is null then null
          else ((a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset) end as due_on
      from public.subscriptions s
      join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
      join public.subscription_installments i on i.workspace_id = s.workspace_id and i.subscription_id = s.id
      left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
      left join latest_pay lp on lp.obligation_id = i.id
      left join cancelled_obs co on co.obligation_id = i.id
      where can_ws and s.workspace_id = p_workspace_id and co.obligation_id is null
    ) p
    left join read_states rs on rs.event_key = 'payment:' || p.installment_id::text
    where p.paid_minor < p.amount_minor and p.due_on is not null and p.due_on <= (today + 7)

    union all

    select
      u.kind || ':' || u.aid::text || ':' || coalesce(
        case when u.rev is not null then app_private.po_submission_revision_identifier(p_workspace_id, u.aid, u.rev)::text end, 'none'),
      u.kind, u.kind, u.client_id, u.aid::text, u.created_at, u.due_at, rs.read_at,
      jsonb_build_array(jsonb_build_object('assignmentId', u.aid::text, 'submissionId',
        case when u.rev is not null then app_private.po_submission_revision_identifier(p_workspace_id, u.aid, u.rev)::text end)),
      jsonb_build_object('title', case when u.kind = 'plan' then 'Plan delivery due' else 'Check-in follow-up' end,
        'name', u.client_name, 'href', '/clients/' || u.client_id::text || '?workspace=' || p_workspace_id::text)
    from (
      select c.id as client_id, coalesce(nullif(btrim(c.name), ''), c.client_code) as client_name,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then 'plan' else 'review' end as kind,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.assignment_id else k.assignment_id end as aid,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.revision else k.revision end as rev,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.due_at else k.due_at end as due_at,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.created_at else k.created_at end as created_at
      from public.clients c
      left join plan_due p on p.client_id = c.id
      left join checkin k on k.client_id = c.id
      where c.workspace_id = p_workspace_id and (p.due_at is not null or k.due_at is not null)
    ) u
    left join read_states rs on rs.event_key = u.kind || ':' || u.aid::text || ':' || coalesce(
      case when u.rev is not null then app_private.po_submission_revision_identifier(p_workspace_id, u.aid, u.rev)::text end, 'none')

    union all

    select
      'replacement:' || q.id::text, 'replacement', 'replacement', n.client_id, q.id::text,
      n.created_at, null::timestamptz, n.read_at, '[]'::jsonb,
      jsonb_build_object('title', 'Food replacement request', 'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
        'href', '/clients/' || n.client_id::text || '?workspace=' || p_workspace_id::text)
    from app_private.staff_inbox_notices n
    join public.food_replacement_requests q on q.workspace_id = n.workspace_id and q.id = n.source_key and q.status = 'open'
    join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind = 'food_replacement_open'

    union all

    select
      'notice:' || n.notice_kind || ':' || n.source_key::text || ':' || n.source_revision,
      'notice',
      case when n.notice_kind = 'subscription_expired' then 'expired' else 'exp_soon' end,
      n.client_id, n.source_key::text, n.created_at, (st.end_exclusive::timestamp at time zone 'Africa/Cairo'),
      n.read_at, '[]'::jsonb,
      jsonb_build_object('title', case when n.notice_kind = 'subscription_expired' then 'Subscription expired' else 'Subscription ending soon' end,
        'name', coalesce(nullif(btrim(c.name), ''), c.client_code),
        'href', '/clients/' || n.client_id::text || '?workspace=' || p_workspace_id::text)
    from app_private.staff_inbox_notices n
    join public.subscriptions s on s.workspace_id = n.workspace_id and s.id = n.source_key and s.client_id = n.client_id
    join public.clients c on c.workspace_id = n.workspace_id and c.id = n.client_id
    join stands st on st.client_id = n.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
      and n.source_revision = st.end_exclusive::text
      and ((n.notice_kind = 'subscription_expired' and st.status = 'expired')
        or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead') and st.status = 'active'))
  ), search_facts as materialized (
    select c.id as client_id, c.name, c.client_code,
      (select p.display_name from public.client_trainer_assignments a
        join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
          and m.user_id = a.trainer_user_id and m.revoked_at is null
        join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
        where a.workspace_id = p_workspace_id and a.client_id = c.id and a.ended_at is null
        order by a.assigned_at desc, a.id desc limit 1) as trainer_name,
      (select pv.name_en || ' ' || coalesce(pv.name_ar, '') from public.package_versions pv
        where pv.workspace_id = p_workspace_id and pv.id = coalesce(
          (select s.package_version_id from public.subscriptions s where s.workspace_id = p_workspace_id and s.client_id = c.id order by s.created_at desc, s.id desc limit 1),
          c.package_version_id
        ) limit 1) as pkg_names
    from public.clients c
    where needle is not null and c.workspace_id = p_workspace_id
      and c.id in (select distinct client_id from all_events)
  ), filtered as materialized (
    select e.*
    from all_events e
    left join search_facts sf on needle is not null and sf.client_id = e.client_id
    where (not coalesce(p_unread_only, false) or e.read_at is null)
      and (p_kind is null or e.vkind = p_kind)
      and (needle is null
        or coalesce(e.display->>'name', '') ilike needle
        or coalesce(sf.name, '') ilike needle
        or coalesce(sf.client_code, '') ilike needle
        or coalesce(sf.trainer_name, '') ilike needle
        or coalesce(sf.pkg_names, '') ilike needle)
  ), windowed as (
    select f.*
    from filtered f
    where cursor_created_at is null
      or (f.created_at, f.event_key) < (cursor_created_at, cursor_event_key)
    order by f.created_at desc, f.event_key desc
    limit p_page_size + 1
  ), page_rows as (
    select * from windowed order by created_at desc, event_key desc limit p_page_size
  ), has_more as (
    select count(*) > p_page_size as more from windowed
  )
  select jsonb_build_object(
    'status', 'ok',
    'total_count', (select count(*)::integer from all_events),
    'unread_count', (select count(*) filter (where read_at is null)::integer from all_events),
    'matched_count', (select count(*)::integer from filtered),
    'next_cursor', case when (select more from has_more) then (
      select rtrim(translate(encode(convert_to(
        jsonb_build_object('created_at', r.created_at, 'event_key', r.event_key)::text,
        'UTF8'), 'base64'), E'+/\n', '-_'), '=')
      from page_rows r order by r.created_at asc, r.event_key asc limit 1
    ) else null end,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'event_key', r.event_key,
        'workspace_id', p_workspace_id,
        'kind', r.kind,
        'source_ref', r.source_ref,
        'created_at', r.created_at,
        'due_at', r.due_at,
        'read_at', r.read_at,
        'work_state', 'open',
        'activities', r.activities,
        'display', r.display
      ) order by r.created_at desc, r.event_key desc)
      from page_rows r
    ), '[]'::jsonb)
  ) into result;

  return result;
end $function$

;
CREATE OR REPLACE FUNCTION public.read_priorities_summary(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  actor uuid := auth.uid();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  can_approve boolean;
  can_coach boolean;
  can_ws boolean;
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  can_approve := app_private.f12_u5_authorized(p_workspace_id, 'approve_registration');
  can_coach := app_private.has_workspace_access(p_workspace_id, 'coaching_work');
  can_ws := app_private.has_workspace_access(p_workspace_id, null);

  with read_keys as materialized (
    select s.event_key
    from app_private.priority_read_states s
    where s.recipient_user_id = actor and s.workspace_id = p_workspace_id and s.read_at is not null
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
    select distinct on (a.client_id) a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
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
      select w.client_id, w.client_deadline_at as due_at, w.id as assignment_id, null::integer as revision
      from weekly w where w.submitted_at is null and w.client_deadline_at is not null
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
    order by d.client_id, d.due_at, d.assignment_id
  ), stands as materialized (
    select s.client_id, s.status, s.end_exclusive
    from app_private.client_entitlements(array[p_workspace_id], today) s
    where exists (
      select 1 from app_private.staff_inbox_notices n
      where n.workspace_id = p_workspace_id and n.recipient_user_id = actor
        and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired'))
  ), keys as (
    select 'approval'::text as kind, (rk.event_key is null) as is_unread
    from public.clients c
    left join read_keys rk on rk.event_key = 'approval:' || c.id::text
    where can_approve and c.workspace_id = p_workspace_id and c.approval_state = 'pending-approval'

    union all

    select 'payment', (rk.event_key is null)
    from (
      select i.id as installment_id, i.amount_minor,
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
    left join read_keys rk on rk.event_key = 'payment:' || p.installment_id::text
    where p.due_on <= today and greatest(p.amount_minor - p.paid_minor, 0) > 0

    union all

    select u.kind, (rk.event_key is null)
    from (
      select
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then 'plan' else 'review' end as kind,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.assignment_id else k.assignment_id end as aid,
        case when p.due_at is not null and (k.due_at is null or p.due_at <= k.due_at) then p.revision else k.revision end as rev
      from public.clients c
      left join plan_due p on p.client_id = c.id
      left join checkin k on k.client_id = c.id
      where c.workspace_id = p_workspace_id and (p.due_at is not null or k.due_at is not null)
    ) u
    left join read_keys rk on rk.event_key = u.kind || ':' || u.aid::text || ':' || coalesce(
      case when u.rev is not null then app_private.po_submission_revision_identifier(p_workspace_id, u.aid, u.rev)::text end, 'none')

    union all

    select 'replacement', (n.read_at is null)
    from app_private.staff_inbox_notices n
    join public.food_replacement_requests q on q.workspace_id = n.workspace_id and q.id = n.source_key and q.status = 'open'
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind = 'food_replacement_open'

    union all

    select
      case when n.notice_kind = 'subscription_expired' then 'expired' else 'exp_soon' end as kind,
      (n.read_at is null) as is_unread
    from app_private.staff_inbox_notices n
    join public.subscriptions s on s.workspace_id = n.workspace_id and s.id = n.source_key and s.client_id = n.client_id
    join stands st on st.client_id = n.client_id
    where can_coach and n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead','subscription_expired')
      and n.source_revision = st.end_exclusive::text
      and ((n.notice_kind = 'subscription_expired' and st.status = 'expired')
        or (n.notice_kind in ('subscription_expiring_t3','subscription_expiring_t3_short_lead') and st.status = 'active'))
  )
  select jsonb_build_object(
    'status', 'ok',
    'total_count', count(*)::integer,
    'unread_count', count(*) filter (where is_unread)::integer,
    'kind_counts', jsonb_build_object(
      'approval', count(*) filter (where kind = 'approval')::integer,
      'payment', count(*) filter (where kind = 'payment')::integer,
      'plan', count(*) filter (where kind = 'plan')::integer,
      'review', count(*) filter (where kind = 'review')::integer,
      'replacement', count(*) filter (where kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where kind = 'exp_soon')::integer,
      'expired', count(*) filter (where kind = 'expired')::integer,
      'notice', count(*) filter (where kind in ('exp_soon', 'expired'))::integer
    ),
    'unread_kind_counts', jsonb_build_object(
      'approval', count(*) filter (where is_unread and kind = 'approval')::integer,
      'payment', count(*) filter (where is_unread and kind = 'payment')::integer,
      'plan', count(*) filter (where is_unread and kind = 'plan')::integer,
      'review', count(*) filter (where is_unread and kind = 'review')::integer,
      'replacement', count(*) filter (where is_unread and kind = 'replacement')::integer,
      'exp_soon', count(*) filter (where is_unread and kind = 'exp_soon')::integer,
      'expired', count(*) filter (where is_unread and kind = 'expired')::integer,
      'notice', count(*) filter (where is_unread and kind in ('exp_soon', 'expired'))::integer
    )
  ) into result from keys;

  return result;
end $function$

;

DROP FUNCTION IF EXISTS app_private.wo_priorities_feed(uuid, uuid, boolean);

REVOKE ALL ON FUNCTION public.read_priorities(uuid, jsonb, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_priorities(uuid, jsonb, integer) TO authenticated;
REVOKE ALL ON FUNCTION public.read_priorities_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_priorities_summary(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.read_priorities_filtered(uuid, jsonb, integer, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_priorities_filtered(uuid, jsonb, integer, boolean, text, text) TO authenticated;
delete from supabase_migrations.schema_migrations where version = '20270329001000';
