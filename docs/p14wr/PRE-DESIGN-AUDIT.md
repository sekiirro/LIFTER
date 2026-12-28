> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

# PRE-DESIGN AUDIT: P14W-R WO Team period aggregates + Workforce check-in review (`/team`, `/workforce/check-ins`), W9 addendum, G-AUD

Governance v3.0.0 @ fe7306f. Base s91-ui 06ed5926 (includes P14W 5d7f8626, BE-16, BE-14). Written from: spec `027-workforce-management` (FR-004, FR-005, FR-030, FR-031, FR-032, `contracts/authorization-and-projections.md`, traceability "S93 BE-16 execution evidence"), PO records S93-PO-17 (BE16-PD-01 current Cairo calendar month; BE16-PD-02 label "Late follow-ups" / "متابعات متأخرة"), S93-PO-16 (PO opens every WO route), S92-PO-1 (Reviewed wording), S93-PO-4, AR-P14W-2 (never one total from overlapping counts), AR-W9-2, BE-16 migrations `20270108170000..` (RPC contracts read for BEHAVIOUR), `confirm_trainer_checkin_followup` migration `20270103110500`, route/lib code (`app/(app)/workforce/check-ins/{page,actions}`, `lib/workforce/checkins.ts`, `lib/team/roster.ts`) read for behaviour only. The existing design (layout, markup, styling of the check-ins table and the Team page) was NOT used as design input.

## 1. Functional audit

### Routes, roles, gates

