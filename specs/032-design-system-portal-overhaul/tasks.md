> Lab adoption note (2026-12-22): Design guidance and design workflow in this historical document are superseded by `docs/lifter-design-v5/` for the Lab. Functional, backend, security and business requirements remain in force.

# Tasks: 032 — P9 DSPEO

Phases 0–1 are fully specified. Phases 2–7 are listed at their gate level. Phases 8–10 are generated in Phase 7 from the approved mockups (no implementation tasks exist before then). `[P]` marks tasks that can run in parallel.

**S88 (2026-12-03):** Phases 2–7 are retained as history but SUPERSEDED by S87-PO-10/S87-PO-11 — no further HTML mockup rounds or per-screen approval gates; one discovery audit plus exactly one joint Claude+Sol critique, then real React implementation. Phase 12 at the end governs the WO Portal. Backend behaviour (C10, C11, C18, forms sending triggers/015, check-in events and delays/023, package terms and payment/009, intake timing) is a Luna dependency; see spec 032 §Dependencies on other lanes. C12 is DECIDED by S88-PO-3, C17 by S88-PO-2 and C18 by S88-PO-1; C23 alone remains OPEN. S88-PO-4 authorises the local Lifter1 preview; the constitution amendment is DRAFT pending explicit PO merge-at-SHA.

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
- [ ] T080 (FR-030..FR-060) **Superseded for Phase 1** by T140–T145 below. T080 remains historical and is not marked satisfied: its former scope was Phases 8–10 generation/critique, while this lane authorizes only Foundation, Shell and Home before a PO stop gate. Do not launch other UI lanes before PO visual approval.

## Phase 12: S88 WO Portal implementation (FR-061–FR-079, FR-014, FR-030)

Task IDs are tagged with the FRs they satisfy. Entry gate: this Spec Kit amendment is complete; the single discovery audit and joint critique are done; the only OPEN item C23 is escalated where it blocks work (C12 DECIDED by S88-PO-3, C17 by S88-PO-2, C18 by S88-PO-1); backend lanes are assigned for the §Dependencies on other lanes items (015, 023, 009). No PR or merge before final PO acceptance.

- [ ] T120 (FR-030, FR-063, FR-064, FR-065; SC-009, SC-010, SC-011) Shared UI foundation: Tailwind v4 themed with approved Lifter1 tokens including shader colours, theme/locale plumbing, shadcn-style product-owned `components/ui`, one `motion` runtime (no GSAP; R3), self-hosted OFL Inter Tight with version/checksum recorded, and the mandatory-component registry scaffolding. Verify no independent palette, hardcoded colour, unapproved font, unauthorized glass or unnecessary external requests; the only token-check exception is the D-S88-7 coin material at T126; Supabase/approved services allowed.
- [ ] T121 (FR-061, FR-062, FR-071, FR-078; SC-008, SC-019) Shell and navigation: 78px icon rail with the ten S87-PO-8 items in four groups, Reports as a Revenue tab, Food Library between Exercise Library and Packages and mobile More = 7 (architect ruling R5 implementing finding 6, not a PO quote), mobile bottom nav, actual Liquid Glass Navbar in the S87-PO-5 scope, StaffNotifications bell + glass notification panel (Sales excluded; C18), Client Search now (no Command Palette), owner identity Ahmed Kamal / "Ahmed".
- [ ] T122 (FR-066, FR-079; SC-012, SC-022) Forms group: Form Builder question types (short answer, long answer, MCQ and other supported types) with configuration controls; Sending Rules UI exposes the six S88-PO-3 properties (Name, Questions, Trigger, Delay, Recurrence once/every N days, Enabled/Disabled) and check-ins use the same surface, with no separate hardcoded weekly schedule (C12 DECIDED). Record 015/023 dependency for trigger semantics, delay, recurrence and follow-up/penalty rules; no cosmetic scheduling controls and no backend behaviour asserted.
- [ ] T123 (FR-067; SC-013) Exercise Library group: polished browsable library, exercise details and workspace overrides in a desktop dialog and a full-screen mobile editor; no `/catalog-variations` behaviour decided (C23 OPEN).
- [ ] T124 (FR-068, FR-073; SC-014, SC-018) Workout Templates group: template library and New Template opening the reusable Workout Lab in template-creation mode with save/versioning controls; Luna verifies backend version semantics. Fit Force images are functional references only — no visual design, colour, density or styling is copied.
- [ ] T125 (FR-062, FR-072, FR-073; SC-017, SC-018) Food Library and Nutrition group: Food Database and Nutrition Templates tabs plus the complete branded Nutrition PDF using browser Print / Save as PDF (C15); Luna verifies nutrition backend/spec needs. Fit Force images are functional references only — no visual copying.
- [ ] T126 (FR-069, FR-065, FR-079; SC-015, SC-011, SC-022) Packages group: premium read-only pricing using the actual Coin Plan Picker, PO-authored versioned terms shown to WO (S88-PO-4), date/package-only payment surface, WO permissions, commission rate shown (C13), no WO commission-by-staff report (C9). Terms authoring/versioning and payment rules are spec 009 backend work, not specified here. Bronze/silver/gold metallic colours only on the coin material, with the token-check allowlist scoped to that shader/material file (D-S88-7, S88-PO-2).
- [ ] T127 (FR-070, FR-071; SC-016, SC-011) Authentication group: actual Smoke Login, Forgot Password visible (C14), no unauthorized auth flow; adapt the selected navigation component per T121.
- [ ] T128 (FR-075, FR-078, FR-079; SC-019, SC-022) Home / Priority / Team / Revenue / Leaderboard group: This Month alongside 7D/30D/90D, calendar-month accounting reports, package-only commissions, spec-backed Priority events only including overdue check-ins and overdue trainer follow-ups, client delays distinguished from trainer delays without a scoring claim (S88-PO-3; event/scoring backend is spec 023), Team Workload instead of sessions/shifts (C8/C25), empty production leaderboard (C22), payments/approvals reachable without new nav items (C3).
- [ ] T129 (FR-067, FR-068; SC-013, SC-014) Client details and remaining dialogs: full-screen mobile entity details, dialogs and editors, keeping existing permissions, business rules and mockups as inspiration rather than pixel-perfect limits (FR-074).
- [ ] T130 (FR-065, FR-076; SC-011) Integration report: every mandatory PO-selected component with original source, implementation path, integration status, adaptation details and visual evidence; registry-only or simplified substitutes fail. Settings = Settings Sidebar Accordion ported from Base UI to Radix Accordion with identical appearance and animation (architect ruling R4, implementation detail of the PO-mandated component). Pending Approval uses the original GIF stored locally (no runtime CDN), regraded to Lifter1 colours with a static reduced-motion frame; PO accepts the rights question (D-S88-8).
- [ ] T131 (FR-076, FR-079; SC-020, SC-022) PO localhost acceptance: local Lifter1/lime preview authorised by S88-PO-4, connected portal with isolated local data; navigate every screen, open dialogs, create/edit supported objects, inspect both themes and languages; record missing backend honestly, never simulated; collect direct copy feedback (C20). No PR or merge before final visual and functional approval; the constitution VIII amendment remains DRAFT pending explicit PO `merge at <sha>`.
- [ ] T132 (FR-014, FR-060; SC-005) Post-acceptance performance audit: Google Core Web Vitals and ADR-0002 route/delivery budgets, optimize without degrading the accepted design; PO re-approves any substantial visual change.

