> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

## S96 final-tree consistency revalidation (2026-12-16)

Rechecked current feature-local FR/SC/task references and Analyze freshness after the final-tree documentation updates. No additional product scope or decision was introduced.

# Feature 032 Re-Analysis (r9 — S88-PO-3/4, C12 decided)

Analyzed: 2026-12-03T06:54:38Z (UTC); local date 2026-12-03. Performed after the last S88 spec/plan/tasks/ADR edit (commit `f1ce2620096854e35127078b0c6a65d91045a66f`).

Scope: whole document — `spec.md`, `plan.md`, `tasks.md`, `adr/0001-ui-architecture.md`, `adr/0002-performance-budgets.md`, and `templates/agent-task.md` as an input. Method: Spec Kit Clarify → Plan → Tasks → Analyze; authority order explicit PO decisions > approved specs/ADRs > design brief recommendations > advisory research. Sources read in full: `C:/Users/NEW LAP/.lifter/runs/s88-po/s88-po-1.verbatim.txt`, `s88-po-2.verbatim.txt` (S88-PO-2, S88-PO-3 and S88-PO-4), architect ruling lines 4–10 of `C:/Users/NEW LAP/.lifter/runs/s88-pi-sol-critique/brief.txt`, the startup prompt `C:/Users/NEW LAP/.lifter/briefs/s88-startup-prompt.lean.md` §1/§4/§6, S87-PO-3/4/5/8/10/11, S85-PO-1, S84-PO-3 as quoted, and the P9 drafts as inputs only. Specs 015, 023 and 009 were consulted for lane ownership only; 032 specifies no behaviour from them. No events, env, config or secret files were read.

## Source comparison with r8

| File                            | Comparison           | Summary                                                                                                                                                                                                                                                                                                         |
| ------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| spec.md                         | Amended (S88-PO-3/4) | Verbatim PO-3 and PO-4 Clarifications; C12 moved from OPEN to DECIDED; C23 is the only OPEN item; FR-079/SC-022 and acceptance scenario 17 add UX implications only; §Dependencies on other lanes cross-references 015/023/009; constitution VIII amendment recorded as DRAFT pending explicit PO merge-at-SHA. |
| plan.md                         | Amended (S88-PO-3/4) | Phase 12 gate updated (C12 DECIDED, C23 alone OPEN); forms six properties, authored package terms/date-package payment, Priority/Team delay distinction and local Lifter1 preview added as UX deliverables.                                                                                                     |
| tasks.md                        | Amended (S88-PO-3/4) | T122, T126, T128 and T131 carry the new UX implications; T123 keeps C23 OPEN; entry gate and Gate 12 now reference C12 DECIDED and FR-079/SC-022.                                                                                                                                                               |
| adr/0001-ui-architecture.md     | Amended (S88-PO-3/4) | C12 DECIDED, C23 alone OPEN; S88-PO-4 local preview and DRAFT constitution amendment recorded; status line unchanged ("pending architect review").                                                                                                                                                              |
| adr/0002-performance-budgets.md | Unchanged            | SHA-256 unchanged; retains the corrected Mantine figures that close S85-PO-1 C4.                                                                                                                                                                                                                                |
| checklists/analyze.md           | Replaced by r9       | Prior r8 content superseded; r1–r5 retained as history.                                                                                                                                                                                                                                                         |

## Input SHA-256 (working copy at analysis time)

| File                            | SHA-256                                                            |
| ------------------------------- | ------------------------------------------------------------------ |
| spec.md                         | `92619EA7927FF22D97EBC1D054E85A134DFFDD1CE03C179B9EC201B0A7F5F400` |
| plan.md                         | `9396975D17EC78F661D05868C540497AAB7E412CD7AFA1AF7F1CEAA6C870EEAB` |
| tasks.md                        | `916D1674FBDD309E279E4473671384B079E4363313DA1B69FBE4727AD5E556E0` |
| adr/0001-ui-architecture.md     | `11E91A16C84ED7641A485DA2193D11553C964CEDD88B88B17E9EF891D16F7D91` |
| adr/0002-performance-budgets.md | `46595EC7FA197DA711039C07447A29580F76B25D1BFFD14E625453AA15F33CE4` |
| templates/agent-task.md         | `C020D2328E2D6750F135F2E25A37D8C61DF7060E482948611B33C82989B3D524` |

## Previous finding disposition (r8)

