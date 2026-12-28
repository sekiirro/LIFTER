> Lab adoption note (2026-12-22): Design guidance and design workflow in this historical document are superseded by `docs/lifter-design-v5/` for the Lab. Functional, backend, security and business requirements remain in force.

# Implementation Plan: 032 — P9 DSPEO

**Spec**: `spec.md` | **Authority**: S79-PO-12, S78-R121 | **Date**: 2026-11-30
**S88 amendment (2026-12-03)**: S87-PO-3/4/5/8/10/11 and the startup prompt §1/§4/§6, plus S88-PO-1 and S88-PO-2, govern the WO Portal implementation in Phase 12. The ADRs added under `adr/` are accepted with conditions (S85-PO-1) and amended per S87-PO-3/4/5/11; ADR-0001 records C17 as DECIDED by S88-PO-2 (Tailwind v4 + Radix + shadcn-style `components/ui` + one `motion` runtime + selective three.js, heavy libs route-scoped) and D-S88-7/8/9. Architect rulings R3/R4/R5 are implementation details. Backend behaviour is a Luna dependency (spec 032 §Dependencies on other lanes).

## S88 Phase 1 amendment (P1 only)

Authority: S88-PO-7/8/9 and verbatim record `decisions/s88-po-7-9.md`. Base44 project `D:/neck vid/6b11b7378abdff445ab7e0a3` is the controlling visual reference and supersedes the previous Lifter1 mockup direction; FitForce is the Labs layout reference with Base44 taste. EN fonts are Inter Tight headings/display + Inter body; AR is Thmanyah Sans. Shader Art is the app-wide background. Restore `frontend-design`, `emil-design-eng`, `apple-design`, `motion-design`, and `genjutsu`; agents report actual usage. Exclude Product Tour, Reward Card, Number Ticker 08 and Spider ASCII art. Selected component list and intended uses follow PO7-PLAN.md §2.

Execution is split into P1-TOKENS (T140), P1-SHELL (T141), P1-PRIMITIVES (T142), P1-MOBILENAV (T143), P1-HOME (T144), independent QA (T145), and the S88-PO-10 adoption lanes: PRIMITIVES (T146), SHELL (T147), HOME (T148). Every task compares its rendered result side-by-side with Base44. Requirements FR-080–FR-085 have no new backend, permissions or product behaviour. Phase 1 order is Foundation, Shell and Home; then the mandatory gate: **STOP for PO visual approval before any other UI lane**. T080 is superseded for this bounded Phase-1 task set, not marked satisfied. Later Login Task 01, Labs, Clients, Overview/finance and remaining screens are gate-only until PO approval; source wording is in tasks.md.

S88-PO-10 amendment: Section A components are assigned to T146–T148, with measurable acceptance SC-028. Decision source and binding placement are in `decisions/s88-po-10-component-adoption.md`; the verbatim PO source is `decisions/s88-po-10.verbatim.txt`. Section B is reference-only with no tasks; Sections C/D record library-only and rejected items. Keep charts on the existing RevenueChart/PlanMix slots and preserve SC-001.

## Summary

P9 runs as an approval-gated program. The phase order is fixed, except that Phases 2 and 3 run in parallel after Gate 1 (S78-R121):

1. Evidence: environment, audits, references, architecture.
2. Identity: direction, Design System V2, mockups.
3. Build: foundation, then the pilot portal, then the remaining portals.
4. Acceptance: final audit, then PO local exploration.

No phase starts before its entry gate is met. The architect owns quality at every gate, personally reviewing the rendered screenshots, not only diffs.

## Technical context

- **Stack**:
  - Next.js 16.4.3 and React 19.3.1 on Cloudflare Workers via OpenNext.
  - Supabase locally on stacks A–D through `supabase-safe.mjs`.
  - Gates run via `run-gates.mjs`.
  - At the 2026-11-30 main baseline there was no styling or component library: no Tailwind and no Radix. This was the main cause of RD-10. S88-PO-2 now decides C17 and authorizes Tailwind v4 + Radix + shadcn-style `components/ui` for Phase 12; see ADR-0001 D-S88-1.
- **Platform limit**: the Worker size limit is 64 MiB uncompressed on Free and Paid (Cloudflare changelog 2026-09-04). The old 3 MB compressed limit no longer applies.
- **Playwright and Agent Browser constraint**: e2e on every stack binds port 3000, so only one lane at a time may serve the app for browser capture. A serving schedule is kept in `matrices/serving-schedule.md`.
- **Constitution impact**: amendment 1.21.0 (VIII: emerald → Lime scale; DESIGN.md V2 becomes the referenced source) must merge before Phase 8.

