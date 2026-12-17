# Priorities backend contracts — S93 amendment

Authority: S93-PO-5/PO-6. Findings: P08W-01, P08W-02, P08W-03, P08W-14. Requirements: FR-010–FR-014.

## Read

`read_priorities(p_workspace_id uuid, p_cursor jsonb default null, p_page_size integer default 50)` returns `status`, ordered `items`, `next_cursor`, exact full-set `total_count`, and exact full-set `unread_count`. Counts cover the identical authorized canonical open set used to produce paged items; cursor position/page size do not alter counts. Each row retains its authorization-safe `display` and activities. F15 `activities[].stage` is a typed localization key from exactly:

- `client_owners_immediate`
- `client_trainer_24h`
- `client_owners_24h`
- `client_owners_48h`
- `trainer_initial`
- `trainer_owners_24h`

Unknown stage values are omitted, not copied into display/title fields.

## Mutations

`set_priority_read_state(p_workspace_id uuid, p_event_key text, p_is_read boolean)` keeps its existing contract.

`mark_all_priorities_read(p_workspace_id uuid)` returns `{status:'ok', affected_count: integer}` on success. It operates atomically on every currently unread, authorized, open canonical item belonging to `auth.uid()` in the selected workspace, returns the number actually changed, and is idempotent. A repeated call returns zero. No other workspace, recipient, role, already-read or resolved item may change. Authorization and eligibility must match the single-item mutation and canonical reader. Revoke EXECUTE from PUBLIC/anon/service_role and grant only the intended authenticated role; the function itself checks WO authorization and workspace access.

## Payment destination

Installment source `display.href` is `/payments/<subscription-id>?workspace=<workspace-id>&client=<client-id>`. All three IDs come from the same authorized, workspace-scoped subscription/client lineage. No fallback to `/subscriptions`, display text, or a different client is permitted.
