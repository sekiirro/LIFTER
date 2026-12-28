> Lab adoption note (2026-12-22): Design guidance and design workflow in this historical document are superseded by `docs/lifter-design-v5/` for the Lab. Functional, backend, security and business requirements remain in force.

# Feature Specification: P9 — Design System & Portal Experience Overhaul (DSPEO)

**Feature Branch**: `s79-032-dspeo`
**Created**: 2026-11-30
**Status**: Draft. Phases 0–6 are specified; the portal implementation modules (Phases 8–10) are appended after their approval gates (see plan.md §Gates). S88 (2026-12-03) Clarifications and FR/SC amendments added, including S88-PO-1, S88-PO-2, S88-PO-3 and S88-PO-4; C12 is DECIDED by S88-PO-3; pending PO localhost acceptance (S87-PO-11 §6).
**Authority**: S79-PO-10 (D1–D5), S79-PO-11 (proposal), S79-PO-12 (approval); rulings S78-R120 and S78-R121. Defect register: `~/.lifter/backlog/redesign-roadmap.md` (RD-01..RD-11).
**S88 authority**: S87-PO-3/4/5/8/11, S85-PO-1 and S84-PO-3 as quoted in `C:/Users/NEW LAP/.lifter/briefs/s88-startup-prompt.lean.md` §1/§4/§6, plus S88-PO-1, S88-PO-2, S88-PO-3 and S88-PO-4 verbatim records at `C:/Users/NEW LAP/.lifter/runs/s88-po/`; PO records outrank specs, which outrank the design brief. The P9 working copies under `C:/Users/NEW LAP/.lifter/p9/specs/032-design-system-portal-overhaul/` are inputs, not authority. C12 is DECIDED by S88-PO-3 (full control, same configurable Forms Sending Rules), C17 by S88-PO-2 and C18 by S88-PO-1; C23 alone stays OPEN.
**Author**: Architect (Claude), per S79-PO-11 §10. A delegated agent commits it to the repository, because the Constitution prohibits Claude from writing to the repository.

## Problem

The deployed LIFTER UI (Worker version `903fd82e`) passed every per-feature review, but it fails as a product:

- browser-default styling (RD-10);
- a raw link-list home page (RD-07);
- inert or missing navigation (RD-05, RD-06, RD-08);
- 404s on valid pages that have no data (RD-01..RD-04);
- a broken Telegram alert target (RD-02);
- a plain login page (RD-09);
- mobile clipping (RD-11).

Reviews checked diffs and CI on seeded data. No one owned the integrated, rendered experience for each role. P9 rebuilds the design system and every portal, and changes how UI work is accepted. It also enforces the existing Frontend Design Gate (`docs/09-frontend-design-gate.md`), which was not applied effectively.

## Constitution check

- **VIII (Design-System UI)**: this spec conflicts with VIII, and an amendment resolves it.
  - VIII names "LIFTER emerald `#059669`" as the default brand. S79-PO-12 replaces it with the Lime `#B8F34A` scale.
  - A MINOR constitution amendment (1.20.0 → 1.21.0) MUST merge before any Lime token ships and before any Sol Medium epic review (task T009). The same amendment authorizes Sol Medium as the P9 portal-epic reviewer (S79-PO-13), an exception to the Development Workflow rule that limits Sol Medium to the Spec Kit critique.
  - VIII's other rules stay and are strengthened here: DESIGN.md is the single source of truth, skills are advisory, the Frontend Design Gate applies, screenshots cover AR-RTL/EN-LTR × light/dark × mobile/desktop, and design gaps escalate to the PO.
- **DESIGN.md**: S79-PO-12 and S79-PO-10 D1 supersede three sections:
  - §2 ("emerald, not lime");
  - §10 Q29;
  - §4 (empty states without calls to action).

  Phase 5 rewrites DESIGN.md as V2 (FR-020).

- **I and III (isolation, least privilege)**: no change to permissions, RLS or authorization. Navigation and creation actions only _reflect_ existing server-side permissions (FR-031).
- **IV (approved scope)**: P9 is a PO-approved program (S79-PO-12). Any UX simplification beyond the visual redesign needs separate PO approval (FR-045).
- **VII (privacy)**: synthetic data only. No real client data appears in audits, screenshots, references or mockups.
- **Workflow**:
  - S79-PO-10/11/12 satisfy Clarify.
  - Analyze runs before implementation (Phase 7) and must end with zero open CRITICAL or HIGH findings.
  - The S54 fast-track pressure (same-day merges, two review rounds) does NOT apply to P9 (S79-PO-12). Every other gate stays.

## User Scenarios & Testing

### User Story 1: Governed, shared skill and tool environment (Priority: P1, Phase 0)

The PO can see which skills and tools agents use, at which pinned versions, why, and in which phase. Each one was security-reviewed, and the architect read its full documentation before adopting it.

**Independent Test**: Inspect `matrices/skill-responsibility.md` and `matrices/skills.lock.json`.

- Every listed skill has a pinned commit SHA, a license, a security verdict, a documentation-read record, a role, a precedence and its phases.
- Codex and Gemini both load the shared skills from one repository path.

**Acceptance Scenarios**:

1. Given a skill in the matrix, when its lock entry is checked, then:
   - the installed files match the pinned SHA;
   - the security review recorded no unreviewed scripts, install hooks, secret access or network calls.
2. Given two skills with overlapping advice, when the matrix is read, then exactly one has authority for that concern, and Design System V2 overrides both on aesthetics.
3. Given a local stack and a dataset state, when the dataset loader runs, then every role's synthetic user can sign in, and the entity row counts match the documented counts for that state (FR-005).
4. Given the dataset loader, when it is pointed at a non-local database URL, then it refuses to run and writes nothing (FR-005).
5. Given the empty state, when it is loaded, then auth users exist for every role, and no domain rows exist (FR-005).

### User Story 2: Independent portal audits (Priority: P1, Phase 1)

The PO receives five role audit reports (Platform Owner, Workspace Owner, Trainer, Sales, Client), one shared/auth surfaces report, and one role navigation and permission map. Agents produce them by exploring the running app in a real browser.

**Independent Test**: Each report lists every route and shared surface the role can reach. Every finding has:

- a severity;
- screenshots covering desktop and mobile, Arabic and English, light and dark, empty and seeded data;
- a recommendation;
- acceptance criteria.

No finding lacks a screenshot.

**Acceptance Scenarios**:

1. Given a role, when its report is checked against the route inventory, then it covers 100% of reachable routes and auth screens.
2. Given a finding, when the architect verifies it, then the screenshot reproduces it on the stated dataset state.

### User Story 3: Reference library (Priority: P2, Phase 2)

For each portal, the PO sees exactly three final references, chosen by the architect from researched candidates. Each has its URL, screenshots, the patterns taken from it, the rationale and its suitability for LIFTER.

**Independent Test**: `references/<portal>.md` has 3 finals and the candidate log. Each final has live-explored evidence of navigation, layout, interaction, motion and responsive behavior.

### User Story 4: UI architecture decision (Priority: P2, Phase 3)

The PO sees an ADR that selects the component and styling architecture after a measured comparison, together with approved performance budgets.

**Independent Test**: `adr/0001-ui-architecture.md` compares the required options on every criterion in FR-013, with evidence, and records the decision and the migration path.

### User Story 5: Platform visual direction (Priority: P1, Phase 4)

The PO chooses one of three platform-wide directions. Each direction is an interactive prototype with motion, shown on four anchor screens:

- login;
- the Workspace Owner dashboard;
- the trainer day view;
- the client home.

Each anchor screen covers desktop and mobile, Arabic and English, light and dark.

**Independent Test**: Three directions exist, each covering 4 screens × 2 viewports × 2 locales × 2 themes. The PO's choice is recorded in `approvals/`.

### User Story 6: Design System V2 (Priority: P1, Phase 5)

The PO approves Design System V2, which consists of:

- a rewritten DESIGN.md;
- tokens: the Lime scale, semantic colors separate from the brand, and light and dark themes;
- typography for Arabic and Latin scripts;
- spacing, surfaces, components, navigation and states;
- motion and visual-asset guidelines.

**Independent Test**: DESIGN.md V2 and the token source pass the contrast matrix (FR-022) for both themes and for the workspace-brand pairing rule.

### User Story 7: Portal mockups (Priority: P1, Phase 6)

For each portal, the PO reviews several layout options inside the approved identity and approves one.

**Independent Test**: `mockups/<portal>/` holds at least two layout options covering the representative workflows. Each approval is recorded with the chosen option.

### User Story 8: Foundation and shell (Priority: P1, Phase 8)

