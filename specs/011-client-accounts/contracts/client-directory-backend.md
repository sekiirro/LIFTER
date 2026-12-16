# S91 Client Directory Backend Contract

This contract is owned by F11 and applies to the rebuilt Clients table (S91 BE-01). All Server Actions derive the actor from the signed session; `user_id`, role and authorization scope are never accepted as caller authority.

## Directory query

The Clients directory default page size is **15 rows**. Pagination stays server-side and uses the existing RPC `p_limit` and offset; do not alter the RPC signature or its pagination semantics. The UI keeps the approved C42 Morphing Page Dots pager unchanged. Selection state is keyed independently of the visible page and persists across pagination, search and filter changes. The bulk-export action's separate cap of 50 unique client IDs per request is unchanged.

```ts
export type DirectorySort = 'status' | 'package' | 'expiry' | 'urgency';
export type SortDirection = 'asc' | 'desc';
export type DirectoryFilters = {
  status?: string[];
  packageVersionIds?: string[];
  trainerIds?: string[];
  expiryBuckets?: string[];
  urgency?: Array<'HIGH' | 'MID' | 'LOW'>;
};
export type ClientDirectoryRequest = {
  workspaceId: string;
  searchTokens: string[];
  filters: DirectoryFilters;
  sort: { field: DirectorySort; direction: SortDirection };
  page: { limit: number; cursor: string | null };
};
export type ClientDirectoryActionResult =
  | { status: 'ok'; rows: ClientDirectoryRow[]; nextCursor: string | null }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' };
export async function loadClientsDirectoryAction(
  input: ClientDirectoryRequest,
): Promise<ClientDirectoryActionResult>;
```

`ClientDirectoryRow` contains `clientId`, `platformUsername`, `telegramUsername`, `firstName`, `lastName`, `lifecycleState`, `effectiveExpiry`, `remainingSeconds`, `elapsedSeconds`, `resumptionDate`, `packageVersionId`, `packageName`, `packageTierRank`, `purchasedDuration`, `responsibleTrainerName`, `joinedAt`, `urgency`, `pendingActivation`, `urgencyKind` (`plan` | `review` | null), `urgencyDueAt` (ISO instant or null), `urgencyRemainingSeconds` (signed integer or null), `urgencySourceAssignmentId` (UUID or null), and `urgencySourceSubmissionId` (UUID or null). The two source IDs identify the exact source fact selected by `urgencyKind`/`urgencyDueAt`; submission ID is null when the selected urgency has no submission yet. They are additive lineage fields and must not alter existing predicates, authorization, ordering, or the behavior of existing columns (AR-033-01). PLAN reuses the frozen F15 D-03 deadline attached to the client's first-time intake submission and clears on authoritative delivery of the first workout/nutrition pair. REVIEW reuses the existing check-in review window of 24 hours after submission and clears on the coach's reviewed transition. If both deadlines exist, the earlier one wins. Awaiting activation remains LOW. The caller formats signed remaining seconds as days, hours when under one day, negative overdue time, or a dash when no deadline is due. Role-based data masking follows the existing authorized directory scope. (Corrected PO-approved S91-PO-4 item 3.)

Database RPC:

```sql
public.staff_client_directory_v2(p_workspace_id uuid, p_query jsonb)
returns jsonb
```

`filters.status` values select the visible badge derived from `lifecycle_state`: `pending-approval` selects Pending; `active` and `future` select Active; `expiring`, `expired`, `frozen`, `awaiting_activation`, `refunded` and `other` select their same-named badges. The filter never matches raw subscription `source_status` or approval values on their own. An `Expiring` badge is therefore not returned for `active`. `other` is an explicit, filterable badge value.

Success: `{"status":"ok","clients":[ClientDirectoryRow...],"next_cursor":string|null}`. Safe failures: `{"status":"invalid_input"}`; authorization raises SQLSTATE `42501`. The authenticated workspace and current RLS checks are repeated inside the RPC.

## Table preferences

```ts
export type ClientTablePreferences = {
  columns: Array<{
    id:
      | 'name'
      | 'status'
      | 'package'
      | 'expiry'
      | 'urgency'
      | 'trainer'
      | 'joined';
    visible: boolean;
    width: number;
    order: number;
  }>;
};
export async function getClientTablePreferencesAction(input: {
  workspaceId: string;
  tableKey: string;
}): Promise<
  | { status: 'ok'; preferences: ClientTablePreferences | null }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' }
>;
export async function saveClientTablePreferencesAction(input: {
  workspaceId: string;
  tableKey: string;
  preferences: ClientTablePreferences;
}): Promise<
  | { status: 'ok'; preferences: ClientTablePreferences }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' }
>;
export async function resetClientTablePreferencesAction(input: {
  workspaceId: string;
  tableKey: string;
}): Promise<
  | { status: 'ok'; preferences: null }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' }
>;
```

