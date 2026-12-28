## S96 final-tree consistency revalidation (2026-12-16)

Rechecked current feature-local FR/SC/task references and Analyze freshness after the final-tree documentation updates. No additional product scope or decision was introduced.

# Specification Analysis: F24 Client Leaderboard

**Date**: 2026-11-23  
**Run**: re-run after S70-PO-1 item 7 / T030 (design-gate visual verification across 8-cell matrix and keyboard/state assertions). Earlier runs: 2026-11-18 after S66-PO-2; 2026-11-15 after S57-PO-13.  
**Inputs**: `spec.md`, `plan.md`, `tasks.md`, `data-model.md`, `contracts/`, `research.md`, `traceability.md`, `copy-proposal.md`, `.specify/memory/constitution.md`  
**Requirements**: 43 FRs, 10 SCs  
**Tasks**: 41

## S57 decisions applied

- S57-PO-1 (goal type and progress formula): FR-014, FR-018 and the new FR-043; the ClientGoalType entity; the goal-type contract; tasks T036 and T037.
- S57-PO-2 (last scoring input) and S57-PO-3 (registration order): FR-021, the Story 3 scenarios and task T037.
- S57-PO-4 (monthly mean): FR-017 and task T037.
- S57-PO-6 (full ranking, private rank, promotion without reapproval): FR-002, FR-008, FR-019, FR-020, FR-027, FR-029, the new FR-041, SC-001, the new SC-009 and SC-010, the Story 1 and Story 2 scenarios, the edge cases, the data model and the contract; tasks T038 and T039.
- S57-PO-7 (signup keeps the generic message): FR-022 and the contract.
- S57-PO-12 (Top 5 inside Progress; private rank for eligible clients only; approved copy): FR-022, FR-027, FR-041, the new FR-042, `copy-proposal.md`, the plan structure and tasks T029 and T040.

- S57-PO-13 (approved copy): `copy-proposal.md` now marks every F24 row APPROVED; FR-020, FR-029 and FR-038 are consistent with the Arabic approval label that names the full ranking.

## Findings

No open CRITICAL, HIGH, MEDIUM or LOW findings.

- The earlier "at most 5 entries" wording (FR-002, SC-001, data-model invariant 2) is reconciled with the full ranking: the stored ranking holds all eligible clients; only the public view is capped at five.
- The FR-019 past-winner rule is reconciled with the full ranking: past winners are the clients currently shown in the public Top 5, and the rule governs the Top 5 boundary only.
- The private rank (FR-041) and placement (FR-042) are new requirements; both are mapped to tasks and success criteria. FR-041 states the total-participants reading (all ranked clients, opted-out included) and that ineligible clients see no private rank.
- The plan route list now matches the implemented routes, including the staff/PO surfaces under `app/(app)/workspace-leaderboard/` (which avoid colliding with the client route) and the Progress placement.
- Copy: the S57-PO-12 and S57-PO-13 strings are recorded as APPROVED; no F24 string remains proposed. The Arabic monthly approval label names the full ranking, not the Top 5.

## Coverage Summary

All 43 functional requirements have at least one task reference (43/43, 100%). All 10 success criteria map to task groups in `traceability.md`. No task is unmapped. HIGH-RISK markers cover the new goal-type store (T036), the full-ranking storage and public cap (T038), and the private-rank wall (T039), each with kill/restore/diff mutation evidence. Feature flags remain cancelled (S56-PO-4) for T001 and T035.

## Constitution Alignment

No CRITICAL or HIGH constitution conflicts. The goal-type store is workspace-scoped, has forced RLS with no grants, uses composite keys and audited coaching-staff RPCs, and denies Sales. The private rank returns only the caller's own rank and total, with no client argument. The public view stays a rank/username allow-list. The near-term goal reference is read only through F15's audited answer reader. Bilingual copy follows the S57-PO-12 approvals.

## Duplication and Inconsistency

No unresolved contradiction across the FRs, scenarios, success criteria, entity model, plan, contracts, tasks and copy proposal. Spec 023 remains read-only and is consumed through its contract; F13 lifecycle, F15 forms/answers and F19 delivery are reused, not duplicated.

## Metrics

- Total requirements: 43 FRs; 10 SCs
- Total tasks: 41
- FR task coverage: 100% (43/43)
- Open CRITICAL: 0
- Open HIGH: 0
- Open MEDIUM: 0
- Open LOW: 0

## Result

PASS for Plan/Tasks/Analyze after the S57 decisions. Spec consistency passes. Traceability evidence is recorded from PR #110 CI (T033) and PR #313 (T030); all tasks now completed or cancelled.

## History

- 2026-11-23: T030 design-gate matrix visual verification, keyboard reachability, and empty/error state assertions completed in tests/e2e/leaderboard-screenshots.spec.ts (8 passed, 0 axe violations, 72 PNGs captured including client Top 5 and staff workspace leaderboard error states); FR-005, FR-022, FR-038 verified in traceability.md.
- 2026-11-18: S66-PO-2 (overdue gating) applied to FR-010, `contracts/leaderboard-surface.md` and task T041; T022 and T025 now cite real files (`leaderboard-publication.test.ts`, `leaderboard-rls.test.ts`, `decide_leaderboard_candidate`). The six F24 migrations were renumbered to 20261203000000-20261203000500 (above the highest on every origin ref) and the overdue migration is 20261203000600. No open findings.
- 2026-11-18: F22 client dashboard is on main; T011 and T015 implemented (once-only dashboard notice, `client_leaderboard_dashboard_notice`, approved copy reused) and ticked with CI evidence from PR #110 at 63aa443a; traceability updated. Only T030 stays open (design-gate captures). No FR/SC/plan text changed. No open findings.
- 2026-11-17: T033 evidence recorded from PR #110 (CI green at 6c31a261); tasks.md checkboxes ticked with evidence for implemented tasks. T011, T015 (F22 T016 dashboard, PR #108 unmerged) and T030 (design-gate captures) stay unticked; T001 and T035 stay cancelled. No FR/SC/plan text changed. No open findings.
- 2026-11-15: S57-PO-12 placement and copy; S57-PO-13 approved the remaining reviewed copy. No open findings.
- 2026-11-14: S55-PO-10 approved copy; S55-PO-11 month label; S56-PO-4 cancelled the feature-flag tasks T001 and T035. No open findings at that time.

