# Feature Specification: Unified Priorities

**Feature Branch**: `s93-prio`
**Status**: Clarified for architecture review; docs-only
**Authority**: S93-PO-4/5/6, S92-PO-6, S92-PO-1, S91-PO-7/6. S90-PO-6 is superseded as noted below.

## Clarifications

- **S93-PO-5** (`C:/Users/NEW LAP/.lifter/runs/s93-po/s93-po-5.verbatim.txt`): one system named Priorities (الأولويات), with sidebar `/priority` full view and bell compact panel. Same events/data/statuses/unread counts; mutations synchronize immediately; no separate feed/business logic.
- **S93-PO-6** (`C:/Users/NEW LAP/.lifter/runs/s93-po/s93-po-6.verbatim.txt`): PD-01 resolved items leave both views immediately, with no history; PD-02 per-recipient read/unread applies to every kind and is independent of work state; PD-03 remove Dismiss everywhere; PD-04 WO only for this system, other roles retain current surfaces; PD-05 PLAN/REVIEW is one work item and F15 alert stages are activity within it.
- **AR-033-01** (architect ruling, listed for PO review; derived from S93-PO-6 PD-05 + FR-006): extend the authorized WO directory urgency projection additively to return exact urgency-source lineage: `urgencySourceAssignmentId` and nullable `urgencySourceSubmissionId` for the PLAN/REVIEW fact selected by `urgencyKind`/`urgencyDueAt`. The canonical item and F15 stages are associated only using that exact identity; never client ID, display text, or time. Preserve authorization, predicates, ordering, and all existing columns' behavior byte-for-byte. Prove old-output parity for Cairo and s91-empty.
- **S93-PO-4** (`C:/Users/NEW LAP/.lifter/runs/s93-po/s93-po-4.verbatim.txt`): WO PLAN/REVIEW comes only from the already authorized client-directory urgency projection. Do not call `get_trainer_checkins` for WO and do not show `clientDelay`/`trainerDelay` to WO. Partial-load notice only for genuine source failures.
- **S93 backend amendment — S93-PO-5/PO-6, P08W-01/02/03/14:** preserve the PO-approved single Priorities system and WO-only access while closing backend contract gaps. Mark-all means every currently unread, authorized open item in the selected workspace for the authenticated WO, atomically/idempotently; it returns affected count. Counts are computed over the complete canonical eligible set before pagination. Payment action hrefs identify `/payments/<subscription-id>` and carry the correct workspace and client query parameters from authorized source rows. F15 activity exposes only the documented stage keys `client_owners_immediate`, `client_trainer_24h`, `client_owners_24h`, `client_owners_48h`, `trainer_initial`, and `trainer_owners_24h`; keys are localization identifiers, never display fallbacks. Unknown stored stage keys are not emitted as raw text.
- **S92-PO-6** remains unchanged: no WO workspace-wide check-in queue/history; scoped single-client exception remains. **S92-PO-1/CT-URG-7** retains the source lifecycle/display meaning for Reviewed.
- **S91-PO-7** remains no archiving. Dismiss controls and effects are removed from both Priorities views. Existing `dismissed_at` values are not migrated, cleared, or assigned new legacy-data handling in this feature; they are not a Priorities action/state. No data backfill is authorized.
- **S90-PO-6** wording that treated Priority and Notifications as separate surfaces is superseded by S93-PO-5. S92-PO-6 access limits remain unchanged. Other role surfaces are explicitly outside this WO-only change.
- No open product ambiguities are assumed. Source lifecycle predicates/order are constrained to existing facts and listed below; no new urgency policy, history, dismissal, or other-role behavior is introduced.

## User scenarios & acceptance

### US1 — One workspace-scoped feed in two views

1. **Given** a WO in workspace W with authorized open Priorities items, **When** the bell compact panel and `/priority` full page load, **Then** both consume the same canonical feed for W, show the same items and read states, and show the exact same total unread-open count, independent of pagination.
2. **Given** an item shown in both views, **When** it is marked read or unread in either view, **Then** its persisted recipient state and both views update immediately in the same tab without navigation/reload.
3. **Given** a WO switches from W1 to W2, **When** either view opens or revalidates, **Then** no W1 item or count is displayed as W2 data.
4. **Given** either view regains focus or opens, **When** it revalidates, **Then** it reflects persisted canonical state, including changes from another tab/session.
5. **Given** a WO has unread items across multiple pages in W, **When** mark-all is invoked once, **Then** all and only currently unread authorized open Priority items for that WO and W are marked read, and the response returns the number changed; repeating it returns zero and changes nothing.
6. **Given** the feed contains multiple pages, **When** any page is read, **Then** it returns exact full-set total and unread counts computed with the same source eligibility, workspace, recipient and authorization predicates as the paged items.

### US2 — Lifecycle, acknowledgment, and alert activity

