-- T02-B R10: a coach's own salary for up to twelve months in one call. It asks the three functions that answer today, so the
-- figures cannot differ; a month that cannot be read says so and is not zero. Needs app_private.is_active_coach_in (T02-A).
create function public.coach_my_salary(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  gym uuid;
  month date;
  pay record;
  payroll jsonb;
  extra jsonb;
  months jsonb := '[]'::jsonb;
begin
  -- Salary is the person's own, whichever gym: any one gym they coach in now opens it.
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
      months := months || jsonb_build_array(jsonb_build_object(
        'month', to_char(month, 'YYYY-MM'), 'status', 'ok',
        'basic', pay.basic_salary_amount, 'currency', coalesce(pay.currency, payroll ->> 'currency'),
        'approved', coalesce(pay.approved, false), 'approved_total', pay.approved_snapshot_total,
        'incentives', round((payroll ->> 'incentive_total_minor')::numeric / 100, 2)::text,
        'deductions', round((payroll ->> 'deduction_total_minor')::numeric / 100, 2)::text,
        'points_from', to_char(month - interval '1 month', 'YYYY-MM'),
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
notify pgrst, 'reload schema';
