# Spec Kit Analyze — F7 Encrypted Backups & Restore Test

- Date: 2026-11-29
- Analyzed source commit: `8064e1d1` (`origin/main` at worktree creation).
- Change analyzed: S78-PO-18 / S78-R68 empty Storage bucket-definition scope and S78-PO-23 / S78-R78 capture, recreation, and comparison of all Storage RLS policies, alongside existing S78 Drive backup changes.
- Sources: `specs/007-backups/{spec,plan,tasks}.md`, `scripts/backup/**`, `docs/13-production-readiness.md`, S78-PO-18, S78-PO-23, S78-R68, S78-R78, and prior F7 PO decisions.
- Method: static cross-artifact and source inspection. No tests, Docker, Supabase, or stack operations were run as part of Analyze.
- Scope: empty Storage bucket definitions and every Storage RLS policy exposed by `pg_policies` are encrypted into backup artifacts and recreated/verified by restore-test. Any row in `storage.objects`, across all buckets, fails with fixed code `STORAGE_OBJECTS_UNSUPPORTED`, removes incomplete output, and blocks Drive upload. Full Storage object backup/restore is not included; BR-04 remains Open.

## Inventory and coverage

- `spec.md` defines FR-001..FR-019 and SC-001..SC-011. FR-016 captures bucket fields (`id`, `name`, `public`, `file_size_limit`, `allowed_mime_types`, and `owner`/`owner_id` when present); FR-017 defines the fail-closed object check; FR-018 defines restore and equality/privacy/zero-object verification; FR-019 defines complete policy capture, recreation, and comparison outside the schema dump.
- User Story 5 has Given/When/Then scenarios for zero buckets, N empty buckets, any object, mutated definitions, and policy recreation/comparison including drop/alter mutation detection.
- `plan.md` describes encrypted bucket metadata and policy definitions, object rejection before completion, restore verification, and BR-04 remaining Open.
- `tasks.md` maps FR-016..FR-019 to T016..T019. T016 and T019 are RED-first; T017..T019 remain unchecked pending implementation and local Stack C evidence.
- Existing FR-009..FR-015 map to T008..T015; their existing SC mappings remain intact. SC-009 maps to T016/T017/T018; SC-010 maps to T016/T017; SC-011 maps to T019.
- `docs/13-production-readiness.md` records the evidence note while retaining BR-04 status Open.

## Findings

| ID  | Category       | Severity | Finding                                                                                                                                                                             | Disposition                                                                                               |
| --- | -------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| A1  | Privacy/legal  | MEDIUM   | DP-09 legal/privacy review confirmation for up-to-120-day Drive-copy persistence remains Open.                                                                                      | Preserve DP-09 Open; no impact on this change.                                                            |
| A2  | Scope/coverage | MEDIUM   | Existing backup rejects any bucket (`STORAGE_EXPORT_UNSUPPORTED`). This change covers only bucket definitions with zero objects; full Storage object backup/restore remains absent. | Fail closed on any object; BR-04 remains Open.                                                            |
| A3  | Verification   | LOW      | New runtime behavior, including complete Storage policy recreation and comparison, has not yet been executed in this docs/spec PR.                                                  | RED-first tests and local Stack C round trip are required by T016..T019 before implementation acceptance. |

## Technical verification to perform in implementation lane

The schema dump does not include Storage RLS policies on the observed Stack C. Per S78-PO-23 option A, the encrypted backup captures all Storage policies from `pg_policies`, restore-test recreates and compares them, and a drop/alter mutation must fail. This is a settled product choice. No hosted connection is authorized or required.

## PO decision status and result

No product or policy ambiguity is open: PO S78-PO-18 explicitly approves empty-bucket support, fail-closed behavior for any object, and keeping BR-04 open; PO S78-PO-23 option A explicitly approves capture, recreation, and comparison of all Storage RLS policies. Analyze result: **0 CRITICAL, 0 HIGH; 2 MEDIUM; 1 LOW.**

- Spec Kit validator and format/diff checks are recorded in the lane report after execution.