Persistence is the authenticated `public.client_table_preferences` table, keyed by `(workspace_id,user_id,table_key)`. The signed-in action supplies `user_id` from the server actor. Forced RLS independently permits select/insert/update/delete only when `user_id=auth.uid()` and the user has workspace access. Reset deletes only that row.

## CSV preview

```ts
export type CsvClientImportPreview = {
  status: 'ok' | 'invalid_input' | 'not_permitted' | 'unavailable';
  rows?: Array<{ rowNumber: number; valid: boolean; errors: string[] }>;
  validRowCount?: number;
  invalidRowCount?: number;
};
export async function previewClientCsvAction(input: {
  workspaceId: string;
  csvText: string;
}): Promise<CsvClientImportPreview>;
```

Headers are `packageVersionId,name,dateOfBirth,username,telegramUsername,email,phone,password`, with optional `installments` JSON. `phone` contains the same `country`/`nationalNumber` JSON string accepted by manual creation. The parser is RFC 4180 aware, rejects formula-leading cells and caps files at 500 data rows and 1 MB (PO-approved S91-PO-4 item 2).

```ts
export type CsvClientImportCommit = {
  status: 'ok' | 'invalid_input' | 'not_permitted' | 'unavailable';
  rows?: Array<{
    rowNumber: number;
    status: string;
    clientId?: string;
    errors?: string[];
  }>;
};
export async function commitClientCsvAction(input: {
  workspaceId: string;
  csvText: string;
}): Promise<CsvClientImportCommit>;
```

Preview performs no writes and checks rows again at commit. Commit uses the existing `createManualClient`/`manual_client_create` path independently per valid row, preserving pending-approval and audit behavior; invalid/duplicate rows receive per-row outcomes while other valid rows continue (PO-approved S91-PO-4 item 2).

The read-only database validation boundary is `public.preview_manual_client_import(p_workspace_id uuid,p_rows jsonb) returns jsonb`. It independently checks PO/WO workspace scope, current package availability, global email/phone uniqueness, workspace username uniqueness, and duplicates in the submitted rows; it creates no Auth or client records.

## Responsible Trainer reassignment

```ts
export async function reassignClientTrainerAction(input: {
  workspaceId: string;
  clientId: string;
  trainerUserId: string;
}): Promise<
  | { status: 'ok'; assignmentId: string }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' }
>;
```

The action calls the existing authenticated RPC `public.assign_client_responsible_trainer(p_workspace_id uuid, p_client_id uuid, p_trainer_user_id uuid)`. Application authorization is PO-only; the RPC retains its existing independent role/workspace validation and audit behavior.

## Multi-client export

```ts
export type ClientBulkExportRequest = {
  workspaceId: string;
  clientIds: string[];
  kind: 'workout' | 'nutrition' | 'both';
  format: 'pdf' | 'excel' | 'both';
  locale: 'en' | 'ar';
};
export type ClientBulkExportItem = {
  clientId: string;
  kind: 'workout' | 'nutrition';
  outcome: 'success' | 'denied' | 'no_published_revision';
  printTabUrl?: string;
  excelDownloadHandle?: {
    fileName: string;
    contentType: string;
    contentBase64: string;
  };
};
export async function exportSelectedClientsAction(
  input: ClientBulkExportRequest,
): Promise<
  | { status: 'ok'; results: ClientBulkExportItem[] }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' }
>;
```

Exactly one item is returned for every requested `(clientId, kind)` pair. Successful items identify the current published revision in their print URL. Excel data is returned as a download handle (`fileName`, MIME `contentType`, base64 payload); each selected client is independently authorized and audited. Bulk requests use each client's newest plan root and highest published revision; single export keeps explicit revision selection (PO-approved S91-PO-4 item 1).

The action accepts up to 50 unique client IDs per request. When a client has multiple plan roots of one kind, bulk export selects the most recently created root and its highest published revision number (PO-approved S91-PO-4 item 1).

The server-side scope check is `public.staff_authorized_export_client_ids(p_workspace_id uuid, p_client_ids uuid[]) returns uuid[]`. It returns only selected client IDs that exist in the requested workspace when the signed-in actor has `coaching_work`; the action records a denial for each unreturned selection before resolving plan roots.
