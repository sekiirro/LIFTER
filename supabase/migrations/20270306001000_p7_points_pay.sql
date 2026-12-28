-- Points and pay. Approved by the platform owner on 2026-12-25:
--   * the platform owner sets what one point is worth, per employee;
--   * the points of a closed month go with the salary of the month after it;
--   * net points above zero become an incentive by themselves, net points below zero never touch the base salary;
--   * a reviewed-and-paid salary never changes, and a point keeps the value of the month it belongs to;
--   * an amount typed by hand needs a written reason.
-- One calculation: app_private.p7_points_pay. The Team page, Financials, the salary snapshot and its approval all read it.

/* ------------------------------------------------------------ value per point */

create table public.p7_point_values (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.staff_profiles(user_id) on delete restrict,
  -- The first month of POINTS this value is for. Those points are paid with the salary of the month after.
  effective_month date not null check (extract(day from effective_month) = 1),
  revision integer not null check (revision > 0),
  -- Money for one point, in minor units. Zero means: from this month on, points are only points again.
  amount_minor bigint not null check (amount_minor between 0 and 10000000000),
  currency text not null check (currency in ('EGP', 'USD', 'SAR')),
  actor_id uuid not null references public.staff_profiles(user_id) on delete restrict,
  idempotency_key uuid not null unique,
  request_hash bytea not null,
  created_at timestamptz not null default now(),
  unique (employee_id, effective_month, revision)
);
alter table public.p7_point_values owner to postgres;
alter table public.p7_point_values enable row level security;
alter table public.p7_point_values force row level security;
revoke all on public.p7_point_values from public, anon, authenticated, service_role;
create trigger p7_point_values_immutable before update or delete on public.p7_point_values
  for each row execute function app_private.p7_reject_immutable_write();
create trigger p7_point_values_no_truncate before truncate on public.p7_point_values
  for each statement execute function app_private.p7_reject_immutable_write();

-- Taken by everything that decides what a person's points are worth or whether they are paid. Always the last lock asked for.
create function app_private.p7_points_pay_lock(p_employee_id uuid) returns void
language sql set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-points-pay:' || p_employee_id::text, 0));
$$;
alter function app_private.p7_points_pay_lock(uuid) owner to postgres;
revoke all on function app_private.p7_points_pay_lock(uuid) from public, anon, authenticated, service_role;

-- What a month's salary is paid in: that month's own salary, else the last one before it, else the first one after.
create function app_private.p7_salary_currency(p_employee_id uuid, p_salary_month date) returns text
language sql stable set search_path = '' as $$
  select s.currency from public.p7_salary_revisions s where s.employee_id = p_employee_id
  order by s.effective_month <= p_salary_month desc,
    case when s.effective_month <= p_salary_month then p_salary_month - s.effective_month else s.effective_month - p_salary_month end,
    s.revision desc limit 1
$$;
alter function app_private.p7_salary_currency(uuid, date) owner to postgres;
revoke all on function app_private.p7_salary_currency(uuid, date) from public, anon, authenticated, service_role;

/* ------------------------------------------------------------- the calculation */

