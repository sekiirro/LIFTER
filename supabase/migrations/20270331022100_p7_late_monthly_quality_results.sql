-- Q1 (Ibrahim, 2027-01-01): Monthly client results first posted after close count once in the new open month.
-- Preserves the source period (`month`, exposed as `original_month` in `p7_point_lines`) for audit.
-- Never reopens or rewrites closed payroll, never allows a second revision once the source month is closed/paid,
-- and never duplicates credits on retry (idempotency key check runs before routing).

alter table public.p7_monthly_quality_revisions
  add column effective_month date null
  constraint p7_monthly_quality_revisions_effective_month_check
    check (
      effective_month is null
      or (extract(day from effective_month) = 1 and effective_month >= (month || '-01')::date)
    );

create or replace view app_private.p7_point_lines as
select
  e.workspace_id,
  e.staff_user_id,
  e.id,
  'earned'::text as source,
  case e.rule_version
    when 'p7-activation-v1' then 'activation'::text
    when 'p7-plan-nutrition-v1' then 'plan_nutrition'::text
    when 'p7-plan-workout-v1' then 'plan_workout'::text
    when 'p7-checkin-coverage-v1' then 'checkin_coverage'::text
    when 'p7-sales-acquisition-v1' then 'acquisition'::text
    else 'other_earned'::text
  end as kind,
  e.points,
  e.effective_month,
  e.original_month,
  e.recorded_at
from public.p7_earned_points e
union all
select
  a.workspace_id,
  a.staff_user_id,
  a.id,
  'adjustment'::text as source,
  case
    when a.reversal_of_entry_id is not null and undone.reason_code = 'coverage_clawback' then 'coverage_restore'::text
    when a.reversal_of_entry_id is not null then 'dispute'::text
    when a.reason_code = 'coverage_clawback' then 'coverage_clawback'::text
    when a.reason_code = 'plan_delay' then 'plan_delay'::text
    when a.reason_code = 'checkin_delay' then 'checkin_delay'::text
    when a.reason_code = any (array['refund_reversal'::text, 'sales_acquisition_refund'::text]) then 'refund'::text
    else 'manual'::text
  end as kind,
  a.points,
  a.effective_month,
  coalesce(undone.original_month, undone.effective_month, a.original_month, a.effective_month) as original_month,
  a.recorded_at
from public.p7_adjustment_entries a
left join public.p7_adjustment_entries undone on undone.id = a.reversal_of_entry_id
union all
select
  q.workspace_id,
  q.trainer_id as staff_user_id,
  q.id,
  'quality'::text as source,
  'results'::text as kind,
  q.net_points as points,
  coalesce(q.effective_month, ((q.month || '-01'::text))::date) as effective_month,
  ((q.month || '-01'::text))::date as original_month,
  q.created_at as recorded_at
from (
  select distinct on (r.workspace_id, r.trainer_id, r.month, r.category)
    r.id, r.workspace_id, r.trainer_id, r.month, r.effective_month, r.net_points, r.created_at
  from public.p7_monthly_quality_revisions r
  order by r.workspace_id, r.trainer_id, r.month, r.category, r.revision desc
) q;

alter view app_private.p7_point_lines owner to postgres;

-- Guard the counting month (`effective_month`) against closed/paid periods, and refuse any revision > 1
-- once the source period (`month`) is closed or paid.
create or replace function app_private.p7_guard_paid_quality_month()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_month date := (new.month || '-01')::date;
  v_effective_month date := coalesce(new.effective_month, v_source_month);
begin
  perform app_private.p7_points_pay_lock(new.trainer_id);

  if app_private.p7_points_are_paid(new.trainer_id, v_effective_month)
    or exists (
      select 1 from public.p7_month_snapshots s
      where s.workspace_id = new.workspace_id
        and s.effective_month = v_effective_month
    )
    or exists (
      select 1 from public.p7_trainer_month_closings tc
      where tc.workspace_id = new.workspace_id
        and tc.effective_month = v_effective_month
        and new.trainer_id = any(tc.covered_trainers)
    ) then
    raise exception 'p7_ledger_immutable' using errcode = '23514';
  end if;

  if new.revision > 1 and (
    app_private.p7_points_are_paid(new.trainer_id, v_source_month)
    or exists (
      select 1 from public.p7_month_snapshots s
      where s.workspace_id = new.workspace_id
        and s.effective_month = v_source_month
    )
    or exists (
      select 1 from public.p7_trainer_month_closings tc
      where tc.workspace_id = new.workspace_id
        and tc.effective_month = v_source_month
        and new.trainer_id = any(tc.covered_trainers)
    )
  ) then
    raise exception 'p7_ledger_immutable' using errcode = '23514';
  end if;

  return new;
