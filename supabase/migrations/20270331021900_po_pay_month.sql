-- T02-B, the trainer's pay month (contract 10.9): the owner's two readers take each coach's points month and salary month
-- from T02-A's 021600. New keys for coaches only; a sales person's answer is what it was.

create or replace function public.po_person_points(p_person uuid, p_months integer default 6)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare
  this_month date := app_private.p7_month_for_trigger(statement_timestamp());
  first_month date;
  person public.staff_profiles%rowtype;
  result jsonb;
  on_rule boolean;
  is_coach boolean;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select * into person from public.staff_profiles s where s.user_id = p_person and s.role in ('trainer', 'sales');
  if not found then return jsonb_build_object('status', 'not_found'); end if;
  on_rule := exists (select 1 from app_private.p7_pay_month_policy where only_row and trainer_same_month);
  is_coach := person.role = 'trainer';
  first_month := (this_month - make_interval(months => least(greatest(coalesce(p_months, 6), 1), 24) - 1))::date;

  with lines as (
    select l.* from app_private.p7_point_lines l
    where l.staff_user_id = p_person and l.effective_month between first_month and this_month
  ), events as (
    select l.recorded_at, l.id, jsonb_strip_nulls(jsonb_build_object(
      'id', l.id, 'source', l.source, 'ws', l.workspace_id, 'kind', l.kind,
      'c', (l.points * 100)::bigint, 'at', coalesce(e.trigger_at, l.recorded_at),
      'month', to_char(l.effective_month, 'YYYY-MM'),
      'original', case when l.original_month <> l.effective_month then to_char(l.original_month, 'YYYY-MM') end,
      'op', a.operation, 'reason', case when a.reversal_of_entry_id is null then a.reason end,
      'by', w.who,
      'by_name', (select s.display_name from public.staff_profiles s where s.user_id = w.who),
      'of', coalesce(a.reversal_of_entry_id, a.original_entry_id),
      'other', case when a.operation = 'reattribute' then (select o.staff_user_id from public.p7_adjustment_entries o
        where o.workspace_id = a.workspace_id and o.source_hash = a.source_hash and o.id <> a.id and o.operation = 'reattribute' limit 1) end,
      'away', case when a.operation = 'reattribute' and a.idempotency_key is not null then true end,
      'moved', case when exists (select 1 from public.p7_adjustment_entries o where o.workspace_id = l.workspace_id
        and o.operation = 'reattribute' and o.idempotency_key is not null and o.original_entry_id = l.id and o.staff_user_id = p_person) then true end,
      'dispute', case when d.id is not null then jsonb_strip_nulls(jsonb_build_object('id', d.id, 'why', d.reason_code,
        'state', coalesce(r.outcome, 'open'),
        'back', (select to_char(b.effective_month, 'YYYY-MM') from public.p7_adjustment_entries b
          where b.workspace_id = l.workspace_id and b.reversal_of_entry_id = l.id))) end,
      'assignment', case when l.kind = 'checkin_delay' then coalesce(rw_e.task_id, cl_e.assignment_id, a.source_key) end,
      'results', case when q.id is not null then jsonb_build_object('of', q.category, 'good', q.positive_count, 'bad', q.negative_count,
        'plus', (q.positive_weight * 100)::bigint, 'minus', (q.negative_weight * 100)::bigint, 'revision', q.revision) end
    )) as row
    from lines l
    left join public.p7_earned_points e on l.source = 'earned' and e.id = l.id
    left join public.p7_adjustment_entries a on l.source = 'adjustment' and a.id = l.id
    left join public.p7_monthly_quality_revisions q on l.source = 'quality' and q.id = l.id
    left join app_private.responsibility_windows rw_e
      on l.kind = 'checkin_delay' and rw_e.workspace_id = l.workspace_id and rw_e.deduction_entry_id = l.id
    left join app_private.checkin_coverage_claims cl_e
      on l.kind = 'checkin_delay' and cl_e.workspace_id = l.workspace_id and cl_e.rejection_penalty_id = l.id
    left join lateral (select coalesce(a.actor_user_id, q.created_by, (select z.actor_user_id from app_private.workforce_checkin_dispute_resolutions z
      where z.workspace_id = l.workspace_id and z.ledger_entry_id = l.id)) as who) w on true
    left join lateral (select x.* from app_private.workforce_checkin_disputes x
      where l.kind = 'checkin_delay' and x.workspace_id = l.workspace_id
        and (x.penalty_entry_id = l.id or (x.penalty_entry_id is null and x.assignment_id = a.source_key))
      order by x.opened_at desc limit 1) d on true
    left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
  ), months as (
    select g::date as month from generate_series(first_month::timestamp, this_month::timestamp, interval '1 month') g
  ), answered as (
    select x.month, sum(x.n)::bigint as n
    from (
      select app_private.p7_month_for_trigger(rw.deadline_at) as month, count(*) as n
      from app_private.responsibility_windows rw
      where rw.task_kind = 'checkin'
        and rw.responsible_trainer_id = p_person
        and rw.deadline_at is not null
        and rw.deadline_at >= (first_month::timestamp at time zone 'Africa/Cairo')
        and rw.deadline_at <= statement_timestamp()
        and not (rw.ended_at is not null and rw.end_reason <> 'answered' and rw.missed_at is null and rw.deadline_at >= rw.ended_at)
      group by 1

      union all

      select app_private.p7_month_for_trigger(s.submitted_at + interval '24 hours') as month, count(*) as n
      from public.client_trainer_assignments ct
      join public.form_assignments fa on fa.workspace_id = ct.workspace_id and fa.client_id = ct.client_id
      join app_private.form_assignment_policies p on p.workspace_id = fa.workspace_id and p.id = fa.policy_id and p.trigger_kind = 'weekly_checkin'
      join app_private.form_submissions s on s.workspace_id = fa.workspace_id and s.assignment_id = fa.id
      where ct.trainer_user_id = p_person
        and s.submitted_at >= (first_month::timestamp at time zone 'Africa/Cairo') - interval '24 hours'
        and s.submitted_at <= statement_timestamp() - interval '24 hours'
        and ct.assigned_at <= s.submitted_at + interval '24 hours'
        and (ct.ended_at is null or ct.ended_at > s.submitted_at + interval '24 hours')
        and not exists (
          select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = fa.workspace_id
            and rw.task_kind = 'checkin'
            and rw.task_id = fa.id
        )
      group by 1
    ) x
    group by 1
  )
  select jsonb_build_object('status', 'ok', 'now', to_char(this_month, 'YYYY-MM'),
    'events', coalesce((select jsonb_agg(e.row order by e.recorded_at, e.id) from events e), '[]'::jsonb),
    'months', (select jsonb_agg(jsonb_build_object(
        'month', to_char(m.month, 'YYYY-MM'), 'net', (pay.net * 100)::bigint, 'waits', to_jsonb(pay.waits),
        'closed', m.month < this_month and cardinality(pay.waits) = 0 and jsonb_array_length(pay.closings) > 0,
        'closed_at', greatest((select max(s.finalized_at) from public.p7_month_snapshots s
          where s.effective_month = m.month and s.workspace_id in (select (c ->> 'workspace_id')::uuid from jsonb_array_elements(pay.closings) c
            where c ->> 'kind' is distinct from 'trainer')),
          (select max(t.closed_at) from public.p7_trainer_month_closings t
            where t.id in (select (c ->> 'closing_id')::uuid from jsonb_array_elements(pay.closings) c where c ->> 'kind' = 'trainer'))),
        'closed_in', (select coalesce(jsonb_agg(c ->> 'workspace_id'), '[]'::jsonb) from jsonb_array_elements(pay.closings) c),
        'pay', case when sal.month is null then app_private.p7_points_pay_json(pay)
          else (select r.state -> 'points' from app_private.p7_payroll_rows(array[p_person], sal.month) r) end,
        'checkins', coalesce(w.n, 0),
        'plans', (
          select count(distinct coalesce(e.client_group_key, e.source_key))
          from public.p7_earned_points e
          where e.staff_user_id = p_person
            and e.rule_version in ('p7-activation-v1', 'p7-plan-nutrition-v1', 'p7-plan-workout-v1')
            and e.original_month = m.month
        )
      ) || case when is_coach then jsonb_build_object('salary', to_char(sal.month, 'YYYY-MM')) else '{}'::jsonb end order by m.month)
      from months m cross join lateral app_private.p7_points_pay(array[p_person], m.month) pay
      -- The salary that recorded this month, else the one that will take it; never one approved without it.
      cross join lateral (select case when not is_coach then (m.month + interval '1 month')::date else coalesce(
          (select a.effective_month from public.p7_payroll_approvals a
            join public.p7_payroll_snapshots v on v.id = a.snapshot_id
            where a.employee_id = p_person and not (v.lineage ? 'points_elsewhere')
              and app_private.p7_approval_source_month(a.effective_month, v.lineage) = m.month
            order by v.lineage ? 'points' desc, a.effective_month limit 1),
          (select h.s from (select app_private.p7_salary_month_of(p_person, m.month) as s) h
            where not exists (select 1 from public.p7_payroll_approvals a
              where a.employee_id = p_person and a.effective_month = h.s))) end as month) sal
      left join answered w on w.month = m.month),
    'values', coalesce((select jsonb_agg(jsonb_build_object('month', to_char(v.effective_month, 'YYYY-MM'), 'revision', v.revision,
        'amount_minor', v.amount_minor::text, 'currency', v.currency, 'set_at', v.created_at) order by v.effective_month)
      from (select distinct on (x.effective_month) x.* from public.p7_point_values x where x.employee_id = p_person
        order by x.effective_month, x.revision desc) v), '[]'::jsonb),
    'weights', coalesce((select jsonb_agg(jsonb_build_object('ws', w.workspace_id, 'of', w.category,
        'plus', (w.positive_weight * 100)::bigint, 'minus', (w.negative_weight * 100)::bigint))
      from (select distinct on (x.workspace_id, x.category) x.* from public.p7_trainer_quality_settings x where x.trainer_id = p_person
        order by x.workspace_id, x.category, x.revision desc) w), '[]'::jsonb),
    'value_from', case when is_coach then to_char(greatest(
        (select max(app_private.p7_approval_source_month(a.effective_month, v.lineage)) + interval '1 month'
          from public.p7_payroll_approvals a join public.p7_payroll_snapshots v on v.id = a.snapshot_id
          where a.employee_id = p_person),
        case when on_rule then app_private.p7_trainer_same_month_start(p_person)::timestamp end), 'YYYY-MM')
      else (select to_char(max(p.effective_month), 'YYYY-MM') from public.p7_payroll_approvals p where p.employee_id = p_person) end,
    'currency', (select s.currency from public.p7_salary_revisions s where s.employee_id = p_person order by s.effective_month desc, s.revision desc limit 1),
    'held_covers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', cl.id, 'ws', cl.workspace_id, 'assignment_id', cl.assignment_id,
        'month', to_char(cl.claim_month, 'YYYY-MM'), 'reason', cl.hold_reason, 'at', cl.created_at
      ) order by cl.created_at desc, cl.id)
      from app_private.checkin_coverage_claims cl
      where cl.performer_user_id = p_person and cl.status = 'held'
    ), '[]'::jsonb)
  ) into result;
  return result;