-- One row per person asked for: what their points of one month are worth in the salary of the month after.
--   status  no_value  nothing to pay: no value was ever set for these points
--           open      the month is still running
--           waiting   the month ended, but `waits` still have to be closed
--           ready     final
-- The amount is worked out in every state so a page can show it as an estimate; only `ready` may be paid.
-- `p_trial_minor` answers "what if one point were worth this": it is never written anywhere.
create type app_private.p7_points_pay_row as (
  employee_id uuid, points_month date, salary_month date, status text,
  net numeric, own numeric, value_id uuid, value_minor bigint, currency text,
  own_minor bigint, older jsonb, incentive_minor bigint, stopped_minor bigint,
  waits uuid[], closings jsonb
);
create function app_private.p7_points_pay(p_employee_ids uuid[], p_points_month date, p_trial_minor bigint default null)
returns setof app_private.p7_points_pay_row language sql stable set search_path = '' as $$
  with people as (
    select distinct u as id from unnest(p_employee_ids) u where u is not null
  ), places as (
    -- Every workspace that can hold points of theirs in this month: worked there during it, or has points there.
    select p.id, m.workspace_id from people p
      join public.workspace_memberships m on m.user_id = p.id
      where m.granted_at < ((p_points_month + interval '1 month')::timestamp at time zone 'Africa/Cairo')
        and (m.revoked_at is null or m.revoked_at >= (p_points_month::timestamp at time zone 'Africa/Cairo'))
    union
    select l.staff_user_id, l.workspace_id from app_private.p7_point_lines l
      where l.effective_month = p_points_month and l.staff_user_id in (select id from people)
  ), shut as (
    select x.id, x.workspace_id, s.id as closing_id, s.split
    from places x left join public.p7_month_snapshots s
      on s.workspace_id = x.workspace_id and s.effective_month = p_points_month
  ), parts as (
    -- A closed month speaks through what was frozen. An open one, or one closed before the split was kept, through its rows.
    select s.id, k.key::date as month, k.value::numeric as points
      from shut s, lateral jsonb_each_text(coalesce(s.split -> s.id::text, '{}'::jsonb)) k
      where s.split is not null
    union all
    select l.staff_user_id, l.original_month, l.points
      from app_private.p7_point_lines l join shut s on s.id = l.staff_user_id and s.workspace_id = l.workspace_id
      where l.effective_month = p_points_month and s.split is null
  ), months as (
    select id, month, sum(points) as points from parts group by id, month
    union all
    select p.id, p_points_month, 0 from people p
      where not exists (select 1 from parts x where x.id = p.id and x.month = p_points_month)
  ), valued as (
    -- The month a point belongs to decides its value, whenever it is paid.
    select m.id, m.month, m.points, v.id as value_id,
      case when p_trial_minor is not null and m.month = p_points_month then p_trial_minor else v.amount_minor end as amount_minor,
      v.currency
    from months m left join lateral (
      select r.id, r.amount_minor, r.currency from public.p7_point_values r
      where r.employee_id = m.id and r.effective_month <= m.month
      order by r.effective_month desc, r.revision desc limit 1
    ) v on true
  ), base as (
    select o.id, o.points as own, o.value_id, nullif(o.amount_minor, 0) as value_minor,
      coalesce(
        case when nullif(o.amount_minor, 0) is not null then coalesce(o.currency,
          app_private.p7_salary_currency(o.id, (p_points_month + interval '1 month')::date)) end,
        (select v.currency from valued v where v.id = o.id and v.month <> p_points_month and v.amount_minor > 0
          order by v.month desc limit 1)) as currency
    from valued o where o.month = p_points_month
  ), late as (
    select v.id, sum(v.points) as points,
      sum(case when v.amount_minor > 0 and v.currency = b.currency then round(v.points * v.amount_minor) else 0 end) as minor,
      bool_or(v.amount_minor > 0 and v.points <> 0) as valued,
      jsonb_agg(jsonb_build_object(
        'month', v.month, 'net', v.points::numeric(12,2)::text,
        'value_id', case when v.amount_minor > 0 then v.value_id end,
        'value_minor', case when v.amount_minor > 0 then v.amount_minor::text end,
        'amount_minor', (case when v.amount_minor > 0 and v.currency = b.currency then round(v.points * v.amount_minor) else 0 end)::bigint::text,
        -- Was worth something in a currency this salary is not paid in. Shown, never converted.
        'other_currency', case when v.amount_minor > 0 and v.currency <> b.currency then v.currency end
      ) order by v.month) as list
    from valued v join base b on b.id = v.id
    where v.month <> p_points_month
    group by v.id
  ), closing as (
    select s.id, array_agg(s.workspace_id order by s.workspace_id) filter (where s.closing_id is null) as waits,
      jsonb_agg(jsonb_build_object('workspace_id', s.workspace_id, 'closing_id', s.closing_id) order by s.workspace_id)
        filter (where s.closing_id is not null) as closings
    from shut s group by s.id
  ), sums as (
    select b.*, coalesce(l.points, 0) as older_points, coalesce(l.minor, 0) as older_minor,
      coalesce(l.valued, false) as older_valued, coalesce(l.list, '[]'::jsonb) as older_list,
      case when b.value_minor is null then 0 else round(b.own * b.value_minor) end as mine_minor
    from base b left join late l on l.id = b.id
  )
  select s.id, p_points_month, (p_points_month + interval '1 month')::date,
    case when s.value_minor is null and not s.older_valued then 'no_value'
      when p_points_month >= app_private.p7_month_for_trigger(statement_timestamp()) then 'open'
      when c.waits is not null then 'waiting'
      else 'ready' end,
    (s.own + s.older_points)::numeric(12,2), s.own::numeric(12,2),
    case when s.value_minor is not null and p_trial_minor is null then s.value_id end, s.value_minor, s.currency,
    s.mine_minor::bigint, s.older_list,
    greatest(0, s.mine_minor + s.older_minor)::bigint, greatest(0, -(s.mine_minor + s.older_minor))::bigint,
    coalesce(c.waits, '{}'::uuid[]), coalesce(c.closings, '[]'::jsonb)
  from sums s left join closing c on c.id = s.id
$$;
alter function app_private.p7_points_pay(uuid[], date, bigint) owner to postgres;
revoke all on function app_private.p7_points_pay(uuid[], date, bigint) from public, anon, authenticated, service_role;
comment on function app_private.p7_points_pay(uuid[], date, bigint) is 'The only place where points are multiplied by money.';

-- How the calculation looks from outside. The same shape is frozen into a salary, so old and live ones read alike.
create function app_private.p7_points_pay_json(r app_private.p7_points_pay_row) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('rule', 'p7-points-pay-v1', 'status', r.status, 'points_month', r.points_month,
    'net', r.net::text, 'own', r.own::text, 'value_id', r.value_id, 'value_minor', r.value_minor::text,
    'currency', r.currency, 'own_minor', r.own_minor::text, 'older', r.older,
    'incentive_minor', r.incentive_minor::text, 'stopped_minor', r.stopped_minor::text,
    'waits', to_jsonb(r.waits), 'closings', r.closings)
$$;
alter function app_private.p7_points_pay_json(app_private.p7_points_pay_row) owner to postgres;
revoke all on function app_private.p7_points_pay_json(app_private.p7_points_pay_row) from public, anon, authenticated, service_role;

/* ---------------------------------------------------- points that are paid stay paid */

-- Points of this month went into a salary that is paid, so nothing may be added to the month any more.
create function app_private.p7_points_are_paid(p_employee_id uuid, p_points_month date) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.p7_payroll_approvals a
    join public.p7_payroll_snapshots s on s.id = a.snapshot_id
    where a.employee_id = p_employee_id and a.effective_month = (p_points_month + interval '1 month')::date
      and s.lineage ? 'points')
$$;
alter function app_private.p7_points_are_paid(uuid, date) owner to postgres;
revoke all on function app_private.p7_points_are_paid(uuid, date) from public, anon, authenticated, service_role;

-- As before: a point for a closed month counts in the open one and keeps its own month. The same now holds for a month
-- whose points this person was already paid for, in any workspace.
create or replace function app_private.p7_route_closed_period()
returns trigger language plpgsql set search_path = '' as $$
declare
  candidate_month date;
  original_month date;
  actor uuid := auth.uid();
  source_kind text;
