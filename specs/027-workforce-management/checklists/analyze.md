## S78 date-only status revalidation — 2026-11-29 UTC (copy-only, S78-PO-13)

Revalidated after recording the approved ledger reason labels (S78-PO-13) in `copy-approved-cb02-cb04-cb05.md` and the FR-029 traceability evidence line: copy-only approved strings; no FR/SC requirement text, plan or task changed. Keys proposed: `workforce.report.ledger.reason.checkin_delay`, `workforce.report.ledger.reason.plan_delay`, `workforce.report.ledger.reason.refund_reversal`. **0 open CRITICAL / 0 open HIGH.**

## S78 date-only status revalidation — 2026-11-29 UTC (T036)

Revalidated after the status-only T036 tick and traceability evidence, evidenced by PR #459 MERGED `085d6d7489661b1087c4fbc802275b24997365c2`, exact-head CI `46192382356` on `c92f21e1b6dd371849d5361e4751ae5b37e0c4c1`: task tick and traceability rows only; no FR/SC requirement text, plan or approved copy changed, so no full Analyze rerun is required for this status-only update. The FR-018 traceability note that no dispute model existed is superseded by the merged T036 model. **0 open CRITICAL / 0 open HIGH.**

## S78 date-only status revalidation — 2026-11-29 UTC

Revalidated after the status-only task ticks for T037 and T035 acceptance (S78-R23) evidenced by PR #473 MERGED `b3b96de0f1734c5f7fe259ebd3ae7acfc6de5198`, exact-head CI `46215121601` on `d8258936e4ca5c04db4a1f3fac9cc543df67b35e`: task ticks and traceability updates only; no requirement text changed. FR/SC requirement text, plan and approved copy are unchanged, so no full Analyze rerun is required for this status-only update. **0 open CRITICAL / 0 open HIGH.**

## S77-PO-6 cross-feature invariant — 2026-11-29

Plan note re-analyzed: F21 now guarantees a valid staff display name on every `staff_profiles` row using database NOT NULL (S77-PO-6 option D). The P7 workforce name projection already reads that field; this does not add a role, name read surface, or behavior to P7. S71-R10 confirms zero real clients, so no historical-data handling is needed. No FR, SC, acceptance scenario, or task changed. **0 open CRITICAL / 0 open HIGH; no open ambiguity.**

## S76-SPEC037 re-Analyze — 2026-11-28 18:43 UTC: re-ran Analyze after the T037 ledger entry-point requirement changes (spec FR-004/FR-006/FR-029 + US1 scenario, plan UI surface, T037 text, PO decision register, copy-table ownership); S76-PO-3 T036-01 C and S76-PO-4 CB02-LEDGER-01 A cited verbatim and recorded RESOLVED; cross-artifact FR/task/SC identifiers consistent, no new copy/state/role invented, no task ticked; 0 open CRITICAL / 0 open HIGH; no remaining ambiguity.

## S74 sync387 re-check - 2026-11-28 11:53 UTC: merged spec re-checked (union of origin/main + #387) with 0 open CRITICAL/HIGH.

## S74 union status revalidation — 2026-11-28 10:37 UTC

Merged current `origin/main` `6f8e21bc49555b073e598ccb45e2841542426398` after PRs #404, #405, #406 and #409 landed. Union-merged the verified T022/T023 task ticks and traceability evidence from PR #373 while retaining this lane's T024/T039/T025 decisions and S74-PO-2 traceability. No S74 FR, SC, plan or copy semantics changed. **0 open CRITICAL / 0 open HIGH.** S74-COPY-01 is now approved by S74-PO-3; all behavior MCQs remain answered.

# S74-PO-2 Sales Projection/Funnel Re-Analyze — 2026-11-28 09:24 UTC

**Scope reviewed after the spec, plan, tasks, read contract, copy record and traceability edits.** This full Analyze supersedes earlier date-only status checks for this change.

## Entry check — PASS