Every role signs in through a redesigned login page and lands in a permission-aware shell, with a desktop rail, a tablet layout, and a mobile bottom nav with "More". The shell has a theme switcher, a locale switch, and consistent empty, loading and error patterns.

**Independent Test**: Checkpoint 1, a PO walkthrough plus the full evidence matrix for the shell, login and state patterns.

### User Story 9: Pilot, the Workspace Owner portal (Priority: P1, Phase 9)

The Workspace Owner portal is fully redesigned to its approved mockup and passes every gate. Lessons from the pilot update the templates before any other portal starts.

**Independent Test**: Checkpoint 2, an integrated walkthrough on empty and seeded data, with the acceptance matrix 100% evidenced.

### User Story 10: Remaining portals (Priority: P1, Phase 10)

The Platform Owner, Trainer, Sales and Client portals are redesigned to their approved mockups, with the same gates.

### User Story 11: Final audit and PO acceptance (Priority: P1, Phase 11)

After all portals pass, a final visual, motion, accessibility and functional audit runs. Then the complete platform runs locally so the PO can explore every portal. PO approval is the last step before any deployment request.

### User Story 12: S88 WO Portal UX requirements (Priority: P1, Phase 12)

The PO navigates a connected WO portal whose shell, libraries, forms, labs, packages, authentication, reporting and PDFs follow the S87-PO-11 decisions, with every PO-selected component actually integrated and the whole experience reviewable at a local URL. Backend behaviour owned by Luna lanes is referenced as a dependency, not specified here.

**Independent Test**: Walk the portal at a localhost URL with isolated local data; check the integration report, the token/shader and network scans, and the evidence matrix for every mandatory component and every listed screen group.

**Acceptance Scenarios**:

1. Given the approved WO navigation, when the desktop shell opens, then the 78px icon rail shows the ten S87-PO-8 items in the four approved groups with visual separators, Reports appears only as a tab inside Revenue, and the finding-6 Food Library destination exists between Exercise Library and Packages in the coaching group (architect ruling R5); no Reports, Payments or Registration Approvals sidebar entry is added. (FR-061, FR-062; SC-008)
2. Given a mobile viewport, when the bottom navigation opens, then it shows Home, Priority, Clients, Revenue and More, with the other seven destinations (architect ruling R5) in their groups under More — Forms, Exercise Library, Food Library, Packages, Team, Leaderboard and Settings. (FR-061, FR-062; SC-008)
3. Given any rendered screen, when glass is inspected, then Liquid Glass appears only on sidebars, floating headers, mobile bottom navigation, floating toolbars, dropdowns, popovers, notification panels, search bars, segmented controls, toggles and floating action buttons, and cards, tables, forms, content panels and dialogs/drawers stay solid Lifter1. (FR-063; SC-009)
4. Given any surface or shader, when the token and network checks run, then colours are the approved Lifter1 tokens (including shader colours), typography is the approved S84 set, there is no independent palette, hardcoded colour, unapproved font or unauthorized glass, and there are no unnecessary external fonts, CDNs, trackers or assets while Supabase and approved platform requests remain allowed. (FR-064; SC-010)
5. Given the PO-selected component list, when the integration report is checked, then each component is implemented with its original source, implementation path, integration status, adaptation details and visual evidence; a registry entry or mention as inspiration does not pass. (FR-065; SC-011)
6. Given a Form Builder template, when its questions are edited, then short answer, long answer, MCQ and other supported types are selectable with appropriate configuration controls; scheduling semantics are not asserted by this spec. (FR-066; SC-012)
7. Given the Exercise Library, when an exercise or workspace override is opened on desktop, then it opens in a dialog; on mobile it opens in a full-screen editor. (FR-067; SC-013)
8. Given Workout Templates, when New Template is chosen, then the reusable Workout Lab opens in template-creation mode with save/versioning controls. (FR-068; SC-014)
9. Given the Packages view, when the WO opens it, then pricing is a premium read-only experience using the actual Coin Plan Picker, actual package terms and WO permissions are preserved, and the commission rate is shown. (FR-069; SC-015)
10. Given the login screen, when it is opened, then the actual Smoke Login component is integrated, Forgot Password remains visible, and no unauthorized authentication flow is introduced. (FR-070; SC-016)
11. Given the Nutrition Lab, when a PDF is requested, then a complete Nutrition PDF is produced alongside the Workout PDF using browser Print / Save as PDF and respecting approved workspace branding. (FR-072; SC-017)
12. Given the Fit Force references, when the Workout and Nutrition Labs are implemented, then the supported objects and actions are covered without copying Fit Force visual design, colours, density or styling, and creative freedom stays inside the approved Lifter1 identity. (FR-073, FR-074; SC-018)
13. Given Revenue, when a reporting period is selected, then This Month is available alongside 7D / 30D / 90D, accounting reports remain calendar-month based, and the WO sees commissions by package only, never by staff member. (FR-075; SC-019)
14. Given the connected portal at localhost, when the PO reviews it, then every screen is navigable, dialogs open, supported objects can be created and edited, both themes and both languages can be inspected, the integration report proves each mandatory component, genuinely missing backend functionality is recorded rather than simulated, and no implementation PR or merge precedes final PO visual and functional acceptance. (FR-076; SC-020)
15. Given Home, Leaderboard and copy, when they are reviewed, then the owner is Ahmed Kamal with the greeting "Ahmed", the production leaderboard stays in navigation and shows empty until a real approved result exists, and displayed strings are presented at localhost for PO copy approval. (FR-078; SC-019)
16. Given C10, C11, Forms sending-trigger semantics, intake timing, C18 (S88-PO-1), S88-PO-3/4 UX implications (015/023/009 dependencies) and the still-OPEN C23, when 032 is read, then backend behaviour is recorded as other-lane work and no behaviour or approval is invented here; C12 is DECIDED by S88-PO-3, C17 by S88-PO-2 and C18 by S88-PO-1. (FR-077, FR-079; SC-021, SC-022)
17. Given the Forms Sending Rules, Priority/Team and Packages screens, when the PO walks the localhost portal, then the six configurable form properties are shown, check-ins use the same rules UI, all actionable events and the client-vs-trainer delay distinction are shown, authored versioned package terms and date/package-only payment method are displayed, and no scheduling, scoring or payment backend behaviour is asserted by 032. (FR-079; SC-022)

### Edge Cases

- Every list page with zero workspaces or zero records shows an empty state, never a 404 on a valid authorized page (D1).
- A Telegram alert links to an entity that was deleted or is no longer permitted: show a safe empty or permission state, not a 404 loop (D2).
- Staff who belong to more than one workspace (a user holds exactly one staff role, and staff and client identities are mutually exclusive: `staff_profiles` primary key, `guard_account_identity_kind`), and the Sales role, which had no shell navigation before (RD-06).
- A workspace brand color with insufficient contrast in either theme: the pairing rule must correct it or reject it.
- Lime on light surfaces (about 1.3:1 against white) is never used as a text or icon color on light backgrounds.
- Long Arabic names, large numbers, mixed-direction text, and Arabic versus Latin numerals.
- prefers-reduced-motion, low-end mobile devices, slow networks, and JavaScript still hydrating.
- A needed visual asset that the PO has not supplied yet: a placeholder is specified and the design is not degraded (FR-042).

## Clarifications

### Session 2026-11-30 (PO decision register)

- Q: How should empty pages, Telegram links and navigation behave? → A: S79-PO-10 D1–D3 (empty states with permitted creation actions; Telegram links to the relevant page or entity with no duplicate notification system; permission-aware navigation for every role on desktop and mobile). Source: `~/.lifter/runs/s79-po/s79-po-10.verbatim.txt`.
- Q: How should mockups be approved? → A: Two steps: three platform directions, then several layout options per portal inside the chosen identity (S79-PO-12).
- Q: Which source has aesthetic authority? → A: Design System V2 only; each skill is assigned a role after its docs are read in full (S79-PO-12).
- Q: What is the brand color? → A: The Lime `#B8F34A` scale, with semantic success separated from brand (S79-PO-12).
- Q: Which portal is the pilot? → A: Workspace Owner (S79-PO-12).
- Q: What theme support is required? → A: Full light and dark on all portals from day one, with a theme switcher (S79-PO-12).
- Q: Which delivery rules apply? → A: P9 is exempt from S54 same-day and two-round pressure, and unmet visual criteria block acceptance (S79-PO-12).
- Q: Which motion tools are allowed? → A: Justified tool combinations are allowed within the performance and reduced-motion limits (S79-PO-12).
- Q: Where may Glisse be used? → A: It is re-evaluated beyond the hero (S79-PO-12; S21-PO-1/2).
- Q: Who produces visual assets? → A: The PO supplies them from exact specifications (S79-PO-12).
- Q: What is the last step before deploy? → A: PO local exploration of the full platform (S79-PO-12).
- Q: What should the synthetic datasets contain? → A: Every role in the states empty, sparse, full and overflow (S79-PO-11 §8 synthetic-only; S79-PO-12 approval of the recommended workflow item "standard synthetic datasets").

