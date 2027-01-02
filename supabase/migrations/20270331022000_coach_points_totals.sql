-- T02-B: My Work's server totals. A coach's points of a month counted in the database over all lines, and the lines
-- behind a number, a page at a time. New functions only: coach_my_points and every other reader stay as they are.

-- The one place that says why a line came or went and on which Cairo day of its month it stands. The totals and the
-- filtered lines both read it, so a filter gives exactly the lines its total counted.
-- The cause rule is repeated from public.coach_my_points (20270331021800): change both together.
-- `day` is the Cairo day of the very `at` the line shows (the event's trigger_at, else recorded_at). The order of the
-- lines and their cursor stay by recorded_at, as in coach_my_points, so the two can differ.
create or replace function app_private.coach_point_facts(p_actor uuid, p_from date, p_to date)
returns table (id uuid, workspace_id uuid, source text, kind text, points numeric, effective_month date,
  original_month date, recorded_at timestamptz, at timestamptz, day integer, cause text, reason text)
language sql stable set search_path = '' as $$
  with refused_mine as materialized (
    select f.workspace_id, f.assignment_id, f.reported_at,
      app_private.uuid_from_md5('reject:' || f.workspace_id::text || ':' || f.assignment_id::text || ':' || p_actor::text) as key
    from app_private.checkin_followups f where f.reported_by = p_actor and f.state = 'rejected'
  )
  select g.id, g.workspace_id, g.source, g.kind, g.points::numeric, g.effective_month, g.original_month, g.recorded_at, w.at,
    -- A line written before or after its month stands at that month's edge.
    case
      when c.month = g.effective_month then extract(day from c.day)::integer
      when c.month < g.effective_month then 1
      else extract(day from g.effective_month + interval '1 month' - interval '1 day')::integer
    end,
    why.cause,
    case g.kind
      when 'activation' then 'plans' when 'plan_nutrition' then 'plans' when 'plan_workout' then 'plans'
      when 'checkin_coverage' then 'cover' when 'coverage_clawback' then 'refused'
      when 'checkin_delay' then coalesce(why.cause, 'delay')
      when 'coverage_restore' then 'back' when 'dispute' then 'back'
      when 'plan_delay' then 'planLate' when 'refund' then 'refund' when 'results' then 'results'
      else 'hand'
    end
  from app_private.p7_point_lines g
  left join public.p7_earned_points e on g.source = 'earned' and e.id = g.id
  left join public.p7_adjustment_entries a on g.source = 'adjustment' and a.id = g.id
  cross join lateral (select coalesce(e.trigger_at, g.recorded_at) as at) w
  cross join lateral (select (w.at at time zone 'Africa/Cairo')::date as day,
    date_trunc('month', w.at at time zone 'Africa/Cairo')::date as month) c
  left join lateral (
    select case
        when exists (select 1 from app_private.checkin_coverage_claims x
          where x.workspace_id = n.workspace_id and x.performer_user_id = p_actor and x.rejection_penalty_id = n.id)
          or exists (select 1 from refused_mine f where f.workspace_id = n.workspace_id and f.key = n.source_key)
          -- Under the check-in's own id both write: it was the refusal when the follow-up came in time.
          or exists (select 1 from refused_mine f
            join app_private.responsibility_windows v on v.workspace_id = f.workspace_id and v.task_kind = 'checkin'
              and v.task_id = f.assignment_id and v.deduction_entry_id = n.id and f.reported_at <= v.deadline_at
            where f.workspace_id = n.workspace_id and f.assignment_id = n.source_key) then 'refused'
        when exists (select 1 from app_private.responsibility_windows v
          where v.workspace_id = n.workspace_id and v.deduction_entry_id = n.id and v.responsible_trainer_id = p_actor)
          then 'missed'
      end as cause
    from public.p7_adjustment_entries n
    where n.id = coalesce(a.reversal_of_entry_id, a.original_entry_id, g.id) and n.workspace_id = g.workspace_id
      and n.staff_user_id = p_actor and n.reason_code = 'checkin_delay' and n.reversal_of_entry_id is null
  ) why on g.source = 'adjustment'
  where g.staff_user_id = p_actor and g.effective_month between p_from and p_to
$$;
alter function app_private.coach_point_facts(uuid, date, date) owner to postgres;
revoke all on function app_private.coach_point_facts(uuid, date, date) from public, anon, authenticated, service_role;

create or replace function public.coach_points_months(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  this_month date := app_private.p7_month_for_trigger(statement_timestamp());
  answer jsonb;
begin
  if actor is null or not exists (select 1 from public.staff_profiles s where s.user_id = actor and s.role = 'trainer')
    or exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = actor) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or extract(day from p_from) <> 1 or extract(day from p_to) <> 1
    or p_from > p_to or p_to >= p_from + interval '12 months' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;

  with facts as materialized (
    select * from app_private.coach_point_facts(actor, p_from, p_to)
  ), open_gyms as materialized (
    -- Where a client may still be named.
    select g.ws from (select distinct workspace_id as ws from public.workspace_memberships
      where user_id = actor and revoked_at is null) g
    where app_private.coach_reads_clients(g.ws)
  ), months as (
    select m::date as month from generate_series(p_from::timestamp, p_to::timestamp, interval '1 month') m
  )
  select jsonb_build_object(
    'status', 'ok', 'from', to_char(p_from, 'YYYY-MM'), 'to', to_char(p_to, 'YYYY-MM'),
    'months', (select jsonb_agg(jsonb_build_object(
          'month', to_char(m.month, 'YYYY-MM')) || t.sums || jsonb_build_object(
          'closed', m.month < this_month and cardinality(pay.waits) = 0 and jsonb_array_length(pay.closings) > 0,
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
                where a.employee_id = actor and a.effective_month = h.s))), 'YYYY-MM'),
          'gyms', (select coalesce(jsonb_agg(jsonb_build_object('ws', g.workspace_id, 'name', k.name,
                'left', not exists (select 1 from public.workspace_memberships x
                  where x.workspace_id = g.workspace_id and x.user_id = actor and x.revoked_at is null),
                'up', g.up, 'down', g.down, 'n', g.n) order by k.name, g.workspace_id), '[]'::jsonb)
            from (select f.workspace_id,
                coalesce(sum(f.points) filter (where f.points > 0), 0)::numeric(12,2)::text as up,
                coalesce(sum(f.points) filter (where f.points < 0), 0)::numeric(12,2)::text as down,
                count(*) as n
              from facts f where f.effective_month = m.month group by f.workspace_id) g
            join public.workspaces k on k.id = g.workspace_id),
          'reasons', (select coalesce(jsonb_agg(jsonb_build_object('key', r.reason, 'up', r.up, 'down', r.down, 'n', r.n)
                order by r.reason), '[]'::jsonb)
            from (select f.reason,
                coalesce(sum(f.points) filter (where f.points > 0), 0)::numeric(12,2)::text as up,
                coalesce(sum(f.points) filter (where f.points < 0), 0)::numeric(12,2)::text as down,
                count(*) as n
              from facts f where f.effective_month = m.month group by f.reason) r),
          'days', (select coalesce(jsonb_agg(jsonb_build_object('d', d.day, 'net', d.net, 'n', d.n) order by d.day), '[]'::jsonb)
            from (select f.day, sum(f.points)::numeric(12,2)::text as net, count(*) as n
              from facts f where f.effective_month = m.month group by f.day) d),
          -- Covers that pay nothing: never part of any number above.
          'pending', (select coalesce(jsonb_agg(jsonb_build_object(
                'ws', x.workspace_id, 'state', x.status, 'points', '0.50', 'month', to_char(x.claim_month, 'YYYY-MM'),
                'week', substring(f.occurrence_key from 16), 'at', x.created_at,
                'client', case when c.id is not null then jsonb_build_object('name', c.name) end)
              order by x.created_at desc, x.id), '[]'::jsonb)
            from app_private.checkin_coverage_claims x
            left join public.form_assignments f on f.workspace_id = x.workspace_id and f.id = x.assignment_id
            left join public.clients c on c.workspace_id = x.workspace_id and c.id = f.client_id
              and c.deletion_state <> 'released' and x.workspace_id in (select ws from open_gyms)
            where x.performer_user_id = actor and x.status in ('held', 'revoked') and x.claim_month = m.month))
        order by m.month)
      from months m
      cross join lateral app_private.p7_points_pay(array[actor], m.month) pay
      cross join lateral (
        select jsonb_build_object('net', coalesce(sum(f.points), 0)::numeric(12,2)::text,
          'up', coalesce(sum(f.points) filter (where f.points > 0), 0)::numeric(12,2)::text,
          'down', coalesce(sum(f.points) filter (where f.points < 0), 0)::numeric(12,2)::text,
          'count', count(*), 'ups', count(*) filter (where f.points > 0), 'downs', count(*) filter (where f.points < 0)) as sums
        from facts f where f.effective_month = m.month) t)
  ) into answer;
  return answer;