end
$fn$;

alter function public.po_person_points(uuid, integer) owner to postgres;
revoke all on function public.po_person_points(uuid, integer) from public, anon;
grant execute on function public.po_person_points(uuid, integer) to postgres, authenticated;

create or replace function public.po_finance_people(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $fn$
declare
  points_month date;
  on_rule boolean;
  rule_start date;
  -- A coach's own points month for this salary month; everybody else's is the month before.
  own_months jsonb;
  coaches jsonb;
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  points_month := (p_month - interval '1 month')::date;
  on_rule := exists (select 1 from app_private.p7_pay_month_policy where only_row and trainer_same_month);
  -- Months before the rule's first are closed by the gym's own job, two months on.
  rule_start := (select p.rule_start_month from app_private.p7_pay_month_policy p where p.only_row);
  select coalesce(jsonb_object_agg(s.user_id, x.month), '{}'::jsonb),
    jsonb_object_agg(s.user_id, jsonb_build_object('points_month', to_char(x.month, 'YYYY-MM'),
      'closes_on', to_char(x.month + make_interval(months => case when on_rule and x.month >= coalesce(rule_start, x.month) then 1 else 2 end), 'YYYY-MM-DD'),
      'values_from', to_char(greatest(
        (select max(app_private.p7_approval_source_month(a.effective_month, v.lineage)) + interval '1 month'
          from public.p7_payroll_approvals a join public.p7_payroll_snapshots v on v.id = a.snapshot_id
          where a.employee_id = s.user_id),
        case when on_rule then app_private.p7_trainer_same_month_start(s.user_id)::timestamp end), 'YYYY-MM')))
    into own_months, coaches
  from public.staff_profiles s cross join lateral (select app_private.p7_points_month_of(s.user_id, p_month) as month) x
  where s.role = 'trainer'
    and (not app_private.staff_is_leaving(s.user_id) or exists (select 1 from public.p7_salary_revisions r where r.employee_id = s.user_id));
  return jsonb_build_object('status', 'ok',
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', s.user_id, 'name', s.display_name, 'role', s.role, 'look', s.look,
          'gone', app_private.staff_is_leaving(s.user_id),
          'joined', to_char(coalesce(m.since, s.created_at) at time zone 'Africa/Cairo', 'YYYY-MM'),
          'ws', coalesce(m.now, '[]'::jsonb)) order by s.created_at desc, s.user_id)
      from public.staff_profiles s
      left join lateral (select min(x.since) as since, jsonb_agg(x.workspace_id order by x.since, x.workspace_id) filter (where x.here) as now
        from (select w.workspace_id, min(w.granted_at) as since, bool_or(w.revoked_at is null) as here
          from public.workspace_memberships w where w.user_id = s.user_id group by w.workspace_id) x) m on true
      where s.role in ('trainer', 'sales')
        and (not app_private.staff_is_leaving(s.user_id) or exists (select 1 from public.p7_salary_revisions r where r.employee_id = s.user_id))), '[]'::jsonb),
    'points', coalesce((select jsonb_agg(jsonb_build_object('person', p.staff_user_id, 'kind', p.kind,
          'from', to_char(p.original_month, 'YYYY-MM'), 'c', p.c, 'n', p.n) order by p.staff_user_id, p.c desc)
      from (select l.staff_user_id, l.kind, l.original_month, (sum(l.points) * 100)::bigint as c, count(*)::integer as n
        from app_private.p7_point_lines l where l.effective_month in (points_month, p_month)
          and l.effective_month = coalesce((own_months ->> l.staff_user_id::text)::date, points_month) group by 1, 2, 3) p), '[]'::jsonb),
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('ws', d.workspace_id, 'n', d.n)) from (
        select x.workspace_id, count(*)::integer as n from app_private.workforce_checkin_disputes x
        where not exists (select 1 from app_private.workforce_checkin_dispute_resolutions r where r.workspace_id = x.workspace_id and r.dispute_id = x.id)
          and exists (select 1 from public.p7_adjustment_entries a
            where a.workspace_id = x.workspace_id
              and a.reason_code = 'checkin_delay' and a.reversal_of_entry_id is null
              and a.effective_month = coalesce((own_months ->> a.staff_user_id::text)::date, points_month)
              and (a.id = x.penalty_entry_id or (x.penalty_entry_id is null and a.source_key = x.assignment_id)))
        group by x.workspace_id) d), '[]'::jsonb),
    'held_covers', coalesce((select jsonb_agg(jsonb_build_object('ws', h.workspace_id, 'n', h.n)) from (
        select cl.workspace_id, count(*)::integer as n
        from app_private.checkin_coverage_claims cl
        where cl.status = 'held' and cl.claim_month <= coalesce((own_months ->> cl.performer_user_id::text)::date, points_month)
        group by cl.workspace_id) h), '[]'::jsonb),
    'values', coalesce((select jsonb_agg(jsonb_build_object('person', v.employee_id, 'from', to_char(v.effective_month, 'YYYY-MM'),
          'rev', v.revision, 'minor', v.amount_minor, 'cur', v.currency) order by v.employee_id, v.effective_month)
      from (select distinct on (x.employee_id, x.effective_month) x.* from public.p7_point_values x
        order by x.employee_id, x.effective_month, x.revision desc) v), '[]'::jsonb),
    'paid', coalesce((select jsonb_object_agg(a.employee_id, to_char(a.month, 'YYYY-MM')) from (
      select x.employee_id, max(x.effective_month) as month from public.p7_payroll_approvals x group by x.employee_id) a), '{}'::jsonb))
    -- Only where there is a coach: an answer for sales alone is what it was.
    || case when coaches is null then '{}'::jsonb else jsonb_build_object('coach', coaches) end;
end
$fn$;

alter function public.po_finance_people(date) owner to postgres;
revoke all on function public.po_finance_people(date) from public, anon;
grant execute on function public.po_finance_people(date) to postgres, authenticated;
-- Null while the rule is off. Otherwise the day coaches' points of this month close by themselves.
create or replace function public.po_trainer_same_month(p_month date)
returns date language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(app_private.is_platform_owner(), false) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return (select (p_month + make_interval(months => case when p_month >= coalesce(p.rule_start_month, p_month) then 1 else 2 end))::date
    from app_private.p7_pay_month_policy p where p.only_row and p.trainer_same_month);
end $$;
alter function public.po_trainer_same_month(date) owner to postgres;
revoke all on function public.po_trainer_same_month(date) from public, anon, authenticated, service_role;
grant execute on function public.po_trainer_same_month(date) to authenticated;
notify pgrst, 'reload schema';
