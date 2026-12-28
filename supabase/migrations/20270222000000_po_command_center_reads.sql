-- Platform Owner command center reads.
--
-- 1. FU-1: one definition of "waiting for an exchange rate". Payments, financial transactions and missing
--    rates are three different counts of the same lines, so each screen can show the one it means:
--      payments      collections with no ready rate                 (Priorities, the bell, the Dashboard queue)
--      transactions  every line left out of the EGP totals: collections, corrections and refunds (Reports)
--      missing_rates distinct currency and transaction day          (how many rates would settle all of it)
--    No stored amount, snapshot or total changes. po_reporting_aggregate keeps its own output; an
--    integration test holds its pending_fx_count equal to `transactions` here.
-- 2. One definition of an open installment with a due date, read by Priorities and by the due calendar.
-- 3. Whole-platform reads that needed one call per workspace, or more rows than a page holds.

-- One row per financial transaction that has no ready rate. The month follows po_reporting_aggregate:
-- payment events by the Cairo month they were recorded in, refunds by the date they take effect.
create or replace function app_private.po_fx_waiting_lines(p_workspace_id uuid, p_month_start date)
returns table(workspace_id uuid, kind text, line_id uuid, currency text, rate_day date, waiting_since timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.workspace_id, e.kind::text, e.id, e.currency::text,
    (e.recorded_at at time zone 'Africa/Cairo')::date, e.recorded_at
  from public.payment_events e
  left join app_private.package_reporting_fx_snapshots fx
    on fx.workspace_id = e.workspace_id and fx.payment_event_id = e.id
  where e.currency <> 'EGP' and fx.status is distinct from 'ready'
    and e.kind in ('collection', 'correction_reversal')
    and (p_workspace_id is null or e.workspace_id = p_workspace_id)
    and (p_month_start is null or (e.recorded_at >= p_month_start::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < (p_month_start + interval '1 month')::timestamp at time zone 'Africa/Cairo'))
  union all
  -- A refund uses the rate of the payment it gives back. A refund of an upgrade has no such payment, so the
  -- day of its rate is unknown and stays null.
  select a.workspace_id, 'refund', a.id, a.currency::text,
    (e.recorded_at at time zone 'Africa/Cairo')::date, a.recorded_at
  from public.refund_allocation_events a
  left join public.payment_events e
    on e.workspace_id = a.workspace_id and e.id = a.source_collection_event_id
  left join app_private.package_reporting_fx_snapshots fx
    on fx.workspace_id = e.workspace_id and fx.payment_event_id = e.id
  where a.currency <> 'EGP' and fx.status is distinct from 'ready'
    and (p_workspace_id is null or a.workspace_id = p_workspace_id)
    and (p_month_start is null or (a.effective_on >= p_month_start
      and a.effective_on < (p_month_start + interval '1 month')))
$$;
alter function app_private.po_fx_waiting_lines(uuid, date) owner to postgres;
revoke all on function app_private.po_fx_waiting_lines(uuid, date)
  from public, anon, authenticated, service_role;

create or replace function public.po_platform_fx_waiting(
  p_workspace_id uuid default null, p_month_start date default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month_start is not null and (not isfinite(p_month_start) or extract(day from p_month_start) <> 1) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_workspace_id is not null
    and not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return jsonb_build_object('status', 'not_found');
  end if;

  with lines as materialized (
    select * from app_private.po_fx_waiting_lines(p_workspace_id, p_month_start)
  ), rates as (
    select l.currency, l.rate_day,
      count(*) filter (where l.kind = 'collection')::integer as payments,
      count(*)::integer as transactions
    from lines l where l.rate_day is not null group by l.currency, l.rate_day
  ), per_ws as (
    select l.workspace_id,
      count(*) filter (where l.kind = 'collection')::integer as payments,
      count(*)::integer as transactions,
      min(l.waiting_since) as since
    from lines l group by l.workspace_id
  )
  select jsonb_build_object(
    'status', 'ok',
    'payments', count(*) filter (where l.kind = 'collection')::integer,
    'corrections', count(*) filter (where l.kind = 'correction_reversal')::integer,
    'refunds', count(*) filter (where l.kind = 'refund')::integer,
    'transactions', count(*)::integer,
    -- Null when some line has no known rate day: a smaller number would claim too much.
    'missing_rates', case when count(*) filter (where l.rate_day is null) = 0
      then (select count(*)::integer from rates) end,
    'since', min(l.waiting_since),
    'rates', coalesce((select jsonb_agg(jsonb_build_object('currency', r.currency, 'day', r.rate_day,
      'payments', r.payments, 'transactions', r.transactions) order by r.rate_day, r.currency)
      from (select * from rates order by rate_day, currency limit 100) r), '[]'::jsonb),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('workspace_id', p.workspace_id,
      'payments', p.payments, 'transactions', p.transactions, 'since', p.since)
      order by p.since, p.workspace_id) from per_ws p), '[]'::jsonb)
  ) into result from lines l;
  return result;
