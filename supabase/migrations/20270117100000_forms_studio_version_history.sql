-- Read-only version history for an authorized workspace form.
create function public.read_forms_studio_versions(
  p_workspace_id uuid,
  p_form_id uuid,
  p_version_number integer default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  items jsonb;
  snapshot jsonb;
begin
  if auth.uid() is null
    or p_workspace_id is null
    or p_form_id is null
    or not app_private.has_workspace_access(p_workspace_id, 'author_forms')
    or not exists (
      select 1 from public.forms f
      where f.workspace_id = p_workspace_id and f.id = p_form_id
    ) then
    return '{"status":"not_found"}'::jsonb;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'number', v.version_number, 'status', v.status,
      'createdAt', v.created_at, 'publishedAt', v.published_at
    ) order by v.version_number desc
  ), '[]'::jsonb)
  into items
  from public.form_versions v
  where v.workspace_id = p_workspace_id and v.form_id = p_form_id;

  if p_version_number is not null then
    select v.definition into snapshot
    from public.form_versions v
    where v.workspace_id = p_workspace_id and v.form_id = p_form_id
      and v.version_number = p_version_number and v.status = 'published';
    if snapshot is null then
      return '{"status":"not_found"}'::jsonb;
    end if;
  end if;

  return jsonb_build_object('status', 'ok', 'versions', items, 'definition', snapshot);
end
$$;

alter function public.read_forms_studio_versions(uuid, uuid, integer) owner to postgres;
revoke all on function public.read_forms_studio_versions(uuid, uuid, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.read_forms_studio_versions(uuid, uuid, integer) to authenticated;