**Gate 12**: FR-061–FR-079 evidenced by SC-008–SC-022; no open CRITICAL/HIGH; PO localhost acceptance recorded; post-acceptance performance audit passed before any PR or merge (S87-PO-11 §6).

## S88 Phase 1 tasks — Base44 direction (S88-PO-7/8/9)

These replace T080 as the task source for the approved Phase-1 lanes only; T080 is superseded, not satisfied. Tasks remain unchecked until execution and evidence. Every task must use the task template, name skills actually applied, retain existing LIFTER behavior/permissions, and attach side-by-side evidence against the Base44 reference. **PO-9 stop gate: "STOP for PO visual approval before any other UI lane"**. Foundation, Shell and Home first; no Login/Labs/Clients/remaining UI lane launch before approval.

### P1-TOKENS

- [x] T140 (FR-080; SC-023) Define Base44 token/font/background/class contract from the approved reference; EN Inter Tight headings + Inter body, AR Thmanyah Sans; Shader Art app background and reduced-motion static state. Capture side-by-side evidence. No app-code work in this docs lane.

### P1-SHELL

- [x] T141 (FR-081; SC-024) Specify Base44 sidebar with collapse, glass top bar, Expanding Search Dock, Avatar Notifications and Notification Panel, retaining existing LIFTER destinations, actions and permission checks. Attach side-by-side evidence.

### P1-PRIMITIVES

- [x] T142 (FR-082; SC-025) Specify reusable Dark/Light-only and EN/AR switchers; Alert Notification, Alert Dialog, Publish Button, Animated Nav Tabs, Expiring Badge, Glass Date Picker, Day Picker and Password Strength Input. Record each selected source and side-by-side/source evidence. Do not add Product Tour, Reward Card, Number Ticker 08 or Spider ASCII art. Implementation and evidence: `components/ui/README.md`; `C:/Users/NEW LAP/.lifter/runs/s88-p1-primitives/report.md`; `C:/Users/NEW LAP/.lifter/p9/s88/po7/evidence/s88-p1-primitives/`.

### P1-MOBILENAV

- [ ] T143 (FR-083; SC-026) Faithfully port the selected 21st.dev Liquid Glass Navbar for the existing LIFTER mobile navigation; compare direct source and Base44 shell, with no new destinations.

### P1-HOME

- [ ] T144 (FR-084; SC-027) Specify Base44 Overview composition using LIFTER data only; map every rendered metric/visualization to an existing LIFTER source and provide side-by-side evidence. No invented data/actions.

### QA

- [ ] T145 (FR-080..FR-084; SC-023..SC-027) Independent QA lane, separate from implementation: validate every scoped criterion, reference comparison, EN/AR, Dark/Light, mobile/desktop, reduced-motion, existing behavior and permissions; report skills actually applied. Obtain PO visual approval. **STOP for PO visual approval before any other UI lane.**

