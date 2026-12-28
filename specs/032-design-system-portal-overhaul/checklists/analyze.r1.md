> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

﻿# Feature 032 Analysis

Started: HB 2026-11-29 23:27:39 UTC start
Completed: 2026-11-29 23:31:07 UTC
Inputs: architect staging under `C:\Users\NEW LAP\.lifter\p9\specs\032-design-system-portal-overhaul\`
Scope: Phases 0–1 (T001–T026) plus whole-document consistency; read-only analysis.
Method: `.agents/skills/speckit-analyze/SKILL.md`; constitution fetched from `origin/main` after `git fetch origin main`.
SHA-256:

- spec.md: `DB3EDD6BC13E6C51B2F0351E73B8A0CD6A6B56590199BAAD9A11E351E4F08FFE`
- plan.md: `104AAD45678304F0673809B49F3E7D930823BBE12CE577E3AA155666D2B0D438`
- tasks.md: `EB822362CAE252F3F36815E8917A0A8CA146C7169904668F01B9FBBD97DC95D1`

| ID  | Severity | Location                                          | Finding                                                                                                                                                                                                                                                                                                                                              | Recommendation                                                                                                                                                       |
| --- | -------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | CRITICAL | plan.md:50; tasks.md:11-13                        | Claude is assigned to read and record skill reviews and write the responsibility/lock matrices at repository paths. Constitution workflow rules prohibit Claude from repository writes. T010 delegates the Spec Kit PR and T005 delegates skill installation, but no writer is assigned for these Phase 0 outputs.                                   | Keep Claude to read-only review and decisions; explicitly assign an agent to write/PR each artifact Claude authors in staging, including skill reviews and matrices. |
| H1  | HIGH     | tasks.md:15-17; spec.md:58-60,187                 | T007 says datasets load through the safe wrapper but omits explicit acceptance checks that a non-local DB target is refused with zero writes, each role gets an auth user, the empty state has zero domain rows, and row counts match documented counts. The spec requires these checks; the task leaves a safety-critical loader boundary implicit. | Add these four testable acceptance checks and record expected entity counts per role/state in the dataset documentation.                                             |
| H2  | HIGH     | plan.md:6-9,26-31                                 | S78-R121 specifies references in parallel with UI-architecture ADR/performance budgets. The plan says the order is fixed and places Phase 2 References before Phase 3 Architecture without indicating parallel execution.                                                                                                                            | State that Phases 2 and 3 run concurrently after Phase 1, or record the ruling-approved dependency if a specific deliverable must wait.                              |
| M1  | MEDIUM   | spec.md:64-76,192-199; plan.md:29; tasks.md:26-34 | The audit count is unclear: Story 2 promises five reports, while FR-007 and plan/tasks include five role reports plus a shared/auth report (six reports). The role navigation map is a separate deliverable.                                                                                                                                         | Name the deliverables explicitly as five role reports, one shared/auth report, and one navigation/permission map.                                                    |
| M2  | MEDIUM   | tasks.md:26-34; spec.md:193-198                   | T020–T025 do not state the mandatory per-finding fields (ID, P0–P3, route and dataset state, screenshot, recommendation, acceptance criterion, RD link when applicable). The final task verifies samples but does not check report completeness.                                                                                                     | Add a report schema/checklist to each audit task and make T026 verify required fields in addition to reproducing findings.                                           |
| M3  | MEDIUM   | spec.md:300-308,74-76,121-129,135-137             | SC-001, SC-002 (≤2 interactions), SC-003 axe threshold, SC-005 performance/reduced-motion, and SC-006 regression criteria are not directly represented in user-story acceptance scenarios. Related FRs exist, but story-level tests do not trace those measurable success criteria.                                                                  | Add explicit acceptance scenarios or require later per-portal acceptance matrices to map each SC to a test and evidence artifact before implementation.              |
| M4  | MEDIUM   | tasks.md:6                                        | T001 is unchecked `[ ]` but says “done by the architect, 2026-11-30”; readers cannot tell whether it is completed or merely assigned.                                                                                                                                                                                                                | Mark it complete only if its evidence exists, otherwise remove “done” and leave it open.                                                                             |
| L1  | LOW      | tasks.md:21; spec.md:277-279                      | T011 is tagged FR-050 but only creates a port-serving schedule. Audit tasks cover evidence captures, while no Phase 0–1 task produces the full UI-change evidence-matrix procedure required by FR-050.                                                                                                                                               | Retag T011 to the serving-schedule need and ensure the Phase 7 acceptance-matrix task defines FR-050 evidence.                                                       |

Cloudflare check: the current official [Workers limits documentation](https://developers.cloudflare.com/workers/platform/limits/) confirms 64 MiB uncompressed on Free and Paid and no compressed-size limit; FR-014/plan.md:20 match it. PO-10 empty-state, Telegram-link, and navigation decisions and PO-12 themes, Lime/semantic-color split, pilot, mockup, motion, Glisse, asset, governance, and local-approval requirements are represented in the spec. S78-R121/R122 were checked in the architect ruling record; the Phase 2/3 ordering issue is H2. No additional product choice was left unresolved, so no PO-DECISION-NEEDED MCQ is required.

## Coverage: FR → tasks

| FR                    | Task mapping                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------- |
| FR-001                | T001, T010                                                                                    |
| FR-002                | T002, T004, T005                                                                              |
| FR-003                | T002, T003                                                                                    |
| FR-004                | T003, T004                                                                                    |
| FR-005                | T007 (checks in H1 missing explicitly)                                                        |
| FR-006                | T006                                                                                          |
| FR-007                | T020–T025                                                                                     |
| FR-008                | T020–T026 (required report schema missing explicitly; M2)                                     |
| FR-009                | T008                                                                                          |
| FR-010–FR-012         | T030 (later gated phase)                                                                      |
| FR-013–FR-014         | T040 (later gated phase)                                                                      |
| FR-015–FR-016         | T050 (later gated phase)                                                                      |
| FR-020–FR-025         | T060 (later gated phase)                                                                      |
| FR-026                | T070 (later gated phase)                                                                      |
| FR-030–FR-037, FR-045 | T080 generates later implementation tasks; no implementation tasks yet, as specified          |
| FR-042                | T060 (later gated phase)                                                                      |
| FR-050                | T011 (mis-mapped; L1), T080 (later acceptance matrices); audit evidence detail at tasks.md:34 |
| FR-051                | T026                                                                                          |
| FR-052–FR-056         | T080 generates later implementation tasks; no implementation tasks yet, as specified          |
| FR-060                | T080 generates later implementation tasks; no implementation tasks yet, as specified          |

Totals: 1 CRITICAL, 2 HIGH, 4 MEDIUM, 1 LOW; 8 findings. Every FR has a task reference; later-phase implementation coverage is intentionally deferred to T080.
Open CRITICAL: 1 | Open HIGH: 2