| Prior ID       | Status                 | Evidence                                                                                                                                                                                      |
| -------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1             | RESOLVED               | T009 gates Lime and Sol epic reviews on amendment 1.21.0; FR-052 keeps the separate T080 critique approval.                                                                                   |
| C1             | RESOLVED               | T002–T005 assign repository copy/install to agents; architect drafts stay staged.                                                                                                             |
| H1             | RESOLVED               | T007 preserves every role identity while the empty business dataset stays empty (S78-R177).                                                                                                   |
| H2             | RESOLVED               | T030/T040 remain parallel after Gate 1.                                                                                                                                                       |
| M1/M2/M3/M4/L1 | RESOLVED               | Audit, finding-schema, T080 mapping, PO evidence and serving-schedule coverage remain specified.                                                                                              |
| S78-R126       | RESOLVED               | Distinct staff/client identities and one role per staff user remain in spec/T007.                                                                                                             |
| U1             | OPEN (MEDIUM, carried) | FR-037 still requires `templates/agent-task.md` for every agent task; T080 does not explicitly require each generated task brief to instantiate that template. Scope unchanged by S88-PO-3/4. |

## New findings

| ID  | Category           | Severity         | Location(s)                   | Summary                                                                                          | Recommendation                                                                                                                                   |
| --- | ------------------ | ---------------- | ----------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| U1  | Underspecification | MEDIUM (carried) | spec.md FR-037; tasks.md T080 | Generated Phase 8–10 task briefs are not explicitly required to instantiate the FR-037 template. | Add a T080 acceptance bullet requiring each generated agent task brief to instantiate `templates/agent-task.md` when Phase 7 tasks are produced. |

No new CRITICAL or HIGH finding. All five S88-PO-3 lines and all five S88-PO-4 lines appear byte-exact in spec 032 Clarifications (including the SKIPPED MCQ line, which is labelled as no answer). C12 is DECIDED by the verbatim S88-PO-3 C12 line; the earlier brief recommendation is explicitly not the ruling; C23 alone stays OPEN. No duplicated FR/SC ID, no unmapped new task, no invented backend behaviour, no scoring or payment rule imported from 015/023/009, and no approval inferred from a brief recommendation or a skipped MCQ. Strict UTF-8 decode passed on every changed file; no mojibake was introduced.

## Requirement and decision → task coverage

