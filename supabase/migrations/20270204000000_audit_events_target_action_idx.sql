create index if not exists audit_events_target_action_idx
  on public.audit_events (target_id, action)
  where target_id is not null;