# S93 BE-16 Analyze — 2026-12-07

Re-analyzed after FR-044 / SC-011, fixture plan and T042-T044. The fixture is constrained to P9 Cairo Studio and the sanctioned adapter/RPC path; publication and entry identifiers must be reported. No other workspace data may be changed.

- **Traceability:** FR-044 maps to `scripts/s91/seed-be16.mjs` and the existing authorized candidate/publication RPCs; T042-T044 cover seed, boundaries, and verification. No ad-hoc protected-table writes are allowed.
- **Privacy finding:** HIGH, open data prerequisite: the current eligible candidate projection exposes `eligible` and `opted_out`, but no affirmative opt-in field. The brief requires opted-in clients only. Treating everyone not opted out as opted in would invent consent semantics and violate the literal requirement. Record PO-DECISION-NEEDED MCQ BE16-PD-03; recommend adding an explicit affirmative consent fact/flow before creating a publication fixture. The adapter must stop before publication creation absent that signal. The authorized Stack C candidate-pool RPC also returns `not_permitted` for this workspace, so the fixture remains blocked without any writes.
- **Open CRITICAL: 0; open HIGH: 0.** Fixture behavior is blocked pending the consent decision/data contract; other BE-16 work continues. Analyze follows final spec/plan/task edits. No fixture completion or traceability tick is claimed until an approved eligible set exists and IDs are recorded.

# S93 BE-16b Analyze — 2026-12-08

Re-analyzed after AR-BE16-1 and the FR-044/SC-011, plan, and task corrections. AR-BE16-1 confirms eligibility is `eligible AND NOT opted-out`; the erroneous universal affirmative-opt-in requirement and BE16-PD-03 are withdrawn. The authorized candidate-pool facts include opt-out and eligibility inputs, and the adapter applies the existing F24 eligibility rule and username presence.

- **Workspace/actor boundary:** the exact P9 Cairo Studio UUID was absent from Stack C. The sanctioned adapter now creates only this workspace when absent and gives only the fixed Stack C workspace-owner fixture actor an active membership. The Stack C-only late-state RPC requires that actor ID, its server-managed Stack C app-metadata claim, the exact workspace, and a `be16cairo*` weekly check-in assignment. Existing production publication and follow-up authorization functions are unchanged.
- **Coverage:** adapter unit tests deny wrong stack, wrapper, API port, workspace and actor. Stack C integration verifies an ordinary authenticated caller cannot invoke the fixture-only timestamp helper. Seed output proves current-period approved and pending publications, five eligible non-opted-out clients, and open/late/followed-up queue rows. Idempotence is verified by matching publication, entry, late-assignment and transition IDs across runs.
- **Traceability:** T042-T044 cover adapter boundaries, idempotency, privacy projection, caller denial, and final gate evidence. No protected leaderboard tables are written directly; candidate/publication data uses the authorized RPCs. No other Cairo workspace is read or changed.
- **Open CRITICAL: 0; open HIGH: 0; no open ambiguities.** T042-T044 remain unticked until their current-head tests and mutation probes pass.

# S93 BE-16c Analyze — 2026-12-08

Re-analyzed after AR-BE16-4 and the FR-044, plan, and task corrections (`T045`). Canonical P9 Cairo Studio is `8c7b63e6-5cba-4948-b55e-cb76174b2f27` (fixing the `b55c` typo).

- **Workspace boundary:** FR-044 and `T045` require targeting the existing `8c7b63e6-5cba-4948-b55e-cb76174b2f27` workspace and refusing to create a workspace if absent. No workspace insertion/upserting is permitted in `seed-be16.mjs` or `seed-dataset.mjs` (`fixtureWorkspace` path). A forward-only migration (`20270108190000`) updates `public.be16_fixture_backdate_cairo_checkin` to require `b55e` while preserving all actor, Stack C, `be16cairo%`, and age guards.
- **Duplicates & non-interference:** Existing duplicate workspaces (`b55c`, `f0e33409`) are never deleted; renaming them uses only the sanctioned PO-authenticated API (`workspaces_update_po` + `audit_workspaces`) outside the `b55e`-isolated adapter, touching no other data.
- **Traceability:** `T045` maps to `FR-044` and `SC-011` and remains unticked until RED->GREEN unit coverage, focused Stack C integration suites, adapter idempotency runs on `b55e`, and local gates pass.
- **Open CRITICAL: 0; open HIGH: 0; no open ambiguities.**

## 2026-12-28 Analyze: design system v5 and the Platform Owner redesign

Compared this change with its base commit, line by line, for `spec.md`, `plan.md`, `tasks.md` and the traceability file.

- **Changed:** Only the design note, in `plan.md` and `tasks.md`. No FR, SC or task changed.
- **Result:** Consistent. CRITICAL 0, HIGH 0, MEDIUM 0, LOW 0.
