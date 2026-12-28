-- The platform owner's three money pages: what the workspaces brought, every payment, and the salaries.
--
-- No money rule changes here. A payment counts on the Cairo day it was recorded and a refund on the day it takes effect, amounts
-- in another currency have no EGP value until their own rate is ready, and the owner's part is the one fixed with each payment.
-- That is po_reporting_aggregate; an integration test holds the two equal, to the piaster, for every workspace and month.
-- Salaries and points come from the functions that already own them. The writes at the end only put several of those calls into
-- one transaction, so that a group is saved completely or not at all.

/* ------------------------------------------------------------------ one reading of money */

-- One row for each thing that moved money: `in` a payment, `undo` one that was taken back, `back` a refund.
-- A payment that was taken back in the same month, at the same rate, never changed that month's total. It is left out with its undoing.
create function app_private.po_money_lines(p_from date, p_to date)
returns table (id uuid, kind text, workspace_id uuid, subscription_id uuid, obligation_id uuid, revision integer, source_id uuid,
  day date, paid_on date, amount_minor bigint, commission_minor bigint, currency text, rate numeric, egp numeric, share_egp numeric)
language sql stable security definer set search_path = '' as $$
  with events as materialized (
    select e.id, e.kind, e.workspace_id, e.subscription_id, e.obligation_id, e.revision, e.reverses_event_id,
      (e.recorded_at at time zone 'Africa/Cairo')::date as day, e.collected_on, e.amount_minor, e.commission_minor,
      e.currency::text as currency, fx.status,
      case when e.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate,
      case when e.currency = 'EGP' then e.amount_minor::numeric when fx.status = 'ready' then fx.exact_egp_minor end as egp
    from public.payment_events e
    join public.subscriptions s on s.workspace_id = e.workspace_id and s.id = e.subscription_id
    left join app_private.package_reporting_fx_snapshots fx on fx.workspace_id = e.workspace_id and fx.payment_event_id = e.id
    where e.kind in ('collection', 'correction_reversal')
      and e.recorded_at >= p_from::timestamp at time zone 'Africa/Cairo'
      and e.recorded_at < p_to::timestamp at time zone 'Africa/Cairo'
  ), nothing as (
    select c.id as a, r.id as b from events r
    join events c on c.workspace_id = r.workspace_id and c.id = r.reverses_event_id
    where date_trunc('month', c.day::timestamp) = date_trunc('month', r.day::timestamp)
      and (c.currency = 'EGP' or (c.status is not distinct from r.status and c.rate is not distinct from r.rate))
  )
  select e.id, case e.kind when 'collection' then 'in' else 'undo' end, e.workspace_id, e.subscription_id, e.obligation_id,
    e.revision, e.reverses_event_id, e.day, e.collected_on, e.amount_minor, e.commission_minor, e.currency, e.rate, e.egp,
    e.commission_minor * e.rate
  from events e
  where not exists (select 1 from nothing n where n.a = e.id or n.b = e.id)
  union all
  -- A refund uses the rate of the payment it gives back, as the report does.
  select a.id, 'back', a.workspace_id, a.subscription_id, a.obligation_id, null, a.source_collection_event_id,
    a.effective_on, null, a.amount_minor, a.commission_minor, a.currency::text, r.rate, a.amount_minor * r.rate, a.commission_minor * r.rate
  from public.refund_allocation_events a
  join public.subscriptions s on s.workspace_id = a.workspace_id and s.id = a.subscription_id
  left join app_private.package_reporting_fx_snapshots fx
    on fx.workspace_id = a.workspace_id and fx.payment_event_id = a.source_collection_event_id
  cross join lateral (select case when a.currency = 'EGP' then 1 when fx.status = 'ready' then fx.rate end as rate) r
  where a.effective_on >= p_from and a.effective_on < p_to
$$;
alter function app_private.po_money_lines(date, date) owner to postgres;
revoke all on function app_private.po_money_lines(date, date) from public, anon, authenticated, service_role;
comment on function app_private.po_money_lines(date, date) is
  'Every payment, undone payment and refund from one day up to another, in the month and at the rate po_reporting_aggregate gives it.';

-- The instalments of some subscriptions, numbered inside the purchase they belong to: a renewal starts again at one.
-- `payable` is what installment_collect asks before it records one.
create function app_private.po_plan_steps(p_subscriptions uuid[])
returns table (id uuid, workspace_id uuid, client_id uuid, subscription_id uuid, plan uuid, seq integer, place integer, many integer,
  why text, pack text, amount_minor bigint, commission_minor bigint, currency text, due_on date, paid_on date, revision integer,
  tail_id uuid, paid boolean, payable boolean)