- Q: Who is the independent reviewer of P9 portal epics? → A: Sol Medium for the foundation and the five portal epics, approved as a block, via constitution amendment 1.21.0 (S79-PO-13; `~/.lifter/runs/s79-po/s79-po-13.verbatim.txt`).

No open ambiguities for Phases 0–1. Questions for later phases are raised as PO decisions at their gates.

### Session S88 (2026-12-03)

Authority order: explicit PO records > approved specs/ADRs > design brief recommendations > advisory research. All PO quotes below are verbatim from the named PO record or from `C:/Users/NEW LAP/.lifter/briefs/s88-startup-prompt.lean.md` §1/§4/§6. Architect rulings R3/R4/R5 are quoted from their named architect brief and are explicitly not PO quotes. "DECIDED" means a PO ruling exists; "OPEN" means none exists and no brief recommendation is treated as approval.

- Q: What is the approved WO navigation, and where do Reports and Food Library sit? → A (DECIDED): S87-PO-8: "Tab inside Revenue (Recommended)" and "Grouped by job (Recommended)"; effect: "APPROVED WO SIDEBAR (exactly these 10, in this order, with visual group separators): [daily] Home, Priority, Clients, Forms [coaching content] Exercise Library, Packages [business] Revenue, Team, Leaderboard [settings] Settings. Reports = a tab inside Revenue (Revenue overview | Reports); NO Reports sidebar entry." C1: "Approved. Use the small 78px icon rail." C2: "Approved: mobile bottom navigation Home, Priority, Clients, Revenue and More; More contains the other six items in their groups." (The six-item count in that C2 quote is superseded for More by architect ruling R5 below after finding 6 adds Food Library.) S87-PO-11 finding 6: "Add a dedicated Food Library navigation destination containing Food Database and Nutrition Templates tabs, mirroring Exercise Library and Workout Templates." FR-061/FR-062 record this explicit addition; no other nav additions are authorized.
- Q: Where does Food Library sit and how many destinations are under mobile More? → A (**ARCHITECT RULING R5**, implementing S87-PO-11 finding 6 — **not a PO quote**): "R5 Food Library sits between Exercise Library and Packages in the coaching group; mobile More = 7 (accepted)." Source: `C:/Users/NEW LAP/.lifter/runs/s88-pi-sol-critique/brief.txt` line 9. This updates C2's earlier "other six items" to seven after the finding-6 addition: Forms, Exercise Library, Food Library, Packages, Team, Leaderboard, Settings. No other nav additions are authorized.
- Q: How are the existing Payments and Registration Approvals pages reached? → A (DECIDED): C3: "Approved: keep existing Payments and Registration Approvals reachable without new nav items; Approvals is a Priority filter linked from the Home KPI, and Payments is Unpaid installments in Revenue leading to payment detail." Backend behaviour is unchanged and belongs to other lanes.
- Q: What happens to `/check-ins`? → A (DECIDED): C4: "Approved: fold existing check-in configuration into Forms > Sending rules and redirect /check-ins to /forms?tab=rules." Sending-rule scheduling semantics remain a Luna dependency; this spec does not define them.
- Q: What glass is allowed? → A (DECIDED): S87-PO-4: "They can find glassmorphism on 21st they can use instead of glisse if it will give good performance but make it to all dashboard also let me know your opinion". S87-PO-5 narrows it: "Restart but don't make all of the platform Liquid Glass just few things like Sidebars, floating headers, mobile bottom navigation, floating toolbars, dropdowns, popovers, notification panels, search bars, segmented controls, toggles, and floating action buttons." C16: "Use Liquid Glass components from 21st.dev within the approved glass scope." 21st Liquid Glass may replace or complement Glisse only on that list, subject to the existing measured gates; all other surfaces stay solid. See ADR-0001 §S88 amendment D-S88-2.
- Q: Which typography and capture rules govern? → A (DECIDED): S84-PO-3 as recorded in the startup prompt §1: "S84 typography: Inter Tight 96% EN, Thmanyah Sans AR, Nofex wordmark. Arabic copy is Egyptian colloquial; Western digits. Verify loaded fonts with `document.fonts`; declarations alone are not proof. Dark-capture canvas must be `rgb(10,10,11)`. Architect must inspect dark captures and check no screen-local colors."
- Q: Which tokens and network requests are mandatory? → A (DECIDED): startup prompt §1: "Mandatory Lifter1 tokens: dark bg/surfaces `#0A0A0B`, `#141416`, `#1C1C1F`, `#242428`; light `#FAFAF7`, `#FFFFFF`, `#F2F2EC`, `#E6E6DF`; lime `#B8F34A`; light lime ink `#3F6212`. No independent palette, hardcoded color, unapproved type, or unauthorized glass. Enforce mechanically where practical, including shader colors." S87-PO-11 §4: "The approved LIFTER design color tokens are mandatory. No agent may introduce independent palettes, hardcoded colors, unapproved typography, or unauthorized glass effects. Enforce this through automated checks where practical, including shader colors." Finding 10: "Prohibit unnecessary external assets, fonts, tracking and CDN dependencies, not legitimate requests to Supabase or approved platform services."
- Q: Are the PO-selected 21st components optional? → A (DECIDED): S87-PO-11 §2: "The components I personally selected are mandatory implementation choices, NOT merely references, suggestions, or visual inspiration." and "Record every PO-selected component in the shared component registry as mandatory, including its original source, implementation path, integration status, and adaptation details." §6: "A component merely documented in the registry or mentioned as inspiration does not count as implemented." FR-065/SC-011 make integration a requirement.
- Q: What component/styling direction applies, and is C17 decided? → A (**DECIDED by S88-PO-2**): S87-PO-3: "Allow controlled Tailwind and Motion usage where necessary." S87-PO-11 §4: "Existing Next.js + TypeScript, Tailwind CSS v4, Radix UI, shadcn-compatible component architecture, Motion, and selective Three.js/WebGL." and "Consider additional libraries only where justified. Reconcile this with the latest ADR rather than blindly installing dependencies." The earlier "no explicit S87-PO-11 ruling" was true at r7; S88-PO-2 now supplies the ruling. C17 is DECIDED and closed — "§4 stack, scoped (Recommended)": Tailwind v4 + Radix + shadcn-style components/ui + `motion` + three.js with heavy libraries route-scoped; Lifter1 tokens wired into the Tailwind theme and the token check blocks other colours. ADR-0001 D-S88-1 records this; architect review of that ADR amendment is still pending.
- Q: What did S88-PO-1 decide (C18 notifications and Codex slot)? → A (**DECIDED**, verbatim from `C:/Users/NEW LAP/.lifter/runs/s88-po/s88-po-1.verbatim.txt`):

  > S88-PO-1 (2026-12-03) — Codex model + C18 notifications decisions
  > Q (Codex Sol slot): PO verbatim: "it works now , codex cli needed an update and i did it. resart codex and try ok test i think it will work" -> verified codex-cli 0.173 serves gpt-6.2-sol medium (smoke SOL-OK). Codex slot = Codex gpt-6.2-sol medium.
  > Q1 028 expiry evaluator schedule: PO answer "Daily (Cairo morning)". Architect default for exact time: 08:00 Africa/Cairo (= 06:00 UTC), PO may veto.
  > Q2 F15 form_alert dismiss: PO answer "Yes, dismissible (Recommended)" — per-recipient dismiss for form alerts like staff notices.
  > Q3 WO shell bell: PO answer "Keep bell + glass panel (Recommended)" — keep StaffNotifications bell; panel is Liquid Glass (notification panels are in S87-PO-5 scope); Sales excluded per 028 FR-009.

  Effect recorded here: the 028 expiry evaluator runs daily at 08:00 Africa/Cairo (06:00 UTC) as the architect default, which the PO may veto; F15 form alerts are dismissible per recipient; the WO shell keeps the StaffNotifications bell with a Liquid Glass notification panel inside the S87-PO-5 scope; Sales is excluded per 028 FR-009. Backend behaviour is a Luna/028 dependency; 032 specifies no scheduling or alert mutation.