## Phases and gates

| #       | Phase                                                           | Main outputs                                                                                                                                                                                                                                    | Owner(s)                                                                                                               | Exit gate                                                                            |
| ------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 0       | Governance and environment                                      | `research/skill-inventory.md`, `matrices/skills.lock.json`, `matrices/skill-responsibility.md`, shared `.agents/skills/`, Agent Browser verified, synthetic datasets (role × empty/sparse/full/overflow), `matrices/role-nav-permission-map.md` | Codex (acquisition, datasets), Gemini (nav map), Claude (docs reading, matrix, verification)                           | Architect verification of every lock entry and matrix row; datasets load on a stack  |
| 1       | Portal audits                                                   | `audits/{platform-owner,workspace-owner,trainer,sales,client,shared-auth}.md` with screenshots                                                                                                                                                  | Codex and Gemini, one portal each, read-only                                                                           | Architect reproduces a sample of at least 20% of findings per report (100% of P0/P1) |
| 2 (∥ 3) | References (SUPERSEDED)                                         | `references/<portal>.md` (candidate logs and 3 finals)                                                                                                                                                                                          | Gemini and Codex research; Claude selects                                                                              | PO informed of the finals (selection is not approval)                                |
| 3 (∥ 2) | UI architecture/budgets (ADRs retained; gate superseded)        | `adr/0001-ui-architecture.md`, `research/perf-baseline.md` with proposed budgets                                                                                                                                                                | Codex (spikes, measurements), Claude (decision)                                                                        | ADR accepted by the architect; PO approves the budgets                               |
| 4       | Platform directions (SUPERSEDED)                                | 3 interactive directions × 4 anchor screens (desktop/mobile, AR/EN, light/dark, motion)                                                                                                                                                         | Gemini and Codex build the prototypes; Claude art-directs                                                              | **PO picks one** (`approvals/direction.md`)                                          |
| 5       | Design System V2 (SUPERSEDED as approval gate; tokens retained) | DESIGN.md V2, token source, contrast matrix, `design/motion-guidelines.md`, `design/glisse-usage.md`, `design/asset-requests.md`                                                                                                                | Claude authors; Codex validates contrast and tokens                                                                    | **PO approves**; constitution 1.21.0 PR merged                                       |
| 6       | Portal mockups (SUPERSEDED)                                     | `mockups/<portal>/` with at least 2 layout options each                                                                                                                                                                                         | Gemini and Codex; Claude reviews                                                                                       | **PO approves one per portal**                                                       |
| 7       | Implementation modules (SUPERSEDED by Phase 12)                 | tasks.md Phase 8–10 sections, `matrices/acceptance-<portal>.md`, Analyze report                                                                                                                                                                 | Claude authors; Codex Sol Medium critique (exactly 1 round; per-invocation PO approval under the current constitution) | 0 open CRITICAL/HIGH findings                                                        |
| 8       | Foundation and shell                                            | tokens, theme switcher, primitives, shell (rail, tablet, bottom nav + More), login/auth, state patterns, CI screenshot baselines and axe checks                                                                                                 | Codex and Gemini                                                                                                       | **Checkpoint 1**: PO walkthrough and full evidence matrix                            |
| 9       | Pilot: Workspace Owner                                          | portal redesign to its approved mockup                                                                                                                                                                                                          | Codex and Gemini; Sol reviews                                                                                          | **Checkpoint 2**, then templates updated with lessons                                |
| 10      | Remaining portals                                               | Platform Owner, Trainer, Sales, Client                                                                                                                                                                                                          | Codex and Gemini in parallel, within the serving schedule                                                              | Per-portal integrated walkthrough and independent review                             |
| 11      | Final audit and PO acceptance                                   | `audits/final.md`; full platform running locally                                                                                                                                                                                                | Codex and Gemini audit; Claude verifies; PO explores                                                                   | **PO final approval**, the last step before any deploy request                       |

**S87-PO-10 / S87-PO-11 supersession (recorded, not deleted):** Phase 2 (References), Phase 4 (Platform directions), Phase 5 (Design System V2 as an approval gate), Phase 6 (Portal mockups) and Phase 7 (Implementation modules) are SUPERSEDED. S87-PO-10 stopped further HTML mockup rounds and per-screen gates; S87-PO-11 §5 replaces them with one component-discovery/UX architecture audit and exactly one joint Claude+Sol critique, followed by real React implementation in the existing application. Phase 3's ADR outputs are retained (accepted with conditions, S85-PO-1; amended per S87-PO-3/4/5/11); its process gate is superseded. Phases 0–1 and 8–11 are retained, with Phase 12 now governing WO implementation and acceptance. No product decision is inferred from superseded material.

