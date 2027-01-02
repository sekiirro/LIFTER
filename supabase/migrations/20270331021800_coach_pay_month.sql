-- T02-B, the trainer's pay month (contract v2): the coach reads which month's points a salary takes and which salary
-- takes a month, from T02-A's 021600; no month is shifted here. New keys only; no amount before approval.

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
      -- An approved salary says what it took; one not yet approved is asked of the one function per salary month.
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
create or replace function public.coach_my_points(p_from date, p_to date, p_workspace_id uuid default null,
  p_after text default null, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  this_month date := app_private.p7_month_for_trigger(statement_timestamp());
  after_at timestamptz;
  after_id uuid;
  answer jsonb;
begin
  if actor is null or not exists (select 1 from public.staff_profiles s where s.user_id = actor and s.role = 'trainer')
    or exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = actor) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or extract(day from p_from) <> 1 or extract(day from p_to) <> 1
    or p_from > p_to or p_to >= p_from + interval '12 months' or p_limit is null or p_limit not between 1 and 50 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if p_after is not null then
    begin
      after_at := split_part(p_after, '|', 1)::timestamptz;
      after_id := split_part(p_after, '|', 2)::uuid;
    exception when others then
      raise exception 'invalid_input' using errcode = '22023';
    end;
  end if;

  with lines as materialized (
    select l.* from app_private.p7_point_lines l
    where l.staff_user_id = actor and l.effective_month between p_from and p_to
  ), open_gyms as materialized (
    -- Where a client may still be named.
    select g.ws from (select distinct workspace_id as ws from public.workspace_memberships
      where user_id = actor and revoked_at is null) g
    where app_private.coach_reads_clients(g.ws)
  ), page as materialized (
    select l.* from lines l
    where (p_workspace_id is null or l.workspace_id = p_workspace_id)
      and (after_id is null or (l.recorded_at, l.id) < (after_at, after_id))
    order by l.recorded_at desc, l.id desc
    limit p_limit + 1
  ), mine_delivered as materialized (
    select app_private.uuid_from_md5('f19-plan:' || d.workspace_id::text || ':' || d.subscription_id::text || ':' || d.plan_kind) as key,
      d.workspace_id, d.client_id
    from public.plan_deliveries d where d.delivered_by = actor
  ), refused_mine as materialized (
    -- The actor's own refused follow-ups, and the key a refusal writes its line under.
    select f.workspace_id, f.assignment_id, f.reported_at,
      app_private.uuid_from_md5('reject:' || f.workspace_id::text || ':' || f.assignment_id::text || ':' || actor::text) as key
    from app_private.checkin_followups f where f.reported_by = actor and f.state = 'rejected'
  ), told as (
    select g.recorded_at, g.id, jsonb_build_object(
        'id', g.id, 'ws', g.workspace_id, 'kind', g.kind, 'points', g.points::numeric(10,2)::text,
        'at', coalesce(e.trigger_at, g.recorded_at), 'month', to_char(g.effective_month, 'YYYY-MM'),
        'original', case when g.original_month <> g.effective_month then to_char(g.original_month, 'YYYY-MM') end,
        'of', coalesce(
          (select o.id from public.p7_adjustment_entries o where o.id = t.of_id and o.staff_user_id = actor
            union all select p.id from public.p7_earned_points p where p.id = t.of_id and p.staff_user_id = actor),
          (select p.id from app_private.checkin_coverage_claims x
            join public.p7_earned_points p on p.id = x.earned_point_id and p.staff_user_id = actor
            where x.workspace_id = g.workspace_id and x.performer_user_id = actor and x.rejection_penalty_id = g.id)),
        'client', case when c.id is not null then jsonb_build_object('name', c.name) end,
        'week', case when f.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$' then substring(f.occurrence_key from 16) end,
        'dispute', (select jsonb_build_object('state', coalesce(r.outcome, 'open'),
            'back', (select to_char(b.effective_month, 'YYYY-MM') from public.p7_adjustment_entries b
              where b.workspace_id = g.workspace_id and b.reversal_of_entry_id = g.id and b.staff_user_id = actor limit 1))
          from app_private.workforce_checkin_disputes d
          left join app_private.workforce_checkin_dispute_resolutions r on r.workspace_id = d.workspace_id and r.dispute_id = d.id
          where g.kind = 'checkin_delay' and d.workspace_id = g.workspace_id
            and (d.penalty_entry_id = g.id or (d.penalty_entry_id is null and d.assignment_id = a.source_key))
          order by d.opened_at desc limit 1),
        -- Why a check-in point was taken: of this line, or of the line it corrects. Null when nothing says it.
        'cause', (select case
            when exists (select 1 from app_private.checkin_coverage_claims x
              where x.workspace_id = n.workspace_id and x.performer_user_id = actor and x.rejection_penalty_id = n.id)
              or exists (select 1 from refused_mine f where f.workspace_id = n.workspace_id and f.key = n.source_key)
              -- Under the check-in's own id both write: it was the refusal when the follow-up came in time.
              or exists (select 1 from refused_mine f
                join app_private.responsibility_windows v on v.workspace_id = f.workspace_id and v.task_kind = 'checkin'
                  and v.task_id = f.assignment_id and v.deduction_entry_id = n.id and f.reported_at <= v.deadline_at
                where f.workspace_id = n.workspace_id and f.assignment_id = n.source_key) then 'refused'
            when exists (select 1 from app_private.responsibility_windows v
              where v.workspace_id = n.workspace_id and v.deduction_entry_id = n.id and v.responsible_trainer_id = actor)
              then 'missed'
          end
          from public.p7_adjustment_entries n
          where n.id = coalesce(t.of_id, g.id) and n.workspace_id = g.workspace_id and n.staff_user_id = actor
            and n.reason_code = 'checkin_delay' and n.reversal_of_entry_id is null)
      ) as row
    from page g
    left join public.p7_earned_points e on g.source = 'earned' and e.id = g.id
    left join public.p7_adjustment_entries a on g.source = 'adjustment' and a.id = g.id
    -- A correction is about the line it corrects.
    cross join lateral (select coalesce(a.reversal_of_entry_id, a.original_entry_id) as of_id) t
    left join public.p7_earned_points fact on fact.id = coalesce(t.of_id, g.id) and fact.staff_user_id = actor
    left join lateral (
      select x.assignment_id from app_private.checkin_coverage_claims x
      where x.workspace_id = g.workspace_id and x.performer_user_id = actor
        and (x.earned_point_id = coalesce(t.of_id, g.id) or x.clawback_entry_id in (g.id, t.of_id)
          or x.rejection_penalty_id in (g.id, t.of_id) or x.restored_entry_id = g.id)
      limit 1) cl on true
    left join lateral (
      select w.client_id, case when w.task_kind = 'checkin' then w.task_id end as assignment_id
      from app_private.responsibility_windows w
      where w.workspace_id = g.workspace_id and w.deduction_entry_id in (g.id, t.of_id)
      limit 1) w on true
    left join public.form_assignments f on f.workspace_id = g.workspace_id
      and f.id = coalesce(cl.assignment_id, w.assignment_id, case when g.kind = 'checkin_delay' then a.source_key end)
    left join public.clients c on c.workspace_id = g.workspace_id
      and c.id = coalesce(f.client_id, w.client_id,
        (select m.client_id from mine_delivered m where m.key = fact.source_key and m.workspace_id = g.workspace_id limit 1),
        (select s.client_id from public.productivity_units u
          join public.subscriptions s on s.workspace_id = u.workspace_id and s.id = u.subscription_id
          where u.workspace_id = g.workspace_id and u.id = fact.source_key))
      and c.deletion_state <> 'released'
      and g.workspace_id in (select ws from open_gyms)
  ), months as (
    select m::date as month from generate_series(p_from::timestamp, p_to::timestamp, interval '1 month') m
  )
  select jsonb_build_object(
    'status', 'ok', 'from', to_char(p_from, 'YYYY-MM'), 'to', to_char(p_to, 'YYYY-MM'),
    'total', (select coalesce(sum(points), 0)::numeric(12,2)::text from lines),
    'months', (select jsonb_agg(jsonb_build_object(
          'month', to_char(m.month, 'YYYY-MM'),
          'net', (select coalesce(sum(l.points), 0)::numeric(12,2)::text from lines l where l.effective_month = m.month),
          'closed', m.month < this_month and cardinality(pay.waits) = 0 and jsonb_array_length(pay.closings) > 0,
          'paid', app_private.p7_points_are_paid(actor, m.month),
          -- The salary that recorded this month, else the one that will take it; null: no salary takes it by itself.
          'salary_month', to_char(coalesce(
            (select a.effective_month from public.p7_payroll_approvals a
              join public.p7_payroll_snapshots v on v.id = a.snapshot_id
              where a.employee_id = actor and not (v.lineage ? 'points_elsewhere')
                and app_private.p7_approval_source_month(a.effective_month, v.lineage) = m.month
              order by v.lineage ? 'points' desc, a.effective_month limit 1),
            -- Never a salary that was approved without this month.
            (select h.s from (select app_private.p7_salary_month_of(actor, m.month) as s) h
              where not exists (select 1 from public.p7_payroll_approvals a
                where a.employee_id = actor and a.effective_month = h.s))), 'YYYY-MM')) order by m.month)
      from months m cross join lateral app_private.p7_points_pay(array[actor], m.month) pay),
    'gyms', (select coalesce(jsonb_agg(jsonb_build_object('ws', g.workspace_id, 'name', k.name,
          'left', not exists (select 1 from public.workspace_memberships x
            where x.workspace_id = g.workspace_id and x.user_id = actor and x.revoked_at is null),
          'net', g.net::numeric(12,2)::text) order by k.name, g.workspace_id), '[]'::jsonb)
      from (select workspace_id, sum(points) as net from lines group by workspace_id) g
      join public.workspaces k on k.id = g.workspace_id),
    -- Two halves of one client's first plans are one client.
    'clients_counted', (select count(distinct coalesce(e.client_group_key, e.source_key)) from lines l
      join public.p7_earned_points e on e.id = l.id
      where l.source = 'earned' and l.kind in ('activation', 'plan_nutrition', 'plan_workout')),
    'events', (select coalesce(jsonb_agg(t.row order by t.recorded_at desc, t.id desc), '[]'::jsonb)
      from (select * from told order by recorded_at desc, id desc limit p_limit) t),
    'next', (select case when count(*) > p_limit then
        (select x.recorded_at::text || '|' || x.id from page x order by x.recorded_at desc, x.id desc offset p_limit - 1 limit 1) end
      from page),
    -- Covers that pay nothing: never part of any number above.
    'pending', (select coalesce(jsonb_agg(jsonb_build_object(
          'ws', x.workspace_id, 'state', x.status,
          'reason', case when x.status = 'held' then 'waiting_for_check' else 'review_refused' end,
          'points', '0.50', 'month', to_char(x.claim_month, 'YYYY-MM'), 'at', x.created_at,
          'week', substring(f.occurrence_key from 16),
          'client', case when c.id is not null then jsonb_build_object('name', c.name) end)
        order by x.created_at desc, x.id), '[]'::jsonb)
      from app_private.checkin_coverage_claims x
      left join public.form_assignments f on f.workspace_id = x.workspace_id and f.id = x.assignment_id
      left join public.clients c on c.workspace_id = x.workspace_id and c.id = f.client_id
        and c.deletion_state <> 'released' and x.workspace_id in (select ws from open_gyms)
      where x.performer_user_id = actor and x.status in ('held', 'revoked') and x.claim_month between p_from and p_to
        and (p_workspace_id is null or x.workspace_id = p_workspace_id))
  ) into answer;
  return answer;
end $$;
alter function public.coach_my_points(date, date, uuid, text, integer) owner to postgres;
revoke all on function public.coach_my_points(date, date, uuid, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.coach_my_points(date, date, uuid, text, integer) to authenticated;
notify pgrst, 'reload schema';
