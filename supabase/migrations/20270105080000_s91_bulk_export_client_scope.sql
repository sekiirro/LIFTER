-- S91 BE-01 F17/F18 A5: authorize selected client identities without exposing
-- the clients table through its intentionally narrower authenticated RLS.
create function public.staff_authorized_export_client_ids(
  p_workspace_id uuid,
  p_client_ids uuid[]
) returns uuid[]
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or p_workspace_id is null
    or p_client_ids is null
    or cardinality(p_client_ids) < 1
    or cardinality(p_client_ids) > 50
    or not app_private.has_workspace_access(p_workspace_id,'coaching_work') then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  return coalesce(
    array(
      select c.id from public.clients c
      where c.workspace_id=p_workspace_id and c.id=any(p_client_ids)
      order by c.id
    ),
    '{}'::uuid[]
  );
end;
$$;
alter function public.staff_authorized_export_client_ids(uuid,uuid[]) owner to postgres;
revoke all on function public.staff_authorized_export_client_ids(uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.staff_authorized_export_client_ids(uuid,uuid[]) to authenticated;
comment on function public.staff_authorized_export_client_ids(uuid,uuid[]) is
  'S91 bulk export client identity scope check. Returns only selected existing ids when the actor has coaching_work in the workspace.';
