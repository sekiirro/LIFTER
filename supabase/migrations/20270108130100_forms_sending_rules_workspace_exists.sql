-- Keep Platform Owner reads scoped to an explicitly existing workspace.
create or replace function public.read_forms_sending_rules(p_workspace_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  policies jsonb;
  clients jsonb;
  scheduler_active boolean;
begin
  if actor is null or p_workspace_id is null
    or not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return '{"status":"not_found"}'::jsonb;
  end if;

  role := app_private.current_staff_role();
  if role is null
    or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return '{"status":"not_found"}'::jsonb;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'formId', p.form_id,
        'versionNumber', p.version_number,
        'audienceKind', p.audience_kind,
        'specificClientIds', to_jsonb(p.specific_client_ids),
        'triggerKind', p.trigger_kind,
        'timing', p.timing,
        'stopConditions', p.stop_conditions,
        'configuredAt', p.configured_at,
        'updatedAt', p.updated_at
      ) order by p.form_id
    ), '[]'::jsonb
  ) into policies
  from app_private.form_assignment_policies p
  where p.workspace_id = p_workspace_id;

  select coalesce(
    jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name, c.id),
    '[]'::jsonb
  ) into clients
  from public.clients c
  where c.workspace_id = p_workspace_id
    and c.approval_state = 'approved';

  select exists (
    select 1 from cron.job j
    where j.jobname = 'lifter-f15-alerts'
      and j.username = current_user
      and j.active
  ) into scheduler_active;

  return jsonb_build_object(
    'status', 'ok',
    'policies', policies,
    'approvedClients', clients,
    'schedulerActive', scheduler_active
  );
exception when others then
  return '{"status":"not_found"}'::jsonb;
end
$$;

alter function public.read_forms_sending_rules(uuid) owner to postgres;
revoke all on function public.read_forms_sending_rules(uuid)
  from public, anon, service_role;
grant execute on function public.read_forms_sending_rules(uuid)
  to authenticated;
