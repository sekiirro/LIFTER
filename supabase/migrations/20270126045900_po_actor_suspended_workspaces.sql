-- Return only the caller's suspended workspace IDs so the app can render a
-- useful access message even though RLS hides those workspaces from the caller.
create or replace function public.actor_suspended_workspaces()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.workspace_id order by m.workspace_id),'{}'::uuid[])
  from public.workspace_memberships m join public.workspaces w on w.id=m.workspace_id
  where auth.uid() is not null and m.user_id=auth.uid() and m.revoked_at is null and w.suspended_at is not null
$$;
alter function public.actor_suspended_workspaces() owner to postgres;
revoke all on function public.actor_suspended_workspaces() from public,anon,authenticated,service_role;
grant execute on function public.actor_suspended_workspaces() to authenticated;