begin
  original_month := coalesce(new.original_month, new.effective_month);
  candidate_month := new.effective_month;

  if tg_table_name = 'p7_earned_points' then
    if new.rule_version = 'p7-activation-v1' then
      select a.activation_source into source_kind
      from public.productivity_units u
      join public.subscription_activations a
        on a.workspace_id = u.workspace_id and a.id = u.activation_id
        and a.subscription_id = u.subscription_id
      where u.workspace_id = new.workspace_id and u.id = new.source_key;
    end if;
  end if;

  for attempt in 1..120 loop
    perform app_private.p7_lock_period(new.workspace_id, candidate_month);
    -- Only a month that has ended can have been paid.
    if candidate_month < app_private.p7_month_for_trigger(clock_timestamp()) then
      perform app_private.p7_points_pay_lock(new.staff_user_id);
    end if;

    -- The source producer and this route trigger both recheck after each fence
    -- wait. The latter also covers the fence for a rerouted effective month.
    if source_kind is not null then
      perform app_private.p7_recheck_f19_earned_actor(
        new.workspace_id, actor, source_kind
      );
    end if;

    if not exists (
      select 1 from public.p7_month_snapshots s
      where s.workspace_id = new.workspace_id
        and s.effective_month = candidate_month
    ) and not app_private.p7_points_are_paid(new.staff_user_id, candidate_month) then
      new.effective_month := candidate_month;
      new.original_month := original_month;
      return new;
    end if;

    candidate_month := greatest(
      app_private.p7_month_for_trigger(clock_timestamp()),
      (candidate_month + interval '1 month')::date
    );
  end loop;

  raise exception 'p7_period_route_retry' using errcode = '40001';
end $$;

-- Monthly results cannot move to another month, so for a paid month they are refused, as they are for a closed one.
create function app_private.p7_guard_paid_quality_month() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.p7_points_pay_lock(new.trainer_id);
  if app_private.p7_points_are_paid(new.trainer_id, (new.month || '-01')::date) then
    raise exception 'p7_ledger_immutable' using errcode = '23514';
  end if;
  return new;
end $$;
alter function app_private.p7_guard_paid_quality_month() owner to postgres;
revoke all on function app_private.p7_guard_paid_quality_month() from public, anon, authenticated, service_role;
create trigger p7_monthly_quality_revisions_paid_month before insert on public.p7_monthly_quality_revisions
  for each row execute function app_private.p7_guard_paid_quality_month();

/* --------------------------------------------------------------- the salary */

-- An amount typed by hand needs a reason in words. Rows from before this migration have none.
alter table public.p7_monetary_payroll_inputs add column reason text
  constraint p7_monetary_payroll_inputs_reason_check
  check (reason is null or (reason = btrim(reason, E' \t\n\r') and length(reason) between 1 and 500));

-- What a review looked at. The points are in it from the moment they have a value, so an approval notices a new value,
-- a new closing or a new point. Without a value there is no key, and reviews made before today stay valid.
create or replace function app_private.p7_payroll_lineage(p_employee_id uuid, p_month date)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'salary_revision_id', s.id,
    'salary_revision', s.revision,
    'salary_amount_minor', s.amount_minor::text,
    'salary_currency', s.currency,
    'inputs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'category', i.category, 'amount_minor', i.amount_minor::text,
        'currency', i.currency, 'reason_ref', i.reason_ref,
        'supersedes_input_id', i.supersedes_input_id
      ) order by i.id)
      from public.p7_monetary_payroll_inputs i
      where i.employee_id = p_employee_id and i.effective_month = p_month
    ), '[]'::jsonb)
  ) || case pay.status
      when 'ready' then jsonb_build_object('points', app_private.p7_points_pay_json(pay))
      when 'no_value' then '{}'::jsonb
      else jsonb_build_object('points', jsonb_build_object('status', pay.status)) end
  from public.p7_salary_revisions s
  cross join lateral app_private.p7_points_pay(array[p_employee_id], (p_month - interval '1 month')::date) pay
  where s.employee_id = p_employee_id and s.effective_month = p_month
  order by s.revision desc limit 1;
$$;

-- Why a month cannot be reviewed yet, or null when it can.
create function app_private.p7_salary_blocked(p_currency text, p_pay app_private.p7_points_pay_row) returns text
language sql immutable set search_path = '' as $$
  select case when p_currency is null then 'no_salary'
    when (p_pay).status in ('open', 'waiting') then 'points_month_open'
    when (p_pay).status = 'ready' and (p_pay).incentive_minor > 0 and (p_pay).currency is distinct from p_currency then 'currency' end
$$;
-- The only addition: base salary, amounts typed by hand, and the points incentive once it is final.
create function app_private.p7_salary_sum(p_employee_id uuid, p_month date, p_base bigint, p_currency text, p_pay app_private.p7_points_pay_row)
returns numeric language sql stable set search_path = '' as $$
  select p_base::numeric
    + coalesce((select sum(case i.category when 'deduction' then -i.amount_minor::numeric else i.amount_minor::numeric end)
        from public.p7_monetary_payroll_inputs i where i.employee_id = p_employee_id and i.effective_month = p_month), 0)
    + case when (p_pay).status = 'ready' and (p_pay).currency = p_currency then (p_pay).incentive_minor else 0 end
$$;
alter function app_private.p7_salary_blocked(text, app_private.p7_points_pay_row) owner to postgres;
alter function app_private.p7_salary_sum(uuid, date, bigint, text, app_private.p7_points_pay_row) owner to postgres;
revoke all on function app_private.p7_salary_blocked(text, app_private.p7_points_pay_row),
  app_private.p7_salary_sum(uuid, date, bigint, text, app_private.p7_points_pay_row) from public, anon, authenticated, service_role;

-- What the review and the approval ask. They may not go on while something is in the way.
create function app_private.p7_payable_total(p_employee_id uuid, p_month date, p_base bigint, p_currency text)
returns numeric language plpgsql stable set search_path = '' as $$
declare pay app_private.p7_points_pay_row; blocked text;
begin
  select * into pay from app_private.p7_points_pay(array[p_employee_id], (p_month - interval '1 month')::date);
  blocked := app_private.p7_salary_blocked(p_currency, pay);
  -- Paying before the points are final would lose them for good: this salary can never change afterwards.
  if blocked = 'points_month_open' then
    raise exception 'points_month_open' using errcode = '23514', detail = pay.points_month::text;
  elsif blocked = 'currency' then
    raise exception 'payroll_currency_mismatch' using errcode = '23514', detail = 'points';
  end if;
  return app_private.p7_salary_sum(p_employee_id, p_month, p_base, p_currency, pay);