| route                                            | rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/workforce/check-ins?workspace=&from=&to=`      | Roles Platform Owner, Trainer, Workspace Owner pass the page gate; others denied view with no existence disclosure. WO reads RPC `get_workforce_checkin_review_queue` (FR-030, workspace-scoped, `read_form_answers`, limit<=100, offset<=10000, window<=400 days); PO/Trainer read `get_trainer_checkins`. Foreign/invalid `?workspace` for WO = not-found (SOL-11). Session/transport/read failure for WO = route error boundary with retry (never PermissionDenied). RPC 42501 = not-permitted state. PO reaches the page inside the WO shell (S93-PO-16, BE-14 searchable switcher). |
| `/team?workspace=&periodStart=&periodEnd=&page=` | WO of the workspace and PO. Roster `f3_workspace_owner_roster`; period aggregates RPC `owner_team_workload_period` (PO/WO only, window<=400 days, `periodEnd>=periodStart`). Default period (S93-PO-17 BE16-PD-01): current calendar month in Africa/Cairo. Invalid period params fall back to the default. Roster failure = error boundary retry. Foreign workspace never listed.                                                                                                                                                                                                       |

### Data / business rules

- Check-in row (spec 027 FR-004/FR-005): client name, phone, platform/Telegram usernames, form schedule, submission time, follow-up deadline, form status (Scheduled/Awaiting Client/Client Overdue/Submitted), review status (Pending/Followed Up shown "Reviewed"/Late/Disputed), review time, review actor id, responsible trainer (breach-time attribution), history (`followup_history` incl. Late events). All times Cairo. Wording per S92-PO-1: "Reviewed", "Mark as reviewed", "Reviewed at"; AR "اتراجع / علّم إنه اتراجع / وقت المراجعة".
- FR-030: same-workspace WO may complete a follow-up review; the immutable transition records the actual actor; NO trainer completion points/credit; the -0.50 late penalty, breach-time Trainer attribution, dedupe and PO-only dispute/ledger rules are unchanged. Completion is only possible for rows with form_status Submitted and review status not already Reviewed. RPC is idempotent (a second call returns the same transition id; the UI treats a pre-reviewed row as already recorded). A revoked workspace/assignment returns not_permitted (42501): stale state.
- Disputes (PO only, FR-004): list/resolve unchanged and never shown to WO.
- FR-032 aggregates, per staff member and period: completed plans, late plans, completed follow-ups, late follow-ups, reported separately with scope labels (`plan_deliveries + workforce_plan_delay_events`, `weekly_checkin_assignments + followup_history`). Counts overlap by construction (a late item can also be completed): NEVER render a combined total or a single percentage (AR-P14W-2, BIZ-04 counts not %). Unavailable aggregate = "Unavailable", never zero. Label "Late follow-ups / متابعات متأخرة" (BE16-PD-02).
- i18n: EN professional, AR Egyptian colloquial, Western digits, no English in AR.

### Actions / permissions

| action                                                                        | rule                                                                   |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| view review queue / filter by form status, review status / window / load more | WO(own workspace), PO, Trainer; read-only                              |
| mark as reviewed (confirm dialog, loading, success/failure, stale)            | WO/PO/Trainer in an active workspace; actor recorded; no points for WO |
| change period on `/team`                                                      | WO/PO; URL-synced; <=400 days                                          |
| resolve/list disputes                                                         | PO only                                                                |

### States (both routes)

populated; empty (no check-ins in window / no staff other than owner); loading (route `loading.tsx` in the persistent shell); error (retry); not-found (foreign workspace); not-permitted; stale (row reviewed elsewhere or access lost mid-action); worst (long AR/EN names, >100 check-ins with load more, 8+ staff, null aggregates, large counts).

### Requirement IDs

GEN-01..04, DS-01..10, SK-01, CMP-01..04, REF-01, ERR-01..02, SH-01..02, NAV-01..03, VER-01..08, BIZ-01..03, spec 027 FR-030, FR-032, S93-PO-16/17.

## 2. UI-need inventory and sourcing

### 21st.dev search record (magic MCP `search`, no code retrieved)

- Q1 "check-in review queue list with mark as reviewed action and status badges": 47773 Approval Queue (@my, imported karaui, 9 installs; ALREADY the approved C43, vendored), 45648 Badge task-status (mahmoudilyan), 25394 Status (diceui, 128 installs), 29345 List Group Badge (uiable), 49008 Run check (aadixc0de), 20077 Message Draft (tool-ui). Rejected: C43 is scoped to P09 approve/reject/bulk-select with keyboard queue semantics; a check-in review has one forward action (Mark as reviewed), no reject, no bulk; adopting it would add unused semantics and the manifest binds C43 to P09. Badge/status lists (45648, 25394, 29345) duplicate the DS `StatusPill` (approved DS primitive) and C42 animated badge.
- Q2 "month period selector with previous next arrows reporting range": 35052 Date Range Picker (kuratlielia, 33 installs, presets incl. This month/Last month, two-month range), 25129 Two-Month Range Picker (cnippet-dev), 18662 Range Calendar (heroui), 29215 Traffic Range Switcher (olewandowski1, dropdown range), 2702 Multiple months range (shadcn), 28336 Pagination with Arrows (sean0205). Rejected: calendar range popovers are a heavy dependency for a bounded month stepper (FR-032 default = one calendar month; no arbitrary-range product decision exists); the stepper is two Apple DS Buttons around a label, no component need.
- PICKS: no new 21st port; no CUSTOM component. Everything is an approved manifest component or an Apple DS foundation primitive.

| need                                                                     | approved Cxx / 21st / CUSTOM                                                   | evidence                                                       |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| N1 page header, layout, summary counts                                   | Apple DS tokens (layout only)                                                  | none needed                                                    |
| N2 queue tabs: Needs review / Reviewed / Late / All                      | C35 Animated Navigation Tabs (`AnimatedNavTabs`)                               | manifest C35 "tabs where IA uses tabs"                         |
| N3 queue rows (client, trainer, times, statuses, trailing action)        | C55 Item (`components/ui/Item.tsx`)                                            | S93-PO-11 addition used by P10W/P14W for flat feed/roster rows |
| N4 status pills                                                          | DS `StatusPill`                                                                | DS primitive                                                   |
| N5 form-status filter, window                                            | C42 select (`Select`) / DS `SegmentedControl`                                  | manifest C42; DS primitive                                     |
| N6 mark-as-reviewed button                                               | C41 Loading Button                                                             | manifest C41 "every save/submit"                               |
| N7 confirm review                                                        | C34 Alert Dialog (`AlertDialog`)                                               | manifest C34; same C34 -> C41 pattern as P15W review           |
| N8 success/failure/stale feedback                                        | C42 toast-save (`ToastSave`)                                                   | manifest C42; stale = refresh action                           |
| N9 load more                                                             | DS `Button` / C42 MorphingPageDots not needed (cursor-less offset append)      | DS primitive                                                   |
| N10 loading                                                              | R01 `PageSkeleton`, C09 skeleton animation                                     | existing                                                       |
| N11 error/not-found/not-permitted                                        | R01 ErrorState, C11 GhostNotFound, C45 PermissionDenied, `Alert`               | existing shell states                                          |
| N12 team period stepper + label                                          | DS `Button` (icon) + text                                                      | search Q2 record above                                         |
| N13 team period aggregates (4 separate metrics + scope labels per coach) | C55 Item rows + DS `StatusPill`, @container grid (same roster pattern as P14W) | no component need                                              |
| N14 PO dispute list/resolve (unchanged function)                         | C55 Item rows + existing ConfirmDialog (resolve form)                          | out of FR-030 scope; behaviour unchanged                       |

## 3. Open items

- PO-DECISION-NEEDED: none (S93-PO-17 answers period default and label; FR-030/FR-032 contracts approved).
- BACKEND-GAP-1 (Luna, carried): no WO-authorised read of Sales late work; Sales rows show role only.
- BACKEND-GAP-2 (Luna): `owner_team_workload_period` reads `get_trainer_checkins_workspace_internal(...,10000,0)`; counts for windows with >10000 check-ins would truncate (not reachable in a monthly window today).
