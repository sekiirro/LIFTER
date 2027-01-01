-- Undo 20270331010700: coach_my_work as 20270331000300 left it.
begin;
create or replace function public.coach_my_work(p_workspace_id uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
set jit to 'off'
as $fn$
declare
  actor uuid := auth.uid();
  sampled timestamptz := statement_timestamp();
  today date := (statement_timestamp() at time zone 'Africa/Cairo')::date;
  opens timestamptz;
  closes timestamptz;
  answer jsonb;
begin
  if not app_private.is_coach_of(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_month is null or not isfinite(p_month) or extract(day from p_month) <> 1 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  opens := app_private.f23_cairo_date_start(p_month);
  closes := app_private.f23_cairo_date_start((p_month + interval '1 month')::date);

  with own as materialized (
    select a.client_id from public.client_trainer_assignments a
    join public.workspace_memberships m
      on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
     and m.user_id = a.trainer_user_id and m.revoked_at is null
    where a.workspace_id = p_workspace_id and a.trainer_user_id = actor and a.ended_at is null
      and not exists (select 1 from app_private.account_deletion_intents i where i.target_user_id = actor)
  ), ever_own as materialized (
    select distinct a.client_id
    from public.client_trainer_assignments a
    where a.workspace_id = p_workspace_id and a.trainer_user_id = actor
  ), stands as (
    select case
        when c.approval_state = 'pending-approval' or e.status = 'awaiting_activation' then 'waiting'
        when e.status in ('expired', 'refunded') then 'expired'
        when e.status = 'frozen' then 'frozen'
        when e.status = 'active' and app_private.f23_cairo_date_start(e.end_exclusive) <= sampled + interval '72 hours' then 'expiring'
        else 'active' end as part, count(*) as n
    from own o
    join public.clients c on c.workspace_id = p_workspace_id and c.id = o.client_id
    left join app_private.client_entitlements(array[p_workspace_id], today) e
      on e.workspace_id = c.workspace_id and e.client_id = c.id
    group by 1
  ), open_checkins as (
    select rw.deadline_at as due_at
    from app_private.responsibility_windows rw
    join public.form_assignments a
      on a.workspace_id = rw.workspace_id and a.id = rw.task_id
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'checkin'
      and rw.ended_at is null
      and rw.responsible_trainer_id = actor
      and not exists (
        select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = rw.workspace_id and d.assignment_id = rw.task_id and r.id is null
      )
    union all
    select s.submitted_at + interval '24 hours' as due_at
    from app_private.form_assignment_policies p
    join public.form_assignments a on a.workspace_id = p.workspace_id and a.policy_id = p.id
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where p.workspace_id = p_workspace_id
      and p.trigger_kind = 'weekly_checkin'
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and a.client_id in (select client_id from own)
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.task_id = a.id
      )
      and not exists (
        select 1 from app_private.workforce_checkin_transitions t
        where t.workspace_id = p_workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
      )
      and not exists (
        select 1 from app_private.workforce_checkin_disputes d
        left join app_private.workforce_checkin_dispute_resolutions r
          on r.workspace_id = d.workspace_id and r.dispute_id = d.id
        where d.workspace_id = p_workspace_id and d.assignment_id = a.id and r.id is null
      )
  ), open_plans as (
    select rw.deadline_at as due_at
    from app_private.responsibility_windows rw
    join public.clients c
      on c.workspace_id = rw.workspace_id and c.id = rw.client_id
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'initial_plan'
      and rw.ended_at is null
      and rw.responsible_trainer_id = actor
    union all
    select w.due_at from (
      select distinct on (a.client_id) sla.deadline_at as due_at
      from app_private.form_submission_slas sla
      join public.form_assignments a on a.workspace_id = sla.workspace_id and a.id = sla.assignment_id
      join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
      where sla.workspace_id = p_workspace_id
        and a.client_id in (select client_id from own)
        and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
        and not exists (
          select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = p_workspace_id and rw.task_kind = 'initial_plan' and rw.source_assignment_id = a.id
        )
        and not (
          exists (select 1 from public.plan_deliveries d
            where d.workspace_id = a.workspace_id and d.client_id = a.client_id
              and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at)
          and exists (select 1 from public.plan_deliveries d
            where d.workspace_id = a.workspace_id and d.client_id = a.client_id
              and d.plan_kind = 'nutrition' and d.delivered_at >= s.submitted_at)
        )
      order by a.client_id, s.submitted_at, a.id
    ) w
  ), work as (
    select 'checkin'::text as kind, c.due_at from open_checkins c
    union all
    select 'plan'::text, p.due_at from open_plans p
    union all
    select 'swap'::text, null::timestamptz from public.food_replacement_requests q
    where q.workspace_id = p_workspace_id and q.status = 'open' and q.client_id in (select client_id from own)
  ), looked as materialized (
    select
      rw.deadline_at,
      rw.ended_at,
      rw.end_reason,
      coalesce(f.reported_at, rw.ended_at) as reported_at,
      f.state as f_state
    from app_private.responsibility_windows rw
    join public.form_assignments a
      on a.workspace_id = rw.workspace_id and a.id = rw.task_id
    left join app_private.checkin_followups f
      on f.workspace_id = rw.workspace_id and f.assignment_id = rw.task_id
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'checkin'
      and rw.responsible_trainer_id = actor
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date between p_month and (p_month + interval '1 month')::date - 1
      and not (rw.ended_at is not null and rw.end_reason <> 'answered' and rw.ended_at <= rw.deadline_at)
    union all
    select
      s.submitted_at + interval '24 hours' as deadline_at,
      t.occurred_at as ended_at,
      case when t.occurred_at is not null then 'answered' else null end as end_reason,
      coalesce(f.reported_at, t.occurred_at) as reported_at,
      f.state as f_state
    from app_private.form_assignment_policies p
    join public.form_assignments a on a.workspace_id = p.workspace_id and a.policy_id = p.id
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    left join app_private.workforce_checkin_transitions t
      on t.workspace_id = a.workspace_id and t.assignment_id = a.id and t.status = 'Followed Up'
    left join app_private.checkin_followups f
      on f.workspace_id = a.workspace_id and f.assignment_id = a.id
    where p.workspace_id = p_workspace_id
      and p.trigger_kind = 'weekly_checkin'
      and a.client_id in (select client_id from ever_own)
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and substring(a.occurrence_key from 16)::date between p_month and (p_month + interval '1 month')::date - 1
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.task_id = a.id
      )
      and actor = (
        select h.trainer_user_id from public.client_trainer_assignments h
        where h.workspace_id = p_workspace_id and h.client_id = a.client_id
          and h.assigned_at <= s.submitted_at and (h.ended_at is null or h.ended_at > s.submitted_at)
        order by h.assigned_at desc, h.id desc limit 1
      )
  ), weeks as (
    select
      least(4, greatest(0, floor(extract(epoch from (l.reported_at - opens)) / 604800)))::integer as i,
      count(*) as done,
      count(*) filter (where l.reported_at <= l.deadline_at and coalesce(l.f_state, 'none') <> 'rejected') as on_time
    from looked l
    where l.end_reason = 'answered' and l.reported_at is not null
    group by 1
  )
  select jsonb_build_object('status', 'ok',
    'clients', (select coalesce(jsonb_object_agg(s.part, s.n), '{}') from stands s),
    'open', (select jsonb_build_object(
      'checkin', count(*) filter (where kind = 'checkin'),
      'plan', count(*) filter (where kind = 'plan'),
      'swap', count(*) filter (where kind = 'swap'),
      'overdue', count(*) filter (where due_at < sampled)
    ) from work),
    'month', (select jsonb_build_object(
      'sent', count(*),
      'done', count(*) filter (where end_reason = 'answered'),
      'on_time', count(*) filter (where end_reason = 'answered' and reported_at <= deadline_at and coalesce(f_state, 'none') <> 'rejected')
    ) from looked),
    'opens', opens,
    'weeks', (select coalesce(jsonb_agg(jsonb_build_object('i', w.i, 'done', w.done, 'on_time', w.on_time) order by w.i), '[]') from weeks w)
  ) into answer;
  return answer;
end
$fn$;
delete from supabase_migrations.schema_migrations where version = '20270331010700';
notify pgrst, 'reload schema';
commit;
