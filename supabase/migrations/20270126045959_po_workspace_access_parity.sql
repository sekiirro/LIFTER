-- Preserve role/capability validation for platform owners; add only PB4 feature and suspension checks.
create or replace function app_private.has_workspace_access(ws uuid, cap text default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and (cap is null or app_private.role_has_capability(app_private.current_staff_role(), cap))
    and (cap is null or app_private.workspace_feature_allows_capability(ws, cap))
    and (
      app_private.is_platform_owner() or (
        app_private.current_staff_role() is not null
        and exists (
          select 1 from public.workspace_memberships m
          join public.workspaces w on w.id = m.workspace_id
          where m.workspace_id = ws and m.user_id = auth.uid()
            and m.revoked_at is null and w.suspended_at is null
        )
      )
    )
$$;
alter function app_private.has_workspace_access(uuid, text) owner to postgres;
revoke execute on function app_private.has_workspace_access(uuid, text) from public, anon;
grant execute on function app_private.has_workspace_access(uuid, text) to authenticated;

notify pgrst, 'reload schema';