- `spec.md`: numbered FRs retained; measurable success criteria remain; US4 acceptance scenarios now cover pre-finalization salary/not-available state, empty/finalized mapping, and all eight PO funnel categories.
- `spec.md`: S74-PO-2 is cited by its verbatim source file and reproduced verbatim above its architect mapping; no unapproved copy is described as approved.
- `plan.md`: Sales own-compensation projection, PO-only funnel extension, F21 display-name reuse and T039 → T025 dependency are covered.
- `tasks.md`: T024 records the completed S74-COPY-01 exact-copy approval; T039 is RED/GREEN/mutation and tagged FR-010/FR-011/FR-017/FR-020; T025 depends on T024 and T039.
- `checklists/analyze.md`: this dated analysis follows the artifact changes and records 0 open CRITICAL / 0 open HIGH.

## Findings

| ID       | Severity | Finding                                                                           | Disposition                                                                                                                                                                                                                        |
| -------- | -------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-S74-01 | HIGH     | Sales salary before finalization could otherwise widen staff compensation access. | Resolved: migration `20261226130000_p7_payroll_resume_and_currency_fix.sql` enforces Sales target id = `auth.uid()` in `p7_get_own_compensation`; contract and spec require that existing own-row read. No authorization widening. |
| A-S74-02 | HIGH     | Funnel additions require facts not exposed by the current Sales funnel RPC.       | Resolved as planned gated work: T039 extends the current three-count `get_sales_funnel` read using existing P7 facts, Cairo event month, PO-only, workspace-scoped and non-PII; T025 depends on T039.                              |
| A-S74-03 | HIGH     | Showing a name from `sales_user_id` could add a new PII surface.                  | Resolved: use existing PO-only F21 `public.p7_workforce_report`; no new non-PO name projection.                                                                                                                                    |
| A-S74-04 | CRITICAL | Draft message copy is not yet approved verbatim.                                  | No open CRITICAL finding: `workforce.salesProjection.notAvailableUntilNextMonth` is APPROVED as S74-COPY-01 by S74-PO-3; T024 is now complete.                                                                                     |

**Current open counts: CRITICAL 0; HIGH 0.** No additional product gap surfaced. Behavior decisions MCQ1–MCQ7 are answered by S74-PO-2. S74-COPY-01 is approved by S74-PO-3; no copy approval remains pending. Funnel title/key wiring is explicit: approved `workforce.salesFunnel.title` is not rendered as the section heading; the existing `workforce.report.section.sales` titles the section and `workforce.salesFunnel.aria.table` labels its table.

## Cross-artifact reconciliation

- FR-010/FR-011/FR-017/FR-020, T039, the logical read contract and traceability agree on the funnel read extension, eight categories, Cairo event month, workspace scope, PO-only authorization, non-PII response and F21 name reuse.
- FR-012, US4, T024/T025 and copy record agree: only own configured Basic Salary may be shown before close/finalization; the approved not-available heading remains, the prior hint is hidden for this state, and approved S74-COPY-01 is recorded in the approved copy table. `empty` maps to `workforce.salesProjection.empty`; `not_available` maps to that state.
- MCQ6=B is reflected consistently: funnel is in the existing workforce report, with `workforce.report.section.sales` as the visible section heading and `workforce.salesFunnel.aria.table` as the table label.
- Copy table contains the 27 approved batch rows from draft rows 1–27 in source order; the separate exact-string check passed. S74-COPY-01 is APPROVED by S74-PO-3.
- No implementation task is checked and no implementation/test evidence is claimed in this documentation lane.

## Metrics

- Functional requirements mapped: 29/29.
- Open CRITICAL: 0. Open HIGH: 0.
- Open behavior MCQs: 0. Pending exact-copy approval: none.
- New work task: T039; T025 depends on T039 and T024.
- Implementation tasks checked in this lane: 0. Tests run: 0 (documentation-only).

# Specification Analysis Report: P7 Workforce Management

## S87-PO-11 C11 Analyze — 2027-01-03

Re-analyzed after the C11 amendments to `spec.md`, `plan.md`, and `tasks.md` (S54-R6). Authority: `C:/Users/NEW LAP/.lifter/runs/s87-po/s87-po-11.verbatim.txt`, § C11. The exact PO quote and interpretation are recorded in the spec Clarifications.

### Entry check — PASS for T039 scope

