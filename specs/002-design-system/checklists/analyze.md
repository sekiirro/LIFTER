> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

## S96 final-tree consistency revalidation (2026-12-16)

Rechecked current feature-local FR/SC/task references and Analyze freshness after the final-tree documentation updates. No additional product scope or decision was introduced.

# Specification Analysis Report: Design System Foundation

## S88 supersession re-analysis — 2026-12-03T19:59:42Z

**Scope:** `spec.md`, `plan.md`, `tasks.md`, `traceability.md`; docs-only reconciliation to 032 FR-080–FR-084 / S88-PO-7/8. The `.agents/skills/speckit-analyze/SKILL.md` procedure file is not present in this worktree or the searched user skills paths; applied the existing Analyze checklist procedure: compare PO authority, numbered FR/SC/GWT, plan/tasks tags, traceability, conflicts, and PO ambiguities. No hooks or tests were run.

**Supersession review:** FR-003 (emerald), FR-007 (old radii/shadow direction), FR-012 (Geist/IBM Plex), and FR-021 (prior shell/mobile contract) now carry dated supersession notes pointing to 032 FR-080–FR-084 and S88 PO records. The legacy task implementation details are marked historical in plan/tasks/traceability. WCAG 2.2 AA contrast requirements remain unchanged; no contrast criterion was weakened. FR-022 role permission boundary is retained; old FR-021 SC evidence is not represented as evidence for Base44 redesign.

**Other-spec review:** `specs/020-client-notes/plan.md` had a shared-font mapping and is reconciled by a dated note; its Analyze checklist records 0 CRITICAL/HIGH and no behavior change. `specs/014-workspace-branding/spec.md` retains explicit PO-approved Emerald Hero requirements as a separate Registration Hero scope; this Phase-1 spec has no Registration Hero task, so no supersession is inferred there. `specs/016-exercise-food-catalogs/plan.md` and `specs/017-workout-planner/verification.md` were searched; no conflicting token/font/background/shell requirement was found in touched design scope. No other conflicting spec was identified.

**Consistency result:** FR-003/007/012 and FR-021 remain numbered and preserve historical traceability; 032 owns new Base44 requirements. No new product behavior, defaults, backend, permission or acceptance outcome was invented. No PO decision blocks the 002 docs reconciliation. Historical open MEDIUM evidence gaps remain historical and are not reclassified as CRITICAL/HIGH.

**Findings:** 0 open CRITICAL, 0 open HIGH. No app code or tests changed or executed. Entry check: PASS for this docs-only amendment; clarification cites PO source, plan and tagged task history remain present, and this checklist is dated after spec/plan/tasks changes.

**Date:** 2026-11-04 22:19 UTC
**Analysed commit:** 6233642ced5fddc9e695eb28cf528f5f5ab56c89 (T034 FR-021 mapping correction; refreshed after review evidence update)
**Scope:** Existing Design System artifacts, PR #28 Glass delta, S30-PO-8 Q16 desktop sidebar correction, S31-PO-7 Q5 breakpoint/content-clearance decision, T034 traceability correction, and SC-005 executed test evidence.
**Method:** Static inspection of spec/plan/tasks/traceability and current source; the targeted `tests/unit/messages.test.ts::has identical nonempty catalogs` test was executed once (1 passed, 1 skipped). No other tests or runtime commands were executed. The `speckit-analyze` prerequisite check passed with `SPECIFY_FEATURE_DIRECTORY=specs/002-design-system`; no extension hooks are configured.

## Findings

