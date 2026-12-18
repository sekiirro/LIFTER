-- Audit 2026-12, finding F4 (PO decision 2026-12-13): salary revisions and manual
-- payroll inputs stay allowed after a month is approved as paid, but the payroll
-- month read now flags each one written after the approval ("after_approval"),
-- so the screen can show that they are not part of the approved amount.
-- Body is 20261226130000's definition with only the two flags added.

create or replace function public.p7_get_payroll_month(
  p_employee_id uuid,
  p_effective_month date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  salary_row public.p7_salary_revisions%rowtype;
  snapshot_row public.p7_payroll_snapshots%rowtype;
  approval_row public.p7_payroll_approvals%rowtype;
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

  select * into salary_row
  from public.p7_salary_revisions
  where employee_id = p_employee_id
    and effective_month = p_effective_month
  order by revision desc
  limit 1;

  select * into snapshot_row
  from public.p7_payroll_snapshots
  where employee_id = p_employee_id
    and effective_month = p_effective_month
  order by version desc
  limit 1;

  select * into approval_row
  from public.p7_payroll_approvals
  where employee_id = p_employee_id
    and effective_month = p_effective_month;

  return jsonb_build_object(
    'salary', case when salary_row.id is null then null else jsonb_build_object(
      'id', salary_row.id,
      'revision', salary_row.revision,
      'amount_minor', salary_row.amount_minor::text,
      'currency', salary_row.currency,
      'market', salary_row.market,
      'after_approval', approval_row.id is not null
        and salary_row.created_at > approval_row.approved_at
    ) end,
    'inputs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'category', i.category,
        'amount_minor', i.amount_minor::text,
        'currency', i.currency,
        'after_approval', approval_row.id is not null
          and i.created_at > approval_row.approved_at
      ) order by i.created_at, i.id)
      from public.p7_monetary_payroll_inputs i
      where i.employee_id = p_employee_id
        and i.effective_month = p_effective_month
    ), '[]'::jsonb),
    'snapshot', case when snapshot_row.id is null then null else jsonb_build_object(
      'id', snapshot_row.id,
      'version', snapshot_row.version,
      'amount_minor', snapshot_row.amount_minor::text,
      'currency', snapshot_row.currency
    ) end,
    'approval', case when approval_row.id is null then null else jsonb_build_object(
      'id', approval_row.id,
      'snapshot_id', approval_row.snapshot_id,
      'snapshot_version', approval_row.snapshot_version,
      'amount_minor', approval_row.amount_minor::text,
      'currency', approval_row.currency
    ) end
  );
end;
$$;
alter function public.p7_get_payroll_month(uuid, date) owner to postgres;
revoke all on function public.p7_get_payroll_month(uuid, date)
  from public, anon, service_role;
grant execute on function public.p7_get_payroll_month(uuid, date)
  to authenticated;