| Requirement / decision                               | Task(s)                             | Coverage                                                                                                                                                          |
| ---------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-061 (nav shell)                                   | T121, T128                          | 78px rail, ten S87-PO-8 items, Revenue tab, C2 mobile bar; R5 position and seven More entries at T121.                                                            |
| FR-062 (Food Library)                                | T121, T125                          | Destination between Exercise Library and Packages with Food Database / Nutrition Templates tabs.                                                                  |
| FR-063 (glass scope)                                 | T120                                | S87-PO-5 list only; narrows FR-025 for the WO portal; C18 bell + glass panel at T121.                                                                             |
| FR-064 (tokens/network)                              | T120                                | Tokens incl. shader colours, self-hosted OFL Inter Tight, no unnecessary external requests; coin exception at T126.                                               |
| FR-065 (mandatory components)                        | T120, T126, T127, T130              | Registry plus visual evidence; no registry-only substitutes; R4 and D-S88-8 at T130.                                                                              |
| FR-066 (Form Builder types)                          | T122                                | Short/long/MCQ/other supported types; type set follows spec 015.                                                                                                  |
| FR-067 (Exercise Library)                            | T123, T129                          | Desktop dialog and mobile full-screen editor.                                                                                                                     |
| FR-068 (Workout Templates)                           | T124, T129                          | Workout Lab template-creation mode with save/version controls.                                                                                                    |
| FR-069 (Packages)                                    | T126                                | Read-only Coin Plan Picker, terms, permissions, commission rate, scoped metallic coin material.                                                                   |
| FR-070 (Authentication)                              | T127                                | Actual Smoke Login; Forgot Password visible.                                                                                                                      |
| FR-071 (Navbar integration)                          | T121, T127                          | Actual Liquid Glass Navbar inside FR-061/FR-063.                                                                                                                  |
| FR-072 (Nutrition PDF)                               | T125                                | Branded PDF via browser Print / Save as PDF.                                                                                                                      |
| FR-073 (Fit Force refs)                              | T124, T125                          | Functional reference only, no visual copying.                                                                                                                     |
| FR-074 (creative freedom)                            | T129                                | Mockups inspiration, mandatory components binding.                                                                                                                |
| FR-075 (Revenue)                                     | T128                                | This Month, calendar-month reports, package-only commissions.                                                                                                     |
| FR-076 (localhost acceptance)                        | T130, T131                          | Integration report, PO walkthrough, honest backend gaps, no PR before acceptance.                                                                                 |
| FR-077 (lane dependencies)                           | tasks.md intro; T122, T123, T125    | Referenced only; C10/C11/C18/forms/intake/015/023/009 behaviour belongs to other lanes.                                                                           |
| FR-078 (identity/leaderboard/copy)                   | T121, T128                          | Ahmed Kamal / "Ahmed", empty production leaderboard, localhost copy review.                                                                                       |
| FR-079 (S88-PO-3/4 UX implications)                  | T122, T126, T128, T131              | Six properties and shared check-in rules; delay distinction; fixed + one open; authored terms and date/package-only payment; local preview. No backend semantics. |
| FR-014 / FR-030 (reused)                             | T132 / T120                         | Post-acceptance performance audit / shared foundation.                                                                                                            |
| C12 (S88-PO-3)                                       | T122                                | DECIDED: check-ins use the same configurable Sending Rules; no separate hardcoded weekly schedule; 015/023 owns follow-up/penalty rules.                          |
| S88-PO-3 (six properties, Priority/Team)             | T122, T128                          | UX surfaces only; skipped recurrence/delay MCQ treated as no answer.                                                                                              |
| S88-PO-4 (recurrence, terms, payment, local preview) | T122, T126, T131                    | Fixed + one open display, authored versioned terms, date/package-only surface, localhost preview; constitution amendment DRAFT pending PO merge-at-SHA.           |
| C17 (S88-PO-2 stack)                                 | T120                                | Tailwind v4 theme + Lifter1 tokens, Radix/shadcn-style `components/ui`, one `motion` runtime, selective route-scoped three.js, token check.                       |
| R3 (one motion runtime)                              | T120                                | `motion`/`motion/react` only; `framer-motion` aliased/ported, no GSAP; plan.md and ADR-0001 agree.                                                                |
| R4 (Settings accordion)                              | T130                                | Settings Sidebar Accordion ported from Base UI to Radix Accordion; retains PO-mandated appearance and animation.                                                  |
| D-S88-7 (coin material)                              | T126                                | Bronze/silver/gold only on the Coin Plan Picker coin material, scoped allowlist.                                                                                  |
| D-S88-8 (Pending GIF)                                | T130                                | Local original GIF, regraded, no runtime CDN, static reduced-motion frame; PO accepts rights.                                                                     |
| D-S88-9 (Inter Tight)                                | T120                                | Self-hosted official OFL source; version and checksum recorded.                                                                                                   |
| R5 (Food Library / More)                             | T121, T125                          | Between Exercise Library and Packages; mobile More = 7.                                                                                                           |
| C18 (S88-PO-1)                                       | T121 (shell), other lanes (backend) | Bell + glass panel (Sales excluded) in shell; expiry schedule and dismissible alerts referenced, not specified.                                                   |

SC-008 → T121; SC-009/SC-010 → T120; SC-011 → T120,T130; SC-012 → T122; SC-013 → T123,T129; SC-014 → T124,T129; SC-015 → T126; SC-016 → T127; SC-017 → T125; SC-018 → T124,T125,T129; SC-019 → T121,T128; SC-020 → T131; SC-021 → this analysis and the report's PO-DECISION-NEEDED list (C23 only); SC-022 → T122,T126,T128,T131. SC-001–SC-007 keep their existing T080 mapping.

## Consistency and authority

The S88 Clarifications quote S88-PO-1, S88-PO-2, S88-PO-3 and S88-PO-4 verbatim. C12, C17 and C18 are DECIDED; C23 alone is OPEN. Architect rulings R3/R4/R5 are explicitly labelled as rulings and are not attributed to the PO. The separate recurrence/delay MCQ is recorded as SKIPPED, not as an answer. ADR-0001 keeps its "pending architect review" status line while recording the C12 and C17 PO decisions and the scoped exceptions in D-S88-7/8/9; no "OPEN" or "no dependency authorized" wording remains for C12 or C17. Plan.md and tasks.md no longer describe C12 as OPEN, no longer authorize GSAP, and map every new PO decision to an existing task. D-S88-4/FR-064 retain mandatory Lifter1 tokens including shader colours, with the sole D-S88-7 coin-material allowlist. Backend behaviour (C10, C11, C18, forms sending triggers, check-in events and delays, package terms and payment method, intake timing, notification reconciliation) is referenced as 015/023/009/028 lane work rather than specified here. S88-PO-4 authorises the local Lifter1/lime preview; the constitution VIII amendment is a DRAFT awaiting explicit PO `merge at <sha>` and no deploy/merge gate is relaxed. The S81-PO-4 hold remains superseded by S87-PO-11 §5–6, while final PO acceptance still gates PRs/merges and the performance audit. Phase 12 follows the §5 order and the §6 acceptance sequence. No open ambiguity exists in decided S88 scope.

