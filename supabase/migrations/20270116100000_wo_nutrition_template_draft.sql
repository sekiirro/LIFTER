-- Assign a specific workspace nutrition template version atomically.
create function public.create_nutrition_draft_from_template(
  p_workspace_id uuid,
  p_client_id uuid,
  p_template_id uuid,
  p_version integer,
  p_operation_key uuid,
  p_load_operation_key uuid
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare draft_id uuid; loaded jsonb;
begin
  draft_id := public.create_plan_draft(
    p_workspace_id, p_client_id, 'nutrition', '{}'::jsonb, p_operation_key
  );
  loaded := public.load_nutrition_template_version(
    draft_id, 'workspace', p_template_id, p_version, p_load_operation_key
  );
  if (loaded ->> 'loaded') is distinct from 'true' then
    raise exception 'nutrition_template_not_loaded';
  end if;
  return draft_id;
end;
$$;
revoke all on function public.create_nutrition_draft_from_template(uuid,uuid,uuid,integer,uuid,uuid) from public, anon, service_role;
grant execute on function public.create_nutrition_draft_from_template(uuid,uuid,uuid,integer,uuid,uuid) to authenticated;