- Q: What did S88-PO-2 decide (stack and visual exceptions)? → A (**DECIDED**, verbatim from `C:/Users/NEW LAP/.lifter/runs/s88-po/s88-po-2.verbatim.txt`):

  > S88-PO-2 (2026-12-03) — stack + visual exceptions (answers to architect MCQ)
  > C17 stack: PO "§4 stack, scoped (Recommended)" = Tailwind v4 + Radix + shadcn-style components/ui + `motion` package + three.js, heavy libs route-scoped (login smoke, packages coin, nav glass); Lifter1 tokens wired into Tailwind theme; token check blocks other colours; ADR-0001 amended accordingly. Closes C17.
  > Q11 Coin finish: PO "Keep metallic colours" = narrow exception: bronze/silver/gold metallic colours for the Coin Plan Picker coin MATERIAL only; nowhere else in UI (token-check allowlist scoped to that shader/material file).
  > Q12 Pending art: PO "Use original, stored locally" = download the 21st GIF once, store in app (no runtime CDN), regrade to Lifter1 colours, static frame for reduced motion; PO accepts the rights question.
  > Inter Tight: PO "Yes, self-host OFL (Recommended)" = download once from official Google Fonts OFL repo, record version+checksum, serve self-hosted.

  Effect recorded here and in ADR-0001 D-S88-1/D-S88-7/D-S88-8/D-S88-9: C17 is closed; the one runtime motion package is `motion` and GSAP is not used (architect ruling R3); Settings is the Settings Sidebar Accordion ported from Base UI to Radix Accordion with identical appearance and animation (architect ruling R4 at `C:/Users/NEW LAP/.lifter/runs/s88-pi-sol-critique/brief.txt` line 8, an implementation detail of a PO-mandated component, not a new PO decision). The coin-material metallic colours are the only token-check exception and are scoped to that shader/material file. The Pending GIF is local with a static reduced-motion frame and the PO accepts the rights question. Inter Tight is self-hosted from the official OFL source with version and checksum recorded.

- Q: What did S88-PO-3 decide (forms sending rules, C12, Priority/Team)? → A (**DECIDED**, verbatim from `C:/Users/NEW LAP/.lifter/runs/s88-po/s88-po-2.verbatim.txt`):

  > S88-PO-3 (2026-12-03) — Forms sending rules, C12, Priority (verbatim answers)
  > Q trigger: "Each form has six configurable properties: Name, Questions, Trigger, Delay (minutes, hours, or days; zero for immediate), Recurrence (once or every N days), and Enabled/Disabled."
  > Q recurrence/delay details (separate MCQ): SKIPPED by PO (no answer; not a yes).
  > C12: "Full control. Check-ins must use the same configurable Forms Sending Rules as any other form. No separate hardcoded weekly scheduling system. Preserve existing trainer follow-up and penalty rules."
  > Priority/Team: "Include all actionable events, including overdue check-ins and overdue trainer follow-ups. Distinguish client delays from trainer delays. Client delays must not negatively affect trainer performance or scoring."

  UX effect recorded here only: the Forms Sending Rules surface exposes the six named properties and check-ins use that same configurable surface, with no separate hardcoded weekly scheduling control; C12 is now DECIDED and the earlier brief recommendation ("remove the weekly reminder switch and show schedule read-only") is superseded, not a PO quote. Priority/Team presents all actionable events and distinguishes client delays from trainer delays without changing scoring in 032. The separate recurrence/delay MCQ was SKIPPED: it is not an answer and no scheduling value is inferred from it. Trigger evaluation, delay units, recurrence, trainer follow-up and penalty rules, and event availability are backend/spec work in 015/023 (see §Dependencies on other lanes); 032 specifies none of them.

- Q: What did S88-PO-4 decide (local Lifter1 preview, recurrence, package terms, payment method)? → A (**DECIDED**, verbatim from `C:/Users/NEW LAP/.lifter/runs/s88-po/s88-po-2.verbatim.txt`):

  > S88-PO-4 (2026-12-03) — answers
  > Constitution VIII emerald vs Lifter1 lime (S88-FND-01): "Build locally now (Recommended)" = authorise Lifter1/lime WO portal on local localhost preview now; Hy4 drafts constitution VIII amendment (emerald -> Lifter1 tokens) for explicit PO 'merge at <sha>' after final acceptance; deploy/merge gates unchanged.
  > Recurrence: "Fixed + one open (Recommended)" = next copy N days after previous copy's due time (Cairo); unanswered previous copy stays open, no duplicate; skipped while subscription frozen.
  > Package terms: "Add authored terms" = PO writes explicit per-package terms/details, versioned with each offer, visible to WO; backend + spec change.
  > Payment method: "No, date/package only (Recommended)".

  UX effect recorded here only: the Lifter1/lime WO portal may be previewed at a local localhost URL now; the constitution VIII amendment is a DRAFT for the PO's later explicit `merge at <sha>`, and deploy/merge gates are unchanged. Recurrence is presented as "fixed + one open"; its due-time, duplicate, open-copy and freeze semantics belong to spec 015. Packages display the PO-authored, versioned terms to WO; authoring, version storage and the spec change belong to spec 009. The payment-method surface shows date/package only; any payment-method data or rule belongs to spec 009. 032 asserts no backend behaviour for any of these items.

- Q: Which new UX requirements are added from S87-PO-11 §1? → A (DECIDED): "Form Builder: editable question types, including short answer, long answer, MCQ, and other supported types, with appropriate configuration controls."; "Exercise Library: a polished browsable library, opening exercise details and workspace overrides in a dialog or full-screen mobile editor."; "Workout Templates: a polished template library; New Template opens the reusable Workout Lab in template creation mode, with proper saving and versioning."; "Packages: premium read-only pricing experience using the actual supplied Coin Plan Picker component. Preserve actual package terms and WO permissions."; "Authentication: integrate the actual supplied Smoke Login component without introducing unauthorized authentication flows."; "Navigation: integrate the actual supplied Liquid Glass Navbar component, adapted to our approved navigation structure and glass scope."; "Use the Fit Force screenshots only as functional references for Workout and Nutrition Labs, not as visual designs to copy." FR-066–FR-074 and FR-078 carry these as UX requirements only.
- Q: What are the Revenue and Packages presentation decisions? → A (DECIDED): C5: "Provide This Month alongside 7D / 30D / 90D. Accounting reports remain calendar-month based." C9: "WO sees commissions by package only, never by staff member." C13: "Show the commission rate in Packages." Per-staff commission remains mockup-only, not a production WO report.
- Q: Are Forgot Password, browser PDF and Leaderboard settled? → A (DECIDED): C14: "Keep Forgot Password visible. I will configure SMTP immediately after the redesign." C15: "Approved. Use browser Print / Save as PDF for now." C22: "Approved." with startup prompt effect "production leaderboard remains in navigation and shows empty until a real approved result exists." FR-070, FR-072 and FR-078 apply.
- Q: Which search and copy rules apply? → A (DECIDED): C19: "Client Search for now. Add Command Palette after the redesign." C20: "Copy approval happens during my actual localhost reviews, through direct feedback on displayed strings." FR-061 and FR-076/FR-078 keep these as UX decisions; no copy is pre-approved.
- Q: What identity and team-data decisions apply? → A (DECIDED): C24: "Approved: use owner name Ahmed Kamal; greeting uses Ahmed." C8: "Remove unsupported sessions and shifts. Replace them with Team Workload using actual operational metrics." C25: "Merge into C8; do not treat it as a separate decision." C8 data mapping is a Luna dependency; this spec specifies no new sessions/shifts behaviour.
- Q: How much design freedom do implementation agents have? → A (DECIDED): finding 5: "Give capable implementation agents, particularly Sol and Hydrogen, reasonable creative freedom within the approved identity and functional requirements. Existing mockups are inspiration, not pixel-perfect restrictions. My mandatory component selections remain binding." FR-074 carries this without relaxing FR-065.
- Q: Is a Nutrition PDF required? → A (DECIDED): finding 7: "Design a complete Nutrition PDF alongside Workout PDF, respecting approved workspace branding." C15 supplies the browser Print / Save as PDF mechanism. FR-072/SC-017.
- Q: What are the accepted ADR conditions after S88? → A (DECIDED): S85-PO-1 accepted both ADRs with conditions; C1–C3 remain ("Worker startup (hard <=1,000 ms, target <=700 ms) measured on the main build before the first deploy.", "Radix combobox keyboard selection coverage tested before any combobox ships.", "Glisse on a physical phone (plus PO acceptance) before any mobile Glisse use."). C4 is fixed: "ADR-0002 text corrected: Mantine planner CSS 37,649 B exceeds the 8,192 B planner cap and its all-chunk CSS 42,392 B exceeds 40,000 B; \"all three candidates pass\" is false for Mantine." The S81-PO-4 hold is superseded by S87-PO-11 §5–6, but final PO acceptance still precedes any PR or merge.
- Q: What is the delivery and acceptance rule? → A (DECIDED): startup prompt §6: "Deliver the entire connected WO Portal through a working localhost URL using isolated local data."; "Provide a final integration report confirming that every mandatory PO-selected component is actually implemented, with its corresponding application location and visual evidence."; "Record any genuinely missing backend functionality explicitly. Do not present simulated behavior as completed functionality."; "No implementation PRs or merges before my final visual and functional approval."; "After my visual and functional acceptance, conduct the comprehensive performance audit, measure against the applicable Google Core Web Vitals and approved project budgets, and optimize without unnecessarily degrading the accepted design." FR-076/SC-020.
- Q: Which P9 design-loop rules were superseded? → A (DECIDED): S87-PO-10 stopped new mockup lanes; "Do not launch new agents, generate additional mockups, or introduce another complicated workflow without my approval." S87-PO-11 §5 replaces them with one discovery audit and exactly one joint Claude+Sol critique. Phases 2–7 of plan.md are marked superseded but retained.
- Q: Forms reminder switch (C12)? → A (**DECIDED by S88-PO-3; the earlier "OPEN — no PO ruling" status is superseded**): the C12 line is quoted verbatim in the S88-PO-3 Clarification above — "Full control. Check-ins must use the same configurable Forms Sending Rules as any other form. No separate hardcoded weekly scheduling system. Preserve existing trainer follow-up and penalty rules." The prior brief recommendation ("remove the weekly reminder switch and show schedule read-only") is not the ruling. UX implication only: check-ins use the same configurable Sending Rules surface; trainer follow-up and penalty behaviour is a 015/023 dependency, not specified here.
- Q: Stack choice C17? → A (**DECIDED by S88-PO-2 — no longer OPEN**): the prior "no explicit S87-PO-11 ruling; carry applicable prior status" line is superseded. The verbatim record above selects "§4 stack, scoped (Recommended)": Next.js + TypeScript, Tailwind v4, Radix, shadcn-style `components/ui`, one `motion` runtime, selective three.js, heavy libraries route-scoped, Lifter1 tokens in the Tailwind theme and a token check that blocks other colours. ADR-0001 D-S88-1 carries the decision and remains pending architect review; this is a PO ruling, not a brief recommendation.
- Q: Legacy `/catalog-variations` (C23)? → A (**OPEN — no PO ruling**): "No explicit S87-PO-11 ruling. Prior brief recommendation (not PO-approved): redirect legacy `/catalog-variations` to `/exercise-library` (superseded by Exercise Library overrides)." No route behaviour is decided here.
- Q: Backend items owned by other lanes? → A (DEPENDENCIES, not specified here): C10 (manual add-client, installment parity, full signup fields), C11 (WO check-in follow-up completion, trainer credit/penalty rules), S87-PO-11 §1 forms sending triggers (on login / after plans are sent, configurable delay and optional recurrence), S88-PO-3 six-property sending rules / C12 / Priority-Team events and S88-PO-4 recurrence / authored package terms / payment method, and finding 8 (intake assigned after registration approval vs subscription activation) are Luna backend/spec work in 015, 023 and 009. 032 references them in §Dependencies on other lanes and records only UX implications; it does not assert their behaviour.

