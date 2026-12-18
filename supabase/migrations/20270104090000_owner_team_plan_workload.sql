-- T-S-PO9 D6 / S90-PO-10: per-trainer plan counts for the owner home Team card.
-- Reads only facts the app already records: delivered plans (F19 plan_deliveries)
-- and plan-delay events (P7 workforce_plan_delay_events). Counts only; no new rule.
create or replace function public.owner_team_plan_workload(p_workspace_id uuid)
returns table (trainer_user_id uuid, completed_plans bigint, late_plans bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  role public.staff_role := app_private.current_staff_role();
begin
  if actor is null or role is null
    or role not in ('platform_owner'::public.staff_role, 'workspace_owner'::public.staff_role)
    or p_workspace_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  return query
  with trainers as (
    select d.delivered_by as user_id from public.plan_deliveries d
      where d.workspace_id = p_workspace_id
    union
    select e.trainer_user_id from public.workforce_plan_delay_events e
      where e.workspace_id = p_workspace_id
  )
  select t.user_id,
    (select count(distinct d.plan_id) from public.plan_deliveries d
      where d.workspace_id = p_workspace_id and d.delivered_by = t.user_id),
    (select count(*) from public.workforce_plan_delay_events e
      where e.workspace_id = p_workspace_id and e.trainer_user_id = t.user_id)
  from trainers t;
end
$$;
alter function public.owner_team_plan_workload(uuid) owner to postgres;
revoke all on function public.owner_team_plan_workload(uuid) from public, anon, authenticated, service_role;
grant execute on function public.owner_team_plan_workload(uuid) to authenticated;
