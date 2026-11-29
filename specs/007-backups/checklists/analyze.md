# Spec Kit Analyze — F7 Encrypted Backups & Restore Test

- Date: 2026-11-29
- Analyzed source commit: `97c5c6c0b089d702633ec35d860ee3c3834b4329` (`origin/main` at worktree creation); analysis covers the S78 spec/plan/tasks amendment and the S78-PO-11 confirmation.
- Sources: `specs/007-backups/{spec,plan,tasks}.md`, `scripts/backup/**`, `docs/13-production-readiness.md`, S78-PO-6/7/8/9/11 verbatims, S78-R30/R32/R37.
- Method: static cross-artifact and source inspection. No tests, Docker, Supabase, or stack operations were run as part of Analyze.
- Scope: nightly DB backup on the PO laptop; Task Scheduler; age encryption before rclone upload using PO-local OAuth config; 120-day retention restricted to the dedicated Drive folder; dry-run, local failure log/non-zero exit, integrity and restore checks, and hermetic tests. Existing F7 does not cover Storage: current `backup.mjs` fails when buckets exist, and the user scope adds Storage only if F7 already covers it. This amendment makes no Storage coverage claim.

## Inventory and coverage

- `spec.md` defines User Story 4, FR-009..FR-015, SC-005..SC-008, and scope/legal/privacy clarifications. S78-PO-11 confirms deleted client data may remain in Drive backup copies up to 120 days while live data keeps 30 days; DP-09 remains Open for legal/privacy review confirmation.
- `plan.md` covers Windows Task Scheduler, rclone OAuth-token custody, encryption before upload, Drive-only retention boundaries, dry-run/logging/integrity behavior, and hermetic tests.
- `tasks.md` defines T008..T015. T008..T010 are RED-first; all amendment tasks remain unchecked for the implementation lane.
- Existing FR-001..FR-008 and SC-001..SC-004 remain mapped to existing tasks. New requirements map as follows:

| Requirement | Task coverage                      |
| ----------- | ---------------------------------- |
| FR-009      | T008, T011, T015                   |
| FR-010      | T008, T011, T015                   |
| FR-011      | T009, T012, T015                   |
| FR-012      | T010, T013, T015                   |
| FR-013      | T008, T011, T014, T015             |
| FR-014      | T008, T010, T011, T013, T014, T015 |
| FR-015      | T008, T009, T014, T015             |

- SC-005 → T008/T011/T014; SC-006 → T009/T012; SC-007 → T008/T011/T014; SC-008 → T010/T013.
- Task ordering makes new hermetic tests precede their implementation tasks. Tests are planned, not present or executed in this docs-only amendment.

## Findings

| ID  | Category       | Severity | Location                                                                 | Finding                                                                                                                                                                                                                 | Disposition                                                                                                                                          |
| --- | -------------- | -------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Privacy/legal  | MEDIUM   | `docs/13-production-readiness.md` DP-09; `spec.md` FR-011                | S78-PO-11 confirms deleted client data may persist in Drive backup copies up to 120 days while live-data retention remains 30 days. Legal/privacy review confirmation remains Open.                                     | Recorded in DP-09 as an Open confirmation item. Technical retention scope is decided; no further product decision is needed for this docs amendment. |
| A2  | Scope/coverage | MEDIUM   | `scripts/backup/backup.mjs`; `spec.md` Storage clarification; docs BR-01 | Current F7 rejects non-empty Storage buckets (`STORAGE_EXPORT_UNSUPPORTED`); storage export/restore is not already covered. The conditional scope remains database-only and marks Storage readiness as an explicit gap. | Clarified in spec and readiness register; separate Storage scope is not added or inferred.                                                           |
| A3  | Verification   | LOW      | `tasks.md` T008..T015                                                    | Implementation and RED-first tests do not exist in this docs-only PR, so runtime behavior cannot be validated here.                                                                                                     | Tasks remain unchecked and specify tests first; validate in the authorized implementation lane.                                                      |

## PO decision status

S78-PO-11 resolves the prior PO-DECISION-NEEDED-1: deleted client data may persist in Google Drive backup copies for up to 120 days; live data keeps the separate 30-day rule. DP-09 remains Open for legal/privacy review confirmation. No PO decision is pending for this amendment.

## Traceability and gate

- Static artifact coverage: FR-001..FR-015 map to T001..T015; SC-001..SC-008 map to their listed tasks. Test evidence for T008..T014 remains pending by design.
- Existing implementation confirms age-encrypted DB dumps, local manifest/hash verification, local retention, and restore-test tooling; it has no Task Scheduler/rclone job, Drive retention, dry-run, or Drive upload integrity flow.
- Analyze result: **0 CRITICAL, 0 HIGH; 2 MEDIUM; 1 LOW.** The privacy/legal review is intentionally Open as DP-09 following S78-PO-11 confirmation; Storage coverage is expressly excluded by scope.
- Spec Kit validator and diff check are recorded in the lane report after execution.