end $$;
alter function public.coach_points_months(date, date) owner to postgres;
revoke all on function public.coach_points_months(date, date) from public, anon, authenticated, service_role;
grant execute on function public.coach_points_months(date, date) to authenticated;

create or replace function public.coach_point_lines(p_month date, p_workspace_id uuid default null, p_reason text default null,
  p_sign integer default null, p_day integer default null, p_after text default null, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' set jit = off as $$
declare
  actor uuid := auth.uid();
  after_at timestamptz;
  after_id uuid;
  answer jsonb;
begin
  if actor is null or not exists (select 1 from public.staff_profiles s where s.user_id = actor and s.role = 'trainer')
    or exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = actor) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1
    or p_limit is null or p_limit not between 1 and 50
    or p_sign not in (1, -1) or p_day not between 1 and 31
    or p_reason not in ('plans', 'cover', 'results', 'back', 'hand', 'missed', 'refused', 'delay', 'planLate', 'refund') then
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

  with page as materialized (
    select l.* from app_private.coach_point_facts(actor, p_month, p_month) l
    where (p_workspace_id is null or l.workspace_id = p_workspace_id)
      and (p_reason is null or l.reason = p_reason)
      and (p_sign is null or l.points * p_sign > 0)
      and (p_day is null or l.day = p_day)
      and (after_id is null or (l.recorded_at, l.id) < (after_at, after_id))
    order by l.recorded_at desc, l.id desc
    limit p_limit + 1
  ), open_gyms as materialized (
    -- Where a client may still be named.
    select g.ws from (select distinct workspace_id as ws from public.workspace_memberships
      where user_id = actor and revoked_at is null) g
    where app_private.coach_reads_clients(g.ws)
  ), mine_delivered as materialized (
    select app_private.uuid_from_md5('f19-plan:' || d.workspace_id::text || ':' || d.subscription_id::text || ':' || d.plan_kind) as key,
      d.workspace_id, d.client_id
    from public.plan_deliveries d where d.delivered_by = actor
  ), told as (
    select g.recorded_at, g.id, jsonb_build_object(
        'id', g.id, 'ws', g.workspace_id, 'kind', g.kind, 'points', g.points::numeric(10,2)::text,
        'at', g.at, 'month', to_char(g.effective_month, 'YYYY-MM'),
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
        'cause', g.cause
      ) as row
    from page g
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
  )
  select jsonb_build_object(
    'status', 'ok', 'month', to_char(p_month, 'YYYY-MM'),
    'lines', (select coalesce(jsonb_agg(t.row order by t.recorded_at desc, t.id desc), '[]'::jsonb)
      from (select * from told order by recorded_at desc, id desc limit p_limit) t),
    'next', (select case when count(*) > p_limit then
        (select x.recorded_at::text || '|' || x.id from page x order by x.recorded_at desc, x.id desc offset p_limit - 1 limit 1) end
      from page)
  ) into answer;
  return answer;
end $$;
alter function public.coach_point_lines(date, uuid, text, integer, integer, text, integer) owner to postgres;
revoke all on function public.coach_point_lines(date, uuid, text, integer, integer, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.coach_point_lines(date, uuid, text, integer, integer, text, integer) to authenticated;
comment on function public.coach_my_points(date, date, uuid, text, integer) is
  'Its cause rule is repeated in app_private.coach_point_facts (20270331022000): change both together.';
notify pgrst, 'reload schema';
