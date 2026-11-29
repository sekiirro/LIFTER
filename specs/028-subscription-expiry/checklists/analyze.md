# Analyze Checklist: Subscription expiry notices and scoped client list

**Created**: 2026-11-27 01:14 UTC
**Analyze rerun — 2026-11-29 01:31 UTC**: Spec Kit requirements, edge cases, data-model, research, plan, tasks, and traceability final reconciliation for T019. Confirmed T001-T018 all ticked with merged-PR / exact-head CI / acceptance evidence on origin/main; latest 028 code CI confirmed green (PR #471 CI 46193385832, main push CI 46196978200); research.md and plan.md verified consistent with merged code (0 factually stale statements); all 19 tasks (T001-T019) ticked with verified evidence. Counts: **0 open CRITICAL, 0 open HIGH, 0 open MEDIUM.**
**Analyze rerun — 2026-11-29 00:47 UTC**: Spec Kit requirements, edge cases, data-model, research, tasks, and traceability consistency analysis following S77-R38 dispute-hold qualification (spec.md lines 65, 69, data-model.md line 25, research.md line 25 qualified as applying only when an approved dispute source exists citing S76-PO-1 1C; currently none) and S77-R48 / S77-R50 T016 design-gate verification (dg028c 40-cell matrix, PR #441, PR #471). All 13 FRs, 7 SCs, tasks T001-T018 ticked with verified evidence; T019 remains unticked. Counts: **0 open CRITICAL, 0 open HIGH, 0 open MEDIUM.**
**Date-only status revalidation — 2026-11-28 UTC**: task ticks only on merged PRs with exact-head CI and test files present on origin/main (S74, docs-only); no FR/SC/plan/requirement text, copy or PO decision changed, so no full Analyze rerun is required (S54 R6). **0 open CRITICAL, 0 open HIGH.**
**Analyze rerun — 2026-11-28 15:47 UTC**: Spec Kit requirements, plan, tasks, and PO decisions consistency analysis following S76-PO-1 / S76-R6 updates (FR-011, plan, T009/T017, po-mcqs 028-06 and 028-R1; F26 cross-reference to specs/026-retention-purge/spec.md FR-004 / S70-R47; currently NO dispute retention hold per 1C; 2A/3A/4A/5B recorded as conditions when an approved dispute source exists). Counts: **0 open CRITICAL, 0 open HIGH, 0 open MEDIUM.**
**Analyze run**: 2026-11-27 09:37 UTC; in-session cross-artifact review using the repository's Analyze checklist structure.
**Spec/plan/tasks last changed**: 2026-11-29 01:31 UTC
**Independent critique**: Sol Medium, recorded in [critique-sol-medium.md](critique-sol-medium.md); 3 HIGH and 3 MEDIUM findings corrected.
**Purpose**: Spec Kit post-Tasks requirements consistency and traceability analysis.

## Scope and source fidelity

- [x] S71-PO-1/6 scope and S71-R12 technical defaults are applied: PO, relevant WO, all Trainers with current workspace coaching access, revision-stage notices, and scoped expiring/expired list.
- [x] Client PRD-07 notices at T-3/T-1/expiry are preserved with no renewal CTA.
- [x] P8 drill-down/export/pen-test/performance are split into specs 029-031; leaderboard remains excluded because spec 024 owns it.
- [x] F13 is the lifecycle source; F22/F23 inboxes, the separate F11 late-alert/F15 alert paths, current Worker cron, staff directory, and F26 retention/purge are reused and differentiated.

## Requirements and traceability

- [x] FR-001..FR-013 have measurable SC coverage and Given/When/Then acceptance in the FR Acceptance Matrix.
- [x] Role matrix covers PO, WO, Trainers with and without workspace coaching access, Sales, Client, revoked, foreign and anonymous actors at app and DB/RLS boundaries.
- [x] Cairo exclusive-date conversion, T-3 instant, all F13 states and lifecycle race are explicit.
- [x] Retry/concurrency identity is `(subscription, effective-expiry revision, stage)`; delivered rows remain, obsolete due instants are suppressed, and read/dismiss is per recipient.
- [x] Short-lead T-3 catch-up and inclusive-now/exclusive-72-hour list window are specified as S71-R12 technical defaults.
- [x] One shared staff notifications surface lists F15 form alerts, F23 notices, and expiry kinds via existing read/mark APIs; no new inbox/table/job/Realtime publication.
- [x] F26 active-account/closure clock, approved refund hold/restart (currently no dispute hold per 1C and specs/026-retention-purge/spec.md FR-004 / S70-R47), audit creation clock and inactive purge gate are explicit.
- [x] Tasks T001-T009 are RED tests and precede T010-T017 implementation; all tasks cite FR IDs.
- [x] CB-P8-01 screens 1 and 2 are marked APPROVED from S71-PO-9/S71-R19 in `copy-proposal.md`; client inbox copy remains PROPOSED.

## Findings

- CRITICAL: 0 open (0 found).
- HIGH: 0 open (0 found). Three independent critique findings were fixed and recorded; requirement/ruling consistency was rechecked.
- MEDIUM: 0 open (2 found and fixed: approved staff/directory copy was still labeled proposed; the F11 task reference in this checklist was parsed as an undeclared spec-028 task by the CI consistency gate).
- PO decisions: 0 remaining. MCQ 028-01/03 are DECIDED by S71-PO-6; 028-02/04 are S71-R12 architect technical defaults; 028-06 is DECIDED by S76-PO-1 (A: day-first en-GB '30 Nov 2026'); 028-R1 (MCQ-1..5) is DECIDED by S76-PO-1 (1C, 2A, 3A, 4A, 5B).
- Constitution conflicts: none. No amendment proposed.

No open ambiguities remain. The two approved screens match the frozen S71-R19 source; client inbox copy remains proposed.
