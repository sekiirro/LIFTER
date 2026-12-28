> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

# S88-PO-10 — component adoption decision

**PO source (byte-exact):** [`s88-po-10.verbatim.txt`](s88-po-10.verbatim.txt). **Architect decision:** `C:/Users/NEW LAP/.lifter/p9/s88/po7/COMPONENT-ADOPTION.md`, 2026-12-03. This record applies Sections A–D as follows.

## A. Phase-1 scope (FR-085)

| Lane       | Component and placement                                                                                                                                                                                                                             | Integration boundary                                                                                                                                                |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PRIMITIVES | Loading Button: shared save/submit button; Motion Copy Button: shared copy affordance; Inline Edit: shared inline editor; Sheet: gesture layer on the existing `ResponsiveDialog` bottom variant; Empty State Kit details in existing `States.tsx`. | Retain existing behaviors and primitives; the sheet remains Radix Dialog-based with focus, aria and safe-area handling; inline validation uses existing form logic. |
| SHELL      | Ghost 404 at `app/not-found.tsx` and the matching visual family for the `error.tsx` retry state.                                                                                                                                                    | Only real not-found routes; valid empty pages never 404 (SC-001).                                                                                                   |
| HOME       | Stats Chart Tabs in the existing RevenueChart slot; Donut in the existing PlanMix slot.                                                                                                                                                             | Existing LIFTER collections/package data only; no recharts (visx/hand-rolled SVG per S85-PO-1); preserve Arabic time-axis and package-name rules already specified. |

Boundary for all rows: **no new backend, permissions or product behaviour; valid empty pages never 404 (SC-001)**. These are the Phase-1 adoption decisions; they do not add product features or authorize implementation beyond existing lanes/gates.

## B. Later-lane candidates — reference list only; no tasks

These are pre-approved candidates for consideration in their named future lanes, not current authorization to implement. No tasks are created for them here.

| Component / group                                                                 | Future lane or screen                                                                                   | Constraint / note                                                                     |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Approval Queue; Filter Toolbar; Invoice History Table; Orders Table vs Data Table | Approvals/Forms; Clients, Payments, Priority, Registration links; Payments/client billing; Clients list | For Clients list choose one table, not both.                                          |
| Metric Trend Chart; summit-chart                                                  | Revenue/Reports                                                                                         | Choose one; verify RTL/dependencies, no recharts.                                     |
| Apple Activity Ring; Tracker Card; Heat Calendar                                  | Nutrition Lab/Client Progress; Nutrition Lab; Client Progress                                           | Reduced motion; LTR time axis where noted.                                            |
| Timeline; Presence Avatars; Feedback Rating Card; Image Comparison; Pricing Card  | Client details; Team/client assignment; client portal forms; Client Progress; client portal             | Respect existing form types, permissions, authorized avatars and Latin package names. |
| Phone Input; Share Link Input Group; Multi-Select Combobox                        | Add Client/registration; Registration links; Forms targets/tags                                         | Egypt first/no remote flags; combobox requires accessibility audit.                   |
| Progress, Pagination, Spark Table, Leaderboard Podium, Notice Bar, Page Header    | Respective future screens                                                                               | Adopt only if it fits Base44 and the named screen.                                    |
| Radial Progress, Kpi Counter, Illos Stats Card                                    | Reference only                                                                                          | Existing StatCard/monthly-target define the look.                                     |
| Animated Sidebar                                                                  | SHELL reference only                                                                                    | Collapse mechanics only if the shell rail is weak.                                    |

## C. Library-only (kept, not placed)

- API Key Field: no LIFTER spec has a user-visible API key or secret; retain for a possible future integrations/settings feature.
- Hold to Confirm: Publish Button already owns the hold interaction.
- Error 500: its serif treatment conflicts; `error.tsx` follows the Ghost 404 family instead.
- Peak Chart, Fitness Bento, Activity Card and Workout Card: visual references only; exercise/food cards remain first-party.
- Adaptive Sheet as a full component: superseded by the Phase-1 gesture layer on existing `ResponsiveDialog`.

## D. Rejected

- Traffic Range Switcher, Revenue Bar Chart, Charts & KPI Cards: use recharts, conflicting with the visx decision; visual reference only.
- Language Switcher Pill: PO dropped it.
- QR Code: no supporting spec.
