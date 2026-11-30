# Implementation Plan: 032 — P9 DSPEO

**Spec**: `spec.md` | **Authority**: S79-PO-12, S78-R121 | **Date**: 2026-11-30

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
  - There is no styling or component library today: no Tailwind and no Radix. This is the main cause of RD-10.
- **Platform limit**: the Worker size limit is 64 MiB uncompressed on Free and Paid (Cloudflare changelog 2026-09-04). The old 3 MB compressed limit no longer applies.
- **Playwright and Agent Browser constraint**: e2e on every stack binds port 3000, so only one lane at a time may serve the app for browser capture. A serving schedule is kept in `matrices/serving-schedule.md`.
- **Constitution impact**: amendment 1.21.0 (VIII: emerald → Lime scale; DESIGN.md V2 becomes the referenced source) must merge before Phase 8.

## Phases and gates

| #       | Phase                         | Main outputs                                                                                                                                                                                                                                    | Owner(s)                                                                                                               | Exit gate                                                                            |
| ------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 0       | Governance and environment    | `research/skill-inventory.md`, `matrices/skills.lock.json`, `matrices/skill-responsibility.md`, shared `.agents/skills/`, Agent Browser verified, synthetic datasets (role × empty/sparse/full/overflow), `matrices/role-nav-permission-map.md` | Codex (acquisition, datasets), Gemini (nav map), Claude (docs reading, matrix, verification)                           | Architect verification of every lock entry and matrix row; datasets load on a stack  |
| 1       | Portal audits                 | `audits/{platform-owner,workspace-owner,trainer,sales,client,shared-auth}.md` with screenshots                                                                                                                                                  | Codex and Gemini, one portal each, read-only                                                                           | Architect reproduces a sample of at least 20% of findings per report (100% of P0/P1) |
| 2 (∥ 3) | References                    | `references/<portal>.md` (candidate logs and 3 finals)                                                                                                                                                                                          | Gemini and Codex research; Claude selects                                                                              | PO informed of the finals (selection is not approval)                                |
| 3 (∥ 2) | UI architecture and budgets   | `adr/0001-ui-architecture.md`, `research/perf-baseline.md` with proposed budgets                                                                                                                                                                | Codex (spikes, measurements), Claude (decision)                                                                        | ADR accepted by the architect; PO approves the budgets                               |
| 4       | Platform directions           | 3 interactive directions × 4 anchor screens (desktop/mobile, AR/EN, light/dark, motion)                                                                                                                                                         | Gemini and Codex build the prototypes; Claude art-directs                                                              | **PO picks one** (`approvals/direction.md`)                                          |
| 5       | Design System V2              | DESIGN.md V2, token source, contrast matrix, `design/motion-guidelines.md`, `design/glisse-usage.md`, `design/asset-requests.md`                                                                                                                | Claude authors; Codex validates contrast and tokens                                                                    | **PO approves**; constitution 1.21.0 PR merged                                       |
| 6       | Portal mockups                | `mockups/<portal>/` with at least 2 layout options each                                                                                                                                                                                         | Gemini and Codex; Claude reviews                                                                                       | **PO approves one per portal**                                                       |
| 7       | Implementation modules        | tasks.md Phase 8–10 sections, `matrices/acceptance-<portal>.md`, Analyze report                                                                                                                                                                 | Claude authors; Codex Sol Medium critique (exactly 1 round; per-invocation PO approval under the current constitution) | 0 open CRITICAL/HIGH findings                                                        |
| 8       | Foundation and shell          | tokens, theme switcher, primitives, shell (rail, tablet, bottom nav + More), login/auth, state patterns, CI screenshot baselines and axe checks                                                                                                 | Codex and Gemini                                                                                                       | **Checkpoint 1**: PO walkthrough and full evidence matrix                            |
| 9       | Pilot: Workspace Owner        | portal redesign to its approved mockup                                                                                                                                                                                                          | Codex and Gemini; Sol reviews                                                                                          | **Checkpoint 2**, then templates updated with lessons                                |
| 10      | Remaining portals             | Platform Owner, Trainer, Sales, Client                                                                                                                                                                                                          | Codex and Gemini in parallel, within the serving schedule                                                              | Per-portal integrated walkthrough and independent review                             |
| 11      | Final audit and PO acceptance | `audits/final.md`; full platform running locally                                                                                                                                                                                                | Codex and Gemini audit; Claude verifies; PO explores                                                                   | **PO final approval**, the last step before any deploy request                       |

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

- Combining tools is allowed when each one has a distinct, justified role:
  - UI transitions: Motion and/or CSS/WAAPI.
  - Complex timelines and scroll: GSAP.
  - Animated assets: Lottie.
  - 3D: Three.js.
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