- `spec.md`: numbered FRs retained; Given/When/Then acceptance scenario 6 covers authorized WO completion; FR-030 scopes WO confirmation, actual actor attribution, no points/credit to a Trainer from WO/PO, and unchanged FR-003 penalty.
- `plan.md`: T039 implementation path reuses existing RPC/action; no parallel mechanism; keeps PO dispute/ledger boundaries.
- `tasks.md`: T039 is tagged FR-003/004/005/006/017/020/027/030 and requires RED-first, authorization mutation, actor-attribution mutation, and regression proof for penalty invariants.
- This analysis follows the latest requirement, plan and task edits. No task is ticked.

### Findings

- **CRITICAL: 0; HIGH: 0.** Existing check-in confirmation grants only PO/Trainer and records the actual actor; WO is the explicit missing permission. Existing follow-up confirmation produces no award, and the separate penalty evaluator writes one -0.50 entry at submission + 24h, attributed to the Trainer assigned at that instant, unless a timely Trainer follow-up exists. T039 is limited to adding WO completion with actor attribution while preserving those behaviors.
- The phrase “Trainer credit” is not defined as a numeric award or separate metric in the current specs/code. This lane records actor identity and makes no points award. Any additional notion of credit beyond identity/report attribution is not inferred and is escalated in the report.

## S73 date-only status revalidation — 2026-11-28 UTC

Revalidated after the merged-PR status-only task ticks recorded in commit `c452c7189e6ef33a6912f03ca63bb61614e2e712`: task ticks only; no requirement text changed (S54 R6). FR/SC requirement text, plan and approved copy are unchanged, so no full Analyze rerun is required for this status-only update. **0 open CRITICAL, 0 open HIGH.**

**Date-only status revalidation — 2026-11-28 UTC**: T013 ticked on merged PRs #393/#396 exact-head CI runs and T034 ticked on recorded per-screen CB-05 copy approvals (S70-PO-23 / S73-PO-1 / S73-PO-5) with merged PRs #395/#392. Status/evidence-only task and traceability edits; no FR/SC/plan/requirement text, PO decision or approved copy changed (S54 R6). **0 open CRITICAL, 0 open HIGH.**

**Re-analyzed**: 2026-11-28 UTC, after S74-PO-1 (PDN-09) and S73-PO-6/S73-PO-8 follow-up dispute requirement changes (FR-004, FR-006, FR-018, FR-020, FR-029) and addition of T036-T038
**Re-analyzed**: 2026-11-27 UTC, after merging origin/main (train sync) into PR #334
**Re-analyzed**: 2026-11-26 03:50 UTC, after merging origin/main and renaming the quality migration
**Re-analyzed**: 2026-11-25 14:07 UTC, after S70-R110 requirement clarification across spec, plan, model, contracts, task, and decision register
**Re-analyzed**: 2026-11-25 03:29 UTC, after final edits to all specification, planning, contract, task and checklist artifacts
**Re-analyzed after docs union**: 2026-11-26 UTC, after merging origin/main into the PR #339 docs branch (architect-approved S70-R121). tasks.md checkbox states and traceability.md evidence rows were revalidated as a union; no requirement text, scope or product decision changed. Open CRITICAL: 0. Open HIGH: 0.
**Re-analyzed after docs union**: 2026-11-26 UTC, after merging origin/main into the PR #340 docs branch (architect-approved S70-R121). tasks.md checkbox states and traceability.md evidence rows were revalidated as a union; no requirement text, scope or product decision changed. Open CRITICAL: 0. Open HIGH: 0.
**Re-analyzed after copy-fix union**: 2026-11-26 UTC, after merging origin/main into PR #345 and union-resolving tasks.md/traceability.md/analyze.md; T006 copy-fix evidence retained. No requirement text, scope or product decision changed. Open CRITICAL: 0. Open HIGH: 0.
**Inputs reviewed**: spec.md, plan.md, tasks.md, research.md, data-model.md, both contracts, quickstart.md, traceability.md, copy-table.md, requirements.md, po-mcqs.md, critique.md, S70-R95, S70-PO-18, S70-PO-20, S70-R109, S70-PO-24 and S70-R122
**Method**: cross-artifact Spec Kit analysis. Tasks are plans; no implementation or test completion is claimed.

## Findings and status