Decided S88 scope has no open ambiguities. C12 is DECIDED by S88-PO-3, C17 by S88-PO-2 and C18 by S88-PO-1; the one remaining OPEN item (C23) and the S85 C1–C3 gates are listed in `checklists/analyze.md` and the report's PO-DECISION-NEEDED list. S88-PO-4 authorises the local Lifter1 preview and leaves the constitution amendment as a DRAFT pending explicit PO merge-at-SHA. Architect rulings R3/R4/R5 are labelled as such and are not PO quotes; no approval is inferred from a brief recommendation or a skipped MCQ.

## Requirements

### Governance and environment (Phase 0)

- **FR-001** Only Codex (Luna/Sol) and Gemini agents implement UI. Claude owns orchestration, research synthesis, design decisions, task assignment and review.
- **FR-002** All design, audit, reference and motion skills live in one version-controlled repository path (`.agents/skills/`) that both Codex and Gemini can use. Each skill is pinned to a commit SHA in `matrices/skills.lock.json`.
- **FR-003** Before adoption, each skill, tool or MCP server gets:
  - an identity check (owner, repo, SHA, license);
  - a file manifest;
  - a security review covering scripts, install hooks, network calls, secret access and file writes;
  - an architect record that its documentation was read in full.
- **FR-004** `matrices/skill-responsibility.md` assigns each adopted skill:
  - exactly one role: critique, rule-check, polish, motion, asset, reference or process;
  - a precedence;
  - the phases where it applies;
  - its known conflicts.

  Design System V2 is the sole aesthetic authority.

- **FR-005** Standard synthetic datasets exist for every role in four states (empty, sparse, full, overflow). They load on a local stack through the safe wrapper.
- **FR-006** Agent Browser is installed and verified against a local stack for desktop, tablet and mobile capture.

### Audits (Phase 1)

- **FR-007** There are five independent, read-only portal audits, plus audits of the shared and auth surfaces. They use the mandatory audit skills listed in the matrix and explore only the running app. No code-only visual audits.
- **FR-008** Every finding has:
  - an ID and a severity (P0–P3);
  - the affected routes and the dataset state;
  - screenshots;
  - a recommendation and an acceptance criterion;
  - an RD-xx link where applicable.
- **FR-009** A role × route × permission navigation map defines what each role can reach and create. It feeds the shell (FR-031).

### References (Phase 2)

- **FR-010** Candidate sources for each portal:
  - Refero and Inspo for app screens;
  - Awwwards and Motionsites for brand and motion moments: login, onboarding, empty states and the client portal;
  - Fontpool for typography.

  Up to 3 candidates per library per portal, subject to availability.

- **FR-011** Agents explore accessible candidates live with Agent Browser. Each candidate has a URL, screenshots, patterns, rationale and a suitability assessment.
- **FR-012** The architect selects exactly three final references per portal. The shared library lives in `references/`.

### UI architecture (Phase 3)

- **FR-013** The ADR compares Chakra UI, Mantine, shadcn/ui, Base UI, Radix UI, the existing custom architecture and any justified alternatives. The criteria are:
  - Next.js 16 and React 19 RSC, SSR and hydration;
  - Cloudflare Workers and OpenNext;
  - accessibility and RTL;
  - theming, tokens and customization;
  - performance and bundle size;
  - complex forms, tables and planners;
  - motion integration;
  - migration effort.
- **FR-014** Performance budgets per route class (LCP, INP, CLS, JS transferred) are measured on a baseline and approved by the PO. The Cloudflare Worker size limit is 64 MiB uncompressed on both Free and Paid plans (Cloudflare changelog 2026-09-04). Bundle budgets therefore protect the user experience; they are not driven by the platform limit.

### Direction, Design System V2 and mockups (Phases 4–6)

- **FR-015** Three platform-wide directions on the four anchor screens. Each is interactive, with motion, desktop and mobile, Arabic and English, light and dark, and realistic synthetic data.
- **FR-016** The PO selects one direction. Selecting references does not count as approving a mockup.
- **FR-020** DESIGN.md V2 replaces DESIGN.md. It covers:
  - color, typography, spacing, radii, elevation and surfaces;
  - iconography and components;
  - navigation, responsive rules and RTL/LTR;
  - states and motion;
  - Glisse usage, imagery and copy tone.
- **FR-021** Lime `#B8F34A` is the base of a tokenized brand scale:
  - lime fills always carry a dark foreground;
  - a darker lime shade is used for brand text and icons on light surfaces;
  - the semantic colors (success, warning, danger, info) differ from the brand in both hue and token name.
- **FR-022** Every foreground/background token pair meets WCAG 2.2 AA in both themes. Workspace brand colors pass a pairing rule that either derives compliant foregrounds or blocks the color.
- **FR-023** Every portal has full light and dark themes from day one. A user theme switcher (light / dark / system) persists the choice per user and device.
- **FR-024** The motion guidelines define:
  - tokens: durations, easings and springs;
  - patterns for navigation, cards, dashboards, charts, loading, empty states, feedback and onboarding;
  - reduced-motion behavior.

  Combining tools is allowed when each tool has a justified, non-overlapping role and the route stays within the FR-014 budgets. For Phase 12, S88-PO-2 and architect ruling R3 fix one motion runtime — `motion` (`motion/react`), with `framer-motion` aliased/ported and no GSAP.

