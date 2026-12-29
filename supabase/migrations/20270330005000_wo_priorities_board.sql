-- ============================================================================
-- 20270330005000_wo_priorities_board.sql
-- The gym owner's Priorities as one board: who has the work, how many, since
-- when, and the first few people of each row.
--
-- One source for every read of it (counts, first people, more people, search,
-- unopened only, read marks): app_private.wo_priorities_rows. It takes
-- approvals, payments, ending/ended notices and unsent check-ins from
-- app_private.wo_priorities_feed, and submitted check-ins, first plans and food
-- swaps by the rule of public.wo_home_turns (one per client and kind, oldest
-- first), because the feed folds plan and check-in of one client into one row.
-- Event keys are the feed's own. Sum of the owner's rows = wo_home_turns.you.count;
-- sum of the coaches' rows = wo_home_turns.coaches.waiting_total.
--
-- Adds only. Nothing existing is replaced: bell, menu count, trainer and
-- Platform Owner reads are untouched.
-- Undo: 20270330005000_wo_priorities_board_down.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION app_private.wo_priorities_rows(
  p_workspace_id uuid,
  p_actor uuid,
  p_search text,
  p_unread_only boolean
) RETURNS TABLE (
  row_key text,
  kind text,
  hands text,
  coach_id uuid,
  client_id uuid,
  name text,
  handle text,
  ref uuid,
  event_key text,
  at timestamptz,
  is_unread boolean,
  minor bigint,
  currency text
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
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

    -- A check-in nobody sent waits for the client. It is said once its deadline has passed, and never counted.
    select 'unsent', 'client', null, f.client_id, split_part(f.source_ref, ':', 1)::uuid, f.event_key,
      f.created_at, f.read_at is null, null, null
    from feed f
    where f.vkind = 'review' and f.source_ref like '%:none' and f.created_at <= sampled
      and not exists (select 1 from app_private.form_submissions sent
        where sent.workspace_id = p_workspace_id and sent.assignment_id = split_part(f.source_ref, ':', 1)::uuid)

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

-- What one line of a card says about one person. Read only for the people who are shown.
CREATE OR REPLACE FUNCTION app_private.wo_priorities_person(
  p_workspace_id uuid,
  p_kind text,
  p_client_id uuid,
  p_ref uuid,
  p_event_key text
) RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  result jsonb;
begin
  if p_kind = 'plan' then
    select jsonb_build_object(
      'workout', exists (select 1 from public.plan_deliveries d where d.workspace_id = p_workspace_id
        and d.client_id = p_client_id and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at),
      'nutrition', exists (select 1 from public.plan_deliveries d where d.workspace_id = p_workspace_id
        and d.client_id = p_client_id and d.plan_kind = 'nutrition' and d.delivered_at >= s.submitted_at))
    into result
    from app_private.form_submissions s
    where s.workspace_id = p_workspace_id and s.assignment_id = p_ref;
  elsif p_kind = 'swap' then
    select jsonb_build_object(
      'says', left(q.request_text, 400),
      'plan_id', q.plan_id,
      'food', (
        select coalesce(entry.value->'names', entry.value->'snapshot'->'names')
        from public.nutrition_plan_version_contents v
        cross join lateral (
          select jsonb_path_query_first(v.document, '$.**.items[*] ? (@.id == $id)',
            jsonb_build_object('id', q.item_id)) as value) item
        cross join lateral jsonb_each(v.snapshot_map) entry
        where v.workspace_id = q.workspace_id and v.revision_id = q.plan_version_id
          and position(item.value->>'foodId' in entry.key) > 0
        limit 1))
    into result
    from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.id = p_ref;
  elsif p_kind = 'overdue' then
    select jsonb_build_object('subscription_id', i.subscription_id, 'pack', pv.name_en,
      'due_on', case when i.source_kind = 'renewal_schedule' then i.due_on
        else (a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset end)
    into result
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    left join public.subscription_activations a on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join public.subscription_renewals r on r.workspace_id = i.workspace_id and r.id = i.renewal_id
    left join public.package_versions pv on pv.workspace_id = p_workspace_id
      and pv.id = coalesce(r.package_version_id, s.package_version_id)
    where i.workspace_id = p_workspace_id and i.id = p_ref;
  elsif p_kind = 'registration' then
    select jsonb_build_object('pack', pv.name_en)
    into result
    from public.clients c
    left join public.registration_links rl on rl.workspace_id = c.workspace_id and rl.id = c.registration_link_id
    left join app_private.manual_client_terms m on m.workspace_id = c.workspace_id and m.client_id = c.id
    left join public.package_versions pv on pv.workspace_id = c.workspace_id
      and pv.id = coalesce(rl.package_version_id, m.package_version_id, c.package_version_id)
    where c.workspace_id = p_workspace_id and c.id = p_client_id;
  elsif p_kind in ('ending', 'ended') then
    select jsonb_build_object('pack', pv.name_en)
    into result
    from app_private.staff_inbox_notices n
    join public.subscriptions s on s.workspace_id = n.workspace_id and s.id = n.source_key
    -- The package the client is on now, by the client directory's own rule.
    left join lateral (
      select x.package_version_id from (
        select r.package_version_id, r.recorded_at, r.id,
          coalesce((select d.service_start_date from public.subscription_renewal_date_revisions d
            where d.workspace_id = r.workspace_id and d.subscription_id = r.subscription_id and d.renewal_id = r.id
            order by d.revision desc limit 1), r.service_start_date) as starts
        from public.subscription_renewals r where r.workspace_id = s.workspace_id and r.subscription_id = s.id
        union all
        select u.package_version_id, u.recorded_at, u.id, u.service_start_date
        from public.subscription_upgrades u where u.workspace_id = s.workspace_id and u.subscription_id = s.id
        union all
        select g.package_version_id, g.recorded_at, g.id, g.effective_on
        from public.subscription_package_changes g where g.workspace_id = s.workspace_id and g.subscription_id = s.id
      ) x
      where x.starts is null or x.starts <= (statement_timestamp() at time zone 'Africa/Cairo')::date
      order by x.recorded_at desc, x.id desc limit 1) latest on true
    left join public.package_versions pv on pv.workspace_id = s.workspace_id
      and pv.id = coalesce(latest.package_version_id, s.package_version_id)
    where n.workspace_id = p_workspace_id and n.id = p_ref;
  elsif p_kind = 'unsent' then
    select jsonb_build_object('coach_id', a.trainer_user_id)
    into result
    from public.client_trainer_assignments a
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.ended_at is null
    order by a.assigned_at desc, a.id desc limit 1;
  end if;
  return coalesce(result, '{}'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.read_priorities_board(
  p_workspace_id uuid,
  p_search text DEFAULT NULL,
  p_unread_only boolean DEFAULT false,
  p_item text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if char_length(p_search) > 80 or char_length(p_item) > 256 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  with rows as materialized (
    select r.*, row_number() over (partition by r.row_key order by r.at, r.client_id, r.ref) as place,
      least(30, greatest(0, floor(extract(epoch from sampled - r.at) / 86400)))::integer as waited
    from app_private.wo_priorities_rows(p_workspace_id, actor, p_search, p_unread_only) r
  ), days as (
    select d.row_key, jsonb_object_agg(d.waited, d.n) as spread
    from (select row_key, waited, count(*)::integer as n from rows
      where kind in ('checkin', 'plan', 'swap', 'unsent', 'ended') group by row_key, waited) d
    group by d.row_key
  ), ends as (
    select d.row_key, jsonb_object_agg(d.day, d.n) as days
    from (select row_key, (at at time zone 'Africa/Cairo')::date as day, count(*)::integer as n from rows
      where kind = 'ending' group by 1, 2) d
    group by d.row_key
  ), owed as (
    select o.row_key, jsonb_agg(jsonb_build_object('currency', o.currency, 'minor', o.minor::text)
      order by o.currency) as owed
    from (select row_key, currency, sum(minor) as minor from rows
      where kind in ('overdue', 'registration') and currency is not null and minor is not null
      group by row_key, currency) o
    group by o.row_key
  ), heads as (
    select r.row_key, min(r.kind) as kind, min(r.hands) as hands,
      (array_agg(r.coach_id))[1] as coach_id, count(*)::integer as n,
      count(*) filter (where r.is_unread)::integer as fresh, min(r.at) as since,
      jsonb_agg(jsonb_build_object('id', r.client_id, 'ref', r.ref, 'name', r.name, 'handle', r.handle,
        'event', r.event_key, 'at', r.at, 'fresh', r.is_unread, 'minor', r.minor::text, 'currency', r.currency)
        || app_private.wo_priorities_person(p_workspace_id, r.kind, r.client_id, r.ref, r.event_key)
        order by r.place) filter (where r.place <= 8) as people
    from rows r
    group by r.row_key
  ), coaches as (
    select distinct p.user_id, p.display_name, p.look
    from public.staff_profiles p
    where p.user_id in (select coach_id from rows where coach_id is not null)
      or p.user_id in (
        select (x->>'coach_id')::uuid from heads h cross join lateral jsonb_array_elements(h.people) x
        where h.kind = 'unsent' and x ? 'coach_id')
  )
  select jsonb_build_object(
    'status', 'ok',
    'as_of', sampled,
    'today', today,
    'unread', (select count(*)::integer from rows where is_unread),
    'coaches', coalesce((select jsonb_agg(jsonb_build_object('id', c.user_id, 'name', c.display_name, 'look', c.look)
      order by c.user_id) from coaches c), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'key', h.row_key, 'kind', h.kind, 'hands', h.hands, 'coach', h.coach_id, 'n', h.n, 'fresh', h.fresh,
      'since', h.since, 'spread', d.spread, 'days', e.days, 'owed', o.owed, 'people', h.people))
      order by h.since, h.row_key)
      from heads h
      left join days d using (row_key) left join ends e using (row_key) left join owed o using (row_key)), '[]'::jsonb),
    'asked', case when p_item is null then null else (
      select jsonb_build_object('key', r.row_key, 'person',
        jsonb_build_object('id', r.client_id, 'ref', r.ref, 'name', r.name, 'handle', r.handle, 'event', r.event_key,
          'at', r.at, 'fresh', r.is_unread, 'minor', r.minor::text, 'currency', r.currency)
        || app_private.wo_priorities_person(p_workspace_id, r.kind, r.client_id, r.ref, r.event_key))
      from rows r
      where r.event_key = p_item or r.ref::text = p_item
      order by r.at limit 1) end
  ) into result;
  return result;
