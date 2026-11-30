# Feature Specification: P9 — Design System & Portal Experience Overhaul (DSPEO)

**Feature Branch**: `s79-032-dspeo`
**Created**: 2026-11-30
**Status**: Draft. Phases 0–6 are specified; the portal implementation modules (Phases 8–10) are appended after their approval gates (see plan.md §Gates).
**Authority**: S79-PO-10 (D1–D5), S79-PO-11 (proposal), S79-PO-12 (approval); rulings S78-R120 and S78-R121. Defect register: `~/.lifter/backlog/redesign-roadmap.md` (RD-01..RD-11).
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

  Combining tools is allowed when each tool has a justified, non-overlapping role and the route stays within the FR-014 budgets.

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

## Assumptions

- The existing synthetic seed fixtures can be extended to the four dataset states.
- Reference sites that block automated browsing are replaced by available alternatives, and the replacement is logged.
- Paid or key-protected services, such as reference APIs, are used only after the PO approves access.
