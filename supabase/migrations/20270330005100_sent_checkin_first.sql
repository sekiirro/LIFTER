-- A weekly check-in that was sent and waits for a review is never hidden by one the client did not send.
-- Two functions change, one line each: wo_priorities_feed (Priorities) and staff_client_directory_v2 (Clients of a gym owner's
-- older reads, trainer's list and Today). They put sent check-ins first, as po_client_list already does.
--
-- Which unsent check-ins still wait for the client is said in ONE place now: app_private.wo_priorities_unsent.
-- Today it is what it always was: every one, however old. If the owner decides that a week gone by is history, only that function changes.

CREATE FUNCTION app_private.wo_priorities_unsent(p_workspace_id uuid, p_at timestamptz)
RETURNS TABLE(client_id uuid, assignment_id uuid, due_at timestamptz)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  select a.client_id, a.id, a.client_deadline_at
  from app_private.form_assignment_policies policy
  join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
  where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
    and a.client_deadline_at is not null
    and not exists (select 1 from app_private.form_submissions s
      where s.workspace_id = a.workspace_id and s.assignment_id = a.id)
$function$;
REVOKE ALL ON FUNCTION app_private.wo_priorities_unsent(uuid, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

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

CREATE OR REPLACE FUNCTION public.staff_client_directory_v2(p_workspace_id uuid, p_query jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET jit TO 'off'
AS $function$
declare
  actor uuid := auth.uid();
  hide_trainers boolean := true;
  query_filters jsonb;
  query_sort jsonb;
  query_page jsonb;
  search_tokens jsonb;
  words text[];
  requested_status text[];
  requested_packages uuid[];
  requested_trainers uuid[];
  include_unassigned boolean := false;
  expiring_hours integer := 72;
  requested_expiry text[];
  requested_urgency text[];
  sort_field text;
  sort_direction text;
  page_limit integer;
  cursor_value jsonb;
  cursor_key text;
  cursor_id uuid;
  next_cursor text;
  result_clients jsonb;
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
begin
  if actor is null or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  hide_trainers := coalesce(app_private.current_staff_role() not in
    ('platform_owner'::public.staff_role,'workspace_owner'::public.staff_role), true);
  if jsonb_typeof(p_query) is distinct from 'object'
    or (select count(*) from jsonb_object_keys(p_query)) <> 4
    or not p_query ?& array['search_tokens','filters','sort','page']
    or jsonb_typeof(p_query->'search_tokens') is distinct from 'array'
    or jsonb_typeof(p_query->'filters') is distinct from 'object'
    or jsonb_typeof(p_query->'sort') is distinct from 'object'
    or jsonb_typeof(p_query->'page') is distinct from 'object' then
    return jsonb_build_object('status','invalid_input');
  end if;

  query_filters := p_query->'filters';
  query_sort := p_query->'sort';
  query_page := p_query->'page';
  search_tokens := p_query->'search_tokens';
  if (select count(*) from jsonb_object_keys(query_filters)) > 7
    or (query_filters - array['status','packageVersionIds','trainerIds','expiryBuckets','urgency','includeUnassigned','expiringHours']) <> '{}'::jsonb
    or (query_filters ? 'includeUnassigned' and jsonb_typeof(query_filters->'includeUnassigned') is distinct from 'boolean')
    or (query_filters ? 'expiringHours' and (
      jsonb_typeof(query_filters->'expiringHours') is distinct from 'number'
      or query_filters->>'expiringHours' !~ '^[1-9][0-9]{0,3}$'
      or (query_filters->>'expiringHours')::integer > 8760
    ))
    or (select count(*) from jsonb_object_keys(query_sort)) <> 2
    or not query_sort ?& array['field','direction']
    or (select count(*) from jsonb_object_keys(query_page)) <> 2
    or not query_page ?& array['limit','cursor']
    or jsonb_array_length(search_tokens) > 10 then
    return jsonb_build_object('status','invalid_input');
  end if;

  if exists (select 1 from jsonb_array_elements(search_tokens) t(value)
    where jsonb_typeof(t.value) is distinct from 'string'
      or char_length(btrim(t.value#>>'{}')) not between 1 and 100)
    or exists (select 1 from jsonb_object_keys(query_filters) k
      where k not in ('includeUnassigned', 'expiringHours') and jsonb_typeof(query_filters->k) is distinct from 'array')
    or exists (select 1 from jsonb_each(query_sort) x where jsonb_typeof(x.value) is distinct from 'string')
    or jsonb_typeof(query_page->'limit') is distinct from 'number'
    or query_page->>'limit' !~ '^[0-9]{1,4}$'
    or jsonb_typeof(query_page->'cursor') not in ('null','string') then
    return jsonb_build_object('status','invalid_input');
  end if;

  page_limit := (query_page->>'limit')::integer;
  sort_field := query_sort->>'field';
  sort_direction := query_sort->>'direction';
  if page_limit not between 1 and 1000
    or (page_limit > 100 and current_setting('app.wo_priority_internal',true) is distinct from 'on')
    or sort_field not in ('status','package','expiry','urgency')
    or sort_direction not in ('asc','desc') then
    return jsonb_build_object('status','invalid_input');
  end if;

  if jsonb_typeof(query_filters->'status') = 'array' then
    if jsonb_array_length(query_filters->'status') > 20 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'status') x
      where x not in ('pending-approval','active','future','expiring',
        'expired','frozen','awaiting_activation','refunded','other')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_status
      from jsonb_array_elements_text(query_filters->'status') x(value);
  else requested_status := '{}'; end if;

  if jsonb_typeof(query_filters->'packageVersionIds') = 'array' then
    if jsonb_array_length(query_filters->'packageVersionIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'packageVersionIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_packages
      from jsonb_array_elements_text(query_filters->'packageVersionIds') x(value);
  else requested_packages := '{}'; end if;

  if jsonb_typeof(query_filters->'trainerIds') = 'array' then
    if jsonb_array_length(query_filters->'trainerIds') > 100
      or exists (select 1 from jsonb_array_elements_text(query_filters->'trainerIds') x
        where x !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value::uuid),'{}') into requested_trainers
      from jsonb_array_elements_text(query_filters->'trainerIds') x(value);
  else requested_trainers := '{}'; end if;

  if jsonb_typeof(query_filters->'expiryBuckets') = 'array' then
    if jsonb_array_length(query_filters->'expiryBuckets') > 10 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'expiryBuckets') x
      where x not in ('awaiting_activation','active_over_72h','expiring_72h','expired','frozen','other')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_expiry
      from jsonb_array_elements_text(query_filters->'expiryBuckets') x(value);
  else requested_expiry := '{}'; end if;

  if jsonb_typeof(query_filters->'urgency') = 'array' then
    if jsonb_array_length(query_filters->'urgency') > 3 or exists (
      select 1 from jsonb_array_elements_text(query_filters->'urgency') x
      where x not in ('HIGH','MID','LOW')) then
      return jsonb_build_object('status','invalid_input');
    end if;
    select coalesce(array_agg(distinct value),'{}') into requested_urgency
      from jsonb_array_elements_text(query_filters->'urgency') x(value);
  else requested_urgency := '{}'; end if;

  include_unassigned := coalesce((query_filters->>'includeUnassigned')::boolean,false);
  -- Trainers keep the standard 72-hour window; owners may supply expiringHours (e.g. 168 for 7 days).
  if not hide_trainers and query_filters ? 'expiringHours' then
    expiring_hours := (query_filters->>'expiringHours')::integer;
  end if;
  words := array(select lower(normalize(value, NFKC)) from jsonb_array_elements_text(search_tokens));

  if query_page->>'cursor' is not null then
    begin
      cursor_value := convert_from(decode(
        replace(replace(query_page->>'cursor','-','+'),'_','/') ||
          repeat('=',(4-length(query_page->>'cursor')%4)%4), 'base64'), 'UTF8')::jsonb;
      if jsonb_typeof(cursor_value) is distinct from 'object'
        or (select count(*) from jsonb_object_keys(cursor_value)) <> 2
        or not cursor_value ?& array['id','key']
        or jsonb_typeof(cursor_value->'id') is distinct from 'string'
        or jsonb_typeof(cursor_value->'key') is distinct from 'string'
        or cursor_value->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        or char_length(cursor_value->>'key') > 256 then
        return jsonb_build_object('status','invalid_input');
      end if;
      cursor_id := (cursor_value->>'id')::uuid;
      cursor_key := cursor_value->>'key';
    exception when others then
      return jsonb_build_object('status','invalid_input');
    end;
  end if;

  with people as materialized (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username, c.package_version_id
    from public.clients c
    where c.workspace_id = p_workspace_id
      and (cardinality(words) = 0 or not exists (
        select 1 from unnest(words) word
        where position(word in lower(normalize(c.name, NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.username_normalized, ''), NFKC))) = 0
          and position(word in lower(normalize(coalesce(c.telegram_username, ''), NFKC))) = 0))
  ), stands as materialized (
    select * from app_private.client_entitlements(array[p_workspace_id], today)
  ), written as materialized (
    select distinct on (x.workspace_id, x.sid) x.workspace_id, x.sid, x.package_version_id from (
      select r.workspace_id,
        case when joined.one is null then r.subscription_id else app_private.f19_resolve_subscription_id(r.workspace_id, r.subscription_id) end as sid,
        r.package_version_id, r.recorded_at, r.id,
        coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d
          where d.workspace_id = r.workspace_id and d.subscription_id = r.subscription_id and d.renewal_id = r.id
          order by d.revision desc limit 1), r.service_start_date) as start_on
      from public.subscription_renewals r
      left join lateral (select 1 as one from app_private.subscription_reattachments j where j.successor_subscription_id = r.subscription_id) joined on true
      where r.workspace_id = p_workspace_id
      union all
      select u.workspace_id, app_private.f19_resolve_subscription_id(u.workspace_id, u.subscription_id),
        u.package_version_id, u.recorded_at, u.id, u.service_start_date
      from public.subscription_upgrades u where u.workspace_id = p_workspace_id
      union all
      select g.workspace_id, app_private.f19_resolve_subscription_id(g.workspace_id, g.subscription_id),
        g.package_version_id, g.recorded_at, g.id, g.effective_on
      from public.subscription_package_changes g where g.workspace_id = p_workspace_id
    ) x
    where x.start_on is null or x.start_on <= today
    order by x.workspace_id, x.sid, x.recorded_at desc, x.id desc
  ), plan_due as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, sla.deadline_at as due_at, a.id as assignment_id, submission.revision
    from public.form_assignments a
    join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    join app_private.form_submission_slas sla on sla.workspace_id = a.workspace_id and sla.assignment_id = a.id
    where a.workspace_id = p_workspace_id
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not (
        exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'workout' and delivery.delivered_at >= submission.submitted_at)
        and exists (select 1 from public.plan_deliveries delivery where delivery.workspace_id = a.workspace_id and delivery.client_id = a.client_id
          and delivery.plan_kind = 'nutrition' and delivery.delivered_at >= submission.submitted_at))
    order by a.workspace_id, a.client_id, case when a.occurrence_key = 'initial:' || a.client_id::text then 0 else 1 end, submission.submitted_at, a.id
  ), weekly as materialized (
    select a.workspace_id, a.client_id, a.id, a.client_deadline_at, submission.revision, submission.submitted_at
    from app_private.form_assignment_policies policy
    join public.form_assignments a on a.workspace_id = policy.workspace_id and a.policy_id = policy.id
    left join app_private.form_submissions submission on submission.workspace_id = a.workspace_id and submission.assignment_id = a.id
    where policy.workspace_id = p_workspace_id and policy.trigger_kind = 'weekly_checkin'
  ), checkin as materialized (
    select distinct on (d.workspace_id, d.client_id) d.workspace_id, d.client_id, d.due_at, d.assignment_id, d.revision
    from (
      select p_workspace_id as workspace_id, u.client_id, u.due_at, u.assignment_id, null::integer as revision
      from app_private.wo_priorities_unsent(p_workspace_id, sampled) u
      union all
      select w.workspace_id, w.client_id, w.submitted_at + interval '24 hours' as due_at, w.id as assignment_id, w.revision
      from weekly w
      where w.submitted_at is not null
        and not exists (select 1 from app_private.workforce_checkin_transitions tr
          where tr.workspace_id = w.workspace_id and tr.assignment_id = w.id and tr.status = 'Followed Up')
        and not exists (select 1 from app_private.workforce_checkin_disputes dispute
          left join app_private.workforce_checkin_dispute_resolutions res
            on res.workspace_id = dispute.workspace_id and res.dispute_id = dispute.id
          where dispute.workspace_id = w.workspace_id and dispute.assignment_id = w.id and res.id is null)
    ) d
    order by d.workspace_id, d.client_id, (d.revision is null), d.due_at, d.assignment_id
  ), coached as materialized (
    select distinct on (a.workspace_id, a.client_id)
      a.workspace_id, a.client_id, a.trainer_user_id, p.display_name
    from public.client_trainer_assignments a
    join public.workspace_memberships m on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id and m.revoked_at is null
    join public.staff_profiles p on p.user_id = a.trainer_user_id and p.role = 'trainer'::public.staff_role
    where a.workspace_id = p_workspace_id and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = a.trainer_user_id)
    order by a.workspace_id, a.client_id, a.assigned_at desc, a.id desc
  ), delivered as materialized (
    select d.workspace_id, d.client_id,
      min(d.delivered_at) filter (where d.plan_kind = 'workout') as workout_at,
      min(d.delivered_at) filter (where d.plan_kind = 'nutrition') as nutrition_at
    from public.plan_deliveries d
    where d.workspace_id = p_workspace_id
    group by 1, 2
  ), client_source as (
    select c.id, c.workspace_id, c.name, c.approval_state, c.deletion_state, c.created_at,
      c.username_normalized, c.telegram_username,
      coalesce(s.status, case when c.approval_state = 'pending-approval' then 'pending_approval' else 'other' end) as source_status,
      s.subscription_id, s.end_exclusive,
      coalesce(s.status, '') = 'awaiting_activation' as pending_activation,
      t.trainer_user_id, t.display_name as trainer_name,
      version.id as version_id, version.name_en as package_name,
      version.duration_days as purchased_duration, offer.tier_rank,
      p.due_at as next_plan_due_at, p.assignment_id as plan_assignment_id, p.revision as plan_revision,
      k.due_at as next_checkin_due_at, k.assignment_id as review_assignment_id, k.revision as review_revision,
      freeze_data.started_at as freeze_started_at, freeze_data.resumption_date,
      v.workout_at as initial_workout_delivered_at, v.nutrition_at as initial_nutrition_delivered_at
    from people c
    left join stands s on s.workspace_id = c.workspace_id and s.client_id = c.id
    left join public.subscriptions sub on sub.workspace_id = c.workspace_id and sub.id = s.subscription_id
    left join written y on y.workspace_id = c.workspace_id and y.sid = s.subscription_id
    left join public.package_versions version on version.workspace_id = c.workspace_id
      and version.id = coalesce(y.package_version_id, sub.package_version_id, c.package_version_id)
    left join public.package_offers offer on offer.workspace_id = version.workspace_id and offer.id = version.offer_id
    left join coached t on t.workspace_id = c.workspace_id and t.client_id = c.id
    left join plan_due p on p.workspace_id = c.workspace_id and p.client_id = c.id
    left join checkin k on k.workspace_id = c.workspace_id and k.client_id = c.id
    left join delivered v on v.workspace_id = c.workspace_id and v.client_id = c.id
    left join lateral (
      select f.applied_on + app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) as resumption_date,
        app_private.f23_cairo_date_start(f.applied_on) as started_at
      from public.subscription_freezes f
      where s.status = 'frozen' and f.workspace_id = c.workspace_id and f.subscription_id = s.subscription_id
        and app_private.f13_freeze_contribution(c.workspace_id, s.subscription_id, f.id) > 0
        and today >= f.applied_on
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
          and (
            (expiring_hours = 168 and sampled >= app_private.f23_cairo_date_start(source.end_exclusive - 7)
              and sampled < app_private.f23_cairo_date_start(source.end_exclusive))
            or (expiring_hours <> 168 and app_private.f23_cairo_date_start(source.end_exclusive) <= sampled + make_interval(hours => expiring_hours))
          ) then 'expiring'
        else source.source_status
      end as lifecycle_state,
      case
        when source.approval_state = 'pending-approval' then 'other'
        when source.source_status = 'awaiting_activation' then 'awaiting_activation'
        when source.source_status = 'expired' then 'expired'
        when source.source_status = 'frozen' then 'frozen'
        when source.source_status in ('active','future') and source.end_exclusive is not null
          and (
            (expiring_hours = 168 and sampled >= app_private.f23_cairo_date_start(source.end_exclusive - 7)
              and sampled < app_private.f23_cairo_date_start(source.end_exclusive))
            or (expiring_hours <> 168 and app_private.f23_cairo_date_start(source.end_exclusive) < sampled + make_interval(hours => expiring_hours))
          ) then 'expiring_72h'
        when source.source_status in ('active','future') and source.end_exclusive is not null then 'active_over_72h'
        else 'other'
      end as expiry_bucket,
      case when source.end_exclusive is not null and source.source_status in ('active','future','expired')
        then (extract(epoch from (app_private.f23_cairo_date_start(source.end_exclusive) - sampled)))::bigint
        else null end as expiry_seconds,
      case when source.source_status = 'expired' and source.end_exclusive is not null
        then greatest(0, (extract(epoch from (sampled - app_private.f23_cairo_date_start(source.end_exclusive))))::bigint)
        when source.source_status = 'frozen' and source.freeze_started_at is not null
        then greatest(0, (extract(epoch from (sampled - source.freeze_started_at)))::bigint)
        else null end as elapsed_seconds,
      case when source.pending_activation then 'LOW'
        when least(coalesce(source.next_plan_due_at,'infinity'::timestamptz),
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) = 'infinity'::timestamptz then 'LOW'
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
          coalesce(source.next_checkin_due_at,'infinity'::timestamptz)) - sampled)))::bigint end as urgency_remaining_seconds,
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
          or (wanted.value = 'active' and lifecycle_state in ('active','future'))
          or (wanted.value in ('expiring','expired','frozen','awaiting_activation','refunded')
            and wanted.value = lifecycle_state)
          or (wanted.value = 'other' and lifecycle_state not in
            ('pending_approval','active','future','expiring','expired','frozen','awaiting_activation','refunded'))))
      and (cardinality(requested_packages) = 0 or version_id = any(requested_packages))
      and ((cardinality(requested_trainers) = 0 and not include_unassigned)
        or (trainer_user_id = any(requested_trainers) and (not hide_trainers or trainer_user_id = actor))
        or (include_unassigned and trainer_user_id is null and approval_state = 'approved' and deletion_state = 'active'))
      and (cardinality(requested_expiry) = 0 or expiry_bucket = any(requested_expiry))
      and (cardinality(requested_urgency) = 0 or urgency = any(requested_urgency))
      and (cursor_id is null or
        (sort_direction = 'asc' and (sort_key > cursor_key or (sort_key = cursor_key and id > cursor_id))) or
        (sort_direction = 'desc' and (sort_key < cursor_key or (sort_key = cursor_key and id > cursor_id))))
  ), ordered as (
    select filtered.*, row_number() over (
      order by case when sort_direction = 'asc' then sort_key end asc,
        case when sort_direction = 'desc' then sort_key end desc, id asc
    ) as row_number
    from filtered
    order by case when sort_direction = 'asc' then sort_key end asc,
      case when sort_direction = 'desc' then sort_key end desc, id asc
    limit page_limit + 1
  ), visible as (
    select * from ordered where row_number <= page_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'clientId', id,
      'platformUsername', username_normalized,
      'telegramUsername', telegram_username,
      'firstName', first_name,
      'lastName', last_name,
      'lifecycleState', lifecycle_state,
      'effectiveExpiry', case when end_exclusive is null then null else app_private.f23_cairo_date_start(end_exclusive) end,
      'remainingSeconds', case when urgency is not null and lifecycle_state not in ('expired','frozen','awaiting_activation','pending_approval') then expiry_seconds else null end,
      'elapsedSeconds', elapsed_seconds,
      'resumptionDate', resumption_date,
      'packageVersionId', version_id,
      'packageName', package_name,
      'packageTierRank', tier_rank,
      'purchasedDuration', purchased_duration,
      'responsibleTrainerName', case when hide_trainers and trainer_user_id is distinct from actor
        then null else trainer_name end,
      'isAssignedToMe', coalesce(trainer_user_id = actor, false),
      'hasResponsibleTrainer', trainer_user_id is not null,
      'initialWorkoutDeliveredAt', initial_workout_delivered_at,
      'initialNutritionDeliveredAt', initial_nutrition_delivered_at,
      'joinedAt', created_at,
      'urgency', urgency,
      'pendingActivation', pending_activation,
      'urgencyKind', urgency_kind,
      'urgencyDueAt', urgency_due_at,
      'urgencyRemainingSeconds', urgency_remaining_seconds,
      'urgencySourceAssignmentId', urgency_source_assignment_id,
      'urgencySourceSubmissionId', case when urgency_source_assignment_id is not null and urgency_revision is not null
        then app_private.po_submission_revision_identifier(workspace_id, urgency_source_assignment_id, urgency_revision)
        else null end
    ) order by row_number), '[]'::jsonb),
    case when (select count(*) from ordered) > page_limit then
      rtrim(translate(replace(encode(convert_to(jsonb_build_object(
        'id', (select id from visible order by row_number desc limit 1),
        'key', (select sort_key from visible order by row_number desc limit 1)
      )::text, 'UTF8'), 'base64'), E'\n', ''), '+/', '-_'), '=') else null end
  from visible
  into result_clients, next_cursor;

  if actor is distinct from auth.uid()
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return jsonb_build_object('status', 'ok', 'clients', result_clients, 'next_cursor', next_cursor);
end $function$;
