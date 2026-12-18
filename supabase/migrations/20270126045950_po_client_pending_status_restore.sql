-- Preserve F11 pending-registration status semantics while reporting suspension.
create or replace function public.client_self_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select case
    when c.deactivated_at is null and c.deletion_state = 'active'
      and w.suspended_at is null
      then jsonb_build_object('status', 'ok', 'approval_state', c.approval_state)
    when w.suspended_at is not null then jsonb_build_object('status', 'workspace_suspended')
    else jsonb_build_object('status', 'not_permitted') end
    from public.clients c join public.workspaces w on w.id = c.workspace_id
    where c.auth_user_id = auth.uid()), jsonb_build_object('status', 'not_permitted'))
$$;
alter function public.client_self_status() owner to postgres;
revoke all on function public.client_self_status() from public, anon, authenticated, service_role;
grant execute on function public.client_self_status() to authenticated;

notify pgrst, 'reload schema';