| ID  | Category                              | Severity | Finding                                                                                                                                                                                                                                | Status / resolution                                                                                                                                   |
| --- | ------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Constitution alignment - Principle IV | CRITICAL | Existing exclusion of automatic bonuses/deductions conflicts with PO-approved P7 plan/check-in penalties and acquisition point reversal. Post-launch Telegram timeliness rule also needs narrow permission when technically supported. | Resolved by pending separate Constitution 1.20.0 amendment PR, lane s70-gemini-const120. Updated proposal in plan.md. Constitution is unchanged here. |
| C2  | Constitution alignment - Principle VI | CRITICAL | Existing Nothing-is-automatic rule conflicts with the explicitly approved P7 KPI triggers.                                                                                                                                             | Resolved by pending separate Constitution 1.20.0 amendment PR, lane s70-gemini-const120. Updated proposal in plan.md. Constitution is unchanged here. |

All 24 Sol findings are mapped to applied requirements/design/tasks in checklists/critique.md. The external Constitution amendment is a governance dependency. Independent critique surfaced two new HIGH product-contract findings that block T033 implementation:

| ID  | Category                   | Severity | Finding                                                                                            | Status / resolution                                                                                 |
| --- | -------------------------- | -------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| C3  | Strike correction contract | HIGH     | PO-20 permits separate PO corrections but did not define operations, count effect, or composition. | Resolved by technical ruling S70-R110; exact correction semantics recorded in FR-026 and contracts. |
| C4  | Rolling-window clock       | HIGH     | PO-20 did not specify the strike instant or exact 90-day cutoff.                                   | Resolved by technical ruling S70-R110; exact bounds recorded in FR-016 and contracts.               |

## PO decision register

| Decision  | State                              | Applied behavior                                                                                      |
| --------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| P7-MCQ-01 | ANSWERED, S70-PO-18 #1             | Closed month never changes; correction/refund reversal goes to current open month linked to original. |
| P7-MCQ-02 | ANSWERED, S70-PO-18 #2             | One monthly person-level salary in market currency; platform PO owns; points remain per workspace.    |
| SOL-08    | ANSWERED, S70-PO-18 #3             | Initial period is Cairo trigger month by category.                                                    |
| SOL-09    | ANSWERED, S70-PO-18 #2 and S70-R95 | One employee salary entitlement, platform PO, not multiplied by workspace.                            |
| SOL-20    | ANSWERED, S70-PO-18 #4             | PO approves drafted AR/EN copy per screen batch before each UI slice.                                 |

PENDING-PO FRs: 0. Open product MCQs: 0; P7-MCQ-04/05 are resolved by S70-R110.

## FR acceptance coverage

| FR     | Acceptance/task coverage | FR     | Acceptance/task coverage                         |
| ------ | ------------------------ | ------ | ------------------------------------------------ |
| FR-001 | T007-T008, T020-T021     | FR-016 | T033                                             |
| FR-002 | T009                     | FR-017 | T002-T006, T013, T025, T032-T033                 |
| FR-003 | T010-T011                | FR-018 | T030-T031, T036                                  |
| FR-004 | T002-T006, T036-T038     | FR-019 | T001; post-launch documentation only             |
| FR-005 | T003-T006                | FR-020 | T002-T004, T007-T017, T022-T023, T026-T032, T036 |
| FR-006 | T007-T013, T036-T037     | FR-021 | T028-T029                                        |
| FR-007 | T013, T017, T023, T027   | FR-022 | T007-T010, T020-T023, T028-T029                  |
| FR-008 | T017-T019, T026-T027     | FR-023 | T014-T015                                        |
| FR-009 | T014-T016, T018-T019     | FR-024 | T002, T032                                       |
| FR-010 | T020-T023                | FR-025 | T002, T032                                       |
| FR-011 | T022-T023                | FR-026 | T009, T033                                       |
| FR-012 | T002, T024-T025, T032    | FR-027 | T010-T011                                        |
| FR-013 | T028-T029                | FR-028 | T017-T019, T026-T027                             |
| FR-014 | T028-T029                | FR-029 | T005, T012, T018, T024, T034, T037-T038          |
| FR-015 | T022-T023                |        |                                                  |