language sql stable security definer set search_path = '' as $$
  select i.id, i.workspace_id, s.client_id, i.subscription_id, coalesce(i.renewal_id, i.subscription_id), i.seq, n.place, n.many,
    case when n.place > 1 then 'next' when i.renewal_id is not null or s.kind = 'renewal' then 'renewal' else 'new' end,
    v.name_en, i.amount_minor::bigint,
    app_private.f12_commission_minor(i.amount_minor, case when i.renewal_id is null then s.commission_rate_bp else i.renewal_commission_rate_bp end),
    i.currency::text,
    case when i.renewal_id is not null or s.kind = 'renewal' then i.due_on when i.seq = 1 or a.activated_at is null then null
      else (a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset end,
    case when t.kind = 'collection' then t.collected_on end, coalesce(t.revision, 0), t.id, coalesce(t.kind = 'collection', false),
    coalesce(t.kind, '') <> 'collection' and c.approval_state = 'approved' and c.deletion_state = 'active'
      and not exists (select 1 from public.refund_operations o where o.workspace_id = i.workspace_id and o.subscription_id = i.subscription_id)
      and (i.seq = 1 or (a.activated_at is not null and not exists (
        select 1 from public.subscription_installments b
        left join lateral (select e.kind from public.payment_events e
          where e.workspace_id = b.workspace_id and e.obligation_id = b.id order by e.revision desc limit 1) z on true
        where b.workspace_id = i.workspace_id and b.subscription_id = i.subscription_id and b.seq < i.seq
          and b.renewal_id is not distinct from i.renewal_id and z.kind is distinct from 'collection')))
  from (
    select x.*, row_number() over w as place, count(*) over (partition by x.subscription_id, x.renewal_id) as many
    from public.subscription_installments x
    where x.subscription_id = any(p_subscriptions)
      and not exists (select 1 from public.subscription_obligation_cancellations q
        where q.workspace_id = x.workspace_id and q.obligation_id = x.id)
    window w as (partition by x.subscription_id, x.renewal_id order by x.seq)
  ) n
  join public.subscription_installments i on i.id = n.id
  join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
  join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id
  left join public.subscription_renewals r on r.workspace_id = i.workspace_id and r.id = i.renewal_id
  left join public.package_versions v on v.workspace_id = i.workspace_id and v.id = coalesce(r.package_version_id, s.package_version_id)
  left join public.subscription_activations a on a.workspace_id = i.workspace_id and a.subscription_id = i.subscription_id
  left join lateral (select e.id, e.kind, e.revision, e.collected_on from public.payment_events e
    where e.workspace_id = i.workspace_id and e.obligation_id = i.id order by e.revision desc limit 1) t on true
$$;
alter function app_private.po_plan_steps(uuid[]) owner to postgres;
revoke all on function app_private.po_plan_steps(uuid[]) from public, anon, authenticated, service_role;

-- What both reads below say about the people and purchases behind their rows.
create function app_private.po_money_names(p_subscriptions uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'clients', coalesce((select jsonb_object_agg(c.id, jsonb_build_object('name', coalesce(nullif(btrim(c.name), ''), c.client_code), 'ws', c.workspace_id,
        'since', (c.created_at at time zone 'Africa/Cairo')::date))
      from public.clients c where c.id in (select s.client_id from public.subscriptions s where s.id = any(p_subscriptions))), '{}'::jsonb),
    -- One purchase in several parts, step by step. A purchase paid at once needs none.
    'plans', coalesce((select jsonb_object_agg(p.plan, p.steps) from (
      select x.plan, jsonb_agg(jsonb_build_object('seq', x.place, 'minor', x.amount_minor, 'due', x.due_on, 'paid', x.paid_on) order by x.place) as steps
      from app_private.po_plan_steps(p_subscriptions) x where x.many > 1 group by x.plan) p), '{}'::jsonb))
$$;
alter function app_private.po_money_names(uuid[]) owner to postgres;
revoke all on function app_private.po_money_names(uuid[]) from public, anon, authenticated, service_role;

/* ------------------------------------------------------------------------------ the reads */

-- One month, line by line.
create function public.po_finance_month(p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare subs uuid[]; list jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then return jsonb_build_object('status', 'invalid_input'); end if;

  with lines as materialized (
    select l.* from app_private.po_money_lines(p_month, (p_month + interval '1 month')::date) l
  ), steps as materialized (
    select x.* from app_private.po_plan_steps((select array_agg(distinct l.subscription_id) from lines l)) x
  )
  select (select array_agg(distinct l.subscription_id) from lines l),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'k', l.kind, 'ws', l.workspace_id, 'client', s.client_id, 'sub', l.subscription_id, 'ob', l.obligation_id,
      'on', l.day, 'paid', l.paid_on, 'minor', l.amount_minor, 'share', l.commission_minor, 'cur', l.currency,
      'rate', l.rate::text, 'egp', l.egp::text, 'mine', l.share_egp::text,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many, 'why', x.why,
      'pack', coalesce(x.pack, (select v.name_en from public.package_versions v where v.workspace_id = s.workspace_id and v.id = s.package_version_id)),
      'rev', l.revision, 'due', case when l.kind = 'in' then x.due_on end, 'last', case when l.kind = 'in' and x.tail_id = l.id then true end,
      -- Only the last word about an instalment can be taken back, and not after a refund.
      'can', case when l.kind = 'in' and x.tail_id = l.id and not exists (select 1 from public.refund_operations o
        where o.workspace_id = l.workspace_id and o.subscription_id = l.subscription_id) then true end
    )) order by l.day, l.id), '[]'::jsonb)
    into subs, list
  from lines l
  join public.subscriptions s on s.workspace_id = l.workspace_id and s.id = l.subscription_id
  left join steps x on x.id = l.obligation_id;
  return jsonb_build_object('status', 'ok', 'month', to_char(p_month, 'YYYY-MM'), 'lines', list)
    || app_private.po_money_names(coalesce(subs, '{}'));
