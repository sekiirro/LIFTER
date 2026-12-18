-- TP-PO-1 (TP-BG-09/10): a Trainer reads their own points and compensation totals.
-- Totals only: no reasons, actors, strikes, other staff or money conversion of points.

create or replace function public.trainer_self_performance(p_workspace_id uuid, p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  closed_totals jsonb;
  is_closed boolean;
  result jsonb;
begin
  if actor is null or p_workspace_id is null
    or app_private.current_staff_role() is distinct from 'trainer'::public.staff_role
    or not app_private.has_workspace_access(p_workspace_id, 'coaching_work') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;

  select s.totals into closed_totals
  from public.p7_month_snapshots s
  where s.workspace_id = p_workspace_id and s.effective_month = p_month;
  is_closed := found;

  with entries as (
    select 'earned'::text as category, e.points
    from public.p7_earned_points e
    where e.workspace_id = p_workspace_id and e.effective_month = p_month
      and e.staff_user_id = actor
    union all
    select case
        when a.reason_code in ('refund_reversal', 'sales_acquisition_refund') then 'refundReversal'
        when a.reason_code = 'plan_delay' then 'planDelay'
        when a.reason_code = 'checkin_delay' then 'checkinDelay'
        else 'poAdjustment'
      end, a.points
    from public.p7_adjustment_entries a
    where a.workspace_id = p_workspace_id and a.effective_month = p_month
      and a.staff_user_id = actor
    union all
    select 'transformationFeedback', q.net_points::numeric(10,2)
    from public.p7_monthly_quality_effective q
    where q.workspace_id = p_workspace_id and q.month = to_char(p_month, 'YYYY-MM')
      and q.trainer_id = actor
  )
  select jsonb_build_object(
    'status', 'ok',
    'month', p_month,
    'closed', is_closed,
    'categories', jsonb_build_object(
      'earned', coalesce(sum(points) filter (where category = 'earned'), 0)::numeric(12,2)::text,
      'transformationFeedback',
        coalesce(sum(points) filter (where category = 'transformationFeedback'), 0)::numeric(12,2)::text,
      'planDelay', coalesce(sum(points) filter (where category = 'planDelay'), 0)::numeric(12,2)::text,
      'checkinDelay', coalesce(sum(points) filter (where category = 'checkinDelay'), 0)::numeric(12,2)::text,
      'refundReversal', coalesce(sum(points) filter (where category = 'refundReversal'), 0)::numeric(12,2)::text,
      'poAdjustment', coalesce(sum(points) filter (where category = 'poAdjustment'), 0)::numeric(12,2)::text
    ),
    -- A closed month is authoritative from its immutable snapshot.
    'total', coalesce((closed_totals ->> actor::text)::numeric, sum(points), 0)::numeric(12,2)::text
  ) into result
  from entries;
  return result;
end $$;

-- Salary is read for the exact month, as p7_create_payroll_snapshot does: the payroll
-- engine has no carry-forward. An approved month reports the reviewed snapshot.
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
    'approved', approval.id is not null,
    'approved_total_minor', approval.amount_minor::text
  );
end $$;

alter function public.trainer_self_performance(uuid, date) owner to postgres;
revoke all on function public.trainer_self_performance(uuid, date)
  from public, anon, authenticated, service_role;
grant execute on function public.trainer_self_performance(uuid, date) to authenticated;
alter function public.trainer_self_payroll(uuid, date) owner to postgres;
revoke all on function public.trainer_self_payroll(uuid, date)
  from public, anon, authenticated, service_role;
grant execute on function public.trainer_self_payroll(uuid, date) to authenticated;
notify pgrst, 'reload schema';
