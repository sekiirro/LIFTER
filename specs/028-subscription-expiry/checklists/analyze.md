## S96 final-tree consistency revalidation (2026-12-16)

Rechecked current feature-local FR/SC/task references and Analyze freshness after the final-tree documentation updates. No additional product scope or decision was introduced.

﻿# Analyze Checklist: Subscription expiry notices and scoped client list

**Created**: 2026-11-27 01:14 UTC

## S91 BE-06 mark-unread Analyze — 2026-12-05

- Entry check: PASS. `spec.md` adds numbered FR-016, measurable SC-010, and a Given/When/Then scenario; the clarification cites S91-PO-7 and S91-PO-9 item 1.A and states no open ambiguities. `plan.md` and `tasks.md` cover the same bounded change; T023–T025 are tagged to FR-016/SC-010.
- Contract consistency: PASS. The F15/F23 staff unread RPCs use current recipient identity and owning authorization, change only `read_at`, keep the generic `not_found` result for foreign/unknown IDs, and are idempotent. No table, RLS policy, existing table-grant, or unrelated guard changes are specified; the new RPCs are executable only by `authenticated`.
- Security analysis: PASS. F15 reuses its current recipient check; F23 checks actor identity and workspace access in the RPC and recipient identity in the trigger. Existing table privileges keep direct authenticated updates unavailable. Tests cover another recipient, foreign workspace, non-authorized role, immutable non-read columns, and mutations removing either recipient or workspace scope.
- Traceability: PASS to implement after RED tests. T023 precedes implementation T024; T025 owns exact-head acceptance and traceability update.
- Findings: CRITICAL 0; HIGH 0. No open PO decision.
- Verdict: PASS to implement.

**Spec/plan/tasks last changed**: 2026-12-05 (this session)

## S91 BE-06 final scope Analyze — 2026-12-05 14:46 UTC

- Entry check: PASS after extending FR-016 to the two existing sources used by the shared action. Spec, contract and plan describe F15 `mark_form_alert_unread` and F23 `mark_staff_notice_unread`; T023–T025 remain tagged to FR-016/SC-010. Authority is S91-PO-7 and S91-PO-9 item 1.A; no open ambiguities.
- Authorization: PASS. F15 selects the acting recipient row then calls its existing stage/workspace authorizer; F23 filters by actor and current coaching access. Both functions return `not_found` for foreign/unknown IDs. The F23 trigger adds only the read timestamp→NULL transition for `auth.uid() = recipient_user_id`; every non-read column remains compared unchanged.
- Compatibility: PASS. Existing F15/F23 readers and read RPCs remain untouched. No table shape, direct table grants, RLS policy, or existing privileges change; only the new functions grant execute to `authenticated`. Read/unread transitions are idempotent and audit only actual changes.
- Tests/traceability: PASS to implement/verify. Unit adapters/actions and Stack C tests exercise both sources, role/workspace walls, round trips, immutable columns, and recipient/workspace mutation probes. Catalog and function drift inventory include new RPCs.
- Findings: CRITICAL 0; HIGH 0. Verdict: PASS.

**Spec/plan/tasks last changed**: 2026-12-05 14:46 UTC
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

## S88 Luna C18 Analyze — 2026-12-03

- Scope: add S88-PO-1 Q1's daily 08:00 Africa/Cairo schedule for the existing F23 expiry evaluator. UTC triggers at 05:00 and 06:00 with a Cairo 08:00 guard cover the approved UTC+03 and UTC+02 offsets. Owner-only activation/deactivation follows F23/F11 patterns; no migration-time activation. Evaluator idempotency is the retry safety boundary.
- Traceability: FR-014 and SC-008 map to T020 (RED integration coverage) and T021 (gated cron implementation/verification).
- Security/reliability: activation functions require postgres/current_user, serialize on an advisory lock, scope cron.job lookup by owner/job names, expose no authenticated execution, and leave no jobs registered until explicit activation.
- Findings: CRITICAL: 0 open. HIGH: 0 open. No unresolved product decisions for this scope.
- Verdict: PASS to implement after the spec-only commit.

## S88 C18 final pre-implementation Analyze refresh — 2026-12-03 06:29:09 UTC

- Rechecked the amended FR-013/FR-014, SC-008, plan scheduler row, and T020/T021 after reconciling the earlier Worker/no-new-job language. The only new job pair is the PO-approved gated schedule for the existing evaluator; no duplicate evaluator/worker or inbox is added.
- Cairo UTC+02/UTC+03 offset coverage and owner activation gate remain explicit. RED test task T020 precedes implementation T021. CRITICAL: 0 open; HIGH: 0 open. No open ambiguities.
- Verdict: PASS to implement.

## S89 R14.2/R14.4 home expiry detail Analyze — 2026-12-04

- Scope: T-BE-EXP-01; FR-015 and SC-009 add only the specified exposure of the current F13 effective expiry instant, subscription ID, and `expiring`/`expired` state to the existing WO home card through the existing authorized staff directory reader. FR-004 supplies exact Cairo conversion; FR-008 supplies the one-sampled-instant `[now, now + 72h)` rule and F13 expired status; FR-009/FR-010 retain authorization and bounded rows.
- Cross-artifact consistency: spec has a numbered FR and Given/When/Then scenario; plan names the same reader/card reuse; T022 is tagged to FR-004/008/009/010/015 and SC-009; traceability row is pending test evidence and does not claim completion. No schema/new endpoint/new role is introduced by the requirement.
- Security and state analysis: use existing workspace RPC authorization and its F13 projection; only current eligible rows are returned; keep frozen/refunded/future out; ensure revisions are sampled from the current projection. Preserve page bounds and reject malformed exact timestamps in the TS mapper.
- Findings: CRITICAL 0; HIGH 0; MEDIUM 0. No open product ambiguity; this amendment makes the requested home-card field contract explicit.
- Skill note: `speckit-analyze` SKILL.md is absent from the mandated `C:/Users/NEW LAP/.agents/skills/speckit-analyze/` path and no installed copy was found. Applied this repository checklist's Analyze criteria manually. Full rule-specific skill evidence remains a task evidence limitation.
- Verdict: PASS to implement; spec/plan/tasks amendment is complete and this Analyze entry is dated after it.