end $$;
alter function app_private.p7_payable_total(uuid, date, bigint, text) owner to postgres;
revoke all on function app_private.p7_payable_total(uuid, date, bigint, text) from public, anon, authenticated, service_role;

-- A salary that is paid is closed: no new base, no new amount, no new review. An exact retry of an older call still gets its answer.
CREATE OR REPLACE FUNCTION public.p7_set_basic_salary(p_employee_id uuid, p_effective_month date, p_market text, p_amount_minor bigint, p_currency text, p_expected_revision integer, p_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  payload jsonb;
  request_hash bytea;
  prior public.p7_salary_revisions%rowtype;
  next_revision integer;
  new_id uuid;
begin
  perform app_private.p7_require_platform_owner();
  if p_employee_id is null or p_effective_month is null or extract(day from p_effective_month) <> 1
    or p_amount_minor is null or p_amount_minor <= 0 or p_expected_revision is null
    or p_expected_revision < 0 or p_idempotency_key is null
    or p_market is null or p_market not in ('Egypt', 'International')
    or p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_salary_input' using errcode = '22023';
  end if;
  if not ((p_market = 'Egypt' and p_currency = 'EGP')
    or (p_market = 'International' and p_currency in ('EGP', 'USD', 'SAR'))) then
    raise exception 'invalid_market_currency' using errcode = '23514';
  end if;
  if not exists (select 1 from public.staff_profiles p
    where p.user_id = p_employee_id and p.role in ('trainer', 'sales')) then
    raise exception 'payroll_employee_not_eligible' using errcode = '23514';
  end if;
  payload := jsonb_build_array(1, p_employee_id, p_effective_month, p_market,
    p_amount_minor::text, p_currency, p_expected_revision);
  request_hash := extensions.digest(convert_to(payload::text, 'UTF8'), 'sha256');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-payroll-key:' || p_idempotency_key::text, 0));
  perform app_private.p7_require_platform_owner();
  select * into prior from public.p7_salary_revisions where idempotency_key = p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then
      raise exception 'idempotency_key_reused' using errcode = '23514';
    end if;
    return jsonb_build_object('id', prior.id, 'revision', prior.revision,
      'amount_minor', prior.amount_minor::text, 'currency', prior.currency);
  end if;
  perform app_private.p7_payroll_lock(p_employee_id, p_effective_month);
  perform app_private.p7_require_platform_owner();
  perform app_private.p7_require_payroll_employee(p_employee_id);
  if exists (select 1 from public.p7_payroll_approvals a
    where a.employee_id = p_employee_id and a.effective_month = p_effective_month) then
    raise exception 'payroll_already_approved' using errcode = '23505';
  end if;
  select coalesce(max(revision), 0) + 1 into next_revision from public.p7_salary_revisions
    where employee_id = p_employee_id and effective_month = p_effective_month;
  if p_expected_revision <> next_revision - 1 then
    raise exception 'stale_salary_revision' using errcode = '40001';
  end if;
  insert into public.p7_salary_revisions(employee_id, effective_month, revision, amount_minor,
    market, currency, actor_id, idempotency_key, request_hash)
  values (p_employee_id, p_effective_month, next_revision, p_amount_minor,
    p_market, p_currency, actor, p_idempotency_key, request_hash)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'revision', next_revision,
    'amount_minor', p_amount_minor::text, 'currency', p_currency);
end;
$function$;

create or replace function public.p7_create_payroll_snapshot(
  p_employee_id uuid, p_effective_month date, p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  payload jsonb;
  request_hash bytea;
  prior public.p7_payroll_snapshots%rowtype;
  salary public.p7_salary_revisions%rowtype;
  lineage_row jsonb;
  watermark bytea;
  new_version integer;
  total_minor numeric;
  new_id uuid;
begin
  perform app_private.p7_require_platform_owner();
  if p_employee_id is null or p_effective_month is null or extract(day from p_effective_month) <> 1
    or p_idempotency_key is null then
    raise exception 'invalid_payroll_snapshot' using errcode = '22023';
  end if;
  if not exists (select 1 from public.staff_profiles p
    where p.user_id = p_employee_id and p.role in ('trainer', 'sales')) then
    raise exception 'payroll_employee_not_eligible' using errcode = '23514';
  end if;
  payload := jsonb_build_array(1, p_employee_id, p_effective_month);
  request_hash := extensions.digest(convert_to(payload::text, 'UTF8'), 'sha256');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-payroll-key:' || p_idempotency_key::text, 0));
  perform app_private.p7_require_platform_owner();
  select * into prior from public.p7_payroll_snapshots where idempotency_key = p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then
      raise exception 'idempotency_key_reused' using errcode = '23514';
    end if;
    return jsonb_build_object('id', prior.id, 'version', prior.version,
      'amount_minor', prior.amount_minor::text, 'currency', prior.currency);
  end if;
  perform app_private.p7_payroll_lock(p_employee_id, p_effective_month);
  perform app_private.p7_points_pay_lock(p_employee_id);
  perform app_private.p7_require_platform_owner();
  perform app_private.p7_require_payroll_employee(p_employee_id);
  if exists (select 1 from public.p7_payroll_approvals a
    where a.employee_id = p_employee_id and a.effective_month = p_effective_month) then
    raise exception 'payroll_already_approved' using errcode = '23505';
  end if;
  select * into salary from public.p7_salary_revisions
    where employee_id = p_employee_id and effective_month = p_effective_month
    order by revision desc limit 1 for share;
  if not found then raise exception 'salary_required' using errcode = '23514'; end if;
  if exists (select 1 from public.p7_monetary_payroll_inputs i
    where i.employee_id = p_employee_id and i.effective_month = p_effective_month
      and i.currency <> salary.currency) then
    raise exception 'payroll_currency_mismatch' using errcode = '23514';
  end if;
  total_minor := app_private.p7_payable_total(p_employee_id, p_effective_month, salary.amount_minor, salary.currency);
  lineage_row := app_private.p7_payroll_lineage(p_employee_id, p_effective_month);
  watermark := extensions.digest(convert_to(lineage_row::text, 'UTF8'), 'sha256');
  if total_minor < -9223372036854775808::numeric or total_minor > 9223372036854775807::numeric then
    raise exception 'payroll_amount_out_of_range' using errcode = '22003';
  end if;
  select coalesce(max(version), 0) + 1 into new_version from public.p7_payroll_snapshots
    where employee_id = p_employee_id and effective_month = p_effective_month;
  insert into public.p7_payroll_snapshots(employee_id, effective_month, version, salary_revision_id,
    amount_minor, currency, inputs_watermark, lineage, actor_id, idempotency_key, request_hash)
  values (p_employee_id, p_effective_month, new_version, salary.id, total_minor::bigint,
    salary.currency, watermark, lineage_row, actor, p_idempotency_key, request_hash)
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'version', new_version,
    'amount_minor', total_minor::bigint::text, 'currency', salary.currency);