| ID  | Category                 | Severity | Location(s)                                                                                        | Summary                                                                                                                                                                                                                                                                                           | Recommendation                                                                                                                    |
| --- | ------------------------ | -------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| A1  | Verification coverage    | MEDIUM   | `traceability.md` FR-007, FR-010, FR-012, FR-013, FR-016, FR-025, FR-026 and SC-007                | The artifact-to-code map is present, but this static pass found no direct asserting test for these rows (SC-007's CI result was not re-verified). They are explicitly `PARTIAL`, not reported as verified.                                                                                        | Add focused assertions or attach the authoritative executed build/document evidence when a later verification pass is authorized. |
| A2  | Evidence completeness    | MEDIUM   | `spec.md` SC-008; `tasks.md` T046; `traceability.md` SC-008                                        | The PO-approved TBT threshold is measurable and PR #28's description reports passing medians, but the local run reports r1-r8 are absent. T046 remains unchecked and SC-008 is `PARTIAL`.                                                                                                         | Attach the report outputs from the approved performance run; do not infer raw evidence from the PR summary.                       |
| A3  | Implementation alignment | MEDIUM   | `components/shell/AppShell.module.css:38-50`; `spec.md` FR-021/SC-010/SC-011; `tasks.md` T050-T051 | The current source retains the bottom dock through 74.99rem and displays the rail only at 75rem, while S31-PO-7 Q5 requires the sidebar from 1024px; content clearance at 1024-1199px is not implemented. Follow-up tasks capture the code/test work and remain unchecked in this docs-only lane. | Implement T050 and execute the 1024/1199/1440 browser evidence in T051 through the approved implementation lane.                  |

## Coverage Summary

| Requirement key | Has task? | Task IDs                                       | Notes                                                                                                                                     |
| --------------- | --------: | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| FR-001          |       Yes | T006, T008                                     | Token definitions and CSS assertions                                                                                                      |
| FR-002          |       Yes | T006                                           | Light/dark surfaces and contrast                                                                                                          |
| FR-003          |       Yes | T004, T005, T007, T008, T022                   | Brand derivation and contrast                                                                                                             |
| FR-004          |       Yes | T006, T007, T022, T029                         | Semantic colors                                                                                                                           |
| FR-005          |       Yes | T004, T005, T007, T008, T020, T022             | Workspace brand validation                                                                                                                |
| FR-006          |       Yes | T009, T011, T015, T019                         | Theme preference                                                                                                                          |
| FR-007          |       Yes | T006                                           | Token radii/surfaces; direct radius assertion not found                                                                                   |
| FR-008          |       Yes | T009, T010, T011, T016, T019                   | Locale and direction                                                                                                                      |
| FR-009          |       Yes | T012, T013                                     | RTL/logical CSS                                                                                                                           |
| FR-010          |       Yes | T017                                           | Bidi rendering; direct order assertion not found                                                                                          |
| FR-011          |       Yes | T010, T016                                     | Message catalog parity                                                                                                                    |
| FR-012          |       Yes | T001, T011                                     | Font setup; direct selection assertion not found                                                                                          |
| FR-013          |       Yes | T012                                           | Icon implementation; direct icon-name assertion not found                                                                                 |
| FR-014          |       Yes | T023, T030, T031, T032                         | Button behavior                                                                                                                           |
| FR-015          |       Yes | T024, T030, T031, T032                         | Field validation/accessibility                                                                                                            |
| FR-016          |       Yes | T025, T030, T031                               | Card/surface; direct radius assertion not found                                                                                           |
| FR-017          |       Yes | T026, T030, T031, T032                         | Confirmation dialog                                                                                                                       |
| FR-018          |       Yes | T027, T030, T031, T032                         | Loading/empty/error states                                                                                                                |
| FR-019          |       Yes | T028, T029, T030, T031, T032                   | Toast/alert behavior                                                                                                                      |
| FR-020          |       Yes | T006, T011, T023, T027, T032                   | Motion/reduced motion                                                                                                                     |
| FR-021          |       Yes | T036, T047, T048, T050, T051                   | T034 records the superseded 48rem behavior and is excluded from FR-021 evidence; Q16/Q5 implementation and browser tasks remain unchecked |
| FR-022          |       Yes | T033, T034, T036                               | Role navigation                                                                                                                           |
| FR-023          |       Yes | T001, T002, T014, T018, T021, T030, T035, T040 | Showcase and gate                                                                                                                         |
| FR-024          |       Yes | T037, T038, T039                               | Print sample/report                                                                                                                       |
| FR-025          |       Yes | T041                                           | Governance/docs; test not applicable                                                                                                      |
| FR-026          |       Yes | T040                                           | Open items retained                                                                                                                       |
| FR-027          |       Yes | T043, T044, T045, T047, T050, T051             | Sidebar and approved Glass surfaces; new implementation tasks remain unchecked                                                            |
| FR-028          |       Yes | T043, T048, T049                               | Existing fallback evidence; follow-up tasks remain unchecked                                                                              |
| FR-029          |       Yes | T045                                           | Popover keyboard behavior                                                                                                                 |
| SC-001          |       Yes | T007                                           | Contrast matrix                                                                                                                           |
| SC-002          |       Yes | T031                                           | Four-mode axe matrix                                                                                                                      |
| SC-003          |       Yes | T032, T034, T036, T045                         | Keyboard use                                                                                                                              |
| SC-004          |       Yes | T019                                           | First-paint theme/direction                                                                                                               |
| SC-005          |       Yes | T010                                           | Catalog parity test executed on current local head; 1 passed                                                                              |
| SC-006          |       Yes | T038, T039                                     | Print spike report                                                                                                                        |
| SC-007          |        No | —                                              | Build-size gate remains PARTIAL; T042 is untagged and is not mapped to SC-007                                                             |
| SC-008          |       Yes | T046                                           | PO threshold; source report absent                                                                                                        |
| SC-009          |       Yes | T043, T048-T049                                | Existing focus evidence covers over-budget only; follow-up tasks remain unchecked                                                         |
| SC-010          |       Yes | T047, T048, T050, T051                         | Q16/Q5 sidebar properties and required 1024/1440 screenshots; tasks remain unchecked pending later implementation/review                  |
| SC-011          |       Yes | T050, T051                                     | 1024–1199px content/sidebar non-overlap; implementation and browser assertions remain pending                                             |

## Metrics

- Requirements: 29 FRs + 11 SCs = 40
- Tasks: 51
- Requirement/task coverage: 39/40 (97.5%)
- Unmapped tasks: 2 (T003, T042)
- No open ambiguities in the audited PR #28, Q16, and Q5 scope (0); logical side follows existing inline-start implementation and document direction
- Duplication findings: 0
- CRITICAL: 0; HIGH: 0; MEDIUM: 3; LOW: 0
- Verdict: **PASS WITH MEDIUM EVIDENCE GAPS**. The mandatory entry gate is satisfied: no open CRITICAL/HIGH findings. T046 remains open; no implementation is performed or authorized by this documentation analysis. T047-T051 remain unchecked pending the later implementation/review lane.

## History

- 2026-11-04: S31-PO-7 Q5 sets the sidebar breakpoint at 1024px and requires 1024/1440 screenshots plus content clearance at 1024–1199px. FR-028 no longer maps to performance task T046. Added unchecked tasks T050-T051 and recorded the current source deviation as MEDIUM; 0 CRITICAL/HIGH. Static inspection only.

- 2026-11-04: Refreshed after task/traceability alignment commit 70b9e2fc55149b86cbddd9a8a6e540f941815c15; 0 CRITICAL/HIGH findings; FR-021 and SC-007/008/009/010 remain PARTIAL where evidence is missing. Static inspection only.
- 2026-11-04: S31 round-6 mapping refresh: T034 is added to SC-003 in both mappings; untagged T042 is removed from SC-007 mappings. Task header now covers SC-001..SC-011. Static only; 0 CRITICAL/HIGH findings.
- 2026-11-04: Refreshed against a09a403039911b0e7336a08f9be9b52f3b403e30 and corrected metrics: SC-007 is the sole uncovered requirement (39/40); T003 and T042 are the two unmapped tasks. Static only; 0 CRITICAL/HIGH findings.
- 2026-11-05: Refreshed after commit 6233642 and SC-005 evidence entry. T034 is removed from FR-021 mapping; SC-005 cites the executed `tests/unit/messages.test.ts::has identical nonempty catalogs` result. Finding severity unchanged: CRITICAL 0, HIGH 0, MEDIUM 3, LOW 0.

- 2026-11-03: Initial S30 reconciliation of PR #28 scope at `e69688a`; refreshed source quotations and citations against `a9b37cc` with no new findings.

## S41 main-sync reconciliation re-analysis

- Date: 2026-11-09 19:23:34 UTC, after the current-main merge resolution and this reconciliation's spec/plan/task edits.
- Scope: static Spec Kit recheck of the current-main baseline, Clarifications and decision citations, FR/SC/scenario and FR-tagged task cross-references, and the PR #52 compliance edits. Documentation only; no implementation or test task was marked complete, and no tests were executed.
- Result: Entry checks PASS for numbered FRs, measurable SCs and Given/When/Then coverage in this touched scope; plan and FR-tagged task coverage remains present. No new product ambiguity or unapproved behavior was introduced. ND-1..ND-7 remain open in plan.md; no value, role navigation, or visual choice is inferred by this reconciliation.
- Findings: 0 open CRITICAL, 0 open HIGH. Existing medium/low findings, pending approvals, implementation gates and verification status remain as recorded above.
- Verdict: PASS for this documentation-only reconciliation; no task checkbox or verification status changed.

## S41-R12 round-3 PR-wide re-analysis

- Date: 2026-11-09 22:50 UTC (2026-11-10 00:50 Africa/Cairo), after the shared-register link edit; no later spec/plan/tasks edits follow this analysis.
- Scope: rechecked all 29 FR and 11 SC traceability rows, their cited evidence/statuses, current matrix totals (FR 19 VERIFIED / 10 PARTIAL; SC 6 VERIFIED / 5 PARTIAL), analysis totals, internal links and decision references. The S31-PO-7 Q5 quotation is at User Story 6 in the repository at this head; the register now targets that actual heading. PO wording is unchanged.
- Entry gate: PASS - numbered FRs, measurable SCs, GWT scenarios, Clarifications, plan and FR-tagged tasks cover the feature; no open ambiguity is introduced. Existing PARTIAL rows remain PARTIAL.
- Findings: 0 open CRITICAL, 0 open HIGH. Static review only; no tests were run and no task or verification status changed.
- Verdict: PASS for this docs-only reconciliation.

## S46 format-only re-analysis

- Date: 2026-11-11 00:24 UTC, after format-only commit 5bb46751 (which only reflowed table padding, blank lines and line endings in this feature's spec and checklist files).
- Scope: format-only commit 5bb46751, no wording change (proof runs/s46-muse-fmt52/report.md). Static Spec Kit recheck of numbered FRs, measurable SCs, Given/When/Then scenarios, Clarifications and PO decision citations, plan and FR-tagged task cross-references, and traceability rows. Documentation only; no task checkbox or verification status changed and no tests were executed.
- Entry gate: PASS - all 29 numbered FRs and 11 measurable SCs are present with Given/When/Then scenarios; Clarifications record the verbatim PO quotations; plan and FR-tagged tasks cover the feature (29/29 FR tagged; SC-007 build-size gate remains untagged by design, 39/40 overall, as before).
- Coverage: every FR/SC row is present in traceability (19 VERIFIED / 10 PARTIAL FR; 6 VERIFIED / 5 PARTIAL SC, unchanged); every cited identifier resolves to the current spec/tasks text; no unknown or dangling reference found.
- Findings: 0 open CRITICAL, 0 open HIGH. The 3 pre-existing MEDIUM evidence gaps remain exactly as recorded above; nothing was upgraded or introduced by the format-only commit.
- Verdict: PASS for this format-only re-affirmation.

## S63 re-date (2026-11-17) — task status and traceability only

- Date: 2026-11-17 (s63-hy4-shell implementation lane).
- Scope: task status ticks and traceability evidence only. No FR/SC/acceptance-scenario or plan design text changed; no new product ambiguity introduced.
- Findings: 0 open CRITICAL, 0 open HIGH. Static re-date per S54-R6 (no full Analyze required).
- Verdict: PASS — re-affirmation only; all requirement text unchanged.

## S49 CodeRabbit round-9 review-fix analysis - 2026-11-12

- Scope: CodeRabbit inline-thread finding on the S41-R12 round-3 analysis entry. The quotation location is corrected: the verbatim S31-PO-7 Q5 quotation sits under User Story 6 ("User Story 6 - Selective floating Liquid Glass surfaces") in `specs/002-design-system/spec.md`, not User Story 4, and the decision register row already links that heading (the S31-PO-7 Q5 row in `docs/04-changes-and-questions.md`). The PO wording is unchanged.
- Entry gate: PASS - numbered FRs, measurable SCs, GWT scenarios, Clarifications, plan and FR-tagged tasks cover the feature.
- Findings: 0 open CRITICAL, 0 open HIGH. Static documentation review only; no test, code, or application behavior changed. **No open ambiguities** remain for this correction.
- Verdict: PASS for this documentation-only correction.

## S64 re-date (2026-11-18) — T049 tick + traceability only

- Date: 2026-11-18T04:20:00Z (s64-hy4-ui2 lane), after the T049 status tick and FR-028/SC-009 traceability update.
- Scope: T049 ticked only after all five FR-028 fallback conditions had executed browser coverage (`tests/e2e/shell-fallback-matrix.spec.ts` for the four new conditions, existing `tests/e2e/shell-q16.spec.ts` over-budget case). No FR/SC/acceptance-scenario or plan design text changed; no new product ambiguity introduced.
- Findings: 0 open CRITICAL, 0 open HIGH. Static re-date per S54-R6 (no full Analyze required).
- Verdict: PASS — re-affirmation only.

## S67 re-date (2026-11-19) — T048 tick + traceability evidence only

- Date: 2026-11-19T00:02:05Z (s67-hy4-t048 lane), after the T048 status tick and FR-021/FR-028/SC-009/SC-010 traceability evidence update.
- Scope: T048 ticked only after all its clauses had executed passing tests: new `tests/unit/q16-sidebar.test.tsx` (5) and `tests/e2e/q16-sidebar-verify.spec.ts` (5), plus re-run `shell-q16.spec.ts` (16) and `shell-fallback-matrix.spec.ts` (6) = 28/28 on port 3105; full unit 3978 passed. No FR/SC/acceptance-scenario or plan design text changed; no new product ambiguity introduced. No sidebar/glass source was changed (no defect found).
- Findings: 0 open CRITICAL, 0 open HIGH. Static re-date per S54-R6 / constitution (task-status + traceability evidence only; no full Analyze required).
- Verdict: PASS — re-affirmation only.

## S67 re-date (2026-11-19) — T046 tick + SC-008 traceability only

- Date: 2026-11-19 (s67-glm-t046 lane), after the executed paired TBT gate run and the T046 status tick with the SC-008 traceability update.
- Scope: T046 ticked only after the approved paired TBT gate executed unchanged on Stack B (`scripts/perf/glass-tbt-ab.mjs`, 15 interleaved measured pairs per arm per viewport, 2 warm-ups, approved thresholds only): desktop paired median +5 ms CI95 [-8, +10], mobile -6 ms CI95 [-15, +32], both <= +50 ms; raw samples, medians, load readings and tool versions attached in `specs/002-design-system/tbt-gate-evidence.md`. No FR/SC/acceptance-scenario or plan design text changed; no new product ambiguity introduced.
- Findings: 0 open CRITICAL, 0 open HIGH. Static re-date per S54-R6 / constitution (task-status + traceability evidence only; no full Analyze required).
- Verdict: PASS — re-affirmation only.

## 2026-12-28 Analyze: design system v5 and the Platform Owner redesign

Compared this change with its base commit, line by line, for `spec.md`, `plan.md`, `tasks.md` and the traceability file.

- **Changed:** Only the note that design guidance here is historical and `docs/lifter-design-v5/` replaces it. No FR, SC or task changed.
- **Result:** Consistent. CRITICAL 0, HIGH 0, MEDIUM 0, LOW 0.
