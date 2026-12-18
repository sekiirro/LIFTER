# Plan: Unified Priorities

**Status:** S93 backend-gap amendment for Luna implementation. Authority S93-PO-5/PO-6; evidence P08W-01/02/03/14. Original backend contracts remain in scope, with added mark-all, full-set counts, payment href and typed F15-stage keys.

## Architecture and contracts

- One canonical workspace-scoped WO reader, `read_priorities(workspace,cursor,page_size)`, returns canonical open items, stable cursor, exact full-set total and unread counts. `set_priority_read_state(workspace,event_key,is_read)` remains per-recipient and idempotent; `mark_all_priorities_read(workspace)` performs one atomic all-unread operation and returns affected count. Both use exactly the same canonical eligibility/authz as the reader and single-item mutation. The full `/priority` route and bell compact panel use these same contracts and store; no view-specific business aggregation.
- Contract item: stable workspace-scoped source episode key; kind; source reference; creation and optional existing due signal; recipient read state; derived open state; safe display/action projection; nested F15 alert-stage activity when associated with one PLAN/REVIEW item. Page fields and count are identical across both consumers.
- WO only. Other roles keep their current surfaces. S93-PO-4 directory urgency projection supplies WO PLAN/REVIEW; no WO workspace check-in queue/history call and no clientDelay/trainerDelay. Preserve S92-PO-6. Per AR-033-01, add `urgencySourceAssignmentId` and nullable `urgencySourceSubmissionId` to the directory DTO via a new forward-only migration. Copy the existing SQL definition without changing predicates, authorization, ordering, or existing output behavior; only append source lineage for the selected urgency. Associate F15 activity by these exact IDs only.
- Reuse F15/F23 read_at state where the canonical item maps 1:1. PLAN/REVIEW with F15 stages has one work-item read state. Operational kinds use a narrow recipient-item table only where no 1:1 source state exists, unique recipient/workspace/event key. No dismiss/archive action or new dismissal state. Existing dismissed_at rows receive no legacy migration/cleanup; they are not a Priorities state.
- Payment href uses the workspace-scoped installment→subscription→client lineage and `/payments/<subscription>?workspace=<workspace>&client=<client>`. F15 stages are typed localization keys from FR-014's six-value set; unexpected values are omitted, not returned as raw title text.
- Work resolution is source-derived only, removes item from both views/count, and has no history. Read/unread is orthogonal. Source failures do not become empty/resolved. Confirm each source projection against existing lifecycle authority before implementation; no invented terminal fact.
- Ordering uses existing source due/urgency/created facts and Cairo rules only; stable tie-breaks are technical, never presented as a new urgency score.
- Authorization verifies current actor, WO role, active workspace, source-level access, recipient ownership and identical count/page predicates on every read/mutation. Generic denial for foreign keys. Preserve other-role paths and source controls.
- Same-tab shared store invalidates both consumers immediately after mutation and updates workspace-keyed data. Revalidate on focus/open for cross-tab/session changes; clear on workspace switch. No new Realtime publication.

## Backend contract and sequencing — Luna

1. RED tests for source projection identity/lifecycle, exact unread count, workspace and recipient auth, S92-PO-6, and no WO queue/history call.
2. Add the forward-only directory projection extension and test exact parity of every existing output for Cairo and s91-empty; expose exact assignment/submission lineage in the TS DTO. Implement canonical reader/state adapter; reuse existing read_at for true 1:1 source identity, use narrow operational state table only for unmapped operational kinds. Confirm indexes via query plans.
3. Run parity tests against old source feeds and source lifecycle facts, including >page counts, mixed kinds, PLAN/REVIEW activity association, and error-not-empty behavior.
4. Add RED tests for exact total/unread counts across all pages and mark-all atomicity, affected count, idempotence, mixed states/kinds, and authorization mutations. Implement mark-all by the same eligible-set and source-state rules as `set_priority_read_state`; revoke default execute and grant only authenticated role, with internal WO/workspace checks.
5. Correct installment href with workspace/client from scoped source rows; add payload contract and route-parity tests. Type F15 stage keys against the closed documented enum and test unknown-stage suppression.
6. Provide stable server and TypeScript contracts and record all touched test evidence.

## Frontend consumer work — P08 UI lane

1. Bell and `/priority` consume the same canonical reader and shared workspace-keyed client store. Rename bell panel to Priorities / الأولويات.
2. Remove Dismiss everywhere in these two views; add read/unread on every kind; show one PLAN/REVIEW work item with F15 stages as activity.
3. Verify immediate same-tab cross-view updates, failed mutation rollback, focus/open revalidation, workspace switch, exact count, and no independent feed aggregation. Other roles unchanged.

## Atomic cutover and verification

Old-feed parity and negative authorization probes pass before cutover. Switch both consumers atomically to canonical contract; do not ship a one-view intermediate cutover. Keep source writers/RPCs and old-role surfaces. Validate count/pagination, lifecycle, mutation, source failures, EN/AR/RTL, accessibility and responsive UI. Track traceability only after tests execute and pass.

## Risks / explicit constraints

- Do not infer stable source lineage from client ID or copy. If source facts cannot prove the approved PLAN/REVIEW-to-F15 activity association, stop and raise a numbered PO decision.
- No legacy dismissed_at migration/cleanup is authorized. This is not permission to restore a dismiss affordance or state in Priorities.
- No product questions remain from PD-01..05 or this amendment: scope and behavior are settled by S93-PO-5/6 and P08W findings. Any genuinely new product question discovered during implementation is recorded PO-DECISION-NEEDED with options and recommendation; independent work may continue.