end $$;

create or replace function public.p7_approve_external_payroll(
  p_employee_id uuid, p_effective_month date, p_snapshot_id uuid, p_snapshot_version integer,
  p_amount_minor bigint, p_currency text, p_idempotency_key uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  payload jsonb;
  request_hash bytea;
  prior public.p7_payroll_approvals%rowtype;
  reviewed public.p7_payroll_snapshots%rowtype;
  salary public.p7_salary_revisions%rowtype;
  current_lineage jsonb;
  current_watermark bytea;
  latest_version integer;
  existing_id uuid;
  new_id uuid;
begin
  perform app_private.p7_require_platform_owner();
  if p_employee_id is null or p_effective_month is null or extract(day from p_effective_month) <> 1
    or p_snapshot_id is null or p_snapshot_version is null or p_snapshot_version < 1
    or p_amount_minor is null or p_currency is null or p_currency !~ '^[A-Z]{3}$'
    or p_idempotency_key is null then
    raise exception 'invalid_payroll_approval' using errcode = '22023';
  end if;
  if not exists (select 1 from public.staff_profiles p
    where p.user_id = p_employee_id and p.role in ('trainer', 'sales')) then
    raise exception 'payroll_employee_not_eligible' using errcode = '23514';
  end if;
  payload := jsonb_build_array(1, p_employee_id, p_effective_month, p_snapshot_id,
    p_snapshot_version, p_amount_minor::text, p_currency);
  request_hash := extensions.digest(convert_to(payload::text, 'UTF8'), 'sha256');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-payroll-key:' || p_idempotency_key::text, 0));
  perform app_private.p7_require_platform_owner();
  select * into prior from public.p7_payroll_approvals where idempotency_key = p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then
      raise exception 'idempotency_key_reused' using errcode = '23514';
    end if;
    return prior.id;
  end if;
  perform app_private.p7_payroll_lock(p_employee_id, p_effective_month);
  perform app_private.p7_points_pay_lock(p_employee_id);
  perform app_private.p7_require_platform_owner();
  perform app_private.p7_require_payroll_employee(p_employee_id);
  select * into reviewed from public.p7_payroll_snapshots
    where id = p_snapshot_id and employee_id = p_employee_id and effective_month = p_effective_month;
  if not found or reviewed.version <> p_snapshot_version
    or reviewed.amount_minor <> p_amount_minor or reviewed.currency <> p_currency then
    raise exception 'snapshot_binding_mismatch' using errcode = '23514';
  end if;
  -- Asked first, because once a salary is paid nothing about it can be out of date.
  select id into existing_id from public.p7_payroll_approvals
    where employee_id = p_employee_id and effective_month = p_effective_month;
  if found then raise exception 'payroll_already_approved' using errcode = '23505'; end if;
  select coalesce(max(version), 0) into latest_version from public.p7_payroll_snapshots
    where employee_id = p_employee_id and effective_month = p_effective_month;
  if latest_version <> p_snapshot_version then
    raise exception 'stale_payroll_snapshot' using errcode = '40001';
  end if;
  select * into salary from public.p7_salary_revisions
    where employee_id = p_employee_id and effective_month = p_effective_month
    order by revision desc limit 1 for share;
  if not found then raise exception 'salary_required' using errcode = '23514'; end if;
  if exists (select 1 from public.p7_monetary_payroll_inputs i
    where i.employee_id = p_employee_id and i.effective_month = p_effective_month
      and i.currency <> salary.currency) then
    raise exception 'payroll_currency_mismatch' using errcode = '23514';
  end if;
  current_lineage := app_private.p7_payroll_lineage(p_employee_id, p_effective_month);
  current_watermark := extensions.digest(convert_to(current_lineage::text, 'UTF8'), 'sha256');
  if app_private.p7_payable_total(p_employee_id, p_effective_month, salary.amount_minor, salary.currency) <> reviewed.amount_minor
    or current_watermark is distinct from reviewed.inputs_watermark then
    raise exception 'stale_payroll_snapshot' using errcode = '40001';
  end if;
  insert into public.p7_payroll_approvals(employee_id, effective_month, snapshot_id,
    snapshot_version, amount_minor, currency, actor_id, idempotency_key, request_hash)
  values (p_employee_id, p_effective_month, reviewed.id, reviewed.version,
    reviewed.amount_minor, reviewed.currency, actor, p_idempotency_key, request_hash)
  returning id into new_id;
  return new_id;
end $$;

drop function public.p7_post_monetary_payroll_input(uuid, date, text, bigint, text, uuid, uuid, uuid);
create function public.p7_post_monetary_payroll_input(
  p_employee_id uuid, p_effective_month date, p_category text, p_amount_minor bigint, p_currency text,
  p_reason_ref uuid, p_supersedes_input_id uuid, p_idempotency_key uuid, p_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  written_reason text := pg_catalog.btrim(coalesce(p_reason, ''), E' \t\n\r');
  payload jsonb;
  request_hash bytea;
  prior public.p7_monetary_payroll_inputs%rowtype;
  salary public.p7_salary_revisions%rowtype;
  original public.p7_monetary_payroll_inputs%rowtype;
  new_id uuid;
begin
  perform app_private.p7_require_platform_owner();
  if p_employee_id is null or p_effective_month is null or extract(day from p_effective_month) <> 1
    or p_category is null or p_category not in ('incentive', 'deduction', 'correction')
    or p_amount_minor is null or p_amount_minor = 0
    or (p_category in ('incentive', 'deduction') and p_amount_minor < 0)
    or p_currency is null or p_currency !~ '^[A-Z]{3}$' or p_reason_ref is null
    or p_idempotency_key is null
    or (p_category = 'correction' and p_supersedes_input_id is null)
    or (p_category <> 'correction' and p_supersedes_input_id is not null) then
    raise exception 'invalid_payroll_input' using errcode = '22023';
  end if;
  if length(written_reason) not between 1 and 500 then
    raise exception 'payroll_reason_required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.staff_profiles p
    where p.user_id = p_employee_id and p.role in ('trainer', 'sales')) then
    raise exception 'payroll_employee_not_eligible' using errcode = '23514';
  end if;
  payload := jsonb_build_array(2, p_employee_id, p_effective_month, p_category,
    p_amount_minor::text, p_currency, p_reason_ref, p_supersedes_input_id, written_reason);
  request_hash := extensions.digest(convert_to(payload::text, 'UTF8'), 'sha256');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-payroll-key:' || p_idempotency_key::text, 0));
  perform app_private.p7_require_platform_owner();
  select * into prior from public.p7_monetary_payroll_inputs where idempotency_key = p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then
      raise exception 'idempotency_key_reused' using errcode = '23514';
    end if;
    return prior.id;
  end if;
  perform app_private.p7_payroll_lock(p_employee_id, p_effective_month);
  perform app_private.p7_require_platform_owner();
  perform app_private.p7_require_payroll_employee(p_employee_id);
  if exists (select 1 from public.p7_payroll_approvals a
    where a.employee_id = p_employee_id and a.effective_month = p_effective_month) then
    raise exception 'payroll_already_approved' using errcode = '23505';
  end if;
  select * into salary from public.p7_salary_revisions
    where employee_id = p_employee_id and effective_month = p_effective_month
    order by revision desc limit 1 for share;
  if not found then raise exception 'salary_required' using errcode = '23514'; end if;
  if p_currency <> salary.currency then
    raise exception 'salary_currency_mismatch' using errcode = '23514';
  end if;
  if p_category = 'correction' then
    select * into original from public.p7_monetary_payroll_inputs where id = p_supersedes_input_id;
    if not found or original.employee_id <> p_employee_id or original.effective_month <> p_effective_month
      or original.currency <> p_currency then
      raise exception 'invalid_payroll_input_lineage' using errcode = '23514';
    end if;
  end if;
  insert into public.p7_monetary_payroll_inputs(employee_id, effective_month, category,
    amount_minor, currency, reason_ref, supersedes_input_id, actor_id, idempotency_key, request_hash, reason)
  values (p_employee_id, p_effective_month, p_category, p_amount_minor, p_currency,
    p_reason_ref, p_supersedes_input_id, actor, p_idempotency_key, request_hash, written_reason)
  returning id into new_id;
  return new_id;
end $$;
alter function public.p7_post_monetary_payroll_input(uuid, date, text, bigint, text, uuid, uuid, uuid, text) owner to postgres;
revoke all on function public.p7_post_monetary_payroll_input(uuid, date, text, bigint, text, uuid, uuid, uuid, text) from public, anon, service_role;
grant execute on function public.p7_post_monetary_payroll_input(uuid, date, text, bigint, text, uuid, uuid, uuid, text) to authenticated;

/* ----------------------------------------------------------- setting the value */

-- From `p_effective_month` on, one point is worth this much. A month whose points are already in a paid salary keeps its value.
create function public.p7_set_point_value(
  p_employee_id uuid, p_effective_month date, p_amount_minor bigint, p_currency text,
  p_expected_revision integer, p_idempotency_key uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  request_hash bytea;
  prior public.p7_point_values%rowtype;
  next_revision integer;
  last_paid date;
  salary_currency text;
  new_id uuid;
begin
  perform app_private.p7_require_platform_owner();
  if p_employee_id is null or p_effective_month is null or extract(day from p_effective_month) <> 1
    or p_effective_month not between date '2020-01-01' and date '2100-01-01'
    or p_amount_minor is null or p_amount_minor not between 0 and 10000000000
    or p_currency is null or p_currency not in ('EGP', 'USD', 'SAR')
    or p_expected_revision is null or p_expected_revision < 0 or p_idempotency_key is null then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if not exists (select 1 from public.staff_profiles s where s.user_id = p_employee_id and s.role in ('trainer', 'sales')) then
    return jsonb_build_object('status', 'not_eligible');
  end if;
  request_hash := extensions.digest(convert_to(jsonb_build_array(1, p_employee_id, p_effective_month,
    p_amount_minor::text, p_currency, p_expected_revision)::text, 'UTF8'), 'sha256');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-payroll-key:' || p_idempotency_key::text, 0));
  select * into prior from public.p7_point_values where idempotency_key = p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then return jsonb_build_object('status', 'key_conflict'); end if;
    return jsonb_build_object('status', 'ok', 'id', prior.id, 'revision', prior.revision, 'replayed', true);
  end if;
  perform app_private.p7_points_pay_lock(p_employee_id);
  perform app_private.p7_require_platform_owner();
  select max(a.effective_month) into last_paid from public.p7_payroll_approvals a where a.employee_id = p_employee_id;
  if last_paid is not null and p_effective_month < last_paid then
    -- The salary of month M holds the points of M-1, so M itself is the first month still free.
    return jsonb_build_object('status', 'already_paid', 'earliest', last_paid);
  end if;
  salary_currency := app_private.p7_salary_currency(p_employee_id, (p_effective_month + interval '1 month')::date);
  if salary_currency is not null and salary_currency <> p_currency then
    return jsonb_build_object('status', 'currency_mismatch', 'currency', salary_currency);
  end if;
  select coalesce(max(v.revision), 0) + 1 into next_revision from public.p7_point_values v
    where v.employee_id = p_employee_id and v.effective_month = p_effective_month;
  if p_expected_revision <> next_revision - 1 then
    return jsonb_build_object('status', 'stale', 'revision', next_revision - 1);
  end if;
  insert into public.p7_point_values(employee_id, effective_month, revision, amount_minor, currency, actor_id, idempotency_key, request_hash)
    values (p_employee_id, p_effective_month, next_revision, p_amount_minor, p_currency, actor, p_idempotency_key, request_hash)
    returning id into new_id;
  -- No workspace on purpose: only the platform owner may read this line.
  insert into public.audit_events(actor_user_id, action, target_table, target_id, details)
    values (actor, 'staff.point_value_set', 'staff_profiles', p_employee_id, jsonb_build_object(
      'revision_id', new_id, 'revision', next_revision, 'amount_minor', p_amount_minor::text,
      'currency', p_currency, 'effective_month', p_effective_month));
  return jsonb_build_object('status', 'ok', 'id', new_id, 'revision', next_revision, 'replayed', false);
end $$;
alter function public.p7_set_point_value(uuid, date, bigint, text, integer, uuid) owner to postgres;
revoke all on function public.p7_set_point_value(uuid, date, bigint, text, integer, uuid) from public, anon, service_role;
grant execute on function public.p7_set_point_value(uuid, date, bigint, text, integer, uuid) to authenticated;

/* ----------------------------------------------------------------- the reads */

-- One salary month of many people, in one go. A paid month answers entirely from what was approved, whatever was written since.
create function app_private.p7_payroll_rows(p_employee_ids uuid[], p_month date)
returns table (employee_id uuid, state jsonb) language sql stable set search_path = '' as $$
  select (pay).employee_id, jsonb_build_object(
    'salary', case when s.id is null then null else jsonb_build_object('id', s.id, 'revision', s.revision,
      'amount_minor', s.amount_minor::text, 'currency', s.currency, 'market', s.market) end,
    -- A salary is set month by month. Until this month has its own, the last one, so nobody has to remember it.
    'last_salary', case when s.id is null then (select jsonb_build_object('month', r.effective_month, 'amount_minor', r.amount_minor::text,
        'currency', r.currency, 'market', r.market)
      from public.p7_salary_revisions r where r.employee_id = (pay).employee_id and r.effective_month < p_month
      order by r.effective_month desc, r.revision desc limit 1) end,
    'inputs', i.list,
    'snapshot', case when n.id is null then null else jsonb_build_object('id', n.id, 'version', n.version,
      'amount_minor', n.amount_minor::text, 'currency', n.currency,
      -- Something it was made of has changed since, so it has to be reviewed again before it can be paid.
      'stale', a.id is null and n.inputs_watermark is distinct from extensions.digest(
        convert_to(app_private.p7_payroll_lineage((pay).employee_id, p_month)::text, 'UTF8'), 'sha256')) end,
    'approval', case when a.id is null then null else jsonb_build_object('id', a.id, 'snapshot_id', a.snapshot_id,
      'snapshot_version', a.snapshot_version, 'amount_minor', a.amount_minor::text, 'currency', a.currency,
      'approved_at', a.approved_at) end,
    'points', case when a.id is not null then (f.lineage -> 'points') || '{"status":"paid"}'::jsonb
      when (pay).status = 'no_value' then null
      else app_private.p7_points_pay_json(pay) end,
    'blocked', case when a.id is null then app_private.p7_salary_blocked(s.currency, pay) end,
    'total_minor', case when a.id is not null then a.amount_minor::text when s.id is null then null
      else app_private.p7_salary_sum((pay).employee_id, p_month, s.amount_minor, s.currency, pay)::text end
  )
  from app_private.p7_points_pay(p_employee_ids, (p_month - interval '1 month')::date) pay
  left join public.p7_payroll_approvals a on a.employee_id = (pay).employee_id and a.effective_month = p_month
  left join public.p7_payroll_snapshots f on f.id = a.snapshot_id
  left join lateral (select r.* from public.p7_salary_revisions r where r.employee_id = (pay).employee_id and r.effective_month = p_month
    and (f.id is null or r.id = f.salary_revision_id) order by r.revision desc limit 1) s on true
  left join lateral (select r.* from public.p7_payroll_snapshots r where r.employee_id = (pay).employee_id and r.effective_month = p_month
    and (f.id is null or r.id = f.id) order by r.version desc limit 1) n on true
  cross join lateral (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'category', r.category, 'amount_minor', r.amount_minor::text,
      'currency', r.currency, 'supersedes_input_id', r.supersedes_input_id, 'reason', r.reason, 'created_at', r.created_at)
      order by r.created_at, r.id), '[]'::jsonb) as list
    from public.p7_monetary_payroll_inputs r where r.employee_id = (pay).employee_id and r.effective_month = p_month
      and (f.id is null or f.lineage -> 'inputs' @> jsonb_build_array(jsonb_build_object('id', r.id)))) i
