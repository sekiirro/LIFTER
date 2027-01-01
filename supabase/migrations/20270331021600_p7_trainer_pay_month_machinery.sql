-- T01-pay-month (20270331021600): Trainer same-month pay machinery (rule OFF by default).
-- Contract: C:/workspace/LIFTER-TP/runs/T01-pay-month/CONTRACT.md (v2) + A-REVIEW.md.
-- While app_private.p7_pay_month_policy.trainer_same_month = false and no trainer closings
-- or same-month-v1 approvals exist, every pay/lineage/snapshot/point-value answer is
-- byte-for-byte identical to tp-lab-37.

/* ---------------------------------------------------------- 1. policy table */

create table app_private.p7_pay_month_policy (
  only_row boolean primary key default true check (only_row),
  trainer_same_month boolean not null default false,
  activated_at timestamptz null check (activated_at is null or isfinite(activated_at)),
  rule_start_month date null check (rule_start_month is null or extract(day from rule_start_month) = 1)
);
alter table app_private.p7_pay_month_policy owner to postgres;
alter table app_private.p7_pay_month_policy enable row level security;
alter table app_private.p7_pay_month_policy force row level security;
revoke all on app_private.p7_pay_month_policy from public, anon, authenticated, service_role;

insert into app_private.p7_pay_month_policy(only_row, trainer_same_month, activated_at, rule_start_month)
values (true, false, null, date '2026-12-01')
on conflict (only_row) do nothing;

/* ------------------------------------------------ 2. trainer month closings */

create table public.p7_trainer_month_closings (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  effective_month date not null check (extract(day from effective_month) = 1),
  formula_version text not null default 'p7-net-points-v1',
  source_watermark timestamptz not null check (isfinite(source_watermark)),
  totals jsonb not null default '{}'::jsonb,
  split jsonb not null default '{}'::jsonb,
  covered_trainers uuid[] not null default '{}'::uuid[],
  closed_by uuid null references public.staff_profiles(user_id) on delete restrict,
  closed_at timestamptz not null default clock_timestamp(),
  unique (workspace_id, effective_month)
);
alter table public.p7_trainer_month_closings owner to postgres;
alter table public.p7_trainer_month_closings enable row level security;
alter table public.p7_trainer_month_closings force row level security;
revoke all on public.p7_trainer_month_closings from public, anon, authenticated, service_role;

create trigger p7_trainer_month_closings_immutable
  before update or delete on public.p7_trainer_month_closings
  for each row execute function app_private.p7_reject_mutation();
create trigger p7_trainer_month_closings_no_truncate
  before truncate on public.p7_trainer_month_closings
  for each statement execute function app_private.p7_reject_mutation();

/* ----------------------------------------------- 3. central month helpers */

-- Recorded source points month of an approval (A-REVIEW 9.3):
--   points_month (mark) -> points.points_month (frozen value) -> points_elsewhere -> approval_month - 1 month.
create function app_private.p7_approval_source_month(
  p_approval_month date,
  p_lineage jsonb
) returns date
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (p_lineage ->> 'points_month')::date,
    (p_lineage -> 'points' ->> 'points_month')::date,
    (p_lineage ->> 'points_elsewhere')::date,
    (p_approval_month - interval '1 month')::date
  )
$$;
alter function app_private.p7_approval_source_month(date, jsonb) owner to postgres;
revoke all on function app_private.p7_approval_source_month(date, jsonb) from public, anon, authenticated, service_role;

-- First salary month F where the trainer same-month rule applies for p_employee_id:
-- month after the last APPROVED salary approved without points_rule = 'same-month-v1',
-- or NULL when no such approval exists (meaning every month).
create function app_private.p7_trainer_same_month_start(p_employee_id uuid)
returns date
language sql
stable
set search_path = ''
as $$
  select (max(a.effective_month) + interval '1 month')::date
  from public.p7_payroll_approvals a
  join public.p7_payroll_snapshots s on s.id = a.snapshot_id
  where a.employee_id = p_employee_id
    and coalesce(s.lineage ->> 'points_rule', '') <> 'same-month-v1'
$$;
alter function app_private.p7_trainer_same_month_start(uuid) owner to postgres;
revoke all on function app_private.p7_trainer_same_month_start(uuid) from public, anon, authenticated, service_role;

-- Forward helper: which points month funds p_salary_month for p_employee_id.
create function app_private.p7_points_month_of(
  p_employee_id uuid,
  p_salary_month date
) returns date
language sql
stable
set search_path = ''
as $$
  with ctx as (
    select
      coalesce((select p.trainer_same_month from app_private.p7_pay_month_policy p where p.only_row), false) as active,
      exists (select 1 from public.staff_profiles sp where sp.user_id = p_employee_id and sp.role = 'trainer'::public.staff_role) as is_trainer,
      app_private.p7_trainer_same_month_start(p_employee_id) as first_month
  )
  select case
    when p_salary_month is null then null
    when ctx.active and ctx.is_trainer and (ctx.first_month is null or p_salary_month >= ctx.first_month) then p_salary_month
    else (p_salary_month - interval '1 month')::date
  end
  from ctx
$$;
alter function app_private.p7_points_month_of(uuid, date) owner to postgres;
revoke all on function app_private.p7_points_month_of(uuid, date) from public, anon, authenticated, service_role;

-- Reverse helper: which salary month takes p_points_month for p_employee_id.
-- Returns NULL when p_points_month = F - 1 (stranded month).
create function app_private.p7_salary_month_of(
  p_employee_id uuid,
  p_points_month date
) returns date
language sql
stable
set search_path = ''
as $$
  with ctx as (
    select
      coalesce((select p.trainer_same_month from app_private.p7_pay_month_policy p where p.only_row), false) as active,
      exists (select 1 from public.staff_profiles sp where sp.user_id = p_employee_id and sp.role = 'trainer'::public.staff_role) as is_trainer,
      app_private.p7_trainer_same_month_start(p_employee_id) as first_month
  )
  select case
    when p_points_month is null then null
    when not (ctx.active and ctx.is_trainer) then (p_points_month + interval '1 month')::date
    when ctx.first_month is null or p_points_month >= ctx.first_month then p_points_month
    when (p_points_month + interval '1 month')::date < ctx.first_month then (p_points_month + interval '1 month')::date
    else null
  end
  from ctx