end
$$;
alter function app_private.p7_guard_paid_quality_month() owner to postgres;
revoke all on function app_private.p7_guard_paid_quality_month() from public, anon, authenticated, service_role;

-- Q1: First-posted monthly results after close route once into the new open month while preserving `month`
-- as the source period. Any subsequent revision for a closed/paid source period is refused (`23514`).
create or replace function public.record_monthly_quality(
  p_workspace_id uuid,
  p_trainer_id uuid,
  p_month text,
  p_category text,
  p_positive_count integer,
  p_negative_count integer default 0,
  p_positive_weight numeric default null,
  p_negative_weight numeric default null,
  p_idempotency_key text default null,
  p_expected_revision integer default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  v_pos_weight numeric(10,2);
  v_neg_weight numeric(10,2);
  v_net_points numeric(10,2);
  v_current_rev integer;
  v_next_rev integer;
  v_key text;
  v_request_hash bytea;
  v_month_date date;
  v_source_closed boolean;
  v_candidate date;
  v_effective_month date;
  v_attempt integer;
  v_existing record;
  v_row record;
begin
  perform app_private.p7_require_quality_actor(p_workspace_id, actor, false);

  if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) not between 1 and 200
    or p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'invalid_idempotency_or_revision' using errcode = '22023';
  end if;
  if p_month is null or p_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'invalid_month_format' using errcode = '22023';
  end if;
  if p_category is null or p_category not in ('transformation', 'feedback') then
    raise exception 'invalid_category' using errcode = '22023';
  end if;
  if p_positive_count is null or p_positive_count < 0 then
    raise exception 'invalid_count' using errcode = '22023';
  end if;
  if p_negative_count is null or p_negative_count < 0 then
    raise exception 'invalid_count' using errcode = '22023';
  end if;
  if p_category = 'transformation' and p_negative_count <> 0 then
    raise exception 'transformation_negative_count_forbidden' using errcode = '22023';
  end if;

  perform app_private.p7_require_quality_trainer(p_workspace_id, p_trainer_id, false);

  if p_positive_weight is not null and (
    p_positive_weight::text in ('NaN', 'Infinity', '-Infinity')
    or p_positive_weight < -99999999.99 or p_positive_weight > 99999999.99
  ) then
    raise exception 'invalid_positive_weight' using errcode = '22023';
  end if;
  if p_positive_weight is not null and scale(p_positive_weight) > 2 then
    raise exception 'positive_weight_scale_exceeded' using errcode = '22023';
  end if;
  if p_negative_weight is not null and (
    p_negative_weight::text in ('NaN', 'Infinity', '-Infinity')
    or p_negative_weight < -99999999.99 or p_negative_weight > 99999999.99
  ) then
    raise exception 'invalid_negative_weight' using errcode = '22023';
  end if;
  if p_negative_weight is not null and scale(p_negative_weight) > 2 then
    raise exception 'negative_weight_scale_exceeded' using errcode = '22023';
  end if;

  v_key := p_idempotency_key;
  v_month_date := (p_month || '-01')::date;
  v_request_hash := extensions.digest(convert_to(jsonb_build_array(
    1, 'record_monthly_quality', p_workspace_id, p_trainer_id, p_month, p_category,
    p_positive_count, p_negative_count,
    case when p_positive_weight is null then null
      else to_char(round(p_positive_weight, 2), 'FM999999990.00') end,
    case when p_negative_weight is null then null
      else to_char(round(p_negative_weight, 2), 'FM999999990.00') end,
    p_expected_revision
  )::text, 'UTF8'), 'sha256');

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'p7-quality-key:' || p_workspace_id::text || ':' || v_key, 0
  ));
  perform app_private.p7_require_quality_actor(p_workspace_id, actor, false);
  perform app_private.p7_require_quality_trainer(p_workspace_id, p_trainer_id, false);

  select * into v_existing
  from public.p7_monthly_quality_revisions
  where workspace_id = p_workspace_id and idempotency_key = v_key;

  if v_existing.id is not null then
    perform app_private.p7_require_quality_actor(p_workspace_id, actor, true);
    perform app_private.p7_require_quality_trainer(p_workspace_id, p_trainer_id, true);
    if v_existing.request_hash is distinct from v_request_hash then
      raise exception 'idempotency_conflict: arguments diverged for key %', v_key using errcode = '23505';
    end if;
    return jsonb_build_object(
      'id', v_existing.id,
      'workspace_id', v_existing.workspace_id,
      'trainer_id', v_existing.trainer_id,
      'month', v_existing.month,
      'effective_month', to_char(coalesce(v_existing.effective_month, (v_existing.month || '-01')::date), 'YYYY-MM'),
      'category', v_existing.category,
      'revision', v_existing.revision,
      'positive_count', v_existing.positive_count,
      'negative_count', v_existing.negative_count,
      'positive_weight', to_char(v_existing.positive_weight, 'FM999999990.00'),
      'negative_weight', to_char(v_existing.negative_weight, 'FM999999990.00'),
      'net_points', to_char(v_existing.net_points, 'FM999999990.00'),
      'idempotency_key', v_existing.idempotency_key,
      'created_at', v_existing.created_at,
      'created_by', v_existing.created_by
    );
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    hashtext('p7_settings'),
    hashtext(format('%s:%s:%s', p_workspace_id, p_trainer_id, p_category))
  );
  perform app_private.p7_require_quality_actor(p_workspace_id, actor, false);
  perform app_private.p7_require_quality_trainer(p_workspace_id, p_trainer_id, false);

  if p_category = 'transformation' then
    if p_positive_weight is not null then
      v_pos_weight := round(p_positive_weight, 2);
    else
      select positive_weight into v_pos_weight
      from public.p7_trainer_quality_settings
      where workspace_id = p_workspace_id and trainer_id = p_trainer_id and category = 'transformation'
      order by revision desc
      limit 1;
      if v_pos_weight is null then v_pos_weight := 1.00; end if;
    end if;
    v_neg_weight := 0.00;
  else
    if p_positive_weight is not null then
      v_pos_weight := round(p_positive_weight, 2);
    else
      select positive_weight into v_pos_weight
      from public.p7_trainer_quality_settings
      where workspace_id = p_workspace_id and trainer_id = p_trainer_id and category = 'feedback'
      order by revision desc
      limit 1;
      if v_pos_weight is null then v_pos_weight := 1.00; end if;
    end if;
    if p_negative_weight is not null then
      v_neg_weight := round(p_negative_weight, 2);
    else
      select negative_weight into v_neg_weight
      from public.p7_trainer_quality_settings
      where workspace_id = p_workspace_id and trainer_id = p_trainer_id and category = 'feedback'
      order by revision desc
      limit 1;
      if v_neg_weight is null then v_neg_weight := -1.00; end if;
    end if;
  end if;

  v_net_points := round((p_positive_count * v_pos_weight) + (p_negative_count * v_neg_weight), 2);

  perform app_private.p7_require_quality_actor(p_workspace_id, actor, true);
  perform app_private.p7_require_quality_trainer(p_workspace_id, p_trainer_id, true);
  perform app_private.p7_lock_period(p_workspace_id, v_month_date);
  perform app_private.p7_require_quality_actor(p_workspace_id, actor, false);
  perform app_private.p7_require_quality_trainer(p_workspace_id, p_trainer_id, false);

  select coalesce(max(revision), 0) into v_current_rev
  from public.p7_monthly_quality_revisions
  where workspace_id = p_workspace_id
    and trainer_id = p_trainer_id
    and month = p_month
    and category = p_category;

  v_source_closed :=
    exists (
      select 1 from public.p7_month_snapshots s
      where s.workspace_id = p_workspace_id
        and s.effective_month = v_month_date
    )
    or exists (
      select 1 from public.p7_trainer_month_closings tc
      where tc.workspace_id = p_workspace_id
        and tc.effective_month = v_month_date
        and p_trainer_id = any(tc.covered_trainers)
    )
    or app_private.p7_points_are_paid(p_trainer_id, v_month_date);

  if v_source_closed then
    if v_current_rev > 0 then
      raise exception 'p7_ledger_immutable' using errcode = '23514';
    end if;
    if v_current_rev <> p_expected_revision then
      raise exception 'stale_revision: expected % but current is %', p_expected_revision, v_current_rev using errcode = '40001';
    end if;
    v_candidate := greatest(
      app_private.p7_month_for_trigger(clock_timestamp()),
      (v_month_date + interval '1 month')::date
    );
    for v_attempt in 1..120 loop
      perform app_private.p7_lock_period(p_workspace_id, v_candidate);
      perform app_private.p7_points_pay_lock(p_trainer_id);
      if not exists (
        select 1 from public.p7_month_snapshots s
        where s.workspace_id = p_workspace_id
          and s.effective_month = v_candidate
      ) and not exists (
        select 1 from public.p7_trainer_month_closings tc
        where tc.workspace_id = p_workspace_id
          and tc.effective_month = v_candidate
          and p_trainer_id = any(tc.covered_trainers)
      ) and not app_private.p7_points_are_paid(p_trainer_id, v_candidate) then
        v_effective_month := v_candidate;
        exit;
      end if;
      v_candidate := (v_candidate + interval '1 month')::date;
    end loop;
    if v_effective_month is null then
      raise exception 'p7_period_route_retry' using errcode = '40001';
    end if;
  else
    if v_current_rev <> p_expected_revision then
      raise exception 'stale_revision: expected % but current is %', p_expected_revision, v_current_rev using errcode = '40001';
    end if;
    v_effective_month := v_month_date;
  end if;

  v_next_rev := v_current_rev + 1;

  insert into public.p7_monthly_quality_revisions (
    workspace_id, trainer_id, month, effective_month, category, revision,
    positive_count, negative_count, positive_weight, negative_weight, net_points,
    idempotency_key, request_hash, created_by
  ) values (
    p_workspace_id, p_trainer_id, p_month, v_effective_month, p_category, v_next_rev,
    p_positive_count, p_negative_count, v_pos_weight, v_neg_weight, v_net_points,
    v_key, v_request_hash, actor
  ) returning * into v_row;

  insert into public.audit_events (
    actor_user_id, action, target_table, target_id, workspace_id, details
  ) values (
    actor, 'quality.revision_recorded', 'p7_monthly_quality_revisions',
    v_row.id, p_workspace_id,
    jsonb_build_object(
      'revision_id', v_row.id,
      'revision', v_next_rev,
      'month', p_month,
      'effective_month', to_char(v_effective_month, 'YYYY-MM'),
      'category', p_category
    )
  );

  return jsonb_build_object(
    'id', v_row.id,
    'workspace_id', v_row.workspace_id,
    'trainer_id', v_row.trainer_id,
    'month', v_row.month,
    'effective_month', to_char(v_effective_month, 'YYYY-MM'),
    'category', v_row.category,
    'revision', v_row.revision,
    'positive_count', v_row.positive_count,
    'negative_count', v_row.negative_count,
    'positive_weight', to_char(v_row.positive_weight, 'FM999999990.00'),
    'negative_weight', to_char(v_row.negative_weight, 'FM999999990.00'),
    'net_points', to_char(v_row.net_points, 'FM999999990.00'),
    'idempotency_key', v_row.idempotency_key,
    'created_at', v_row.created_at,
    'created_by', v_row.created_by
  );
end;
$$;

alter function public.record_monthly_quality(uuid,uuid,text,text,integer,integer,numeric,numeric,text,integer) owner to postgres;
revoke all on function public.record_monthly_quality(uuid,uuid,text,text,integer,integer,numeric,numeric,text,integer) from public, anon, service_role;
grant execute on function public.record_monthly_quality(uuid,uuid,text,text,integer,integer,numeric,numeric,text,integer) to authenticated;

notify pgrst, 'reload schema';