## Phase 12: S88 WO Portal implementation (S87-PO-11)

Authority: S87-PO-11 §§1–6 and the startup prompt §1/§4/§6, plus S88-PO-1/2/3/4. Entry gate: this Clarify → Plan → Tasks → Analyze amendment is complete, the single discovery audit and joint critique are done, and the only OPEN item C23 is escalated where it blocks work; C12 is DECIDED by S88-PO-3, C17 by S88-PO-2 and C18 by S88-PO-1. Backend behaviour (C10, C11, C18, forms sending triggers/015, check-in events and delays/023, package terms and payment method/009, intake timing) is a Luna dependency; spec 032 references it without specifying it. S88-PO-4 authorises the local Lifter1/lime preview now; the constitution VIII amendment is DRAFT pending explicit PO `merge at <sha>` and changes no deploy/merge gate.

Execution order (S87-PO-11 §5): shared UI foundation → shell/navigation → screen groups → integration report → PO localhost acceptance → post-acceptance performance audit. No implementation PR or merge before final PO visual and functional acceptance (§6); any substantial visual change caused by optimization requires PO approval.

| Step | Deliverable                                                                                                                                                                                                                                                                        | FR / SC                                                | Exit gate                                                                                                                           |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Shared UI foundation: Tailwind v4 theme wired to Lifter1 tokens incl. shader colours, theme/locale, product-owned shadcn-style `components/ui`, one `motion` runtime, mandatory-component registry scaffolding; self-hosted OFL Inter Tight with recorded version/checksum         | FR-030, FR-063, FR-064, FR-065; SC-009, SC-010, SC-011 | Token/shader and network scans pass (coin-material allowlist only at the Coin Plan Picker material); all mandatory sources recorded |
| 2    | Shell and navigation: 78px rail, ten grouped S87-PO-8 items, Reports as Revenue tab, Food Library between Exercise Library and Packages, mobile More = 7 (architect ruling R5), Liquid Glass Navbar, bell + glass notification panel (Sales excluded), Client Search               | FR-061, FR-062, FR-071, FR-078; SC-008, SC-019         | Desktop/mobile, EN/AR, light/dark walkthrough passes                                                                                |
| 3    | Forms group: editable question types and sending-rules UI exposing the six S88-PO-3 properties; check-ins use the same surface, with no separate hardcoded weekly schedule (semantics remain a 015/023 dependency)                                                                 | FR-066, FR-079; SC-012, SC-022                         | All supported question types and six properties configurable; no scheduling behaviour asserted                                      |
| 4    | Exercise Library group: browsable library, dialog details, workspace overrides                                                                                                                                                                                                     | FR-067; SC-013                                         | Desktop dialog and mobile full-screen editor pass                                                                                   |
| 5    | Workout Templates group: template library and Workout Lab template-creation mode                                                                                                                                                                                                   | FR-068; SC-014                                         | Create/save/version controls present and evidenced                                                                                  |
| 6    | Food Library and Nutrition Library group: Food Database, Nutrition Templates, Nutrition PDF                                                                                                                                                                                        | FR-062, FR-072; SC-017                                 | Two tabs and branded PDF evidenced                                                                                                  |
| 7    | Packages and Authentication group: read-only Coin Plan Picker pricing with commission rate and PO-authored versioned terms, date/package-only payment surface, Smoke Login, Forgot Password (terms/payment backend is spec 009)                                                    | FR-069, FR-070, FR-079; SC-015, SC-016, SC-022         | Read-only authored terms, date/package-only surface, permissions and no unauthorized flow                                           |
| 8    | Home / Priority / Team / Revenue / Leaderboard group: This Month, calendar-month reports, package-only commissions, owner identity, empty production leaderboard, Priority/Team all actionable events with client-vs-trainer delay distinction (event/scoring backend is spec 023) | FR-075, FR-078, FR-079; SC-019, SC-022                 | Real supported events only; delay distinction shown without scoring claim; no sessions/shifts; data gaps reported honestly          |
| 9    | Client details and remaining dialogs/mobile editors                                                                                                                                                                                                                                | FR-067, FR-068; SC-013, SC-014                         | Dialogs and full-screen mobile editors evidenced                                                                                    |
| 10   | Component integration report: source, path, status, adaptation and visual evidence for every mandatory component                                                                                                                                                                   | FR-065, FR-076; SC-011                                 | Zero registry-only or simplified substitutes                                                                                        |
| 11   | PO localhost acceptance: local Lifter1/lime preview authorised by S88-PO-4; every screen, dialog, create/edit flow, both themes and languages; missing backend recorded, not simulated                                                                                             | FR-076, FR-079; SC-020, SC-022                         | PO visual and functional approval recorded; no deploy/merge before it                                                               |
| 12   | Post-acceptance performance audit: Core Web Vitals and ADR-0002 budgets, optimize without degrading accepted design                                                                                                                                                                | FR-014, FR-060; SC-005                                 | Budgets pass; any visual change re-approved by PO                                                                                   |

