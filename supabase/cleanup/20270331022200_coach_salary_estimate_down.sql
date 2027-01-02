-- Undo for 20270331022200_coach_salary_estimate.sql.
-- Restores public.coach_my_salary to its exact 20270331021800 definition (no points_expected key).

begin;

create or replace function public.coach_my_salary(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  gym uuid;
  month date;
  pay record;
  payroll jsonb;
  extra jsonb;
  due app_private.p7_points_pay_row;
  frozen jsonb;
  marked timestamptz;
  source date;
  state text;
  months jsonb := '[]'::jsonb;
begin
  select m.workspace_id into gym from public.workspace_memberships m
  where m.user_id = actor and m.revoked_at is null
    and app_private.is_active_coach_in(m.workspace_id, actor)
    and app_private.has_workspace_access(m.workspace_id, 'coaching_work')
  order by m.workspace_id limit 1;
  if gym is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or extract(day from p_from) <> 1 or extract(day from p_to) <> 1
    or p_to < p_from or p_to > p_from + interval '11 months' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  month := p_to;
  while month >= p_from loop
    begin
      select * into pay from public.p7_get_own_compensation(actor, month);
      payroll := public.trainer_self_payroll(gym, month);
      extra := public.my_salary_adjustments(month);
      if pay is null or payroll ->> 'status' is distinct from 'ok' or extra ->> 'status' is distinct from 'ok' then
        raise exception 'unreadable';
      end if;
      frozen := null;
      select v.lineage, a.approved_at into frozen, marked from public.p7_payroll_approvals a
      join public.p7_payroll_snapshots v on v.id = a.snapshot_id
      where a.employee_id = actor and a.effective_month = month;
      if frozen is null then
        marked := null;
        select * into due from app_private.p7_points_pay_for_salary(array[actor], month);
        if due.points_month is null then
          raise exception 'unreadable';
        end if;
        source := due.points_month;
        state := due.status;
      else
        source := app_private.p7_approval_source_month(month, frozen);
        state := case when frozen ? 'points_elsewhere' then 'elsewhere' when frozen ? 'points' then 'paid' else 'no_value' end;
      end if;
      months := months || jsonb_build_array(jsonb_build_object(
        'month', to_char(month, 'YYYY-MM'), 'status', 'ok',
        'basic', pay.basic_salary_amount, 'currency', coalesce(pay.currency, payroll ->> 'currency'),
        'approved', coalesce(pay.approved, false), 'approved_total', pay.approved_snapshot_total,
        'incentives', round((payroll ->> 'incentive_total_minor')::numeric / 100, 2)::text,
        'deductions', round((payroll ->> 'deduction_total_minor')::numeric / 100, 2)::text,
        'points_from', to_char(source, 'YYYY-MM'), 'points_status', state,
        'marked_paid_on', to_char(marked at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
        'points_amount', round((payroll ->> 'points_incentive_minor')::numeric / 100, 2)::text,
        'adjustments', extra -> 'adjustments'));
    exception when others then
      months := months || jsonb_build_array(jsonb_build_object('month', to_char(month, 'YYYY-MM'), 'status', 'failed'));
    end;
    month := (month - interval '1 month')::date;
  end loop;
  return jsonb_build_object('status', 'ok', 'scope', 'all', 'as_of', statement_timestamp(), 'months', months);
end $$;
alter function public.coach_my_salary(date, date) owner to postgres;
revoke all on function public.coach_my_salary(date, date) from public, anon, authenticated, service_role;
grant execute on function public.coach_my_salary(date, date) to authenticated;

delete from supabase_migrations.schema_migrations where version = '20270331022200';

notify pgrst, 'reload schema';

commit;