1. **Given** any open item kind, **When** a WO marks it read or unread, **Then** only that recipient's read state changes; the work lifecycle remains unchanged.
2. **Given** an item's source lifecycle reaches its existing terminal fact, **When** either view next reads the canonical projection, **Then** the item is absent from both views and unread count, with no resolved/history view.
3. **Given** an open PLAN/REVIEW work item has F15 alert stages, **When** the item is projected, **Then** there is one work-item row and its applicable F15 stages appear as activity within that item, not duplicate work rows.
4. **Given** the source is an installment, **When** its action href is projected, **Then** it targets `/payments/<subscription-id>` with the authorized workspace and client identifiers required by that route.
5. **Given** an F15 stage is projected, **When** the client localizes its stage, **Then** the payload supplies one key from the closed documented set in Clarifications; no raw/unrecognized stage value is used as user-visible text.

### US3 — Authorized WO source and ordering

1. **Given** WO PLAN/REVIEW items are projected, **When** the reader builds the feed, **Then** it uses the authorized directory urgency projection only and never reads the workspace check-in queue/history or exposes trainer/client delay kinds.
2. **Given** a WO requests a foreign workspace or item key, **When** a list, count, or mutation is attempted, **Then** no foreign data/count/state is disclosed or changed.
3. **Given** items have existing due/urgency/created signals, **When** the feed orders them, **Then** it uses only those existing signals and deterministic tie-breaking, with no invented score/deadline/SLA.

## Requirements

- **FR-001**: Provide one canonical, workspace-scoped WO Priorities feed. `/priority` is the full view and the bell panel is the compact view; both MUST consume the same server contract and canonical item identities. Rename the panel “Priorities” / “الأولويات”. Other roles retain their current surfaces.
- **FR-002**: Both views MUST show the same authorized open items, persisted recipient read state, and authoritative exact unread count. Unread count MUST equal the number of canonical open items whose recipient state is unread across the entire feed, not loaded rows. Resolved items are excluded.
- **FR-003**: For every included kind, the WO MUST be able to mark an item read or unread. Read state is per recipient and orthogonal to work lifecycle. Either-view mutation MUST persist and immediately synchronize both views; focus/open revalidation MUST reconcile external changes.
- **FR-004**: Resolution MUST be derived solely from existing source lifecycle facts. A resolved item is removed from both views and count; no resolved/history view is provided. Read/unread, age, failed source reads, and dismissed_at MUST NOT resolve an item.
- **FR-005**: NO dismiss or archive action/control/state may be exposed anywhere in either Priorities view. Existing dismissed_at rows are not transformed/backfilled by this feature; see Clarifications.
- **FR-006**: A PLAN/REVIEW work item is one canonical item. Related F15 alert stages are activity attached within it and share its one recipient read state; they MUST NOT create additional work-item rows. Use the exact `urgencySourceAssignmentId` and nullable `urgencySourceSubmissionId` from the authorized directory projection to identify the selected PLAN/REVIEW source fact and associate F15 stages. Never associate by client, display text, or time. The projection extension is additive; all existing predicates, authorization, ordering, and output behavior remain unchanged. If lineage is absent or does not match, do not associate the stage.
- **FR-007**: WO PLAN/REVIEW is projected only from the already-authorized directory urgency projection (S93-PO-4). Never call `get_trainer_checkins` for WO workspace queue/history; exclude `clientDelay` and `trainerDelay`. Preserve S92-PO-6 unchanged. Genuine source failures remain errors, not empty/resolved results.
- **FR-008**: Existing source predicates define open/resolved: approval is open while pending; installment while a positive balance remains due under the existing payment/ledger projection; PLAN while existing plan-delivery urgency remains; REVIEW until the existing reviewed lifecycle fact; replacement while its existing F23 request lifecycle is open. Other included source notices/activities follow their current source eligibility/stage. Do not create new terminal facts or broaden included sources. Analyze/source parity must confirm exact predicates before implementation.
- **FR-009**: Ordering/urgency MUST use existing source signals (including CT-URG-6/7, due dates and existing Cairo rules) only. No new score, deadline, SLA or workforce urgency. Stable technical tie-breaking may not imply business priority.
- **FR-010**: All list/count/mutation paths MUST enforce selected workspace membership, WO authorization, source authorization and recipient ownership; count and pagination use identical filters. Preserve all other-role authorization boundaries and S92-PO-6.
- **FR-011**: Provide `mark_all_priorities_read(p_workspace_id uuid)` for authenticated WOs. It MUST mark every currently unread canonical open item of that caller in that authorized workspace read in one transaction, return the number of rows/items changed, be idempotent, and enforce the same source eligibility and authorization as `set_priority_read_state`. It MUST NOT affect other recipients, workspaces, roles, resolved items, or already-read items.
- **FR-012**: The canonical reader MUST return exact `total_count` and `unread_count` for the full authorized canonical set, independent of cursor/page size. Both counts MUST use the exact same source predicates, workspace, caller/recipient and authorization boundary as its returned items. `total_count` is open canonical items only.
- **FR-013**: Installment item action href MUST be `/payments/<subscription-id>?workspace=<workspace-id>&client=<client-id>`, with all IDs derived from the same workspace-scoped authorized source row; no display-text-derived parameters or alternate route.
- **FR-014**: F15 activity stage values MUST be typed/documented keys in exactly this closed set: `client_owners_immediate`, `client_trainer_24h`, `client_owners_24h`, `client_owners_48h`, `trainer_initial`, `trainer_owners_24h`. Payloads provide keys for localization, not raw title fallbacks; any unexpected DB value is omitted safely.

