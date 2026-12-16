-- f22_subscription_core filters by workspace/client without constraining kind.
-- The existing initial-only partial index therefore cannot support its scan.
create index if not exists subscriptions_workspace_client_core_idx
  on public.subscriptions (workspace_id, client_id);
