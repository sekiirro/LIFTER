-- Undo for 20270331021600_p7_trainer_pay_month_machinery.sql (A-REVIEW #7 & A-SQL-REVIEW #2, #3).
-- Refuses if any approved salary carries points_rule or points_elsewhere, OR if any
-- p7_trainer_month_closings row's split differs from current app_private.p7_point_lines
-- for its covered_trainers. Otherwise drops all new objects and restores all 11 replaced
-- functions word for word to their exact tp-lab-37 definitions.

begin;

do $$
declare
  v_marked integer := 0;
  v_tc record;
  v_live_split jsonb;
begin
  select count(*) into v_marked
  from public.p7_payroll_approvals a
  join public.p7_payroll_snapshots s on s.id = a.snapshot_id
  where s.lineage ? 'points_rule' or s.lineage ? 'points_elsewhere';

  if v_marked > 0 then
    raise exception 'cannot_undo_pay_month_with_marked_approvals: % approved row(s)', v_marked
      using errcode = '23514';
  end if;

  if to_regclass('public.p7_trainer_month_closings') is not null then
    for v_tc in
      select tc.workspace_id, tc.effective_month, tc.split, tc.covered_trainers
      from public.p7_trainer_month_closings tc
      order by tc.effective_month, tc.workspace_id
    loop
      with parts as (
        select l.staff_user_id, l.original_month, sum(l.points)::numeric(12,2) as points
        from app_private.p7_point_lines l
        where l.workspace_id = v_tc.workspace_id
          and l.effective_month = v_tc.effective_month
          and l.staff_user_id = any(v_tc.covered_trainers)
        group by l.staff_user_id, l.original_month
      ), people as (
        select staff_user_id, jsonb_object_agg(original_month::text, points::text) as months
        from parts
        group by staff_user_id
      )
      select coalesce(jsonb_object_agg(staff_user_id::text, months), '{}'::jsonb)
        into v_live_split
      from people;

      if v_live_split is distinct from v_tc.split then
        raise exception 'cannot_undo_pay_month_closing_drift: workspace=% month=%',
          v_tc.workspace_id, v_tc.effective_month
          using errcode = '23514';
      end if;
    end loop;
  end if;

  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'lifter-p7-trainer-month';
  end if;
end
$$;

-- Restore all 11 replaced functions word for word to their exact tp-lab-37 definitions.

create or replace function app_private.p7_points_pay(p_employee_ids uuid[], p_points_month date, p_trial_minor bigint default null)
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

create or replace function app_private.p7_points_are_paid(p_employee_id uuid, p_points_month date) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.p7_payroll_approvals a
    join public.p7_payroll_snapshots s on s.id = a.snapshot_id
    where a.employee_id = p_employee_id and a.effective_month = (p_points_month + interval '1 month')::date
      and s.lineage ? 'points')
$$;
alter function app_private.p7_points_are_paid(uuid, date) owner to postgres;
revoke all on function app_private.p7_points_are_paid(uuid, date) from public, anon, authenticated, service_role;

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

create or replace function app_private.p7_guard_paid_quality_month() returns trigger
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
alter function app_private.p7_payroll_lineage(uuid, date) owner to postgres;
revoke all on function app_private.p7_payroll_lineage(uuid, date) from public, anon, authenticated, service_role;

create or replace function app_private.p7_salary_blocked(p_currency text, p_pay app_private.p7_points_pay_row) returns text
language sql immutable set search_path = '' as $$
  select case when p_currency is null then 'no_salary'
    when (p_pay).status in ('open', 'waiting') then 'points_month_open'
    when (p_pay).status = 'ready' and (p_pay).incentive_minor > 0 and (p_pay).currency is distinct from p_currency then 'currency' end
$$;
alter function app_private.p7_salary_blocked(text, app_private.p7_points_pay_row) owner to postgres;
revoke all on function app_private.p7_salary_blocked(text, app_private.p7_points_pay_row) from public, anon, authenticated, service_role;

create or replace function app_private.p7_payable_total(p_employee_id uuid, p_month date, p_base bigint, p_currency text)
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

create or replace function public.p7_set_point_value(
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

create or replace function app_private.p7_payroll_rows(p_employee_ids uuid[], p_month date)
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

create or replace function public.po_points_pay(p_points_month date, p_employee_ids uuid[] default null, p_trial_minor bigint default null)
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

  watermark := clock_timestamp();
  with parts as (
    select l.staff_user_id, l.original_month, sum(l.points)::numeric(12,2) as points
    from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id and l.effective_month = p_month and l.recorded_at <= watermark
    group by l.staff_user_id, l.original_month
  ), people as (
    select staff_user_id, sum(points)::numeric(10,2)::text as points,
      jsonb_object_agg(original_month::text, points::text) as months
    from parts group by staff_user_id
  )
  select coalesce(jsonb_object_agg(staff_user_id::text, points), '{}'::jsonb),
    coalesce(jsonb_object_agg(staff_user_id::text, months), '{}'::jsonb)
    into totals, split from people;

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
revoke all on function app_private.p7_close_month(uuid, date, uuid) from public, anon, authenticated;
grant execute on function app_private.p7_close_month(uuid, date, uuid) to postgres;

-- Drop new objects in reverse dependency order
drop function if exists public.po_pay_month_preflight();
drop function if exists app_private.p7_pay_month_preflight_rows();
drop procedure if exists app_private.p7_close_trainer_due_months_run(date);
drop function if exists app_private.p7_close_trainer_month(uuid, date, uuid);
drop function if exists app_private.p7_points_pay_for_salary(uuid[], date);
drop function if exists app_private.p7_salary_month_of(uuid, date);
drop function if exists app_private.p7_points_month_of(uuid, date);
drop function if exists app_private.p7_trainer_same_month_start(uuid);
drop function if exists app_private.p7_approval_source_month(date, jsonb);
drop table if exists public.p7_trainer_month_closings;
drop table if exists app_private.p7_pay_month_policy;

delete from supabase_migrations.schema_migrations where version = '20270331021600';

notify pgrst, 'reload schema';

commit;