$$;
alter function app_private.p7_salary_month_of(uuid, date) owner to postgres;
revoke all on function app_private.p7_salary_month_of(uuid, date) from public, anon, authenticated, service_role;

/* ------------------------------------------- 4. points pay (points-month) */

-- Keeps its exact shape, signature, and arithmetic. NEVER returns 'elsewhere' and NEVER zeroes amounts (A-REVIEW #1).
-- Reads p7_trainer_month_closings first for covered trainers, else p7_month_snapshots (v2 §10.5 & §10.6).
-- Workspace snapshot entries in closings[] stay without "kind" (Sales lineage & OFF text parity);
-- trainer closing entries carry {"workspace_id", "closing_id", "kind": "trainer"} (A-REVIEW 9.1).
create or replace function app_private.p7_points_pay(
  p_employee_ids uuid[],
  p_points_month date,
  p_trial_minor bigint default null
) returns setof app_private.p7_points_pay_row
language sql
stable
set search_path = ''
as $$
  with people as (
    select distinct u as id,
      app_private.p7_salary_month_of(u, p_points_month) as sal_month
    from unnest(p_employee_ids) u
    where u is not null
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
    select
      x.id,
      x.workspace_id,
      case
        when tc.id is not null and x.id = any(tc.covered_trainers) then tc.id
        else s.id
      end as closing_id,
      case
        when tc.id is not null and x.id = any(tc.covered_trainers) then 'trainer'::text
        when s.id is not null then 'workspace'::text
        else null::text
      end as closing_kind,
      case
        when tc.id is not null and x.id = any(tc.covered_trainers) then tc.split
        else s.split
      end as split
    from places x
    left join public.p7_trainer_month_closings tc
      on tc.workspace_id = x.workspace_id and tc.effective_month = p_points_month
    left join public.p7_month_snapshots s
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
    select o.id, p.sal_month, o.points as own, o.value_id, nullif(o.amount_minor, 0) as value_minor,
      coalesce(
        case when nullif(o.amount_minor, 0) is not null then coalesce(o.currency,
          app_private.p7_salary_currency(o.id, coalesce(p.sal_month, p_points_month))) end,
        (select v.currency from valued v where v.id = o.id and v.month <> p_points_month and v.amount_minor > 0
          order by v.month desc limit 1)) as currency
    from valued o
    join people p on p.id = o.id
    where o.month = p_points_month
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
    select s.id,
      array_agg(s.workspace_id order by s.workspace_id) filter (where s.closing_id is null) as waits,
      jsonb_agg(
        jsonb_build_object('workspace_id', s.workspace_id, 'closing_id', s.closing_id)
        || case when s.closing_kind = 'trainer' then '{"kind":"trainer"}'::jsonb else '{}'::jsonb end
        order by s.workspace_id
      ) filter (where s.closing_id is not null) as closings
    from shut s group by s.id
  ), sums as (
    select b.*, coalesce(l.points, 0) as older_points, coalesce(l.minor, 0) as older_minor,
      coalesce(l.valued, false) as older_valued, coalesce(l.list, '[]'::jsonb) as older_list,
      case when b.value_minor is null then 0 else round(b.own * b.value_minor) end as mine_minor
    from base b left join late l on l.id = b.id
  )
  select s.id, p_points_month, s.sal_month,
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

/* ------------------------------------ 5. points pay by SALARY month (new) */

-- Fixed salary-month wrapper for p7_payroll_rows, p7_payroll_lineage, p7_payable_total, and T02-B readers.
-- Delegates all arithmetic to app_private.p7_points_pay per source month and overlays status = 'elsewhere'
-- (keeping net and own, zeroing all money amounts, emptying older) when that source month is already
-- frozen with a value (lineage ? 'points') in ANOTHER approved salary (a.effective_month <> p_salary_month).
create function app_private.p7_points_pay_for_salary(
  p_employee_ids uuid[],
  p_salary_month date
) returns setof app_private.p7_points_pay_row
language sql
stable
set search_path = ''
as $$
  with req as (
    select distinct u as id,
      app_private.p7_points_month_of(u, p_salary_month) as pts_month
    from unnest(p_employee_ids) u
    where u is not null
  ), grouped as (
    select pts_month, array_agg(id order by id) as ids
    from req
    group by pts_month
  ), raw as (
    select r.*
    from grouped g
    cross join lateral app_private.p7_points_pay(g.ids, g.pts_month, null) r
  ), checked as (
    select r.*,
      exists (
        select 1
        from public.p7_payroll_approvals a
        join public.p7_payroll_snapshots s on s.id = a.snapshot_id
        where a.employee_id = r.employee_id
          and a.effective_month <> p_salary_month
          and s.lineage ? 'points'
          and coalesce((s.lineage -> 'points' ->> 'points_month')::date, (a.effective_month - interval '1 month')::date) = r.points_month
      ) as is_elsewhere
    from raw r
  )
  select
    c.employee_id,
    c.points_month,
    p_salary_month as salary_month,
    case when c.is_elsewhere then 'elsewhere'::text else c.status end as status,
    c.net,
    c.own,
    case when c.is_elsewhere then null::uuid else c.value_id end as value_id,
    case when c.is_elsewhere then null::bigint else c.value_minor end as value_minor,
    c.currency,
    case when c.is_elsewhere then 0::bigint else c.own_minor end as own_minor,
    case when c.is_elsewhere then '[]'::jsonb else c.older end as older,
    case when c.is_elsewhere then 0::bigint else c.incentive_minor end as incentive_minor,
    case when c.is_elsewhere then 0::bigint else c.stopped_minor end as stopped_minor,
    c.waits,
    c.closings
  from checked c
$$;
alter function app_private.p7_points_pay_for_salary(uuid[], date) owner to postgres;
revoke all on function app_private.p7_points_pay_for_salary(uuid[], date) from public, anon, authenticated, service_role;

/* ------------------------- 6. paid-source detection, routing & quality guard */

-- Consumed source = an approval that froze points WITH a value (lineage ? 'points');
-- its month is recorded in lineage.points.points_month (or legacy approval_month - 1 month) (v2 §10.2).
create or replace function app_private.p7_points_are_paid(
  p_employee_id uuid,
  p_points_month date
) returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.p7_payroll_approvals a
    join public.p7_payroll_snapshots s on s.id = a.snapshot_id
    where a.employee_id = p_employee_id
      and s.lineage ? 'points'
      and coalesce((s.lineage -> 'points' ->> 'points_month')::date, (a.effective_month - interval '1 month')::date) = p_points_month
  )