end $$;

-- What is still owed, with a day or without one, and the workspaces it is owed in.
create function public.po_finance_open()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare today date := (statement_timestamp() at time zone 'Africa/Cairo')::date; subs uuid[]; list jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  with owing as materialized (
    select distinct i.subscription_id from public.subscription_installments i
    join public.subscriptions s on s.workspace_id = i.workspace_id and s.id = i.subscription_id
    join public.clients c on c.workspace_id = s.workspace_id and c.id = s.client_id and c.deletion_state = 'active' and c.approval_state = 'approved'
    left join lateral (select e.kind from public.payment_events e
      where e.workspace_id = i.workspace_id and e.obligation_id = i.id order by e.revision desc limit 1) t on true
    where t.kind is distinct from 'collection'
  ), steps as materialized (
    select x.* from app_private.po_plan_steps((select array_agg(o.subscription_id) from owing o)) x where not x.paid
  )
  select (select array_agg(distinct x.subscription_id) from steps x),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', x.id, 'ws', x.workspace_id, 'client', x.client_id, 'sub', x.subscription_id,
      'plan', x.plan, 'raw', x.seq, 'seq', x.place, 'of', x.many, 'why', x.why, 'pack', x.pack, 'minor', x.amount_minor,
      'share', x.commission_minor, 'cur', x.currency, 'on', x.due_on, 'rev', x.revision, 'tail', x.tail_id,
      'can', case when x.payable then true end,
      'back', case when exists (select 1 from public.refund_operations o where o.workspace_id = x.workspace_id and o.subscription_id = x.subscription_id) then true end)) order by x.due_on nulls last, x.id), '[]'::jsonb)
    into subs, list from steps x;
  return jsonb_build_object('status', 'ok', 'today', today, 'dues', list,
    'workspaces', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'rate', app_private.workspace_rate(w.id),
        'open', w.archived_at is null and w.suspended_at is null) order by w.name, w.id) from public.workspaces w), '[]'::jsonb))
    || app_private.po_money_names(coalesce(subs, '{}'));
end $$;

