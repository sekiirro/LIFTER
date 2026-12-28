-- The name at the top of the client's app is their workspace's (owner's decision, 2026-12-27): the one it published, in both languages, as the
-- Appearance preview shows it, and its own name when it published none. Only of the workspace the signed-in client belongs to, also while they
-- wait for approval, after a rejection and when their plan has ended: they still open pages with this header.
create function public.client_workspace_name_read()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('status', 'ok', 'name', w.name, 'en', btrim(coalesce(v.fields #>> '{name,en}', '')), 'ar', btrim(coalesce(v.fields #>> '{name,ar}', '')))
    from public.clients c join public.workspaces w on w.id = c.workspace_id
    left join app_private.branding_current_publications p on p.workspace_id = c.workspace_id
    left join app_private.branding_published_versions v on v.workspace_id = p.workspace_id and v.id = p.version_id
    where c.auth_user_id = auth.uid() and c.deletion_state = 'active'), jsonb_build_object('status', 'not_permitted'))
$$;
alter function public.client_workspace_name_read() owner to postgres;
revoke all on function public.client_workspace_name_read() from public, anon, service_role;
grant execute on function public.client_workspace_name_read() to authenticated;
notify pgrst, 'reload schema';
