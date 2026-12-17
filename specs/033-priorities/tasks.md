# Tasks: Unified Priorities

Original Luna tasks T001–T005 remain evidenced in `traceability.md`; this amendment adds T006–T009 for backend gaps from S93-PO-5/6 and P08W-01/02/03/14. UI components remain out of scope. All task IDs include FR tags.

## Luna — backend and contract

- [x] T001 [FR-001, FR-002, FR-004, FR-006] Specify canonical `read_priorities(workspace,cursor,page_size)` item/activity/cursor/count contract; extend spec 011's directory DTO with exact selected urgency assignment/submission lineage per AR-033-01; verify PLAN-REVIEW-to-F15 identity contract.
- [x] T002 [FR-003, FR-005, FR-006] Implement canonical per-recipient read-state mutation, reuse existing F15/F23 read_at for 1:1 mappings, and add narrow operational read-state table/indexes only where necessary.
- [x] T003 [FR-002, FR-004, FR-007, FR-008, FR-009] Add source projection and exact count implementation with source-derived lifecycle predicates; add a forward-only `staff_client_directory_v2` migration returning exact urgency source assignment/submission IDs while preserving all prior predicates, authorization, ordering and output behavior; cover source failures.
- [x] T004 [FR-010] Add RED→GREEN auth tests and mutation probes: foreign/forged workspace/event, recipient/workspace predicate removal, role expansion, anonymous/revoked actor, source denial, and S92-PO-6 no workspace queue/history.
- [x] T005 [FR-001, FR-002, FR-004, FR-006, FR-008] Add parity tests vs old feeds/source facts, including unchanged directory outputs for Cairo and s91-empty; prove exact-identity-only activity association/dedup, >page unread totals, lifecycle removals, ordering and failure-not-empty behavior; provide frontend contract.

- [x] T006 [FR-011, FR-010] Add `mark_all_priorities_read`, returning exact affected count; enforce WO/workspace/recipient/source authorization, idempotence, atomicity, revoke default execute, authenticated grant; add RED→GREEN tests and auth-predicate mutation probes. Evidence: commit `47efbbf8`; `tests/integration/priorities-read-state.test.ts::T006 marks every unread canonical item in one idempotent workspace call`, `T006 denies bulk mutations outside the caller workspace and WO boundary`, and `T006 bulk RPC is security-definer, WO/workspace scoped, and not default-executable`.
- [x] T007 [FR-012, FR-002, FR-010] Extend `read_priorities` with exact full-set `total_count` alongside `unread_count`; prove same eligible-set filters and exact parity across cursors/pages, including empty and mixed/read states. Evidence: commit `47efbbf8`; `tests/integration/priorities-read-state.test.ts::T003 counts unread rows across cursor pages without duplicate keys` and `tests/integration/priorities-parity.test.ts::T005 matches the legacy Cairo approval, payment, directory and alert sources`.
- [x] T008 [FR-013, FR-010] Correct payment source href using authorized subscription/client/workspace lineage; test exact `/payments/<id>?workspace=…&client=…` contract and isolation. Evidence: commit `47efbbf8`; `tests/integration/priorities-parity.test.ts::T005 matches the legacy Cairo approval, payment, directory and alert sources`.
- [x] T009 [FR-014, FR-006] Define typed closed F15 stage key set, return only documented keys, suppress unknown values, and test server/TypeScript contract and existing valid-stage parity. Evidence: commit `47efbbf8`; `tests/unit/priorities-contract.test.ts::keeps only documented F15 localization keys from untrusted payload data` and `tests/integration/priorities-parity.test.ts::T005 matches the legacy Cairo approval, payment, directory and alert sources`.

## P08 — frontend UI lane (not Luna)

- [ ] T010 [FR-001, FR-002, FR-006] Replace bell and `/priority` feed consumers with the single canonical contract/shared store; rename panel Priorities / الأولويات; retain other-role surfaces.
- [ ] T011 [FR-003, FR-005] Add read/unread controls on every kind, remove Dismiss from both views, and synchronize both consumers immediately after mutation with rollback on failure.
- [ ] T012 [FR-002, FR-003, FR-007] Verify exact count, focus/open revalidation, workspace switch clearing, and one PLAN/REVIEW item with F15 stages as activity.
- [ ] T013 [FR-001, FR-002, FR-009] Verify parity, accessible loading/error states, keyboard, responsive and locale/RTL behavior without changing backend or spec contracts.

## Shared cutover — Luna backend, coordinated with P08

- [ ] T020 [FR-001, FR-002, FR-010] Establish old-feed parity and authorization evidence, then atomically switch both views; no one-view cutover.
- [ ] T021 [FR-001..FR-010] Run final required gates on exact head and update traceability only for executed passing tests, citing test evidence.
