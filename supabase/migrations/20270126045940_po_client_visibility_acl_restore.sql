-- PB4 delta 3: keep the F22/F23 predicates' post-PB4 logic and their original ACLs.
create or replace function app_private.client_has_access(ws uuid, cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.clients c join public.workspaces w on w.id = c.workspace_id
    where c.workspace_id = ws and c.id = cid and c.auth_user_id = auth.uid()
      and c.approval_state = 'approved' and c.deactivated_at is null
      and c.deletion_state = 'active' and w.suspended_at is null
  )
$$;
alter function app_private.client_has_access(uuid, uuid) owner to postgres;
revoke all on function app_private.client_has_access(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function app_private.f23_client_progress_visible(p_workspace_id uuid, p_client_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.workspace_feature_enabled(p_workspace_id, 'progress_tracking')
    and app_private.client_has_access(p_workspace_id, p_client_id)
    and exists(select 1 from public.subscriptions s
      cross join lateral app_private.f13_project_entitlement(s.workspace_id, s.id,
        (statement_timestamp() at time zone 'Africa/Cairo')::date) as e(value)
      where s.workspace_id = p_workspace_id and s.client_id = p_client_id
        and e.value->>'status' in ('active', 'frozen'))
    and not coalesce((case when exists(select 1 from public.clients c
        where c.workspace_id = p_workspace_id and c.id = p_client_id)
      then (app_private.f13_client_overdue_state(p_workspace_id, p_client_id,
        (statement_timestamp() at time zone 'Africa/Cairo')::date)->>'overdue')::boolean end), false)
$$;
alter function app_private.f23_client_progress_visible(uuid, uuid) owner to postgres;
revoke all on function app_private.f23_client_progress_visible(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function app_private.f23_client_progress_visible(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
