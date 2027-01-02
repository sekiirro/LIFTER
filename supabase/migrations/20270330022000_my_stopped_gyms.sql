-- The name of a gym the reader belongs to and cannot open now, for the page that says so. Nothing else about it: no
-- reason, no date, no people. Without an account of their own in it, nobody is told that such a gym exists.
create or replace function public.my_stopped_gyms()
returns table (id uuid, name text) language sql stable security definer set search_path = '' as $$
  select w.id, w.name
  from public.workspace_memberships m join public.workspaces w on w.id = m.workspace_id
  where m.user_id = auth.uid() and m.revoked_at is null
    and w.suspended_at is not null and w.archived_at is null
    and app_private.current_staff_role() in ('workspace_owner', 'trainer')
    and not app_private.deletion_actor_is_denied()
  order by w.name, w.id
$$;
alter function public.my_stopped_gyms() owner to postgres;
revoke all on function public.my_stopped_gyms() from public, anon, authenticated, service_role;
grant execute on function public.my_stopped_gyms() to authenticated;
notify pgrst, 'reload schema';