-- Twelve months up to and with this one: money by workspace, and every salary that was set or paid.
create function public.po_finance_year(p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare from_month date;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then return jsonb_build_object('status', 'invalid_input'); end if;
  from_month := (p_month - interval '11 months')::date;
  return jsonb_build_object('status', 'ok',
    'months', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(m.month, 'YYYY-MM'), 'ws', m.workspace_id, 'cur', m.currency,
          'egp', m.egp::text, 'mine', m.mine::text, 'n', m.n) order by m.month, m.workspace_id, m.currency)
      from (select date_trunc('month', l.day::timestamp)::date as month, l.workspace_id, l.currency,
          coalesce(sum(l.egp), 0) as egp, coalesce(sum(l.share_egp), 0) as mine,
          count(*) filter (where l.kind = 'in' and l.egp is not null)::integer as n
        from app_private.po_money_lines(from_month, (p_month + interval '1 month')::date) l group by 1, 2, 3) m), '[]'::jsonb),
    'salaries', coalesce((select jsonb_agg(jsonb_build_object('person', q.employee_id, 'month', to_char(q.month, 'YYYY-MM'),
          'minor', q.minor, 'cur', q.currency, 'paid', q.paid) order by q.month, q.employee_id)
      from (
        select a.employee_id, a.effective_month as month, a.amount_minor as minor, a.currency::text as currency,
          (a.approved_at at time zone 'Africa/Cairo')::date as paid
        from public.p7_payroll_approvals a where a.effective_month between from_month and p_month
        union all
        -- Set but not paid: the amount the salary page itself gives.
        select r.employee_id, g.month, (r.state ->> 'total_minor')::numeric, r.state #>> '{salary,currency}', null
        from (select s.effective_month as month, array_agg(distinct s.employee_id) as people from public.p7_salary_revisions s
          where s.effective_month between from_month and p_month and not exists (select 1 from public.p7_payroll_approvals a
            where a.employee_id = s.employee_id and a.effective_month = s.effective_month)
          group by s.effective_month) g
        cross join lateral app_private.p7_payroll_rows(g.people, g.month) r
      ) q), '[]'::jsonb),
    -- Nothing happened before this month, so there is nowhere further back to go.
    'first', (select to_char(least(p_month, min(x.month)), 'YYYY-MM') from (
      select (min(e.recorded_at) at time zone 'Africa/Cairo')::date as month from public.payment_events e
      union all select min(a.effective_on) from public.refund_allocation_events a
      union all select min(s.effective_month) from public.p7_salary_revisions s) x));
end $$;

-- What a salary month needs to know about the people themselves, and what last month's points were given for.
create function public.po_finance_people(p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare points_month date;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then return jsonb_build_object('status', 'invalid_input'); end if;
  points_month := (p_month - interval '1 month')::date;
  return jsonb_build_object('status', 'ok',
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', s.user_id, 'name', s.display_name, 'role', s.role, 'look', s.look,
          'gone', app_private.staff_is_leaving(s.user_id),
          'joined', to_char(coalesce(m.since, s.created_at) at time zone 'Africa/Cairo', 'YYYY-MM'),
          'ws', coalesce(m.now, '[]'::jsonb)) order by s.created_at desc, s.user_id)
      from public.staff_profiles s
      -- The workspace they joined first comes first.
      left join lateral (select min(x.since) as since, jsonb_agg(x.workspace_id order by x.since, x.workspace_id) filter (where x.here) as now
        from (select w.workspace_id, min(w.granted_at) as since, bool_or(w.revoked_at is null) as here
          from public.workspace_memberships w where w.user_id = s.user_id group by w.workspace_id) x) m on true
      where s.role in ('trainer', 'sales')
        -- Whoever left stays in the months they were paid for.
        and (not app_private.staff_is_leaving(s.user_id) or exists (select 1 from public.p7_salary_revisions r where r.employee_id = s.user_id))), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(jsonb_build_object('person', p.staff_user_id, 'kind', p.kind,
          'from', to_char(p.original_month, 'YYYY-MM'), 'c', p.c, 'n', p.n) order by p.staff_user_id, p.c desc)
      from (select l.staff_user_id, l.kind, l.original_month, (sum(l.points) * 100)::bigint as c, count(*)::integer as n
        from app_private.p7_point_lines l where l.effective_month = points_month group by 1, 2, 3) p), '[]'::jsonb),
    -- Reviews of late check-ins that nobody has settled. Closing the month does not wait for them.
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('ws', d.workspace_id, 'n', d.n)) from (
        select x.workspace_id, count(*)::integer as n from app_private.workforce_checkin_disputes x
        where not exists (select 1 from app_private.workforce_checkin_dispute_resolutions r where r.workspace_id = x.workspace_id and r.dispute_id = x.id)
          and exists (select 1 from public.p7_adjustment_entries a where a.workspace_id = x.workspace_id and a.source_key = x.assignment_id
            and a.reason_code = 'checkin_delay' and a.reversal_of_entry_id is null and a.effective_month = points_month)
        group by x.workspace_id) d), '[]'::jsonb),
    'values', coalesce((select jsonb_agg(jsonb_build_object('person', v.employee_id, 'from', to_char(v.effective_month, 'YYYY-MM'),
          'rev', v.revision, 'minor', v.amount_minor, 'cur', v.currency) order by v.employee_id, v.effective_month)
      from (select distinct on (x.employee_id, x.effective_month) x.* from public.p7_point_values x
        order by x.employee_id, x.effective_month, x.revision desc) v), '[]'::jsonb),
    -- The last month each person was paid for. The value of a point can only be changed from there on.
    'paid', coalesce((select jsonb_object_agg(a.employee_id, to_char(a.month, 'YYYY-MM')) from (
      select x.employee_id, max(x.effective_month) as month from public.p7_payroll_approvals x group by x.employee_id) a), '{}'::jsonb));
