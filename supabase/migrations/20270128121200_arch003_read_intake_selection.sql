create or replace function public.read_intake_selection(
  p_workspace_id uuid,
  p_client_id uuid
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  role public.staff_role;
  selection app_private.form_assignment_selections%rowtype;
  selection_json jsonb := null;
  assignable_json jsonb;
begin
  if auth.uid() is null or p_workspace_id is null or p_client_id is null then
    return '{"status":"not_found"}'::jsonb;
  end if;

  role := app_private.current_staff_role();
  if role is null or not app_private.role_has_capability(role, 'assign_intake_form')
    or not app_private.has_workspace_access(p_workspace_id, 'assign_intake_form') then
    return '{"status":"not_found"}'::jsonb;
  end if;

  if not exists (
    select 1 from public.clients c
    where c.workspace_id = p_workspace_id and c.id = p_client_id
  ) then
    return '{"status":"not_found"}'::jsonb;
  end if;

  select s.* into selection
  from app_private.form_assignment_selections s
  where s.workspace_id = p_workspace_id and s.client_id = p_client_id;

  if found then
    selection_json := jsonb_build_object(
      'formId', selection.form_id,
      'versionNumber', selection.version_number,
      'state', case when exists (
        select 1 from public.form_assignments a
        where a.workspace_id = p_workspace_id and a.client_id = p_client_id
          and a.form_id = selection.form_id and a.version_number = selection.version_number
      ) then 'assigned' else 'waiting_for_approval' end
    );
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'formId', latest.form_id,
    'versionNumber', latest.version_number
  ) order by latest.form_id), '[]'::jsonb)
  into assignable_json
  from (
    select distinct on (v.form_id) v.form_id, v.version_number
    from public.form_versions v
    where v.workspace_id = p_workspace_id and v.status = 'published'
      and app_private.f15_current_terms_policy(v.terms_policy_version)
    order by v.form_id, v.version_number desc
  ) latest;

  return jsonb_build_object(
    'status', 'ok',
    'selection', selection_json,
    'assignable', assignable_json
  );
exception when others then
  return '{"status":"unavailable"}'::jsonb;
end
$function$;

alter function public.read_intake_selection(uuid, uuid) owner to postgres;
revoke all on function public.read_intake_selection(uuid, uuid) from public, anon, service_role;
grant execute on function public.read_intake_selection(uuid, uuid) to authenticated;
