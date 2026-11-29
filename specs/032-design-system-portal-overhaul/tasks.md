# Tasks: 032 — P9 DSPEO

Phases 0–1 are fully specified. Phases 2–7 are listed at their gate level. Phases 8–10 are generated in Phase 7 from the approved mockups (no implementation tasks exist before then). `[P]` marks tasks that can run in parallel.

## Phase 0: Governance and environment

- [ ] T001 Record S79-PO-11/12 and ruling S78-R121 (done by the architect, 2026-11-30).
- [ ] T002 [P] Skill and tool acquisition into quarantine:
  - list the identity, SHA, license, manifest, scripts, hooks, network calls and env reads of every listed skill, tool and MCP server;
  - locate the source and SHA of the skills already installed;
  - write the results to `research/skill-inventory.md` (Codex).
- [ ] T003 Architect reads every SKILL.md and its referenced docs in full and records a review per skill (`research/skill-reviews/<name>.md`).
- [ ] T004 Architect writes `matrices/skill-responsibility.md` and `matrices/skills.lock.json`.
- [ ] T005 Install the approved skills at their pinned SHAs into `.agents/skills/`, and verify that Codex and Gemini both load them (agent PR).
- [ ] T006 [P] Install and verify Agent Browser (pinned version): desktop 1440×900, tablet 834×1194 and mobile 390×844 captures against a local stack (Codex).
- [ ] T007 [P] Synthetic datasets for every role (Platform Owner, Workspace Owner, Trainer, Sales, Client) in four states (empty, sparse, full, overflow):
  - scripts load each state on a lane's own stack through the safe wrapper;
  - include multi-role users and long Arabic names (Codex, agent PR).
- [ ] T008 [P] Role × route × permission navigation map `matrices/role-nav-permission-map.md`, built from code and verified against `~/.lifter/runs/s79-luna-routeaudit/findings.md` (Gemini).
- [ ] T009 Constitution amendment 1.20.0 → 1.21.0 (VIII: Lime scale replaces emerald; DESIGN.md V2 is the reference). Drafted by the architect, PR by an agent, merged before Phase 8.
- [ ] T010 Commit this Spec Kit to branch `s79-032-dspeo` with a PR (docs only; agent).
- [ ] T011 Write `matrices/serving-schedule.md` (port 3000 ownership per lane).

**Gate 0**: every lock entry and matrix row is verified by the architect; datasets load; Agent Browser captures work.

## Phase 1: Portal audits (read-only)

- [ ] T020 [P] Audit the Workspace Owner portal → `audits/workspace-owner.md`.
- [ ] T021 [P] Audit the Platform Owner portal → `audits/platform-owner.md`.
- [ ] T022 [P] Audit the Trainer portal → `audits/trainer.md`.
- [ ] T023 [P] Audit the Sales portal → `audits/sales.md`.
- [ ] T024 [P] Audit the Client portal → `audits/client.md`.
- [ ] T025 [P] Audit the shared and auth surfaces (login, recovery, errors, shell, home, 404) → `audits/shared-auth.md`.
- [ ] T026 Architect verification: reproduce at least 20% of findings per report and 100% of P0/P1; merge the findings into the roadmap register.

Each audit task covers the full evidence matrix (desktop/tablet/mobile × AR/EN × light/dark × empty/seeded). It uses the audit skills listed in the matrix and serves the app within the serving schedule.

**Gate 1**: all six reports are verified, and the PO is informed.

## Phases 2–7 (gate level)

- [ ] T030 References, one research task per portal; the architect picks 3 finals per portal.
- [ ] T040 UI architecture spikes and the ADR; performance baseline and proposed budgets (PO approval).
- [ ] T050 Three platform directions on the four anchor screens (**PO pick**).
- [ ] T060 Design System V2, tokens, contrast matrix, motion guidelines, Glisse usage and asset requests (**PO approval**).
- [ ] T070 Portal mockups with several layout options each (**PO approval per portal**).
- [ ] T080 Generate the Phase 8–10 tasks and acceptance matrices; Analyze; exactly one Sol Medium critique; resolve all CRITICAL/HIGH findings.