end $$;
alter function public.po_platform_fx_waiting(uuid, date) owner to postgres;
revoke all on function public.po_platform_fx_waiting(uuid, date)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_fx_waiting(uuid, date) to authenticated;

-- Every installment that is still owed by a client who is not being deleted and that has a due date. The same
-- rules as po_platform_payment_queue; an integration test holds the two equal.
create or replace function app_private.po_open_installments(p_workspace_id uuid)
returns table(workspace_id uuid, obligation_id uuid, client_id uuid, amount_minor bigint, currency text, due_on date)
language sql stable security definer set search_path = '' as $$
  select d.workspace_id, d.obligation_id, d.client_id, d.amount_minor, d.currency, d.due_on
  from (
    select i.workspace_id, i.id as obligation_id, s.client_id, i.amount_minor::bigint as amount_minor,
      i.currency::text as currency,
      case
        when i.renewal_id is not null or s.kind = 'renewal' then i.due_on
        when i.seq = 1 or a.activated_at is null then null
        else (a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset
      end as due_on
    from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    join public.clients c on c.workspace_id = i.workspace_id and c.id = s.client_id
      and c.deletion_state = 'active'
    left join public.subscription_activations a
      on a.workspace_id = s.workspace_id and a.subscription_id = s.id
    left join lateral (
      select e.kind from public.payment_events e
      where e.workspace_id = i.workspace_id and e.obligation_id = i.id
      order by e.revision desc limit 1
    ) t on true
    where (p_workspace_id is null or i.workspace_id = p_workspace_id)
      and coalesce(t.kind = 'collection', false) = false
      and not exists (
        select 1 from public.subscription_obligation_cancellations x
        where x.workspace_id = i.workspace_id and x.obligation_id = i.id)
  ) d where d.due_on is not null
$$;
alter function app_private.po_open_installments(uuid) owner to postgres;
revoke all on function app_private.po_open_installments(uuid)
  from public, anon, authenticated, service_role;

-- Exact counts and amounts for every day of the window and for everything late, whatever the number of rows.
-- The rows themselves come from po_platform_payment_queue, one page at a time. Currencies are never added up.
create or replace function public.po_platform_due_calendar(
  p_workspace_id uuid default null, p_horizon_days integer default 14
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_horizon_days is null or p_horizon_days not between 1 and 365 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_workspace_id is not null
    and not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return jsonb_build_object('status', 'not_found');
  end if;

  with open as materialized (
    select o.*, o.due_on < today as late from app_private.po_open_installments(p_workspace_id) o
    where o.due_on <= today + p_horizon_days
  ), by_day as (
    select o.due_on, o.currency, count(*)::integer as n, sum(o.amount_minor)::text as amount
    from open o where not o.late group by o.due_on, o.currency
  ), by_side as (
    select o.late, o.currency, count(*)::integer as n, sum(o.amount_minor)::text as amount
    from open o group by o.late, o.currency
  ), ws_side as (
    select o.workspace_id, o.late, o.currency, count(*)::integer as n, sum(o.amount_minor)::text as amount,
      min(o.due_on) as first_due
    from open o group by o.workspace_id, o.late, o.currency
  ), ws as (
    select s.workspace_id, w.name,
      coalesce(sum(s.n) filter (where s.late), 0)::integer as overdue,
      coalesce(sum(s.n) filter (where not s.late), 0)::integer as upcoming,
      min(s.first_due) filter (where s.late) as oldest,
      coalesce(jsonb_agg(jsonb_build_object('currency', s.currency, 'count', s.n, 'amount_minor', s.amount)
        order by s.currency) filter (where s.late), '[]'::jsonb) as overdue_totals,
      coalesce(jsonb_agg(jsonb_build_object('currency', s.currency, 'count', s.n, 'amount_minor', s.amount)
        order by s.currency) filter (where not s.late), '[]'::jsonb) as upcoming_totals
    from ws_side s join public.workspaces w on w.id = s.workspace_id
    group by s.workspace_id, w.name
  )
  select jsonb_build_object(
    'status', 'ok', 'as_of', today, 'horizon_days', p_horizon_days,
    'days', coalesce((select jsonb_agg(jsonb_build_object('due_on', d.due_on, 'currency', d.currency,
      'count', d.n, 'amount_minor', d.amount) order by d.due_on, d.currency) from by_day d), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(jsonb_build_object('currency', s.currency, 'count', s.n,
      'amount_minor', s.amount) order by s.currency) from by_side s where not s.late), '[]'::jsonb),
    'overdue', coalesce((select jsonb_agg(jsonb_build_object('currency', s.currency, 'count', s.n,
      'amount_minor', s.amount) order by s.currency) from by_side s where s.late), '[]'::jsonb),
    'oldest_due_on', (select min(o.due_on) from open o where o.late),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('workspace_id', w.workspace_id,
      'workspace_name', w.name, 'overdue_count', w.overdue, 'oldest_due_on', w.oldest,
      'overdue', w.overdue_totals, 'upcoming_count', w.upcoming, 'upcoming', w.upcoming_totals)
      order by w.oldest nulls last, w.workspace_id) from ws w), '[]'::jsonb)
  ) into result;
  return result;