- **FR-025** Glisse Liquid Glass usage is re-evaluated beyond the public Hero (S21-PO-1/2 floating surfaces; S79-PO-12) and recorded per surface. Dense data, forms and financial content stay legible.
- **FR-026** Per-portal mockups offer several layout options inside the approved identity, covering representative workflows. The PO approves one per portal.

### Implementation (Phases 8–10)

- **FR-030** A shared foundation (tokens, theme, primitives, layout, states, motion utilities) ships before any parallel portal work.
- **FR-031** Every role gets permission-aware navigation with no inert links (RD-05, RD-06, RD-08):
  - desktop: an icon rail;
  - tablet;
  - mobile: a bottom nav with labels plus "More".
- **FR-032** A valid, authorized page with no data shows an empty state. It offers creation actions only where the user is permitted (D1; RD-01, RD-03, RD-04).
- **FR-033** Telegram alert links open the relevant page or entity, without a duplicate notification system (D2; RD-02).
- **FR-034** Home, login and auth screens:
  - the signed-in home becomes a role dashboard (RD-07);
  - the login and auth screens are redesigned;
  - the staff recovery form stays hidden while recovery is disabled (RD-09).
- **FR-035** No mobile clipping or horizontal overflow at widths of 320–430 px (RD-11).
- **FR-036** Business logic, permissions, security boundaries and approved functionality are preserved. Any regression blocks the work.
- **FR-037** Every agent task uses `templates/agent-task.md`, which covers:
  - objective and scope;
  - the approved references and mockup;
  - skills;
  - the Design System version;
  - motion requirements;
  - acceptance criteria and the Definition of Done.
- **FR-042** Missing custom assets are requested from the PO in `design/asset-requests.md`, with exact dimensions, aspect ratio, format, visual direction and placement. Placeholders preserve the layout and are tracked until replaced.
- **FR-045** Proposals to simplify UX or workflows go to the PO with a rationale and are implemented only after approval.

### Quality gates (all UI phases)

- **FR-050** Every UI change has an evidence matrix: role × AR-RTL/EN-LTR × light/dark × desktop/tablet/mobile × loading/empty/error/populated. It is captured with Agent Browser, before and after, side by side with the approved mockup.
- **FR-051** The architect personally reviews the screenshot set of every UI PR before accepting it. A diff or CI result alone never accepts UI.
- **FR-052** Codex GPT-6.2 Sol Medium, never the implementer, reviews each P9 portal epic (the foundation plus the five portals, about six reviews) using the matrix's review skills. S79-PO-13 approves these reviews as a block, with no per-call approval. This takes effect when constitution amendment 1.21.0 (T009) merges, because the constitution currently limits Sol Medium to the Spec Kit critique. The single Spec Kit critique (T080) still needs its own PO approval under the current rule.
- **FR-053** UI changes must pass:
  - WCAG 2.2 AA: automated axe checks plus a manual keyboard and screen-reader pass;
  - motion smoothness and reduced-motion validation;
  - the performance budgets;
  - functional, authorization and regression tests;
  - all existing CI gates.
- **FR-054** Screenshot baselines and automated accessibility checks are added to CI to prevent visual regression.
- **FR-055** No task is Done until 100% of its applicable acceptance criteria are met and evidenced. Unmet visual criteria block acceptance.
- **FR-056** Each portal epic ends with an integrated per-role walkthrough on the empty and seeded datasets.
- **FR-060** The final audit runs after all portals are done. Then the full platform runs locally so the PO can explore every portal. PO approval is the last step before any deployment request, which still needs its own PI-02.

### S88 WO Portal implementation (Phase 12)

- **FR-061** The shell implements the approved WO navigation: the 78px icon rail with the ten S87-PO-8 items in the approved grouped order (Home, Priority, Clients, Forms | Exercise Library, Packages | Revenue, Team, Leaderboard | Settings) with group separators, Reports as a tab inside Revenue, and the C2 mobile bottom navigation (Home, Priority, Clients, Revenue, More). The finding-6 Food Library destination is the explicit addition within the coaching-content group, placed between Exercise Library and Packages, and mobile More contains seven destinations — Forms, Exercise Library, Food Library, Packages, Team, Leaderboard, Settings — per architect ruling R5 implementing finding 6 (not a PO quote); the ten S87-PO-8 items are otherwise unchanged. No Reports, Payments or Registration Approvals sidebar entry is added. Source: S87-PO-8; C1, C2, C3; S87-PO-11 finding 6; architect ruling R5; startup prompt §GOVERNANCE, STACK, IDENTITY.
- **FR-062** A dedicated Food Library navigation destination containing Food Database and Nutrition Templates tabs exists, mirroring Exercise Library and Workout Templates. Source: S87-PO-11 finding 6.
- **FR-063** Liquid Glass is applied only within the S87-PO-5 scope list (sidebars, floating headers, mobile bottom navigation, floating toolbars, dropdowns, popovers, notification panels, search bars, segmented controls, toggles, floating action buttons); 21st Liquid Glass may replace or complement Glisse there subject to the ADR-0001 gates, and every other surface stays solid Lifter1. This narrows FR-025 for the WO portal; FR-025 remains applicable only where no later PO ruling exists. Source: S87-PO-4, S87-PO-5, C16.
- **FR-064** All approved Lifter1 tokens govern colour, including shader colours; no independent palette, hardcoded colour, unapproved typography or unauthorized glass. Fonts are the S84 set and loading is verified with `document.fonts`; dark captures use `rgb(10,10,11)`. No unnecessary external fonts, assets, tracking or CDN dependencies; Supabase and approved platform requests are allowed. Source: startup prompt §1; S87-PO-11 §4 and finding 10.
- **FR-065** Every PO-selected component in S87-PO-11 §2 is integrated from its actual source, preserving appearance, animation, interaction and premium character while adapting colour, typography, content, responsive behaviour, accessibility and business logic to LIFTER. Each is recorded with original source, implementation path, integration status and adaptation details; registry-only entries do not count. No selected component is replaced, substantially simplified or discarded without explicit PO approval. Source: S87-PO-11 §2 and §6.
- **FR-066** The Form Builder exposes editable question types including short answer, long answer, MCQ and other supported types, with appropriate configuration controls. The supported-type set otherwise follows spec 015; no new question type is invented here. Sending-trigger scheduling semantics are a Luna dependency, not specified here. Source: S87-PO-11 §1 second bullet.
- **FR-067** The Exercise Library is a polished browsable library; exercise details and workspace overrides open in a dialog on desktop and in a full-screen editor on mobile. Source: S87-PO-11 §1 third bullet.
- **FR-068** The Workout Templates library is polished; New Template opens the reusable Workout Lab in template-creation mode with save/versioning controls. Backend versioning semantics are a Luna dependency. Source: S87-PO-11 §1 fourth bullet.
- **FR-069** Packages are a premium read-only pricing experience using the actual Coin Plan Picker; actual package terms and WO permissions are preserved and the commission rate is shown. Source: S87-PO-11 §1 fifth bullet; C13.
- **FR-070** Authentication integrates the actual Smoke Login component with no unauthorized authentication flow; Forgot Password stays visible. SMTP configuration is PO-owned and outside this spec. Source: S87-PO-11 §1 sixth bullet; C14.
- **FR-071** Navigation integrates the actual Liquid Glass Navbar, adapted to FR-061/FR-062 and the FR-063 glass scope. Source: S87-PO-11 §1 seventh bullet; C16.
- **FR-072** A complete Nutrition PDF is delivered alongside the Workout PDF, respecting approved workspace branding, using browser Print / Save as PDF. Source: S87-PO-11 finding 7; C15.
- **FR-073** Fit Force screenshots are functional references for Workout and Nutrition Labs only; no visual design, colour, density or styling is copied from them. Source: S87-PO-11 §1 eighth bullet.
- **FR-074** Implementation agents have reasonable creative freedom within the approved identity and functional requirements; existing mockups are inspiration, not pixel-perfect restrictions, and the mandatory components in FR-065 remain binding. Source: S87-PO-11 finding 5.
- **FR-075** Revenue offers This Month alongside 7D / 30D / 90D, accounting reports remain calendar-month based, and WO commissions are shown by package only, never by staff member. Source: C5, C9.
- **FR-076** Delivery is a connected WO Portal at a working localhost URL using isolated local data: the PO can navigate every screen, open dialogs, create and edit supported objects, inspect both themes and both languages, and exercise the full UX. An integration report proves every FR-065 component is implemented with app location and visual evidence; registry-only or inspiration-only entries do not count. Missing backend functionality is recorded honestly and never simulated. No implementation PR or merge precedes final PO visual and functional acceptance; the comprehensive Core Web Vitals and budget audit follows that acceptance. Source: S87-PO-11 §6.
- **FR-077** Backend and lifecycle behaviour listed in §Dependencies on other lanes is referenced only; 032 specifies none of it. Source: S87-PO-1, S87-PO-11 §1/finding 8, S88-PO-3, S88-PO-4, C10, C11.
- **FR-078** Home uses owner name Ahmed Kamal with greeting "Ahmed"; the production leaderboard remains in navigation and shows empty until a real approved result exists; displayed strings are presented at localhost for PO copy approval. Source: C24, C22, C20.
- **FR-079** UX implications of S88-PO-3 and S88-PO-4 only: the Forms Sending Rules surface exposes the six configurable properties (Name, Questions, Trigger, Delay in minutes/hours/days with zero for immediate, Recurrence once or every N days, Enabled/Disabled), and check-ins use that same surface rather than a separate hardcoded weekly scheduling control (C12 DECIDED); Priority/Team shows all actionable events including overdue check-ins and overdue trainer follow-ups and distinguishes client delays from trainer delays without scoring in 032; recurrence is presented as fixed + one open; Packages display the PO-authored, versioned terms and a date/package-only payment method. The local Lifter1/lime WO portal may be previewed at localhost, while the constitution VIII amendment remains a DRAFT for explicit PO merge-at-SHA with deploy/merge gates unchanged. Scheduling, event, authored-terms versioning, freeze, scoring, penalty and payment backend behaviour is referenced to specs 015, 023 and 009 and is not specified here. Source: S88-PO-3 and S88-PO-4 verbatim Clarifications; §Dependencies on other lanes.