## Success criteria

- **SC-001**: For the same actor/workspace snapshot, full and compact views have identical canonical item keys, state, activity association and exact unread count.
- **SC-002**: A successful mark-read/unread in either view is visible in both immediately; failure rolls both back/revalidates to persisted truth.
- **SC-003**: Unread count equals unread open canonical items across >1 page and mixed source kinds; no resolved item contributes.
- **SC-004**: Every source terminal fact removes the canonical item from both views; read/unread, age, source failure and dismissed_at do not resolve it.
- **SC-005**: PLAN/REVIEW and associated F15 stages produce one item with activity, never duplicate rows; source episode identities remain distinct.
- **SC-006**: Negative probes deny foreign workspace/item, forged key, non-WO, revoked actor and unauthorized source access without count/existence leakage; no WO workspace queue/history call occurs.
- **SC-007**: Existing signals determine order; no inferred urgency. Focus/open revalidation restores persisted state; workspace switch clears prior workspace data.
- **SC-008**: Mark-all integration tests cover >1 page, mixed read state and kinds, idempotence, exact affected count, and negative recipient/workspace/role authorization probes; no unauthorized state changes.
- **SC-009**: For each reader page, `total_count` and `unread_count` equal independently derived full-set counts, including across cursor pages; all pages return the same exact totals.
- **SC-010**: Payment href contract tests prove route, workspace and client values are correctly URL-encoded and all originate from workspace-scoped authorized source rows.
- **SC-011**: Stage contract/type/integration tests accept only the six documented keys, and unknown keys never appear in localized display fields.

## Contracts and implementation boundary

- Canonical read boundary: `read_priorities(p_workspace_id uuid, p_cursor jsonb default null, p_page_size integer default 50)` returns ordered `items`, `next_cursor`, exact full-set `total_count`, and exact full-set `unread_count`. Item fields: `event_key`, `workspace_id`, `kind`, `source_ref`, `created_at`, optional source `due_at`, `read_at`/`read_state`, `work_state='open'`, safe display/action projection, and `activities[]` for associated F15 stage keys. One canonical contract powers both consumers; no separate view feeds.
- Mutation boundaries: `set_priority_read_state(p_workspace_id uuid, p_event_key text, p_is_read boolean)` remains idempotent and recipient-scoped; generic not-found for unauthorized/foreign keys. New `mark_all_priorities_read(p_workspace_id uuid)` returns `{status:'ok', affected_count:integer}` and atomically updates only this caller's unread items in the complete canonical set. Existing F15/F23 `read_at`/mark-read/unread contracts are reused where canonical identity maps 1:1. PLAN/REVIEW association follows PD-05; do not duplicate F15 read state as a separate item state. Operational kinds without a 1:1 existing row use a narrow recipient-item state table, unique `(recipient_user_id, workspace_id, event_key)`, indexed for recipient/workspace/unread lookup. No dismiss column/action is added.
- Installment `display.href` is the URL-encoded `/payments/<subscription-id>?workspace=<workspace-id>&client=<client-id>` destination using the scoped subscription and joined client row. F15 `activities[].stage` is a localization key from the closed set in FR-014; no raw stage fallback is permitted.
- Authorization matrix: WO current workspace + authorized source rows: allow; WO other workspace/forged event: deny generically; non-WO roles: no access to this WO contract and their current surface remains unchanged; anonymous/revoked actor: deny; count/page/mutation enforce the same filters. Explicit negative mutation probes remove recipient/workspace predicates and attempt role expansion; each must fail.
- Indexes: narrow state table unique `(recipient_user_id,workspace_id,event_key)` plus unread lookup `(recipient_user_id,workspace_id,read_at,event_key)`; add source indexes only after query-plan evidence. Avoid assumed indexes.
- Verification: RED→GREEN reader/count/state/auth tests; lifecycle and identity unit tests; mutation probes for foreign/forged IDs, recipient/workspace predicate removal and role expansion; count >page and mixed-kind tests; parity against every old source feed before cutover; same-tab two-view sync, focus/open revalidation, workspace switch and source failure tests.
- Cutover: run old-feed/source parity first; then atomically switch both bell and full page to canonical contract. Do not switch one view independently. Preserve source lifecycle writers and existing source RPC authorization. No migrations/data handling for old dismissed_at rows in this feature.

## Amendment notes

- **Spec 028**: amend FR-013/FR-016 and related surface wording so F15/F23 remain source lifecycle/state authorities while WO consumers use this unified contract; remove any claim of a separate Notifications surface or asymmetric dismiss. Preserve other-role surfaces and source authorization. See `amendments/028-unified-priorities.md`.
- **S90-PO-6 wording**: superseded only where it says Priority and Notifications are separate surfaces; S92-PO-6 access restrictions are unchanged.
- Related source specifications remain authoritative for source lifecycle; this specification owns the cross-source WO feed and consumer contract.