$$;
alter function app_private.p7_points_are_paid(uuid, date) owner to postgres;
revoke all on function app_private.p7_points_are_paid(uuid, date) from public, anon, authenticated, service_role;

-- Routing trigger: preserves exact lock order (p7_lock_period -> p7_points_pay_lock).
-- Treats a month as closed if p7_month_snapshots exists OR p7_trainer_month_closings covers staff_user_id
-- OR p7_points_are_paid is true. Always honored regardless of policy switch (v2 §10.5 & §10.6).
create or replace function app_private.p7_route_closed_period()
returns trigger
language plpgsql
set search_path to ''
as $fn$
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
    elsif new.rule_version in ('p7-plan-nutrition-v1', 'p7-plan-workout-v1', 'p7-checkin-coverage-v1') then
      source_kind := 'plan_deliveries';
    end if;
  end if;

  for attempt in 1..120 loop
    perform app_private.p7_lock_period(new.workspace_id, candidate_month);
    if candidate_month < app_private.p7_month_for_trigger(clock_timestamp()) then
      perform app_private.p7_points_pay_lock(new.staff_user_id);
    end if;

    if source_kind is not null then
      perform app_private.p7_recheck_f19_earned_actor(
        new.workspace_id, actor, source_kind
      );
    end if;

    if not exists (
      select 1 from public.p7_month_snapshots s
      where s.workspace_id = new.workspace_id
        and s.effective_month = candidate_month
    ) and not exists (
      select 1 from public.p7_trainer_month_closings tc
      where tc.workspace_id = new.workspace_id
        and tc.effective_month = candidate_month
        and new.staff_user_id = any(tc.covered_trainers)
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
end
$fn$;
alter function app_private.p7_route_closed_period() owner to postgres;

-- Monthly results after a trainer closing are refused with p7_ledger_immutable until Q1 is answered (A-REVIEW #3).
-- Runs inside record_monthly_quality's p7_lock_period fence; takes p7_points_pay_lock last.
create or replace function app_private.p7_guard_paid_quality_month()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := (new.month || '-01')::date;
begin
  perform app_private.p7_points_pay_lock(new.trainer_id);
  if app_private.p7_points_are_paid(new.trainer_id, v_month)
    or exists (
      select 1 from public.p7_trainer_month_closings tc
      where tc.workspace_id = new.workspace_id
        and tc.effective_month = v_month
        and new.trainer_id = any(tc.covered_trainers)
    ) then
    raise exception 'p7_ledger_immutable' using errcode = '23514';
  end if;
  return new;
end
$$;
alter function app_private.p7_guard_paid_quality_month() owner to postgres;
revoke all on function app_private.p7_guard_paid_quality_month() from public, anon, authenticated, service_role;

/* ------------------------- 7. lineage, payable total, rows, set_value, po */

-- Mark stands beside lineage.points, never inside (v2 §10.1 & A-REVIEW #2):
--   - Trainer under active same-month-v1 (pay.points_month = p_month): top-level points_rule & points_month (also when no_value).
--   - Elsewhere: top-level points_elsewhere = pay.points_month and NO points key.
--   - Sales & legacy months: byte-for-byte identical to tp-lab-37.
create or replace function app_private.p7_payroll_lineage(
  p_employee_id uuid,
  p_month date
) returns jsonb
language sql
stable
set search_path = ''
as $$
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
  )
  || case
      when pay.points_month = p_month
        and exists (select 1 from public.staff_profiles sp where sp.user_id = p_employee_id and sp.role = 'trainer'::public.staff_role)
      then jsonb_build_object('points_rule', 'same-month-v1', 'points_month', pay.points_month)
      else '{}'::jsonb
    end
  || case pay.status
      when 'ready' then jsonb_build_object('points', app_private.p7_points_pay_json(pay))
      when 'no_value' then '{}'::jsonb
      when 'elsewhere' then jsonb_build_object('points_elsewhere', pay.points_month)
      else jsonb_build_object('points', jsonb_build_object('status', pay.status))
    end
  from public.p7_salary_revisions s
  cross join lateral app_private.p7_points_pay_for_salary(array[p_employee_id], p_month) pay
  where s.employee_id = p_employee_id and s.effective_month = p_month
  order by s.revision desc limit 1;
$$;
alter function app_private.p7_payroll_lineage(uuid, date) owner to postgres;
revoke all on function app_private.p7_payroll_lineage(uuid, date) from public, anon, authenticated, service_role;

-- One shared block check used by both p7_payable_total and p7_payroll_rows (A-REVIEW #9):
-- For a trainer whose points month IS the salary month (points_month = salary_month),
-- block with points_month_open until that month has ended in Cairo, even when status = 'no_value'.
-- Sales and legacy M-1 months have points_month <> salary_month, so their behavior is unchanged.
create or replace function app_private.p7_salary_blocked(
  p_currency text,
  p_pay app_private.p7_points_pay_row
) returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_currency is null then 'no_salary'
    when (p_pay).status in ('open', 'waiting') then 'points_month_open'
    when (p_pay).points_month = (p_pay).salary_month
      and (p_pay).points_month >= app_private.p7_month_for_trigger(statement_timestamp())
      then 'points_month_open'
    when (p_pay).status = 'ready' and (p_pay).incentive_minor > 0
      and (p_pay).currency is distinct from p_currency then 'currency'
  end
$$;
alter function app_private.p7_salary_blocked(text, app_private.p7_points_pay_row) owner to postgres;
revoke all on function app_private.p7_salary_blocked(text, app_private.p7_points_pay_row) from public, anon, authenticated, service_role;

create or replace function app_private.p7_payable_total(
  p_employee_id uuid,
  p_month date,
  p_base bigint,
  p_currency text
) returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  pay app_private.p7_points_pay_row;
  blocked text;
begin
  select * into pay from app_private.p7_points_pay_for_salary(array[p_employee_id], p_month);
  blocked := app_private.p7_salary_blocked(p_currency, pay);
  -- Paying before the points are final would lose them for good: this salary can never change afterwards.
  if blocked = 'points_month_open' then
    raise exception 'points_month_open' using errcode = '23514', detail = pay.points_month::text;
  elsif blocked = 'currency' then
    raise exception 'payroll_currency_mismatch' using errcode = '23514', detail = 'points';
  end if;
  return app_private.p7_salary_sum(p_employee_id, p_month, p_base, p_currency, pay);
end
$$;
alter function app_private.p7_payable_total(uuid, date, bigint, text) owner to postgres;
revoke all on function app_private.p7_payable_total(uuid, date, bigint, text) from public, anon, authenticated, service_role;

create or replace function app_private.p7_payroll_rows(
  p_employee_ids uuid[],
  p_month date
) returns table (employee_id uuid, state jsonb)
language sql
stable
set search_path = ''
as $$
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
    'points', case
      when a.id is not null and f.lineage ? 'points' then (f.lineage -> 'points') || '{"status":"paid"}'::jsonb
      when a.id is not null and f.lineage ? 'points_elsewhere' then jsonb_build_object(
        'status', 'elsewhere', 'points_month', f.lineage ->> 'points_elsewhere')
      when a.id is not null then null
      when (pay).status = 'no_value' then null
      else app_private.p7_points_pay_json(pay) end,
    'blocked', case when a.id is null then app_private.p7_salary_blocked(s.currency, pay) end,
    'total_minor', case when a.id is not null then a.amount_minor::text when s.id is null then null
      else app_private.p7_salary_sum((pay).employee_id, p_month, s.amount_minor, s.currency, pay)::text end
  )
  from app_private.p7_points_pay_for_salary(p_employee_ids, p_month) pay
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

-- Earliest month = month after last approved salary's source month (with or without value; v2 §10.3 & A-REVIEW 9.3),
-- and for a trainer under the active rule never before F (A-REVIEW #5).
-- Currency check uses coalesce(p7_salary_month_of, p_effective_month) (v2 §10.4).
create or replace function public.p7_set_point_value(
  p_employee_id uuid,
  p_effective_month date,
  p_amount_minor bigint,
  p_currency text,
  p_expected_revision integer,
  p_idempotency_key uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  request_hash bytea;
  prior public.p7_point_values%rowtype;
  next_revision integer;
  last_source date;
  earliest date;
  trainer_first date;
  policy_active boolean;
  is_trainer boolean;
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

  select max(app_private.p7_approval_source_month(a.effective_month, s.lineage))
    into last_source
  from public.p7_payroll_approvals a
  join public.p7_payroll_snapshots s on s.id = a.snapshot_id
  where a.employee_id = p_employee_id;

  if last_source is not null then
    earliest := (last_source + interval '1 month')::date;
  end if;

  select coalesce((select p.trainer_same_month from app_private.p7_pay_month_policy p where p.only_row), false),
         exists (select 1 from public.staff_profiles s where s.user_id = p_employee_id and s.role = 'trainer'::public.staff_role)
    into policy_active, is_trainer;

  if policy_active and is_trainer then
    trainer_first := app_private.p7_trainer_same_month_start(p_employee_id);
    if trainer_first is not null then
      earliest := greatest(coalesce(earliest, trainer_first), trainer_first);
    end if;
  end if;

  if earliest is not null and p_effective_month < earliest then
    return jsonb_build_object('status', 'already_paid', 'earliest', earliest);
  end if;

  salary_currency := app_private.p7_salary_currency(
    p_employee_id,
    coalesce(app_private.p7_salary_month_of(p_employee_id, p_effective_month), p_effective_month)
  );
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
end
$$;
alter function public.p7_set_point_value(uuid, date, bigint, text, integer, uuid) owner to postgres;
revoke all on function public.p7_set_point_value(uuid, date, bigint, text, integer, uuid) from public, anon, service_role;
grant execute on function public.p7_set_point_value(uuid, date, bigint, text, integer, uuid) to authenticated;

-- Joins approvals by their recorded source month per person (never arithmetic, never an elsewhere approval) (v2 §10.4).
-- Shape stays unchanged; sales' answers remain equal as text.
create or replace function public.po_points_pay(
  p_points_month date,
  p_employee_ids uuid[] default null,
  p_trial_minor bigint default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ids uuid[];
  result jsonb;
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
  select coalesce(jsonb_agg(case when paid.approval_id is null then app_private.p7_points_pay_json(pay)
      else coalesce(paid.lineage -> 'points', app_private.p7_points_pay_json(pay)
        || '{"value_id":null,"value_minor":null,"own_minor":"0","older":[],"incentive_minor":"0","stopped_minor":"0"}'::jsonb)
        || '{"status":"paid"}'::jsonb end
      || jsonb_build_object('user_id', (pay).employee_id) order by (pay).employee_id), '[]'::jsonb)
    into result
  from app_private.p7_points_pay(ids, p_points_month, p_trial_minor) pay
  left join lateral (
    select a.id as approval_id, f.lineage
    from public.p7_payroll_approvals a
    join public.p7_payroll_snapshots f on f.id = a.snapshot_id
    where a.employee_id = (pay).employee_id
      and not (f.lineage ? 'points_elsewhere')
      and app_private.p7_approval_source_month(a.effective_month, f.lineage) = p_points_month
    order by (f.lineage ? 'points') desc, a.effective_month desc, a.id desc
    limit 1
  ) paid on true;

  return jsonb_build_object('status', 'ok', 'points_month', p_points_month, 'trial', p_trial_minor is not null, 'rows', result);
end
$$;
alter function public.po_points_pay(date, uuid[], bigint) owner to postgres;
revoke all on function public.po_points_pay(date, uuid[], bigint) from public, anon, service_role;
grant execute on function public.po_points_pay(date, uuid[], bigint) to authenticated;

/* --------------------------------- 8. trainer closing & workspace close sync */

-- Closes a single gym+month for covered trainers only, following the exact same settling
-- and lock order as p7_close_month (p7-checkin-delay-run -> evaluate -> p7_lock_period -> insert).
create function app_private.p7_close_trainer_month(
  p_workspace_id uuid,
  p_month date,
  p_actor uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  closing_id uuid;
  existing_snap uuid;
  totals jsonb;
  split jsonb;
  covered uuid[];
  watermark timestamptz;
  month_start timestamptz;
  month_end timestamptz;
  unsettled integer := 0;
  waiting integer := 0;
  held_covers integer := 0;
begin
  if p_workspace_id is null or p_month is null or extract(day from p_month) <> 1
    or p_month >= app_private.p7_month_for_trigger(statement_timestamp()) then
    return jsonb_build_object('status', 'invalid_period');
  end if;

  if not exists (
    select 1 from public.p7_trainer_month_closings tc
    where tc.workspace_id = p_workspace_id and tc.effective_month = p_month
  ) and not exists (
    select 1 from public.p7_month_snapshots s
    where s.workspace_id = p_workspace_id and s.effective_month = p_month
  ) then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-checkin-delay-run', 0));
    month_start := p_month::timestamp at time zone 'Africa/Cairo';
    month_end := (p_month + interval '1 month')::timestamp at time zone 'Africa/Cairo';
    perform app_private.p7_evaluate_checkins(p_workspace_id, month_end, 5000);

    select count(*) into unsettled
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'checkin'
      and rw.responsible_trainer_id is not null
      and not rw.pre_install_unbilled
      and rw.deadline_at < month_end
      and rw.deadline_at >= (select e.starts_at from app_private.p7_checkin_evaluator e)
      and rw.deduction_entry_id is null
      and not exists (
        select 1 from app_private.p7_checkin_evaluations v
        where v.workspace_id = rw.workspace_id and v.window_id = rw.id and v.outcome <> 'failed'
      )
      and not (
        rw.ended_at is not null
        and rw.end_reason = 'answered'
        and app_private.p7_checkin_answered_in_time(rw.workspace_id, rw.task_id, rw.deadline_at)
      )
      and not (
        rw.ended_at is not null
        and rw.ended_at <= rw.deadline_at
        and rw.missed_at is null
        and (
          rw.end_reason <> 'answered'
          or exists (
            select 1 from app_private.checkin_followups f
            where f.workspace_id = rw.workspace_id
              and f.assignment_id = rw.task_id
              and f.state = 'rejected'
              and (
                f.reported_by is distinct from rw.responsible_trainer_id
                or exists (
                  select 1 from public.p7_adjustment_entries e
                  where e.workspace_id = rw.workspace_id
                    and e.source_key = app_private.uuid_from_md5('reject:' || rw.workspace_id::text || ':' || rw.task_id::text || ':' || f.reported_by::text)
                )
              )
          )
        )
      );

    select count(*) into waiting
    from app_private.checkin_followups f
    join app_private.responsibility_windows rw
      on rw.workspace_id = f.workspace_id
     and rw.task_kind = 'checkin'
     and rw.task_id = f.assignment_id
     and rw.end_reason = 'answered'
    where f.workspace_id = p_workspace_id
      and f.state = 'reported'
      and rw.deadline_at is not null
      and f.reported_at <= rw.deadline_at
      and rw.deadline_at < month_end
      and rw.deadline_at >= month_start;

    select count(*) into held_covers
    from app_private.checkin_coverage_claims cl
    where cl.workspace_id = p_workspace_id
      and cl.status = 'held'
      and cl.claim_month <= p_month;
  end if;

  perform app_private.p7_lock_period(p_workspace_id, p_month);
  if p_actor is not null and (p_actor is distinct from auth.uid() or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null)) then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  select tc.id into closing_id
  from public.p7_trainer_month_closings tc
  where tc.workspace_id = p_workspace_id and tc.effective_month = p_month
  for update;
  if closing_id is not null then
    return jsonb_build_object('status', 'finalized', 'closing_id', closing_id, 'effective_month', p_month);
  end if;

  select s.id into existing_snap
  from public.p7_month_snapshots s
  where s.workspace_id = p_workspace_id and s.effective_month = p_month
  for share;
  if existing_snap is not null then
    return jsonb_build_object('status', 'finalized', 'snapshot_id', existing_snap, 'effective_month', p_month);
  end if;

  month_start := p_month::timestamp at time zone 'Africa/Cairo';
  month_end := (p_month + interval '1 month')::timestamp at time zone 'Africa/Cairo';
  watermark := clock_timestamp();

  -- Covered trainers (v2 §10.5): every trainer with membership overlapping [month_start, month_end)
  -- or with a point line in (workspace, month) at <= watermark.
  select coalesce(array_agg(distinct t.u order by t.u), '{}'::uuid[])
    into covered
  from (
    select m.user_id as u
    from public.workspace_memberships m
    join public.staff_profiles sp on sp.user_id = m.user_id and sp.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id
      and m.granted_at < month_end
      and (m.revoked_at is null or m.revoked_at >= month_start)
    union
    select l.staff_user_id as u
    from app_private.p7_point_lines l
    join public.staff_profiles sp on sp.user_id = l.staff_user_id and sp.role = 'trainer'::public.staff_role
    where l.workspace_id = p_workspace_id
      and l.effective_month = p_month
      and l.recorded_at <= watermark
  ) t;

  with parts as (
    select l.staff_user_id, l.original_month, sum(l.points)::numeric(12,2) as points
    from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id
      and l.effective_month = p_month
      and l.recorded_at <= watermark
      and l.staff_user_id = any(covered)
    group by l.staff_user_id, l.original_month
  ), people as (
    select staff_user_id, sum(points)::numeric(10,2)::text as points,
      jsonb_object_agg(original_month::text, points::text) as months
    from parts group by staff_user_id
  )
  select coalesce(jsonb_object_agg(staff_user_id::text, points), '{}'::jsonb),
    coalesce(jsonb_object_agg(staff_user_id::text, months), '{}'::jsonb)
    into totals, split
  from people;

  insert into public.p7_trainer_month_closings(
    workspace_id, effective_month, formula_version, source_watermark,
    totals, split, covered_trainers, closed_by
  ) values (
    p_workspace_id, p_month, 'p7-net-points-v1', watermark,
    totals, split, covered, p_actor
  )
  returning id into closing_id;

  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (
    p_actor, 'workforce.trainer_month_finalized', 'p7_trainer_month_closings', closing_id,
    p_workspace_id, jsonb_build_object('reference', 'p7-trainer-month:' || closing_id::text)
  );

  return jsonb_build_object('status', 'finalized', 'closing_id', closing_id, 'effective_month', p_month)
    || case when unsettled > 0 then jsonb_build_object('unsettled', unsettled) else '{}'::jsonb end
    || case when waiting > 0 then jsonb_build_object('waiting', waiting) else '{}'::jsonb end
    || case when held_covers > 0 then jsonb_build_object('held_covers', held_covers) else '{}'::jsonb end;
end
$fn$;
alter function app_private.p7_close_trainer_month(uuid, date, uuid) owner to postgres;
revoke all on function app_private.p7_close_trainer_month(uuid, date, uuid) from public, anon, authenticated, service_role;

-- Update p7_close_month so that if p7_trainer_month_closings already exists for (workspace, month),
-- the workspace snapshot copies covered trainers' totals & split verbatim from it (v2 §2 & §10.6).
create or replace function app_private.p7_close_month(
  p_workspace_id uuid,
  p_month date,
  p_actor uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  snapshot_id uuid;
  totals jsonb;
  split jsonb;
  watermark timestamptz;
  month_start timestamptz;
  month_end timestamptz;
  unsettled integer := 0;
  waiting integer := 0;
  held_covers integer := 0;
  tc public.p7_trainer_month_closings%rowtype;
begin
  if not exists (select 1 from public.p7_month_snapshots s
    where s.workspace_id = p_workspace_id and s.effective_month = p_month) then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-checkin-delay-run', 0));
    month_start := p_month::timestamp at time zone 'Africa/Cairo';
    month_end := (p_month + interval '1 month')::timestamp at time zone 'Africa/Cairo';
    perform app_private.p7_evaluate_checkins(p_workspace_id, month_end, 5000);

    select count(*) into unsettled
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'checkin'
      and rw.responsible_trainer_id is not null
      and not rw.pre_install_unbilled
      and rw.deadline_at < month_end
      and rw.deadline_at >= (select e.starts_at from app_private.p7_checkin_evaluator e)
      and rw.deduction_entry_id is null
      and not exists (
        select 1 from app_private.p7_checkin_evaluations v
        where v.workspace_id = rw.workspace_id and v.window_id = rw.id and v.outcome <> 'failed'
      )
      and not (
        rw.ended_at is not null
        and rw.end_reason = 'answered'
        and app_private.p7_checkin_answered_in_time(rw.workspace_id, rw.task_id, rw.deadline_at)
      )
      and not (
        rw.ended_at is not null
        and rw.ended_at <= rw.deadline_at
        and rw.missed_at is null
        and (
          rw.end_reason <> 'answered'
          or exists (
            select 1 from app_private.checkin_followups f
            where f.workspace_id = rw.workspace_id
              and f.assignment_id = rw.task_id
              and f.state = 'rejected'
              and (
                f.reported_by is distinct from rw.responsible_trainer_id
                or exists (
                  select 1 from public.p7_adjustment_entries e
                  where e.workspace_id = rw.workspace_id
                    and e.source_key = app_private.uuid_from_md5('reject:' || rw.workspace_id::text || ':' || rw.task_id::text || ':' || f.reported_by::text)
                )
              )
          )
        )
      );

    select count(*) into waiting
    from app_private.checkin_followups f
    join app_private.responsibility_windows rw
      on rw.workspace_id = f.workspace_id
     and rw.task_kind = 'checkin'
     and rw.task_id = f.assignment_id
     and rw.end_reason = 'answered'
    where f.workspace_id = p_workspace_id
      and f.state = 'reported'
      and rw.deadline_at is not null
      and f.reported_at <= rw.deadline_at
      and rw.deadline_at < month_end
      and rw.deadline_at >= month_start;

    select count(*) into held_covers
    from app_private.checkin_coverage_claims cl
    where cl.workspace_id = p_workspace_id
      and cl.status = 'held'
      and cl.claim_month <= p_month;
  end if;

  perform app_private.p7_lock_period(p_workspace_id, p_month);
  if p_actor is not null and (p_actor is distinct from auth.uid() or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null)) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  select s.id into snapshot_id from public.p7_month_snapshots s
    where s.workspace_id = p_workspace_id and s.effective_month = p_month for update;
  if snapshot_id is not null then
    return jsonb_build_object('status', 'finalized', 'snapshot_id', snapshot_id,
      'effective_month', p_month);
  end if;

  select * into tc
  from public.p7_trainer_month_closings c
  where c.workspace_id = p_workspace_id and c.effective_month = p_month;

  watermark := clock_timestamp();
  with parts as (
    select l.staff_user_id, l.original_month, sum(l.points)::numeric(12,2) as points
    from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id
      and l.effective_month = p_month
      and l.recorded_at <= watermark
      and (tc.id is null or not (l.staff_user_id = any(tc.covered_trainers)))
    group by l.staff_user_id, l.original_month
  ), people as (
    select staff_user_id, sum(points)::numeric(10,2)::text as points,
      jsonb_object_agg(original_month::text, points::text) as months
    from parts group by staff_user_id
  )
  select
    coalesce(jsonb_object_agg(staff_user_id::text, points), '{}'::jsonb) || coalesce(tc.totals, '{}'::jsonb),
    coalesce(jsonb_object_agg(staff_user_id::text, months), '{}'::jsonb) || coalesce(tc.split, '{}'::jsonb)
    into totals, split
  from people;

  insert into public.p7_month_snapshots(workspace_id, effective_month, formula_version,
    source_watermark, totals, split, finalized_by)
  values (p_workspace_id, p_month, 'p7-net-points-v1', watermark, totals, split, p_actor)
  returning id into snapshot_id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id,
    workspace_id, details)
  values (p_actor, 'workforce.month_finalized', 'p7_month_snapshots', snapshot_id,
    p_workspace_id, jsonb_build_object('reference', 'p7-month:' || snapshot_id::text));
  return jsonb_build_object('status', 'finalized', 'snapshot_id', snapshot_id,
    'effective_month', p_month)
    || case when unsettled > 0 then jsonb_build_object('unsettled', unsettled) else '{}'::jsonb end
    || case when waiting > 0 then jsonb_build_object('waiting', waiting) else '{}'::jsonb end
    || case when held_covers > 0 then jsonb_build_object('held_covers', held_covers) else '{}'::jsonb end;
end
$fn$;
alter function app_private.p7_close_month(uuid, date, uuid) owner to postgres;
revoke all on function app_private.p7_close_month(uuid, date, uuid) from public, anon, authenticated, service_role;
grant execute on function app_private.p7_close_month(uuid, date, uuid) to postgres;

-- Hourly trainer closing job procedure: commits after each gym+month (A-REVIEW #6 & A-SQL-REVIEW #1).
-- Built like p7_checkin_delay_run: no outer exception block, inner block rolls a failing gym back alone,
-- and COMMIT runs outside any exception block.
-- Note: PostgreSQL forbids SET clauses on procedures that execute COMMIT; all identifiers are schema-qualified.
create procedure app_private.p7_close_trainer_due_months_run(p_day date default null)
language plpgsql
as $$
declare
  run_lock constant bigint := pg_catalog.hashtextextended('p7-trainer-month-close-run', 0);
  v_active boolean := false;
  v_start_month date;
  v_day date;
  v_newest date;
  v_rec record;
begin
  if not pg_catalog.pg_try_advisory_lock(run_lock) then
    return;
  end if;

  select p.trainer_same_month, p.rule_start_month
    into v_active, v_start_month
  from app_private.p7_pay_month_policy p
  where p.only_row;

  if coalesce(v_active, false) then
    v_day := coalesce(p_day, (pg_catalog.statement_timestamp() at time zone 'Africa/Cairo')::date);
    v_newest := (pg_catalog.date_trunc('month', v_day::timestamp) - interval '1 month')::date;

    for v_rec in
      select w.id as workspace_id, m::date as month
      from public.workspaces w
      cross join lateral pg_catalog.generate_series(
        greatest(
          pg_catalog.date_trunc('month', w.created_at at time zone 'Africa/Cairo')::date,
          coalesce(v_start_month, date '2026-12-01')
        )::timestamp,
        v_newest::timestamp,
        interval '1 month'
      ) m
      where not exists (
        select 1 from public.p7_month_snapshots s
        where s.workspace_id = w.id and s.effective_month = m::date
      ) and not exists (
        select 1 from public.p7_trainer_month_closings tc
        where tc.workspace_id = w.id and tc.effective_month = m::date
      )
      order by 2, 1
    loop
      begin
        perform app_private.p7_close_trainer_month(v_rec.workspace_id, v_rec.month, null);
      exception when others then
        raise warning 'p7_close_trainer_due_months_run % %: %', v_rec.workspace_id, v_rec.month, sqlerrm;
      end;
      commit;
    end loop;
  end if;

  perform pg_catalog.pg_advisory_unlock(run_lock);
end
$$;
alter procedure app_private.p7_close_trainer_due_months_run(date) owner to postgres;
revoke all on procedure app_private.p7_close_trainer_due_months_run(date) from public, anon, authenticated, service_role;

/* ----------------------------------------------------- 9. preflight checks */

-- Internal read-only preflight rows (used by public.po_pay_month_preflight and 021700 activation guard).
-- Cases (v2 §10.7 + A-REVIEW #4):
--   (a) stranded_a: last old approval L -> P = L belongs to no salary under same-month-v1.
--       Blocks if P still runs (whatever net/value) OR (net > 0 and has_value).
--       Net <= 0 on ended month is listed with blocks = false.
--   (b) unvalued_approved_b: old approval A without lineage ? 'points' whose P = A - 1 has net > 0.
--       Information only (blocks = false).
--   (c) unrevised_source_c: trainer with positive net in unconsumed P (>= F or F is null),
--       unapproved salary revision in P + 1, and NO salary revision in P
--       (the running month counts too, e.g., December points with January salary set and December not).
--       Blocks if has_value; listed without amount if no value.
create function app_private.p7_pay_month_preflight_rows()
returns table (
  employee_id uuid,
  display_name text,
  month date,
  kind text,
  net_points numeric(12,2),
  has_value boolean,
  value_minor bigint,
  currency text,
  blocks boolean
)
language sql
stable
set search_path = ''
as $$
  with cur as (
    select app_private.p7_month_for_trigger(statement_timestamp()) as cur_month
  ), trainers as (
    select sp.user_id as id, sp.display_name,
      app_private.p7_trainer_same_month_start(sp.user_id) as first_month
    from public.staff_profiles sp
    where sp.role = 'trainer'::public.staff_role
  ), nets as (
    select l.staff_user_id as id, l.effective_month as month, sum(l.points)::numeric(12,2) as net_points
    from app_private.p7_point_lines l
    join trainers t on t.id = l.staff_user_id
    group by l.staff_user_id, l.effective_month
  ), raw_cases as (
    -- (a) Stranded month L = F - 1
    select
      t.id as employee_id,
      t.display_name,
      (t.first_month - interval '1 month')::date as month,
      'stranded_a'::text as kind,
      coalesce(n.net_points, 0::numeric(12,2)) as net_points,
      ((t.first_month - interval '1 month')::date >= cur.cur_month) as still_running
    from trainers t
    cross join cur
    left join nets n on n.id = t.id and n.month = (t.first_month - interval '1 month')::date
    where t.first_month is not null
      and not app_private.p7_points_are_paid(t.id, (t.first_month - interval '1 month')::date)

    union all

    -- (b) Old approval without value whose old source month (A - 1) has positive net
    select
      t.id as employee_id,
      t.display_name,
      (a.effective_month - interval '1 month')::date as month,
      'unvalued_approved_b'::text as kind,
      n.net_points,
      false as still_running
    from trainers t
    join public.p7_payroll_approvals a on a.employee_id = t.id
    join public.p7_payroll_snapshots s on s.id = a.snapshot_id
    join nets n on n.id = t.id and n.month = (a.effective_month - interval '1 month')::date
    where coalesce(s.lineage ->> 'points_rule', '') <> 'same-month-v1'
      and not (s.lineage ? 'points')
      and n.net_points > 0

    union all

    -- (c) Positive net in P (>= F or F is null), unconsumed, salary revision exists in P + 1 (unapproved), none in P
    select
      t.id as employee_id,
      t.display_name,
      n.month,
      'unrevised_source_c'::text as kind,
      n.net_points,
      false as still_running
    from trainers t
    join nets n on n.id = t.id
    where n.net_points > 0
      and (t.first_month is null or n.month >= t.first_month)
      and not app_private.p7_points_are_paid(t.id, n.month)
      and exists (
        select 1 from public.p7_salary_revisions r
        where r.employee_id = t.id and r.effective_month = (n.month + interval '1 month')::date
      )
      and not exists (
        select 1 from public.p7_payroll_approvals a
        where a.employee_id = t.id and a.effective_month = (n.month + interval '1 month')::date
      )
      and not exists (
        select 1 from public.p7_salary_revisions r
        where r.employee_id = t.id and r.effective_month = n.month
      )
  )
  select
    rc.employee_id,
    rc.display_name,
    rc.month,
    rc.kind,
    rc.net_points,
    (coalesce(v.amount_minor, 0) > 0) as has_value,
    nullif(v.amount_minor, 0) as value_minor,
    case when coalesce(v.amount_minor, 0) > 0 then v.currency
      else app_private.p7_salary_currency(rc.employee_id, rc.month) end as currency,
    case
      when rc.kind = 'stranded_a' then rc.still_running or (rc.net_points > 0 and coalesce(v.amount_minor, 0) > 0)
      when rc.kind = 'unrevised_source_c' then (rc.net_points > 0 and coalesce(v.amount_minor, 0) > 0)
      else false
    end as blocks
  from raw_cases rc
  left join lateral (
    select r.amount_minor, r.currency
    from public.p7_point_values r
    where r.employee_id = rc.employee_id and r.effective_month <= rc.month
    order by r.effective_month desc, r.revision desc
    limit 1
  ) v on true
  order by rc.month, rc.employee_id, rc.kind
$$;
alter function app_private.p7_pay_month_preflight_rows() owner to postgres;
revoke all on function app_private.p7_pay_month_preflight_rows() from public, anon, authenticated, service_role;

create function public.po_pay_month_preflight()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
  v_will_close jsonb;
  v_blocking integer;
  v_start_month date;
  v_newest date;
begin
  perform app_private.p7_require_platform_owner();

  select coalesce(p.rule_start_month, date '2026-12-01') into v_start_month
  from app_private.p7_pay_month_policy p
  where p.only_row;
  v_start_month := coalesce(v_start_month, date '2026-12-01');
  v_newest := (app_private.p7_month_for_trigger(statement_timestamp()) - interval '1 month')::date;

  select
    coalesce(jsonb_agg(jsonb_build_object(
      'employee_id', r.employee_id,
      'display_name', r.display_name,
      'month', r.month,
      'kind', r.kind,
      'net_points', r.net_points::text,
      'has_value', r.has_value,
      'value_minor', r.value_minor::text,
      'currency', r.currency,
      'blocks', r.blocks
    ) order by r.month, r.employee_id, r.kind), '[]'::jsonb),
    count(*) filter (where r.blocks)
    into v_rows, v_blocking
  from app_private.p7_pay_month_preflight_rows() r;

  select coalesce(jsonb_agg(jsonb_build_object(
    'workspace_id', w.id,
    'workspace_name', w.name,
    'month', m::date
  ) order by m::date, w.id), '[]'::jsonb)
    into v_will_close
  from public.workspaces w
  cross join lateral generate_series(
    greatest(
      date_trunc('month', w.created_at at time zone 'Africa/Cairo')::date,
      v_start_month
    )::timestamp,
    v_newest::timestamp,
    interval '1 month'
  ) m
  where not exists (
    select 1 from public.p7_month_snapshots s
    where s.workspace_id = w.id and s.effective_month = m::date
  ) and not exists (
    select 1 from public.p7_trainer_month_closings tc
    where tc.workspace_id = w.id and tc.effective_month = m::date
  );

  return jsonb_build_object(
    'status', 'ok',
    'rule_start_month', v_start_month,
    'blocking_count', coalesce(v_blocking, 0),
    'rows', v_rows,
    'will_close', v_will_close
  );
end
$$;
alter function public.po_pay_month_preflight() owner to postgres;
revoke all on function public.po_pay_month_preflight() from public, anon, service_role;
grant execute on function public.po_pay_month_preflight() to authenticated;

notify pgrst, 'reload schema';
