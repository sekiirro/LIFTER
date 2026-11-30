# Tasks: 032 — P9 DSPEO

Phases 0–1 are fully specified. Phases 2–7 are listed at their gate level. Phases 8–10 are generated in Phase 7 from the approved mockups (no implementation tasks exist before then). `[P]` marks tasks that can run in parallel.

## Phase 0: Governance and environment

- [x] T001 (FR-001) Record S79-PO-11/12 and ruling S78-R121. Evidence: `~/.lifter/runs/s79-po/s79-po-11.verbatim.txt`, `s79-po-12.verbatim.txt`, `~/.lifter/runs/s77-rulings.md` S78-R121 (2026-11-30).
- [ ] T002 [P] (FR-002, FR-003) Skill and tool acquisition into quarantine:
  - list the identity, SHA, license, manifest, scripts, hooks, network calls and env reads of every listed skill, tool and MCP server;
  - locate the source and SHA of the skills already installed;
  - write the results to `research/skill-inventory.md` (Codex).
- [ ] T003 (FR-003, FR-004) Architect reads every SKILL.md and its referenced docs in full and records a review per skill in staging (`~/.lifter/p9/specs/032-design-system-portal-overhaul/research/skill-reviews/<name>.md`; no repository write by the architect). An agent copies them into the repository with T005.
- [ ] T004 (FR-002, FR-004) Architect writes `matrices/skill-responsibility.md` and `matrices/skills.lock.json` in staging; an agent copies them verbatim into the repository with T005.
- [ ] T005 (FR-002) Install the approved skills at their pinned SHAs into `.agents/skills/`, and verify that Codex and Gemini both load them (agent PR).
- [ ] T006 [P] (FR-006) Install and verify Agent Browser (pinned version): desktop 1440×900, tablet 834×1194 and mobile 390×844 captures against a local stack (Codex).
- [ ] T007 [P] (FR-005) Synthetic datasets for every role (Platform Owner, Workspace Owner, Trainer, Sales, Client) in four states (empty, sparse, full, overflow):
  - scripts load each state on a lane's own stack through the safe wrapper;
  - workspace counts per state: empty = 0, sparse = 1, full and overflow = at least 2; the full and overflow states include a staff user who belongs to two workspaces (one role per user is enforced by the schema); overflow adds long Arabic names (Codex, agent PR; architect ruling S78-R137);
  - acceptance (spec US1 scenarios 3–5): a non-local database URL is refused with zero writes; every role's synthetic user signs in; the empty state contains only each role's identity: auth users plus the staff role rows (`staff_profiles`) those users need to act as their role. It has zero workspaces, memberships and business rows, so every role reaches its own empty pages (architect ruling S78-R177, which corrects an earlier wording that left staff users without a role); entity row counts match the per-state counts table in `scripts/p9/README.md` (written by the T007 implementer and verified by the architect); re-running a state is idempotent.
- [ ] T008 [P] (FR-009) Role × route × permission navigation map `matrices/role-nav-permission-map.md`, built from code and verified against `~/.lifter/runs/s79-luna-routeaudit/findings.md` (Gemini).
- [ ] T009 (FR-021, FR-020) Constitution amendment 1.20.0 → 1.21.0 (VIII: Lime scale replaces emerald; DESIGN.md V2 is the reference; Development Workflow: Sol Medium authorized as the P9 portal-epic reviewer per S79-PO-13). Drafted by the architect, PR by an agent, merged before Phase 8 and before any Sol epic review.
- [ ] T010 (FR-001) Commit this Spec Kit to branch `s79-032-dspeo` with a PR (docs only; agent).
- [ ] T011 (FR-006, FR-007) Write `matrices/serving-schedule.md` (port 3000 ownership per lane).

**Gate 0**: every lock entry and matrix row is verified by the architect; datasets load; Agent Browser captures work.

## Phase 1: Portal audits (read-only)

- [ ] T020 [P] (FR-007, FR-008) Audit the Workspace Owner portal → `audits/workspace-owner.md`.
- [ ] T021 [P] (FR-007, FR-008) Audit the Platform Owner portal → `audits/platform-owner.md`.
- [ ] T022 [P] (FR-007, FR-008) Audit the Trainer portal → `audits/trainer.md`.
- [ ] T023 [P] (FR-007, FR-008) Audit the Sales portal → `audits/sales.md`.
- [ ] T024 [P] (FR-007, FR-008) Audit the Client portal → `audits/client.md`.
- [ ] T025 [P] (FR-007, FR-008) Audit the shared and auth surfaces (login, recovery, errors, shell, home, 404) → `audits/shared-auth.md`.
- [ ] T026 (FR-008, FR-051) Architect verification: check every report against the schema (route coverage 100%, all finding fields present), reproduce at least 20% of findings per report and 100% of P0/P1; merge the findings into the roadmap register.

Each audit report uses one schema: a route coverage table, then per finding: ID, severity P0–P3, routes, dataset state, screenshots, recommendation, acceptance criterion, and RD-xx link where applicable. Each audit task covers the full evidence matrix (desktop/tablet/mobile × AR/EN × light/dark × empty/seeded). It uses the audit skills listed in the matrix and serves the app within the serving schedule.

**Gate 1**: all six reports are verified, and the PO is informed.

## Phases 2–7 (gate level)

- [ ] T030 [P] (FR-010..FR-012; parallel with T040 after Gate 1) References, one research task per portal; the architect picks 3 finals per portal.
- [ ] T040 [P] (FR-013, FR-014; parallel with T030 after Gate 1) UI architecture spikes and the ADR; performance baseline and proposed budgets (PO approval).
- [ ] T050 (FR-015, FR-016) Three platform directions on the four anchor screens (**PO pick**).
- [ ] T060 (FR-020..FR-025, FR-042) Design System V2, tokens, contrast matrix, motion guidelines, Glisse usage and asset requests (**PO approval**).
- [ ] T070 (FR-026) Portal mockups with several layout options each (**PO approval per portal**).
- [ ] T080 (FR-030..FR-060) Generate the Phase 8–10 tasks and acceptance matrices (each matrix maps SC-001..SC-007 and FR-050 evidence to a test and an evidence item); Analyze; exactly one Sol Medium critique; resolve all CRITICAL/HIGH findings.