Each mapped task includes acceptance evidence and remains unchecked until implementation tests execute and pass. Traceability was rebuilt for current task IDs; no test evidence is claimed in this docs lane.

## Cross-artifact checks

- Durable P7 non-PII earned facts, F10 source-unit map/backfill, immutable F19 sources, signed append-only adjustments and negative totals agree across spec/model/API/tasks.
- Any completed refund reverses Sales point once; only F13-classified full refund asks PO fault question once per acquisition.
- Trigger-month allocation uses Cairo occurrence time; closed-month corrections use current open month and do not alter closed snapshot/Sales projection.
- Person-level monthly salary and payroll approval are separate from workspace point reports; one approval binds reviewed snapshot version/amount/currency.
- Due evaluator and confirmation share occurrence key; attribution is assigned Trainer at trigger, confirmer distinct, PO reattribution append-only.
- Monthly quality revisions count latest effective contribution only; reminder uses outbox/dedup/scheduler gate.
- F26 purge allowlist and tied-dispute holds preserve staff accounting without client PII or client FK; audit_events is not KPI truth.
- Audit details, Realtime/counts/HEAD/notifications/export/cache/replay and narrow Check-ins authorization have explicit tests/tasks.
- Copy approval is per screen batch; no unapproved AR/EN strings are presented as final copy.
- Telegram timeliness remains post-launch documentation only; future penalty is narrowly reflected in the Constitution proposal.

## Metrics

- Functional requirements: 29; task/acceptance mapping: 29/29.
- Success criteria: retained and mapped to FR acceptance tasks; no unassigned criterion.
- Sol critique findings resolved in artifacts: 24/24.
- Constitution CRITICAL records: 2 (C1/C2, resolved by pending amendment PR). Other open CRITICAL: 0. Open HIGH: 0.
- PENDING-PO: 0. Open MCQs: 0.
- Implementation tasks checked: 0; implementation tests executed in this docs lane: 0.

## Analyze result

**Superseded baseline**: the prior 03:29 analysis predates S70-PO-20/S70-R109 and is retained above as historical context. Its open-finding counts are not current; use the re-analysis below.

## S70-PO-20 / S70-R109 / S70-R110 re-analysis

**Re-analyzed**: 2026-11-25 14:07 UTC after S70-R110 resolved correction and count-window details across specification, data model, contracts, task, and decision register.
**Requirement authority**: S70-PO-20, S70-R109, and S70-R110. P7-MCQ-03/04/05 are answered; no PO decisions remain open.

### Scope checks

- FR-016 and FR-026 now define one immutable strike per client+initial subscription when persisted F15 D-03 passes without the successful initial pair, whether or not a later delivery occurs; attribute at breach with `breach_at` fixed to the persisted deadline. The deadline is reused, never recomputed.
- Count predicate is precisely `breach_at > now() - interval '90 days' AND breach_at <= now()` with `timestamptz`; the lower bound is exclusive and the upper inclusive. Cairo is display only.
- PO corrections are append-only `void`, `reinstate` latest void, and same-workspace breach-time `reattribute`; latest correction determines effective state, reason is required, audit is opaque. PO-only 3/6/9 review flags never discipline.
- Acceptance scenarios cover deadline/no-later-delivery, exact rolling-window bounds, one-per-client+initial-subscription idempotency, PO-only access, correction composition, point independence, departure/revocation and preserved history.
- The logical strike event and correction entities retain no client FK/PII and use an opaque source key. F26 purge preserves workforce strike history.
- RPC and projection contracts explicitly deny strike reads/corrections to Trainer, WO and Sales; raw tables have no staff access. The only accepted reader/writer is PO-only.
- T033 is tagged FR-016/FR-026/FR-020 and requires RED-first breach/idempotency and PO-authorization kill tests. Its source dependencies are F15 persisted SLA, F19 initial-pair/delivery state, F11 assignment history and F26 purge. No P7 point-ledger tables are required or referenced for strike independence.
- S70-PO-20/R109 set the source; S70-R110 resolves P7-MCQ-04/05 technically. The ruling expressly says the GPT-6.2 critique is not required for this sub-slice.

### Findings and result