## Metrics and next actions

Requirements: 60 functional requirements (FR-001–FR-079 with the existing gaps), 22 success criteria. Tasks: 37 (24 original + T120–T132). New-FR coverage: 19/19 (100%). New-SC coverage: 15/15 (100%). Decision-to-task coverage: 11/11 (100%). Ambiguity in decided scope: 0. Duplication: 0. Unmapped new tasks: 0. CRITICAL: 0; HIGH: 0; MEDIUM: 1 carried (U1); LOW: 0. Encoding: no mojibake in changed files; PO verbatim quotes verified byte-exact.

Resolve U1 when Phase 7 generates the implementation task briefs. Escalate only C23 through the report's PO-DECISION-NEEDED list; keep S85 C1–C3 as pre-release gates. C12, C17 and C18 need no further PO decision. This docs amendment is internally consistent and gated only by the one remaining PO decision and verification gates already recorded — no CRITICAL/HIGH finding blocks it.

OPEN CRITICAL: 0 | OPEN HIGH: 0

---

# Feature 032 Re-Analysis r10 — S88-PO-7/8/9 Phase 1

Analyzed: 2026-12-03T19:47:40Z. Re-run after the final tasks.md gate-level additions; completed after changes to spec.md, plan.md, and tasks.md. Required prerequisites command was attempted: `.specify/scripts/powershell/check-prerequisites.ps1 -Json -RequireSpec -RequireTasks -IncludeTasks`; it returned `ERROR: Feature directory not found. Set SPECIFY_FEATURE_DIRECTORY or run the specify command to create .specify/feature.json.` Therefore performed the mandated cross-artifact analysis directly against these explicit paths and the constitution. `.specify/extensions.yml` is absent; no hooks.

Scope: the S88-PO-7/8/9 Phase-1 amendment only; existing r9 conclusions retained as history. S88 verbatim source files and PO7-PLAN §2 were compared with decision record, spec, plan and tasks. No app source was edited; no tests were run.

| ID  | Category | Severity | Location | Summary                                                                                                     | Recommendation                                                                                      |
| --- | -------- | -------- | -------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| —   | —        | —        | —        | No CRITICAL or HIGH inconsistency, conflict, uncovered Phase-1 requirement, or untagged Phase-1 task found. | Phase-1 entry gate can pass once current dated checklist is committed; stop gate remains mandatory. |

Coverage: FR-080..FR-084 → T140..T144; SC-023..SC-027 → corresponding tasks. T145 covers independent QA and approval gate. All tasks are unchecked. T080 is explicitly superseded, not falsely marked satisfied. PO-9 stop gate is explicit in tasks and plan. PO words are stored verbatim in `decisions/s88-po-7-9.md`; FR-level no-backend/no-permission/no-product-behavior boundaries are explicit. Prior IDs that conflict are listed in spec.md supersession section. T140..T145 are non-orphaned and each references an FR; task groups match the requested six lane labels. The separate PO-9 Sonnet/21st.dev component-discovery request is copied verbatim as a later gate, with its explicit wait-for-approval-before-implementation condition.

Later work remains gate-only. No PO answers are inferred for omitted later-scope details. No open CRITICAL/HIGH findings. Analysis metrics for this amendment: 5 new FRs, 5 new SCs, 6 new tasks, 100% FR/SC task coverage, 0 CRITICAL, 0 HIGH, 0 medium/high ambiguity within decided Phase-1 scope. Existing r9 historical U1/C23 are outside this amendment and remain as recorded there; this analysis does not close them.

## PO-DECISION-NEEDED

No PO decision blocks the enumerated Phase-1 requirements. Exact classes not specified in the reference can be extracted during the authorized reference inspection; do not invent class/API names. Later-phase questions remain blocked at the PO visual approval gate, as described in the report.

OPEN CRITICAL: 0 | OPEN HIGH: 0

---

# Feature 032 Re-Analysis r11 — cross-spec supersession check