## Review protocol for every UI PR (FR-050..FR-056)

1. The implementer attaches the evidence matrix: Agent Browser screenshots of role × locale × theme × viewport × state, each before and after, each beside the approved mockup frame.
2. The architect opens and inspects every screenshot. Any mismatch with the mockup or Design System V2 is a blocking finding.
3. Automated checks run: axe, screenshot baseline diff, performance budget, unit/integration/e2e, and the existing CI gates.
4. For each portal epic, Sol Medium (never the implementer) reviews with the review skills listed in the matrix. Authority: S79-PO-13, effective once constitution 1.21.0 (T009) merges.
5. An integrated walkthrough per role runs on the empty and seeded datasets before the portal is accepted.

## Skill governance (Phase 0 detail)

- **Acquisition**: each repo is cloned to `~/.lifter/p9/quarantine/<name>@<sha>/`, never executed there. The lane records the manifest, license, scripts, install hooks, network endpoints and secret/env reads.
- **Architect review**: I read every SKILL.md and its referenced docs in full and record the date, SHA, purpose, triggers, limits and conflicts. Only then is a skill assigned a role.
- **Write boundary (Constitution)**: the architect makes no repository writes. Architect-authored artifacts (skill reviews, responsibility matrix, lock file, Spec Kit files, Design System V2 drafts) are written in the non-repository staging folder `~/.lifter/p9/specs/032-design-system-portal-overhaul/`. A delegated agent copies them verbatim into the repository through a PR.
- **Installation**: approved skills are copied, at the pinned SHA, to the repository's `.agents/skills/<name>/` by a delegated agent PR. Tools such as Agent Browser are pinned by exact version in `matrices/skills.lock.json`. MCP servers run with least privilege and no secrets.
- **Per-task loading**: each task loads 3–4 skills, as listed in its brief and drawn from the matrix. DESIGN.md V2 overrides skill aesthetics.

## Motion policy (S79-PO-12)

- Combining tools is allowed when each one has a distinct, justified role, subject to S88-PO-2 and architect ruling R3:
  - UI transitions: `motion` (`motion/react`) and/or CSS/WAAPI; this is the one motion runtime, with `framer-motion` imports aliased/ported. No GSAP.
  - Animated assets: Lottie.
  - 3D: selective Three.js, route-scoped to login smoke, packages coin and nav glass.
  - Rendered media: Remotion or HyperFrames.
- The ADR and the motion guidelines record each tool's scope.
- Every motion must respect reduced-motion and the route's performance budget, and must have a usability reason.

## Risk register

| Risk                                        | Mitigation                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------- |
| Skills average into a generic look          | One aesthetic authority; single-role matrix; 3–4 skills per task                      |
| Directions diverge across portals           | One platform direction before any per-portal mockups                                  |
| Lime fails contrast                         | Tokenized scale; contrast matrix gate; pairing rule for workspace brands              |
| Port 3000 contention                        | Serving schedule; one serving lane at a time                                          |
| Agent overclaims "done"                     | Evidence matrix; architect screenshot review; 100% criteria rule                      |
| Supply-chain risk from skills/MCP           | Quarantine, pinned SHAs, security review, no install hooks                            |
| Missing PO assets                           | `design/asset-requests.md` with exact specs; placeholders tracked                     |
| Regression of business logic or permissions | No logic changes; full unit, integration and e2e plus authorization tests on every PR |

## Project structure

```
specs/032-design-system-portal-overhaul/
  spec.md plan.md tasks.md traceability.md
  research/ adr/ audits/ references/ design/ mockups/ approvals/ matrices/ templates/
.agents/skills/            # shared, pinned skills (Phase 0)
DESIGN.md                  # rewritten as V2 in Phase 5
```