exception when others then
  if sqlstate = '42501' then raise exception 'not_permitted' using errcode = '42501'; end if;
  raise exception 'priority_source_unavailable' using errcode = 'P0001';
end $function$;

-- More people of one row: all of them, one stretch of waiting (z0..z3: 7+, 3-6, 1-2, 0 days) or one last day (dYYYY-MM-DD).
CREATE OR REPLACE FUNCTION public.read_priorities_people(
  p_workspace_id uuid,
  p_row text,
  p_part text DEFAULT 'all',
  p_skip integer DEFAULT 0,
  p_search text DEFAULT NULL,
  p_unread_only boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  result jsonb;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_row is null or char_length(p_row) > 80 or p_skip is null or p_skip not between 0 and 100000
    or char_length(p_search) > 80
    or p_part is null or p_part !~ '^(all|z[0-3]|d\d{4}-\d{2}-\d{2})$' then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  with shown as materialized (
    select r.*
    from app_private.wo_priorities_rows(p_workspace_id, actor, p_search, p_unread_only) r
    where r.row_key = p_row and case left(p_part, 1)
      when 'z' then case substr(p_part, 2)
        when '0' then r.at <= sampled - interval '168 hours'
        when '1' then r.at > sampled - interval '168 hours' and r.at <= sampled - interval '72 hours'
        when '2' then r.at > sampled - interval '72 hours' and r.at <= sampled - interval '24 hours'
        else r.at > sampled - interval '24 hours' end
      when 'd' then to_char(r.at at time zone 'Africa/Cairo', 'YYYY-MM-DD') = substr(p_part, 2)
      else true end
    order by r.at, r.client_id, r.ref
    offset p_skip limit 20
  )
  select jsonb_build_object('status', 'ok', 'people', coalesce(jsonb_agg(
    jsonb_build_object('id', r.client_id, 'ref', r.ref, 'name', r.name, 'handle', r.handle, 'event', r.event_key,
      'at', r.at, 'fresh', r.is_unread, 'minor', r.minor::text, 'currency', r.currency)
    || app_private.wo_priorities_person(p_workspace_id, r.kind, r.client_id, r.ref, r.event_key)
    order by r.at, r.client_id, r.ref), '[]'::jsonb)) into result
  from shown r;
  return result;
exception when others then
  if sqlstate = '42501' then raise exception 'not_permitted' using errcode = '42501'; end if;
  raise exception 'priority_source_unavailable' using errcode = 'P0001';
end $function$;

-- Marks what a card showed as read, in one call. Only keys that wait in this gym now are taken; the rest is ignored
-- and not reported, so nobody learns what exists elsewhere. Reading never settles anything.
CREATE OR REPLACE FUNCTION public.set_priorities_read(
  p_workspace_id uuid,
  p_event_keys text[]
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET jit = off
AS $function$
declare
  actor uuid := auth.uid();
  stamped timestamptz := clock_timestamp();
  marked integer;
begin
  if actor is null or app_private.current_staff_role() is distinct from 'workspace_owner'::public.staff_role
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_event_keys), 0) not between 1 and 100 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  with waiting as materialized (
    select r.kind, r.ref, r.event_key
    from app_private.wo_priorities_rows(p_workspace_id, actor, null, true) r
    where r.event_key = any (p_event_keys)
  ), notices as (
    update app_private.staff_inbox_notices n set read_at = coalesce(n.read_at, stamped)
    from waiting w
    where n.workspace_id = p_workspace_id and n.recipient_user_id = actor
      and ((w.kind = 'swap' and n.notice_kind = 'food_replacement_open' and n.source_key = w.ref)
        or (w.kind in ('ending', 'ended') and n.id = w.ref))
    returning w.event_key
  ), states as (
    insert into app_private.priority_read_states (recipient_user_id, workspace_id, event_key, read_at, updated_at)
    select actor, p_workspace_id, w.event_key, stamped, stamped
    from waiting w
    where w.event_key not in (select event_key from notices)
    on conflict (recipient_user_id, workspace_id, event_key) do update
      set read_at = coalesce(app_private.priority_read_states.read_at, excluded.read_at), updated_at = excluded.updated_at
    returning 1
  )
  select (select count(distinct event_key) from notices) + (select count(*) from states) into marked;
  return jsonb_build_object('status', 'ok', 'marked', marked);
exception when others then
  if sqlstate = '42501' then raise exception 'not_permitted' using errcode = '42501'; end if;
  raise exception 'priority_state_unavailable' using errcode = 'P0001';
end $function$;

REVOKE ALL ON FUNCTION app_private.wo_priorities_rows(uuid, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION app_private.wo_priorities_person(uuid, text, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.read_priorities_board(uuid, text, boolean, text) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.read_priorities_people(uuid, text, text, integer, text, boolean) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.set_priorities_read(uuid, text[]) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.read_priorities_board(uuid, text, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.read_priorities_people(uuid, text, text, integer, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_priorities_read(uuid, text[]) TO authenticated;
NOTIFY pgrst, 'reload schema';