$$;
alter function app_private.p7_payroll_rows(uuid[], date) owner to postgres;
revoke all on function app_private.p7_payroll_rows(uuid[], date) from public, anon, authenticated, service_role;

create or replace function public.p7_get_payroll_month(p_employee_id uuid, p_effective_month date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform app_private.p7_require_platform_owner();
  if p_employee_id is null or p_effective_month is null
    or extract(day from p_effective_month) <> 1 then
    raise exception 'invalid_payroll_month' using errcode = '22023';
  end if;
  perform app_private.p7_require_payroll_employee(p_employee_id);
  perform app_private.p7_payroll_lock(p_employee_id, p_effective_month);
  perform app_private.p7_require_platform_owner();
  perform app_private.p7_require_payroll_employee(p_employee_id);
  select r.state into result from app_private.p7_payroll_rows(array[p_employee_id], p_effective_month) r;
  return result;
end $$;

-- The salaries of a month, everybody at once. Nothing is locked.
create function public.po_payroll_month(p_month date, p_employee_ids uuid[] default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ids uuid[]; result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or extract(day from p_month) <> 1 or cardinality(p_employee_ids) > 1000 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  select coalesce(array_agg(s.user_id), '{}') into ids from public.staff_profiles s
    where s.role in ('trainer', 'sales') and (p_employee_ids is null or s.user_id = any(p_employee_ids));
  select coalesce(jsonb_agg(r.state || jsonb_build_object('user_id', s.user_id, 'name', s.display_name, 'role', s.role)
      order by s.display_name, s.user_id), '[]'::jsonb) into result
    from app_private.p7_payroll_rows(ids, p_month) r join public.staff_profiles s on s.user_id = r.employee_id;
  return jsonb_build_object('status', 'ok', 'month', p_month, 'rows', result);
end $$;
alter function public.po_payroll_month(date, uuid[]) owner to postgres;
revoke all on function public.po_payroll_month(date, uuid[]) from public, anon, service_role;
grant execute on function public.po_payroll_month(date, uuid[]) to authenticated;

-- What a month's points are worth, for everybody or for some, and what they would be worth at another value.
create function public.po_points_pay(p_points_month date, p_employee_ids uuid[] default null, p_trial_minor bigint default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare ids uuid[]; result jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_points_month is null or extract(day from p_points_month) <> 1 or cardinality(p_employee_ids) > 1000
    or p_trial_minor not between 0 and 10000000000 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  select coalesce(array_agg(s.user_id), '{}') into ids from public.staff_profiles s
    where s.role in ('trainer', 'sales') and (p_employee_ids is null or s.user_id = any(p_employee_ids));
  -- Whoever already has the salary these points go with is `paid`: what was frozen, never a trial.
  select coalesce(jsonb_agg(case when a.id is null then app_private.p7_points_pay_json(pay)
      else coalesce(f.lineage -> 'points', app_private.p7_points_pay_json(pay)
        || '{"value_id":null,"value_minor":null,"own_minor":"0","older":[],"incentive_minor":"0","stopped_minor":"0"}'::jsonb)
        || '{"status":"paid"}'::jsonb end
      || jsonb_build_object('user_id', (pay).employee_id) order by (pay).employee_id), '[]'::jsonb)
    into result from app_private.p7_points_pay(ids, p_points_month, p_trial_minor) pay
    left join public.p7_payroll_approvals a on a.employee_id = (pay).employee_id and a.effective_month = (p_points_month + interval '1 month')::date
    left join public.p7_payroll_snapshots f on f.id = a.snapshot_id;
  return jsonb_build_object('status', 'ok', 'points_month', p_points_month, 'trial', p_trial_minor is not null, 'rows', result);
end $$;
alter function public.po_points_pay(date, uuid[], bigint) owner to postgres;
revoke all on function public.po_points_pay(date, uuid[], bigint) from public, anon, service_role;
grant execute on function public.po_points_pay(date, uuid[], bigint) to authenticated;

-- A coach reading their own salary: in a paid month the parts have to add up to the total. One amount, never the value or a formula.
create or replace function public.trainer_self_payroll(p_workspace_id uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  approval public.p7_payroll_approvals%rowtype;
  snapshot public.p7_payroll_snapshots%rowtype;
  salary public.p7_salary_revisions%rowtype;
  inputs jsonb;
  currencies text[];
  result_currency text;
  incentive numeric;
  deduction numeric;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() is distinct from 'trainer'::public.staff_role
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;

  select * into approval from public.p7_payroll_approvals a
  where a.employee_id = actor and a.effective_month = p_month;
  if approval.id is not null then
    select * into snapshot from public.p7_payroll_snapshots s where s.id = approval.snapshot_id;
    select * into salary from public.p7_salary_revisions r where r.id = snapshot.salary_revision_id;
    inputs := coalesce(snapshot.lineage -> 'inputs', '[]'::jsonb);
  else
    select * into salary from public.p7_salary_revisions r
    where r.employee_id = actor and r.effective_month = p_month
    order by r.revision desc limit 1;
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'category', i.category, 'amount_minor', i.amount_minor::text,
        'currency', i.currency, 'supersedes_input_id', i.supersedes_input_id)), '[]'::jsonb)
      into inputs
    from public.p7_monetary_payroll_inputs i
    where i.employee_id = actor and i.effective_month = p_month;
  end if;

  select array_agg(distinct c.value) into currencies
  from (
    select item ->> 'currency' as value from jsonb_array_elements(inputs) item
    union all select salary.currency where salary.currency is not null
  ) c;

  if coalesce(cardinality(currencies), 0) <= 1 then
    result_currency := currencies[1];
    -- A correction counts toward the category of the input it (transitively) supersedes.
    with recursive items as (
      select (item ->> 'id')::uuid as id, item ->> 'category' as category,
        (item ->> 'amount_minor')::numeric as amount,
        (item ->> 'supersedes_input_id')::uuid as supersedes
      from jsonb_array_elements(inputs) item
    ), chain as (
      select id, category as root, category, amount from items where supersedes is null
      union all
      select i.id, c.root, i.category, i.amount from items i join chain c on i.supersedes = c.id
    )
    select coalesce(sum(amount) filter (where root = 'incentive'), 0),
      coalesce(sum(case when category = 'correction' then -amount else amount end)
        filter (where root = 'deduction'), 0)
      into incentive, deduction
    from chain;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'month', p_month,
    'currency', result_currency,
    'basic_salary_minor', salary.amount_minor::text,
    'incentive_total_minor', incentive::text,
    'deduction_total_minor', deduction::text,
    'points_incentive_minor', snapshot.lineage -> 'points' ->> 'incentive_minor',
    'approved', approval.id is not null,
    'approved_total_minor', approval.amount_minor::text
  );
end $$;