- No new open CRITICAL findings. C1/C2 remain external Constitution-governance dependencies tracked in their owning lane.
- No open strike-specific HIGH findings or PO decisions. C3/C4 are resolved by S70-R110.
- RLS catalog coverage, explicit SECURITY DEFINER checks, append-only enforcement, idempotency/concurrency, purge behavior, and kill tests remain implementation acceptance gates in T033; no implementation or test completion is claimed by this Analyze.

**Analyze result**: PASS for updated strike requirements. No new open CRITICAL/HIGH findings; strike implementation may proceed under T033 and S70-R110.

## S74-PO-1 / S73-PO-6 / S73-PO-8 follow-up dispute re-analysis

**Re-analyzed**: 2026-11-28 UTC, after S74-PO-1 (PDN-09) and S73-PO-6/S73-PO-8 clarifications changed requirement text (FR-004, FR-006, FR-018, FR-020, FR-029) and added T036-T038 (S54 R6). Requirement authority: S74-PO-1 ("* PDN-09: A — additional penalty amount manually entered by PO per dispute"), S73-PO-8 (reason codes approved), S73-PO-6 ("all recommended").

### Scope checks

- FR-004 defines PO-only enter/resolve of follow-up `Disputed`, scope = follow-up accuracy and its -0.5 event only, transitions `Late`/`Followed Up` -> `Disputed` -> resolved with resolved display derived from immutable history, original -0.5 stays posted with any change a separate PO append-only correction, resolution outcomes mapped to explicit append-only ledger actions per S74-PO-1 Option A (`valid` -> +0.5 reversal of the follow-up penalty; `falseFollowUp` -> the -0.5 penalty stands; `additionalPenalty` -> an extra deduction whose amount the PO enters manually per dispute), PO report "dispute" = existing correction path (no separate case), required controlled reason code (code list/labels approved under S73-PO-8, no invented codes), one active dispute per follow-up, final resolution, resolution restarts the 30-day purge clock.
- FR-006, FR-018, FR-020, FR-029 amended consistently; follow-up dispute record entity updated (stale "PENDING PO copy approval" removed); T036 (model/RPCs RED/GREEN/mutation), T037 (CB-05 dispute UI), T038 (reason-code copy batch, satisfied by S73-PO-8) added and tagged with FRs.
- traceability.md updated for T036-T038; all origin/main merged task evidence and ticks preserved.
- No new CRITICAL findings. C1/C2 remain external Constitution-governance dependencies. PDN-07 reason codes approved under S73-PO-8; PDN-09 outcome ledger mapping approved under S74-PO-1.
- PDN-10 additionalPenalty amount is resolved by S74-PO-4: positive PO-entered amount per dispute, exactly 2 decimal places, maximum 99,999,999.99, validated like T013 manual deductions and stored as an append-only negative ledger entry.

### PO decision register (updated)

- P7-MCQ-01..05, SOL-08/09/20, P7-MCQ-03/04/05 remain ANSWERED/RESOLVED.
- PDN-01..PDN-06 and PDN-08 RESOLVED by S73-PO-6.
- PDN-07 RESOLVED by S73-PO-8; reason-code code list and EN/AR labels approved (see copy-approved-cb02-cb04-cb05.md section "S73-PO-8 — follow-up dispute reason codes").
- PDN-09 RESOLVED by S74-PO-1 Option A (outcome-to-ledger action mapping recorded).
- PDN-10 RESOLVED by S74-PO-4 Option A (PO-entered amount validation and negative ledger entry recorded).

### Metrics (updated)

- Functional requirements: 29 (unchanged; FR-004/006/018/020/029 amended, no new FR).
- Task/acceptance mapping: 29/29 FRs; T036-T038 added for dispute follow-up.
- Open CRITICAL: 0. Open HIGH: 0.
- PENDING-PO requirements: none. Open product MCQs: 0.

**Analyze result**: PASS. 0 open CRITICAL/HIGH findings. Requirement text change re-analyzed per S54 R6.

## S74-PO-4 (PDN-10) re-analysis

**Re-analyzed**: 2026-11-28 UTC, after PDN-10 requirements were clarified in FR-004, FR-006, the acceptance scenario, T036 and the clarification register (S54 R6). Requirement authority: S74-PO-4 (runs/s74-po/s74-po-4.verbatim.txt, "PDN-10 A"; architect mapping S74-R55).