#### Dependencies on other lanes (referenced, not specified by 032)

- **C10 / S87-PO-1**: manual client creation by authorized approvers, the same installment rules as Registration Links, and every field from the standard signup form are Luna backend/spec work. S87-PO-1: "Manual creation by authorized approvers may count as registration approval after payment confirmation .. Subscription activation must still follow the existing Nutrition and Workout plan publication rules." 032 carries only the UX surface; it does not redefine activation.
- **C11**: WO completion of check-in follow-ups, trainer credit only for trainer-completed reviews, and preservation of existing penalty rules are Luna backend/spec work; 032 only presents the permitted UI states.
- **Forms sending triggers (S87-PO-11 §1; S88-PO-3; S88-PO-4 — spec 015)**: "configurable per-template sending triggers (on login or after plans are sent), configurable delay, and optional recurrence" and their scheduling semantics and backend requirements are Luna/Forms work in spec 015. S88-PO-3 fixes the six configurable properties and C12's use of the same sending rules; S88-PO-4 fixes recurrence as "Fixed + one open (Recommended)" while the separate recurrence/delay MCQ was SKIPPED. 032 ships the UX surface only, never cosmetic scheduling controls or asserted backend behaviour.
- **Priority/Team events and delays (S88-PO-3 — spec 023)**: inclusion of all actionable events, overdue check-ins and overdue trainer follow-ups, and the distinction between client delays and trainer delays are Progress/Coaching backend and spec work in spec 023. 032 shows the permitted UX states and asserts no scoring or performance effect.
- **Package terms and payment method (S88-PO-4 — spec 009)**: authoring, per-offer versioning and storage of explicit package terms, and any payment-method data or rule, belong to spec 009. 032 renders the authored versioned terms and the date/package-only payment surface; it does not implement or promise backend changes.
- **Finding 8**: "I believe Intake is assigned after registration approval, not subscription activation. Verify specs and code, clarify terminology and prevent circular dependencies." Intake timing is Luna backend/spec work; 032 asserts no lifecycle rule.
- **C18 (S88-PO-1)**: the 028 expiry evaluator schedule (daily 08:00 Africa/Cairo architect default, PO may veto) and per-recipient dismissal of F15 form alerts are Luna/028 backend work; the WO shell keeps the StaffNotifications bell with a Liquid Glass notification panel in the S87-PO-5 scope, Sales excluded per 028 FR-009. 032 references these without specifying backend behaviour.
- **OPEN PO decision C23 only**: listed in Clarifications and in the Analyze PO-DECISION-NEEDED list; no route behaviour is chosen here. C12 is DECIDED by S88-PO-3, C17 by S88-PO-2 and C18 by S88-PO-1. S88-PO-4 authorises the local Lifter1/lime preview and keeps the constitution VIII amendment a DRAFT pending explicit PO `merge at <sha>`; deploy/merge gates are unchanged.

### Out of scope

- New business features.
- Permission or RLS changes.
- Real client data.
- React Native or Expo for the web platform.
- Production deployment within this spec.
- Legacy-data handling.

## Success Criteria

- **SC-001** No valid authorized route returns 404 on the empty dataset, for any role.
- **SC-002** No inert or missing navigation entries. Every role reaches all its permitted top-level areas in at most 2 interactions, on desktop and on mobile.
- **SC-003** 100% of token pairs and workspace-brand pairs pass WCAG 2.2 AA in both themes. Audited routes have no serious or critical axe violations.
- **SC-004** 100% of redesigned routes match their approved mockup, per architect sign-off with side-by-side evidence.
- **SC-005** All routes meet the PO-approved performance budgets, and all motion honors reduced-motion.
- **SC-006** No regressions in the functional, authorization and existing CI suites.
- **SC-007** The PO approves each portal at its checkpoint, and approves the final product after local exploration.
- **SC-008** The desktop rail shows exactly the ten S87-PO-8 items in four approved groups, Reports is only a Revenue tab, the Food Library destination with its two tabs sits between Exercise Library and Packages (architect ruling R5), and mobile navigation matches C2 with seven destinations under More (architect ruling R5), with no Reports/Payments/Approvals sidebar entry. (FR-061, FR-062)
- **SC-009** 100% of glass surfaces are inside the S87-PO-5 scope list; every other surface is solid Lifter1 and the ADR-0001 glass gates still pass. (FR-063)
- **SC-010** 100% of colours, including shader colours, are approved tokens; typography, dark-capture canvas and font-loading checks pass; no independent palette, hardcoded colour, unapproved font, unauthorized glass, unnecessary external font/CDN/tracker or asset request appears, while Supabase and approved platform requests remain allowed. (FR-064)
- **SC-011** Every FR-065 component is implemented with original source, path, status, adaptation and visual evidence in the integration report; none is registry-only or a generic approximation, and none was replaced or simplified without explicit PO approval. (FR-065)
- **SC-012** Short answer, long answer, MCQ and other supported question types are editable with configuration controls; no scheduling semantics are asserted by 032. (FR-066)
- **SC-013** Exercise details and workspace overrides open in a desktop dialog and a full-screen mobile editor. (FR-067)
- **SC-014** New Template opens Workout Lab in template-creation mode with save/versioning controls. (FR-068)
- **SC-015** Packages are read-only, use the actual Coin Plan Picker, preserve actual terms and WO permissions, and show the commission rate. (FR-069)
- **SC-016** Login uses the actual Smoke Login, Forgot Password is visible, and no unauthorized authentication flow exists. (FR-070)
- **SC-017** A complete Nutrition PDF, respecting approved workspace branding, is available alongside the Workout PDF via browser Print / Save as PDF. (FR-072)
- **SC-018** Fit Force images are used only as functional references; no Fit Force visual style is copied, and creative freedom stays within the approved Lifter1 identity. (FR-073, FR-074)
- **SC-019** Revenue offers This Month with 7D / 30D / 90D and calendar-month accounting reports, WO commissions appear by package only, the owner greeting is Ahmed Kamal / "Ahmed", the production leaderboard stays in navigation and empty, and strings are presented for PO copy approval at localhost. (FR-075, FR-078)
- **SC-020** The PO completes a localhost walkthrough of every screen, dialog and supported create/edit flow in both themes and languages; the integration report proves every mandatory component, missing backend functionality is recorded honestly rather than simulated, and no PR or merge precedes final acceptance. (FR-076)
- **SC-021** Every item in §Dependencies on other lanes is referenced without specified backend behaviour, C23 is labelled OPEN with no inferred approval, and C12 (S88-PO-3), C17 (S88-PO-2) and C18 (S88-PO-1) are labelled DECIDED. (FR-077)
- **SC-022** The forms surface shows the six configurable properties with check-ins on the same rules surface, Priority/Team distinguishes client from trainer delays without a scoring claim, recurrence reads fixed + one open, Packages show authored versioned terms and date/package-only payment; local Lifter1 preview is available while the constitution amendment stays DRAFT pending explicit PO merge-at-SHA, and 015/023/009 backend behaviour is not asserted. (FR-079)