Analyzed: 2026-12-03T19:56:33Z, after the Phase-1 supersession list was updated. Scope: FR/SC supersession and consistency across 032, 002, 020, and adjacent token/font/background/shell specs. Compared the verbatim S88-PO-7/8/9 decision record, FR-080–FR-084, tasks T140–T145, and updated 002/020 notes. No app code/tests executed.

Superseded earlier 032 requirement portions are explicit: FR-015, FR-016, FR-020, FR-021, FR-023, FR-025, FR-026, FR-031, FR-034, FR-065; SC-004 and SC-007 for Phase 1. Non-conflicting FR-022/FR-030 and SC-003/SC-005/SC-006 remain, including contrast, accessibility/reduced-motion and regression safeguards. Each Phase-1 FR/SC maps to its lane tasks; no task is ticked and T080 is explicitly superseded, not satisfied. The existing S88 r10 findings remain 0 CRITICAL/HIGH. C23 remains outside Phase 1 and PO-open.

Other specs: 002 dated supersession notes cover FR-003/007/012/021; WCAG 2.2 AA unchanged. 020 font-only shared UI note has no behavior/permission/copy changes. 014 Registration Hero retains its distinct explicit Emerald PO requirement; no Phase-1 Registration Hero task or blanket supersession was inferred. 016/017 search found no conflicting touched design requirements. No new product decision or requirement was introduced.

| ID  | Category | Severity | Location | Summary                      | Recommendation                                             |
| --- | -------- | -------- | -------- | ---------------------------- | ---------------------------------------------------------- |
| —   | —        | —        | —        | No CRITICAL or HIGH finding. | Keep C23 escalated in the report; do not infer its answer. |

OPEN CRITICAL: 0 | OPEN HIGH: 0

---

# Feature 032 Re-Analysis (r12 — S88-PO-10 component adoption)

Analyzed: 2026-12-03, after the S88-PO-10 changes to spec.md, plan.md, tasks.md and the new decision records. Method: non-destructive Spec Kit Analyze, using the same direct cross-artifact procedure as r10/r11 because the project prerequisite command could not run in this environment (`.specify/scripts/powershell/check-prerequisites.ps1 -Json -RequireSpec -RequireTasks -IncludeTasks` failed: `/usr/bin/env: 'pwsh': No such file or directory`). `.specify/extensions.yml` is absent; no hooks. Compared the PO-10 verbatim source, architect decision Sections A–D, the 032 spec, plan, tasks and constitution. No application code or tests were run.

| ID  | Category | Severity | Location | Summary                                                                                         | Recommendation                                                            |
| --- | -------- | -------- | -------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| —   | —        | —        | —        | No CRITICAL or HIGH inconsistency, uncovered PO-10 Phase-1 requirement, or untagged task found. | Phase-1 adoption scope is traceable to T146–T148; preserve the stop gate. |

Coverage: FR-085 and SC-028 → T146, T147 and T148. PRIMITIVES covers five adoption details, SHELL covers the not-found/error visual family, HOME covers both existing chart slots; the measurable criterion names eight components. Boundary wording explicitly bars backend, permissions and product-behavior changes and preserves SC-001. The adoption decision records Sections A–D, with Section B expressly reference-only and no tasks. `decisions/s88-po-10.verbatim.txt` is byte-identical to the supplied PO source (SHA-256 `de1527d1705eb64f33f307c2f35887e2ae14a43ec0e65e3fa64dd5a2d00aa350`). Existing task gates and PO visual approval stop remain unchanged. No ambiguity or product question was resolved by inference.

Requirement/task mapping:

| Requirement | Task(s)          | Coverage                                                                                                                 |
| ----------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| FR-085      | T146, T147, T148 | Section A split by lane and placement.                                                                                   |
| SC-028      | T146, T147, T148 | Source/adaptation/evidence plus unchanged behavior, permissions, a11y, RTL, themes, motion, data and empty-route checks. |

Metrics for this amendment: new FRs 1; new SCs 1; new tasks 3; FR/SC task coverage 100%; untagged tasks 0; CRITICAL 0; HIGH 0. The later-lane Section B list creates no task. Section C library-only and Section D rejected rationales are recorded.

OPEN CRITICAL: 0 | OPEN HIGH: 0

## 2026-12-28 Analyze: design system v5 and the Platform Owner redesign

Compared this change with its base commit, line by line, for `spec.md`, `plan.md`, `tasks.md` and the traceability file.

- **Changed:** Only the design note. No FR, SC or task changed.
- **Result:** Its design direction is historical, `docs/lifter-design-v5/` is in force. CRITICAL 0, HIGH 0, MEDIUM 0, LOW 0.