end $$;

/* ---------------------------------------------------------- several at once, or none at all */

-- One key from the page covers every step of one press; each step needs its own.
create function app_private.po_step_key(p_key uuid, p_step text) returns uuid
language sql immutable set search_path = '' as $$ select md5(p_key::text || ':' || p_step)::uuid $$;
alter function app_private.po_step_key(uuid, text) owner to postgres;
revoke all on function app_private.po_step_key(uuid, text) from public, anon, authenticated, service_role;

-- Marks salaries as paid. Each one is reviewed and approved exactly as before, by the same two functions. What the owner saw is
-- sent along: if one of them is a different amount by now, nobody is marked.
create function public.po_finance_pay(p_month date, p_people jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare one record; review jsonb; paid jsonb := '[]'::jsonb;
begin
  perform app_private.p7_require_platform_owner();
  if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people) not between 1 and 500 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  -- Always in the same order, so two windows that pay the same people wait for each other instead of locking each other.
  for one in select (x ->> 'id')::uuid as id, (x ->> 'minor')::bigint as minor, x ->> 'cur' as cur, (x ->> 'key')::uuid as key
    from jsonb_array_elements(p_people) x order by 1
  loop
    review := public.p7_create_payroll_snapshot(one.id, p_month, app_private.po_step_key(one.key, 'review'));
    if (review ->> 'amount_minor')::bigint <> one.minor or review ->> 'currency' <> one.cur then
      raise exception 'salary_changed' using errcode = '40001', detail = one.id::text;
    end if;
    perform public.p7_approve_external_payroll(one.id, p_month, (review ->> 'id')::uuid, (review ->> 'version')::integer,
      one.minor, one.cur, app_private.po_step_key(one.key, 'paid'));
    paid := paid || jsonb_build_object('id', one.id, 'paid', (select (a.approved_at at time zone 'Africa/Cairo')::date
      from public.p7_payroll_approvals a where a.employee_id = one.id and a.effective_month = p_month));
  end loop;
  return jsonb_build_object('status', 'ok', 'paid', paid);
end $$;

-- Base salaries for one month.
create function public.po_finance_salaries(p_month date, p_people jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare one record; done jsonb := '[]'::jsonb;
begin
  perform app_private.p7_require_platform_owner();
  if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people) not between 1 and 500 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  for one in select (x ->> 'id')::uuid as id, (x ->> 'minor')::bigint as minor, x ->> 'cur' as cur, x ->> 'market' as market,
      (x ->> 'rev')::integer as rev, (x ->> 'key')::uuid as key
    from jsonb_array_elements(p_people) x order by 1
  loop
    done := done || (public.p7_set_basic_salary(one.id, p_month, one.market, one.minor, one.cur, one.rev, one.key) || jsonb_build_object('person', one.id));
  end loop;
  return jsonb_build_object('status', 'ok', 'done', done);
end $$;

-- What one point is worth, for one person or for many.
create function public.po_finance_values(p_people jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare one record; answer jsonb;
begin
  perform app_private.p7_require_platform_owner();
  if jsonb_typeof(p_people) is distinct from 'array' or jsonb_array_length(p_people) not between 1 and 500 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  for one in select (x ->> 'id')::uuid as id, (x ->> 'from')::date as month, (x ->> 'minor')::bigint as minor, x ->> 'cur' as cur,
      (x ->> 'rev')::integer as rev, (x ->> 'key')::uuid as key
    from jsonb_array_elements(p_people) x order by 1
  loop
    answer := public.p7_set_point_value(one.id, one.month, one.minor, one.cur, one.rev, one.key);
    if answer ->> 'status' <> 'ok' then
      raise exception 'point_value_refused' using errcode = 'P0001', detail = (answer || jsonb_build_object('person', one.id))::text;
    end if;
  end loop;
  return jsonb_build_object('status', 'ok');
end $$;

do $$ declare f text; begin
  foreach f in array array['po_finance_month(date)', 'po_finance_open()', 'po_finance_year(date)', 'po_finance_people(date)',
    'po_finance_pay(date, jsonb)', 'po_finance_salaries(date, jsonb)', 'po_finance_values(jsonb)'] loop
    execute format('alter function public.%s owner to postgres', f);
    execute format('revoke all on function public.%s from public, anon, service_role', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