## Assumptions

- The existing synthetic seed fixtures can be extended to the four dataset states.
- Reference sites that block automated browsing are replaced by available alternatives, and the replacement is logged.
- Paid or key-protected services, such as reference APIs, are used only after the PO approves access.

## S88 Phase 1 implementation amendment (P1 only)

Authority: S88-PO-7, S88-PO-8 and S88-PO-9, copied verbatim in [`decisions/s88-po-7-9.md`](decisions/s88-po-7-9.md). The Base44 reference at `D:/neck vid/6b11b7378abdff445ab7e0a3` supersedes Lifter1 mockups and all previous visual/mockup direction for this redesign. FitForce is the Labs layout reference, styled with Base44 taste. PO-8 sets EN to Inter Tight headings/display + Inter body, and AR to Thmanyah Sans. No font CDN is authorized. PO-9 restores `frontend-design`, `emil-design-eng`, `apple-design`, `motion-design`, and `genjutsu` for craft, interaction, motion and polish; agents must report actual skill usage. The PO-7/8 skipped components remain excluded: Product Tour, Reward Card, Number Ticker 08, Spider ASCII art. Phase-1 selected component intent comes from `C:/Users/NEW LAP/.lifter/p9/s88/po7/PO7-PLAN.md` §2; skipped items remain excluded.

Every FR below is design-only and states the boundary: **no new backend, permissions or product behaviour**. Evidence for each requirement is a side-by-side comparison against the Base44 reference, except the mobile navbar's direct 21st port evidence and Home's LIFTER-data-only constraint. Preserve existing approved functionality and permissions. This amendment does not authorize implementation before Analyze or the PO stop gate.

### Phase 1 requirements

- **FR-080 (P1-TOKENS)** Tokens, typography and background: apply the Base44 visual reference, its light/dark token and glass treatment, PO-8 fonts, and 21st Shader Art as the SaaS background; honor reduced motion with a static frame. Define and enforce the Base44 class contract from the reference/PO decisions rather than inventing classes. Compare token/font/background samples side by side with Base44. **Boundary: no new backend, permissions or product behaviour.**
- **FR-081 (P1-SHELL)** Shell: Base44 sidebar with collapse option, glass top bar, Expanding Search Dock, Avatar Notifications and Notification Panel. Preserve the existing LIFTER navigation, notification meaning and authorization; only visual structure/component treatment changes. Evidence is side-by-side with Base44. **Boundary: no new backend, permissions or product behaviour.**
- **FR-082 (P1-PRIMITIVES)** Shared reusable primitives: matched Dark/Light-only theme switcher and EN/AR switcher; Alert Notification; Alert Dialog; Publish Button; Animated Nav Tabs; Expiring Badge; Glass Date Picker; Day Picker; Password Strength Input. Use the PO-selected sources and intended contexts recorded in decision record/PO7 plan §2; no System theme. Evidence is side-by-side with Base44 for matching surfaces, plus source/component comparison for the ports. **Boundary: no new backend, permissions or product behaviour.**
- **FR-083 (P1-MOBILENAV)** Mobile navigation: faithfully port the PO-selected 21st.dev Liquid Glass Navbar, replacing the rejected current implementation, with its visual and interaction treatment adapted only to existing LIFTER navigation. Evidence includes direct port comparison and side-by-side Base44 shell comparison. **Boundary: no new backend, permissions or product behaviour.**
- **FR-084 (P1-HOME)** Home: reproduce Base44 Overview visual composition with LIFTER data only; bind only existing LIFTER data and approved actions, and omit Base44-invented functionality/data. Evidence is side-by-side with Base44 using LIFTER data. **Boundary: no new backend, permissions or product behaviour.**
- **FR-085 (P1 component adoption; PRIMITIVES, SHELL, HOME)** Adopt the Section A components in [`decisions/s88-po-10-component-adoption.md`](decisions/s88-po-10-component-adoption.md): PRIMITIVES—Loading Button, Motion Copy Button, Inline Edit, a gesture layer on existing ResponsiveDialog, and Empty State Kit details in existing `States.tsx`; SHELL—Ghost 404 in `app/not-found.tsx` and the matching `error.tsx` retry visual family; HOME—Stats Chart Tabs in the existing RevenueChart slot and Donut in PlanMix. Keep existing data and behavior, use the existing LIFTER visual/tokens, and preserve accessibility, RTL, theme and reduced-motion requirements. **Boundary: no new backend, permissions or product behaviour; valid empty pages never 404 (SC-001).** Section B is reference-only for later lanes and creates no tasks; Sections C/D record library-only and rejected items.

### Phase 1 measurable success criteria and scenarios

- **SC-023 (FR-080)** All sampled tokens, font roles, background frame and class-contract examples in the evidence set are compared side by side with Base44; EN/AR font mapping matches PO-8; reduced-motion capture is static.
- **SC-024 (FR-081)** All five specified shell elements are present and visually compared side by side with Base44; every navigation destination and notification action remains an existing LIFTER action.
- **SC-025 (FR-082)** All nine primitive categories are represented by reusable components; theme offers exactly Dark and Light, locale exactly EN and AR; each source and side-by-side evidence is recorded.
- **SC-026 (FR-083)** Mobile navbar evidence demonstrates the actual selected 21st port and side-by-side comparison; no new destination or action is introduced.
- **SC-027 (FR-084)** Every Home metric/chart/list is backed by an existing LIFTER data source; no Base44-only data or behavior appears; side-by-side evidence is recorded.
- **SC-028 (FR-085)** 100% of the eight Section A components are placed in their specified existing slots/files and pass lane acceptance checks (existing behavior and permissions unchanged, a11y/RTL/light-dark/reduced-motion verified); Home charts use only existing LIFTER data, and valid empty routes continue to render their empty states rather than 404. Record source, adaptation and rendered evidence for each component.

1. **Given** the Base44 reference and PO-8 font decision, **when** the token/background samples are inspected, **then** the approved font mapping and reference treatment are evidenced side by side, with a static reduced-motion frame.
2. **Given** an existing LIFTER user, **when** the shell is rendered, **then** the sidebar collapse, glass top bar, search dock, avatar notifications and notification panel match the Base44 visual reference without changing permissions or behavior.
3. **Given** a shared primitive consumer, **when** theme, locale or any selected primitive is rendered, **then** it is reusable, follows the selected source and has side-by-side evidence; only Dark/Light and EN/AR are offered.
4. **Given** a mobile viewport, **when** the bottom navigation is rendered, **then** it is a faithful selected 21st port adapted to existing LIFTER navigation and evidenced against its source and Base44 shell.
5. **Given** Home populated with LIFTER data, **when** it is compared to Base44 Overview, **then** its visual structure is evidenced side by side and every displayed value is sourced from LIFTER.

### Supersession and clarification

This scope supersedes conflicting earlier visual direction and the following requirement portions/IDs: **FR-015, FR-016, FR-020, FR-021, FR-023, FR-025, FR-026** insofar as they require prior directions/mockups, generic token/radius/shadow values, System theme, or earlier visual/material decisions; **FR-031** insofar as it prescribes a different shell/mobile navigation appearance; **FR-034** insofar as its generic dashboard appearance conflicts with Base44 Overview; **FR-065** insofar as its earlier selected-component inventory conflicts with this PO-selected Phase-1 component list. **SC-004** is superseded for this redesign by Base44 side-by-side criteria SC-023–SC-027; **SC-007** is superseded for Phase 1 by PO-9's Foundation/Shell/Home-first approval gate and stop-before-other-lanes rule. FR-022, FR-030 and SC-003/SC-005/SC-006 remain applicable where not in conflict, including WCAG 2.2 AA contrast, preservation of behavior/permissions, regression and reduced-motion gates. These IDs remain applicable outside the conflicting portion and outside this Phase-1 authorization. FR-052/T080 critique requirement is replaced for this amendment by docs-only Spec Kit Analyze; no implementation-lane critique/launch is authorized here.

**Clarifications session — 2026-12-03, PO register:** Base44 supersession, Phase 1 order/stop, fonts, restored skills, skipped items, and component list are decided by PO-7/8/9 sources above. No open ambiguity is asserted for the enumerated Phase-1 requirements. Details not specified by those sources (including unspecified component behavior, Base44 class names not legible from the supplied reference, and later screen behavior) are not inferred; see PO-DECISION-NEEDED in the report. Explicit later-phase gates only: Login Task 01; Labs (FitForce resizable split panes + Base44 taste); Clients; Overview/finance; remaining screens. Their PO-7 text is reproduced in `tasks.md`; they are not Phase-1 implementation scope.