### S88-PO-10 Phase-1 component adoption

These tasks implement only Section A of [`decisions/s88-po-10-component-adoption.md`](decisions/s88-po-10-component-adoption.md). Section B is a reference list only and must not generate tasks. Sections C/D are library-only/rejected. All tasks retain this boundary: **no new backend, permissions or product behaviour; valid empty pages never 404 (SC-001)**.

- [ ] T146 (FR-085; SC-028) **PRIMITIVES**: adopt Loading Button, Motion Copy Button, Inline Edit, add the Sheet gesture layer to existing ResponsiveDialog bottom variant, and port Empty State Kit details into existing `States.tsx`. Retain existing submit/copy/edit behavior, Radix Dialog focus/aria/safe-area behavior, and existing form validation; support RTL, light/dark and reduced motion. Record sources, adaptations and rendered evidence.
- [ ] T147 (FR-085; SC-028) **SHELL**: integrate Ghost 404 at `app/not-found.tsx` and give `error.tsx` the same visual family and retry state. Use only for genuine not-found and error conditions; valid empty pages render their existing empty state and never 404. Preserve existing navigation and recovery behavior. Record source, adaptation and rendered evidence.
- [x] T148 (FR-085; SC-028) **HOME**: integrate Stats Chart Tabs in the existing RevenueChart slot and Donut in PlanMix. Use only existing LIFTER collection/package data, preserve approved time-axis/package bidi rules, and use custom SVG/visx or hand-rolled SVG (no recharts). Record source, adaptation and rendered evidence.

### Later phases — gate-level only; not Phase-1 tasks

- **Login Task 01 (PO-7 verbatim):**
  > Login Audit — Task 01:
  >
  > - Replace the branding copy with:
  >   - EN: "Where Champions Are Built." / "A space for those who refuse to settle."
  >   - AR: "هنا يُصنع الأبطال." / "لمن لا يرضون بأقل من الأفضل."
  > - Replace the theme control with this icon-only animated switcher: https://21st.dev/@rhllom/components/cinematic-theme-switcher
  > - Keep Dark and Light only. Remove System mode.
  > - Replace the language dropdown with an animated EN / AR segmented switcher.
  > - Match both switchers in height, radius, style, and animated active indicator.
  > - Make both switchers reusable across all portals.
  > - Replace the existing error alert with: https://21st.dev/@serafimcloud/components/alert/alert-notification
  > - Change the invalid credentials message to:
  >   - EN: "Some information is wrong!"
  >   - AR: "بعض البيانات غير صحيحة!"
  > - Preserve the existing authentication and validation logic.
- **Labs (PO-7 verbatim):** "Nutrition - workout lab - should match fitforce refrence with base44 taste"
  - PO7-PLAN §1 gate-level detail: "three independently resizable panes (Plans | Plan structure: days/meals with totals | Selected item detail: foods/exercises with macros, Add), collapsible sections and a macro ring."
- **Clients (PO-7 selected component usage, gate-level):** "Expiring Badge" in Clients list and Client header; "Animated Nav Tabs" for Client details tabs; "Activity Feed" for Client details activity timeline; "Fitness Bento Grid" for Client Progress tab; "Morphing Popover – with textarea" for Client Notes; "Multistep Form" for Add Client (manual). Source: PO7-PLAN §2; detail after gate.
- **Overview/finance (PO-7 selected component usage, gate-level):** "Stats Card" for Home KPIs and Revenue overview; "Fitness Bento Grid" for Home overview bento; "Mini Chart" for sparklines in stat cards; "Activity Feed" for Home recent activity; "Dashboard 1" for Team page / Home Team workload card. Source: PO7-PLAN §2; detail after gate.
- **Remaining screens (PO-7 selected component usage, gate-level):** "Glass Date Picker" for payment dates, report ranges and check-in dates; "Day Picker" for Forms Sending Rules recurrence/frequency; "Publish Button" for Lab Ready & Publish and Settings branding publish; "Alert Dialog" for destructive confirmations. Source: PO7-PLAN §2; detail after gate.
- **Remaining screens (PO-7 verbatim):** "Preserve its visual appearance, layouts, components, typography, animations, and interactions as closely as possible. Ignore Base44's business logic, backend, and invented functionality. Adapt its design to LIFTER's existing functionality, approved specs, permissions, and architecture. The objective is Base44's visual quality with LIFTER's actual functionality."

- **Component-discovery research gate (PO-9 verbatim):**
  > "Launch a Sonnet research lane to audit all LIFTER screens and identify every missing or improvable UI component.
  > Use the 21st.dev MCP to find the most premium components, prioritizing visual quality, bookmarks, downloads, and recommended listings.
  > Avoid duplicating already selected components. Ensure compatibility with Base44's design direction, RTL, dark mode, and our stack.
  > Present a categorized shortlist with component links, intended usage, available popularity metrics, and reasons for selection. Wait for my approval before implementation."

Later-phase gates do not grant permission to implement; detail after PO visual approval. Component use is scoped to PO7-plan §2 and the PO-8 exclusions recorded above; components not selected remain excluded.