end $$;
alter function public.po_platform_due_calendar(uuid, integer) owner to postgres;
revoke all on function public.po_platform_due_calendar(uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_due_calendar(uuid, integer) to authenticated;

-- Seats of every open workspace that has at least one limit, with the same counts as po_workspace_capacity.
-- A workspace that is not in the answer has no limit set.
create or replace function public.po_platform_capacity()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select jsonb_build_object('status', 'ok', 'workspaces', coalesce(jsonb_agg(
    jsonb_build_object('workspace_id', w.id, 'seats', cap.value -> 'seats') order by w.id), '[]'::jsonb))
  into result
  from public.workspaces w
  join public.workspace_limits l on l.workspace_id = w.id
    and num_nonnulls(l.max_clients, l.max_trainers, l.max_sales) > 0
  cross join lateral (select public.po_workspace_capacity(w.id) as value) cap
  where w.archived_at is null;
  return result;
end $$;
alter function public.po_platform_capacity() owner to postgres;
revoke all on function public.po_platform_capacity() from public, anon, authenticated, service_role;
grant execute on function public.po_platform_capacity() to authenticated;

-- One month beside the month before it, for the platform and for each workspace, in one pass. While the month is
-- still running, `same_point` is what the month before had really reached at the same day and time, so a
-- comparison never has to assume that money or clients arrive evenly. It is null for a closed month.
-- EGP conversion, rounding, months and signs follow po_reporting_aggregate; an integration test holds them equal.
create or replace function public.po_platform_month_compare(p_month_start date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  now_local timestamp := statement_timestamp() at time zone 'Africa/Cairo';
  prev_start date;
  month_end date;
  running boolean;
  point timestamptz;
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month_start is null or not isfinite(p_month_start) or extract(day from p_month_start) <> 1 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  prev_start := (p_month_start - interval '1 month')::date;
  month_end := (p_month_start + interval '1 month')::date;
  running := now_local >= p_month_start and now_local < month_end;
  -- The 31st of a month reads against the whole of a shorter month before it.
  point := case when running then
    least(prev_start + (now_local - p_month_start::timestamp), p_month_start::timestamp) at time zone 'Africa/Cairo' end;

  with money as (
    select e.workspace_id, e.currency::text as currency, e.recorded_at as at,
      case when e.currency = 'EGP' then e.amount_minor::numeric
        when fx.status = 'ready' then fx.exact_egp_minor end as egp
    from public.payment_events e
    left join app_private.package_reporting_fx_snapshots fx
      on fx.workspace_id = e.workspace_id and fx.payment_event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= prev_start::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < month_end::timestamp at time zone 'Africa/Cairo'
    union all
    select a.workspace_id, a.currency::text, a.effective_on::timestamp at time zone 'Africa/Cairo',
      case when a.currency = 'EGP' then a.amount_minor::numeric
        when fx.status = 'ready' then a.amount_minor::numeric * fx.rate end
    from public.refund_allocation_events a
    left join app_private.package_reporting_fx_snapshots fx
      on fx.workspace_id = a.workspace_id and fx.payment_event_id = a.source_collection_event_id
    where a.effective_on >= prev_start and a.effective_on < month_end
  ), spans(span, lo, hi) as (
    values ('now', p_month_start::timestamp at time zone 'Africa/Cairo', month_end::timestamp at time zone 'Africa/Cairo'),
      ('previous', prev_start::timestamp at time zone 'Africa/Cairo', p_month_start::timestamp at time zone 'Africa/Cairo'),
      ('same_point', prev_start::timestamp at time zone 'Africa/Cairo', point)
  ), money_currency as (
    -- Null workspace is the whole platform. Rounding is per currency, as in the report.
    select s.span, m.workspace_id, m.currency, sum(m.egp) as exact,
      count(*) filter (where m.currency <> 'EGP' and m.egp is null)::integer as waiting
    from spans s join money m on m.at >= s.lo and m.at < s.hi
    group by grouping sets ((s.span, m.workspace_id, m.currency), (s.span, m.currency))
  ), money_total as (
    select c.span, c.workspace_id,
      coalesce(sum(case when c.exact < 0 then ceil(c.exact - 0.5) else floor(c.exact + 0.5) end), 0)::bigint::text as egp,
      sum(c.waiting)::integer as waiting
    from money_currency c group by c.span, c.workspace_id
  ), joined as (
    select s.span, c.workspace_id, count(*)::integer as n
    from spans s join public.clients c on c.created_at >= s.lo and c.created_at < s.hi
    group by grouping sets ((s.span, c.workspace_id), (s.span))
  ), scopes as (
    select null::uuid as id union all select w.id from public.workspaces w where w.archived_at is null
  ), rows as (
    select sc.id,
      jsonb_object_agg(s.span, case when s.hi is null then null else jsonb_build_object(
        'clients', coalesce(j.n, 0), 'egp_minor', coalesce(m.egp, '0'), 'fx_waiting', coalesce(m.waiting, 0)) end) as value
    from scopes sc cross join spans s
    left join joined j on j.span = s.span and j.workspace_id is not distinct from sc.id
    left join money_total m on m.span = s.span and m.workspace_id is not distinct from sc.id
    group by sc.id
  )
  select jsonb_build_object('status', 'ok', 'month', to_char(p_month_start, 'YYYY-MM'),
    'previous_month', to_char(prev_start, 'YYYY-MM'), 'running', running,
    'platform', (select r.value from rows r where r.id is null),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('workspace_id', r.id) || r.value order by r.id)
      from rows r where r.id is not null), '[]'::jsonb)
  ) into result;
  return result;
