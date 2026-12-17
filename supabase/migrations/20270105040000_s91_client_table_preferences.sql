-- S91 BE-01 (F11 FR-032): per-user, per-workspace directory layout.
create table public.client_table_preferences (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  table_key text not null check (table_key ~ '^[a-z][a-z0-9_-]{0,63}$'),
  preferences jsonb not null check (
    jsonb_typeof(preferences) = 'object'
    and octet_length(preferences::text) <= 8192
  ),
  updated_at timestamptz not null default statement_timestamp(),
  primary key (workspace_id,user_id,table_key)
);
alter table public.client_table_preferences enable row level security;
alter table public.client_table_preferences force row level security;
create policy client_table_preferences_read_own on public.client_table_preferences
  for select to authenticated using (
    user_id=auth.uid() and app_private.has_workspace_access(workspace_id,'coaching_work')
  );
create policy client_table_preferences_insert_own on public.client_table_preferences
  for insert to authenticated with check (
    user_id=auth.uid() and app_private.has_workspace_access(workspace_id,'coaching_work')
  );
create policy client_table_preferences_update_own on public.client_table_preferences
  for update to authenticated using (
    user_id=auth.uid() and app_private.has_workspace_access(workspace_id,'coaching_work')
  ) with check (
    user_id=auth.uid() and app_private.has_workspace_access(workspace_id,'coaching_work')
  );
create policy client_table_preferences_delete_own on public.client_table_preferences
  for delete to authenticated using (
    user_id=auth.uid() and app_private.has_workspace_access(workspace_id,'coaching_work')
  );
revoke all on public.client_table_preferences from public,anon,service_role;
grant select,insert,update,delete on public.client_table_preferences to authenticated;