- The PO-entered amount is positive, has exactly 2 decimal places, is at most 99,999,999.99, follows the T013 manual deduction validation in `supabase/migrations/20261227030000_p7_manual_point_adjustments.sql`, and is persisted as an append-only negative ledger entry. `valid` appends +0.5; `falseFollowUp` makes no ledger change; the original -0.5 remains immutable.
- Spec FRs, acceptance scenario, T036, and the PO-decision register agree. T036 remains an implementation task; no implementation or test completion is claimed by this Analyze.
- No open CRITICAL or HIGH findings. PENDING-PO requirements: none; open product MCQs: 0.

**Analyze result**: PASS. 0 open CRITICAL/HIGH findings. Requirement text change re-analyzed per S54 R6.

## S92-PO-6 scoped Client Details read — 2026-12-06

### Entry check — PASS for T040

- Authorization contract cites the PO decision and distinguishes the WO single-client Client Details exception from the denied P7 workspace-wide projection; `tasks.md` adds T040 tagged FR-004/005/017/020/030. Existing numbered FRs, success criteria and check-in scenarios supply affected behavior; no unrelated behavior or copy added. No open ambiguities: S92-PO-6 selects scoped read, preserves P7-wide denial and S87-PO-11 completion.
- This analysis follows the contract/task amendment and precedes implementation.

### Findings / result

- A caller-supplied workspace/client pair must be validated against current WO ownership/admin membership and the actual client-workspace relation before answer data is read; SQL must filter by client (not post-filter a workspace-wide result). Use a distinct scoped RPC; remove WO access from the workspace-wide RPC while preserving Trainer/PO behavior.
- Retain occurrence-key date window semantics. Inspect actual Cairo occurrence keys to diagnose omitted pending rows; do not relax bounds or widen the data scope. Test target-only behavior, foreign workspace no rows, existing workspace-wide WO denial, Trainer scope and PO behavior. Loader unit test asserts required client and workspace args.
- CT-URG-7 remains on the existing completion RPC/action without semantic change.

**Open CRITICAL: 0; open HIGH: 0; open PO decisions: 0.** No task ticked before tests. S92-PO-6 is the authority; S54-R6 re-analysis completed before implementation.

# S93 BE-16 Analyze — 2026-12-07

Re-analyzed after FR-031/FR-032, SC-011/SC-012, BE-16 plan notes and T041-T043. These changes are the residuals from P14W BACKEND-GAP-1 and AR-P14W-1/2. FR-030 remains the approved authority for same-workspace WO follow-up confirmation; the queue read grants no dispute, export, or ledger permissions.

- **Traceability:** FR-031 maps to the new WO-scoped queue RPC and `/workforce/check-ins` reader; FR-032 maps to the explicit-period aggregate RPC, with plan and follow-up values and source scopes separate. Tasks T041-T043 are tagged with the corresponding FRs. No requirement or task lacks a named implementation/test path.
- **Security finding:** HIGH, resolved in the migration contract: queue read checks actor role, workspace capability, and date/page bounds; aggregate is limited to PO/WO. T041 requires same-workspace positive and Sales/foreign denial probes plus actor/no-point invariants. Completion mutation still uses the existing RPC.
- **Scope finding:** MEDIUM, PO-DECISION-NEEDED MCQ BE16-PD-01: the existing `/team` page has no approved period default. The RPC and reader require explicit start/end and label source scopes; do not infer a default. Recommend current Cairo calendar month. The period choice remains open and does not block the backend endpoint.
- **Copy finding:** LOW, PO-DECISION-NEEDED MCQ BE16-PD-02: no approved exact label exists for `late_followups` in EN/Egyptian AR. The data remains separate and is not rendered as a combined late metric; no new visible label is used before approval.
- **Metrics:** plan late counts come only from plan-delay events; follow-up late counts come from check-in follow-up facts. No combined late total is returned. No new UI copy was introduced.
- **Open CRITICAL: 0; open HIGH: 0.** Behavior default decision remains explicitly recorded as pending PO input. Analyze follows the final spec/plan/task changes; implementation evidence and traceability ticks remain contingent on passing tests.
