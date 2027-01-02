-- Read a coach's own clients once per question, not once for every row (20270331010600). `x in (select f())` inside these
-- queries ran f for each row: 188 times in one coach_today of a gym of 10,000. As an array it is read once. Same answers.
-- Owner, grants and settings of both functions stay as they are.

create or replace function app_private.coach_plan_items(p_workspace_id uuid, p_actor uuid) returns setof app_private.coach_item
language sql stable security definer set search_path = '' as $$
  select distinct on (x.client_id)
    'plan'::text, x.ref, x.client_id, x.due_at, x.sent_at, x.began_at, x.began_because, x.fresh, false
  from (
    select coalesce(rw.source_assignment_id, rw.task_id) as ref, rw.client_id, rw.deadline_at as due_at,
      s.submitted_at as sent_at, rw.started_at as began_at,
      case when rw.start_reason in ('sent', 'migration_backfill') then 'plan_start' else rw.start_reason end as began_because,
      rw.start_reason in ('transfer', 'no_coach_before') as fresh
    from app_private.responsibility_windows rw
    join public.clients c on c.workspace_id = rw.workspace_id and c.id = rw.client_id
    left join app_private.form_submissions s on s.workspace_id = rw.workspace_id and s.assignment_id = rw.source_assignment_id
    where rw.workspace_id = p_workspace_id and rw.task_kind = 'initial_plan' and rw.ended_at is null
      and rw.responsible_trainer_id = p_actor
    union all
    select a.id, a.client_id, sla.deadline_at, s.submitted_at, null::timestamptz, null::text, false
    from app_private.form_submission_slas sla
    join public.form_assignments a on a.workspace_id = sla.workspace_id and a.id = sla.assignment_id
    join app_private.form_submissions s on s.workspace_id = a.workspace_id and s.assignment_id = a.id
    where sla.workspace_id = p_workspace_id
      and a.client_id = any(array(select app_private.coach_own_clients(p_workspace_id, p_actor)))
      and a.occurrence_key in ('initial:' || a.client_id::text, 'initial')
      and not exists (select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id and rw.task_kind = 'initial_plan' and rw.source_assignment_id = a.id)
      and not (
        exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'workout' and d.delivered_at >= s.submitted_at)
        and exists (select 1 from public.plan_deliveries d where d.workspace_id = a.workspace_id and d.client_id = a.client_id
          and d.plan_kind = 'nutrition' and d.delivered_at >= s.submitted_at))
  ) x
  order by x.client_id, x.sent_at, x.ref
$$;

create or replace function app_private.coach_food_items(p_workspace_id uuid, p_actor uuid) returns setof app_private.coach_item
language sql stable security definer set search_path = '' as $$
  select 'food'::text, q.id, q.client_id, null::timestamptz, q.created_at, null::timestamptz, null::text, false,
    q.prepared_at is not null
  from public.food_replacement_requests q
  where q.workspace_id = p_workspace_id and q.status = 'open'
    and q.client_id = any(array(select app_private.coach_own_clients(p_workspace_id, p_actor)))
$$;