end $$;
alter function public.po_platform_month_compare(date) owner to postgres;
revoke all on function public.po_platform_month_compare(date)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_month_compare(date) to authenticated;

-- Unchanged except the row limit: the Dashboard lists every workspace, not the first hundred.
create or replace function public.po_platform_client_counts(p_month_start date DEFAULT NULL::date, p_workspace_limit integer DEFAULT 10, p_workspace_id uuid DEFAULT NULL::uuid, p_expiring_hours integer DEFAULT 336)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  sampled timestamptz := statement_timestamp();
  result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if (p_month_start is not null and (not isfinite(p_month_start) or extract(day from p_month_start) <> 1))
    or p_workspace_limit is null or p_workspace_limit not between 1 and 1000
    or p_expiring_hours is null or p_expiring_hours not between 1 and 8760 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if p_workspace_id is not null and not exists (
    select 1 from public.workspaces w where w.id = p_workspace_id
  ) then
    return jsonb_build_object('status', 'not_found');
  end if;

  with client_base as (
    select c.id, c.workspace_id, c.approval_state, c.created_at
    from public.clients c
    where c.deletion_state = 'active'
      and (p_workspace_id is null or c.workspace_id = p_workspace_id)
  ), summaries as (
    select c.workspace_id, c.id,
      app_private.f22_subscription_core(c.workspace_id, c.id) as summary
    from client_base c
    where c.approval_state <> 'pending-approval'
      and exists (select 1 from public.subscriptions s
        where s.workspace_id = c.workspace_id and s.client_id = c.id)
  ), cls as (
    select c.workspace_id,
      case
        when c.approval_state = 'pending-approval' then 'pending_approval'
        when s.summary->>'status' = 'awaiting_activation' then 'awaiting_activation'
        when s.summary->>'status' = 'expired' then 'expired'
        when s.summary->>'status' = 'frozen' then 'frozen'
        when s.summary->>'status' = 'active'
          and nullif(s.summary->>'effective_end_exclusive', '') is not null
          and app_private.f23_cairo_date_start((s.summary->>'effective_end_exclusive')::date)
            <= sampled + make_interval(hours => p_expiring_hours) then 'expiring'
        when s.summary->>'status' in ('active', 'future') then 'active'
        else 'other'
      end as lifecycle,
      (p_month_start is not null and
        c.created_at >= p_month_start::timestamp at time zone 'Africa/Cairo' and
        c.created_at < (p_month_start + interval '1 month')::timestamp at time zone 'Africa/Cairo') as is_new
    from client_base c
    left join summaries s on s.workspace_id = c.workspace_id and s.id = c.id
  ), per_ws as (
    select c.workspace_id,
      count(*)::integer as clients,
      count(*) filter (where lifecycle = 'active')::integer as active,
      count(*) filter (where lifecycle = 'frozen')::integer as frozen,
      count(*) filter (where lifecycle = 'expiring')::integer as expiring,
      count(*) filter (where lifecycle = 'expired')::integer as expired,
      count(*) filter (where lifecycle = 'awaiting_activation')::integer as awaiting_activation,
      count(*) filter (where lifecycle = 'pending_approval')::integer as pending_approvals,
      count(*) filter (where is_new)::integer as new_clients
    from cls c group by c.workspace_id
  ), top as (
    select p.*, w.name as workspace_name
    from per_ws p join public.workspaces w on w.id = p.workspace_id
    where w.archived_at is null
    order by p.active desc, p.clients desc, p.workspace_id limit p_workspace_limit
  )
  select jsonb_build_object(
    'status', 'ok', 'month_start', p_month_start, 'expiring_hours', p_expiring_hours,
    'totals', jsonb_build_object(
      'clients', coalesce(sum(p.clients), 0)::integer,
      'active', coalesce(sum(p.active), 0)::integer,
      'frozen', coalesce(sum(p.frozen), 0)::integer,
      'expiring', coalesce(sum(p.expiring), 0)::integer,
      'expired', coalesce(sum(p.expired), 0)::integer,
      'awaiting_activation', coalesce(sum(p.awaiting_activation), 0)::integer,
      'pending_approvals', coalesce(sum(p.pending_approvals), 0)::integer,
      'new_clients', coalesce(sum(p.new_clients), 0)::integer),
    'workspace_total', (select count(*)::integer from public.workspaces w
      where w.archived_at is null and (p_workspace_id is null or w.id = p_workspace_id)),
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object(
      'workspace_id', t.workspace_id, 'workspace_name', t.workspace_name,
      'clients', t.clients, 'active', t.active, 'frozen', t.frozen, 'expiring', t.expiring,
      'expired', t.expired, 'awaiting_activation', t.awaiting_activation,
      'pending_approvals', t.pending_approvals, 'new_clients', t.new_clients)
      order by t.active desc, t.clients desc, t.workspace_id) from top t), '[]'::jsonb)
  ) into result from (select 1) one left join per_ws p on true;
  return result;
end $$;
alter function public.po_platform_client_counts(date, integer, uuid, integer) owner to postgres;
revoke all on function public.po_platform_client_counts(date, integer, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.po_platform_client_counts(date, integer, uuid, integer) to authenticated;

notify pgrst, 'reload schema';
