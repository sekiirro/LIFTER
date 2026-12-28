> Lab adoption note (2026-12-22): Historical design guidance in this document is superseded by `docs/lifter-design-v5/` for Lab design work. Functional behavior, tenant customization, backend, security, business requirements and historical evidence remain in force; this note does not change deployed defaults.

# PRE-DESIGN AUDIT: P15W WO Leaderboard (`/workspace-leaderboard`, `/workspace-leaderboard/review`), W9, G-AUD

Governance v3.0.0 @ fe7306f. Base s91-ui e5891e1b. Written from spec `024-client-leaderboard` (FR-001..FR-004, FR-008, FR-010..FR-014, FR-019..FR-029, FR-038..FR-041, SC-004, SC-009, SC-010, clarifications S55-024-Q11..Q14, S57-PO-6/-12), `lib/leaderboard/{authorization,projection,service}.ts` and the two routes' server code read for BEHAVIOUR only (page.tsx gates, actions.ts, workspaces.ts, ApproveForm decision/generate status mapping), INVENTORY.md rows `/workspace-leaderboard` and `/workspace-leaderboard/review`, FUNCTIONAL-DECISIONS.md (no Leaderboard row), PO/architect records (S55-PO-3 Q5/Q8/Q9, S55-PO-11 month label, S93-PO-13/-16, AR-P14W-1 "leaderboard = P15", AR-W9-2). The existing design (layout, components, styling, CSS module) was NOT inspected and is not carried over.

## 1. Functional audit

### Routes, gates and roles

| route                           | gate                                                                                           | roles                                                                                                                                                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/workspace-leaderboard`        | `role !== null`; `canViewWorkspaceLeaderboard` (PO, or active membership in the workspace)     | any staff role: platform_owner, workspace_owner, trainer, sales (FR-027). Client sessions never reach staff routes.                                                                                                                                   |
| `/workspace-leaderboard/review` | `canDecideLeaderboard` = platform_owner ONLY (FR-028, FR-003); every other role gets 404 today | **PO only**. The task brief says "WO full incl. review/approve", which contradicts FR-027/FR-028 and the server (RPC re-checks). Recorded PDN-P15W-1; implemented per spec (WO gets a distinct permission-denied state, not a control it cannot use). |

Workspace selection: `?workspace=<uuid>`; list = all workspaces for PO, the actor's active workspaces otherwise (RLS also applies); absent param = first by name; a param not in the list (foreign/invalid/array) = not-found; zero workspaces = not-found on the list route. Workspace isolation FR-001.

### Data and business rules

- Public view (`workspace_leaderboard_read`): the CURRENT APPROVED monthly ranking only, at most 5 rows, derived at read time (FR-002); entry fields are ONLY `rank` (int >= 1) and `username` (3-20 chars `[a-z0-9_.]`), plus `period_month` (YYYY-MM-01). Never scores, client ids, health values, avatars, names (FR-022..FR-024, SC-004). Opted-out clients are absent immediately; the next client is promoted (FR-008, SC-010); if all visible entries opted out the view is `empty`.
- States of a read: `available`, `empty` (no approved result: FR-004 "optional", nothing is shown), `not_permitted`, `unavailable` (read failed => error boundary, never an empty list).
- "Fewer than 5" note: when 1-4 entries are visible show how many qualify (FR-002, copy key `leaderboard.fewerThanFive`).
- Results-month label names the month of the approved result, never "this month" (S55-PO-11, `leaderboard.resultsMonthLabel`, month name localized, year in Western digits in AR, BIZ-02).
- Usernames are Latin identifiers: bidi-isolated LTR inside AR (BIZ-02/-03 spirit; existing `Bidi dir=ltr`).
- Period: monthly, one approved result at a time (FR-019/-020). No period/history selector exists in the spec or the read RPC => not built (reference "period selector" NOT adopted; PDN-P15W-2).
- Review (`leaderboard_pending_read`, PO): the pending candidate = FULL ranking of all eligible clients (up to 5000 rows, rank + username only), `publication_id` handle. FR-003/FR-020/FR-026/FR-028/FR-029: PO approves or rejects after OFF-APP WhatsApp verification; approval replaces the current approved ranking; rejection leaves it visible; decision audited server-side (FR-039/-030). The UI must not claim an outcome unless the RPC returned it.
- Decision statuses mapped to feedback: `approved`, `rejected`, `already_decided` (replay of the same decision = reported as the requested outcome), `conflict` (opposite decision won), `not_found` (stale id), `invalid_input`, `not_permitted`, `unavailable` => only approved/rejected/replay are success; everything else = generic failure, no outcome claimed. Decision comes from the submitting button; `publicationId` must be a UUID.
- Generate (`generateLeaderboardCandidateFromSpec023`, PO): "Prepare monthly leaderboard" from spec 023 data (FR-019); statuses `created`/`replayed` (success), `pending_exists` (info), `no_eligible_clients` (info), `invalid_input`/other = failure. Hidden when a pending candidate exists (unless just generated).
- After a successful decision: revalidate `/workspace-leaderboard`, `/workspace-leaderboard/review`, `/progress`; the confirmation must survive the re-render in which nothing is pending.
- Eligibility, scoring, tie-breaks (FR-010..FR-021) are backend/spec 023 data: never shown or re-derived (S55-PO-3 Q2 "don't reveal scoring mechanics").
- Copy: existing approved keys only (`leaderboard.*`); any new string is marked pending PO verification (FR-038, BIZ-01). No invented product behaviour.

### Navigation / shell

Leaderboard is a Team-submenu child in the WO shell (owner-navigation `leaderboard`, label `wo.leaderboard`). WO uses WoShell (workspace switcher => `?workspace=`); PO/trainer/sales use AppShell. The page must work in both and read the workspace from `?workspace=`. S93-PO-16: PO must open BOTH routes (no 404 for PO).

### States per route

`/workspace-leaderboard`: populated (5 rows), populated fewer-than-5 (1-4 rows + note), empty (no approved result), loading (route `loading.tsx` inside the persistent shell, NAV-01/03), error (read failure => fetch-error state with retry), not-found (foreign/invalid workspace), worst (long month name, long 20-char usernames, AR, 320 px width; 5 rows max so no pagination on the public view).
`/workspace-leaderboard/review` (PO): pending with many rows (full ranking up to 5000 => paged, never rendered all at once), pending with 1-5 rows, none pending (generate control + empty), after-generate, after-approve, after-reject, decision failure, loading, error, not-found (bad workspace), not-permitted for non-PO roles (distinct from not-found, ERR-02).

### Requirement IDs bound

GEN-01..04, DS-01..10, SK-01, CMP-01..04, REF-01, ERR-01..02, SH-01, SH-02, NAV-01..03, VER-01..08, BIZ-01..03, BIZ-07/08; spec 024 FR-001..004, FR-008, FR-019..FR-029, FR-038..FR-040, SC-004, SC-010; S93-PO-16 (PO reaches both routes); AR-P13W-6 (no link to a route the role cannot open: the Review link is PO-only).

## 2. UI-need inventory (new from-scratch design) and sourcing

Design intent: flat, no card wrapper. Public page = page header (title, results-month line, PO-only "Review" action), one ranked list of up to 5 rows (rank + username, nothing else), a quiet "N clients qualify so far" note, and the workspace picker only where the shell has no switcher. Review = header, generate control or pending ranking (paged), Approve / Reject with a confirm step.

### 21st.dev search record

- Query 1 "leaderboard ranking list top 5 with rank numbers and usernames" (component): 30672 Leaderboard Table (arihantcodes / Spectrum UI, 144 retrievals/30d; avatar + score + streak + weekly movement columns), 29452 Rank Bars (eugeneshilow, vizcn; score bars), 47487 Bump Ranking Chart (paceui; rank over time), 13063 Leaderboard Rankings (trophyso; crown medals + avatar + score), 25175 Upstash Leaderboard (elements-; gold/silver/bronze, avatar, score), 29468 Leaderboard Table (vizcn; confidence whiskers), 6549 First Place Leaderboard (shadcn-extras). Rejected for the data list: every candidate centres on avatars, scores, streaks or movement, which FR-022..FR-024 forbid (rank + username only); bump/bars need score history that does not exist. The row shape needed (rank media + title + trailing meta) is covered by the approved C55 Item.
- Query 2 "approve or reject pending monthly ranking review with confirm dialog" (component): 47773 Approval Queue (my / karaui; swipe/bulk/undo queue, 162 retrievals), 39558 AI Tool Approval (kokonutd), 47297 Tool Approval (sarmaasis), 23595 Approval Card (theshanelevine), 371 Dialog (originui), 24840 Collaborative Requests Dropdown (shadcnspace). Rejected: all are multi-item queues or agent-permission cards; the need is ONE decision on ONE publication with an irreversible-confirm step => approved C34 Alert Dialog + C41 Loading Button.
- PICKS: no new 21st port. No CUSTOM component.

| need                                                   | approved Cxx / 21st id+url / CUSTOM                            | evidence                                                          |
| ------------------------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------- |
| N1 page header, results-month subtitle, layout         | Apple DS tokens, layout only                                   | no component need                                                 |
| N2 ranked list rows (rank, username)                   | C55 Item (`components/ui/Item.tsx`, 21st 29394)                | prompt names C55; queries 1: no candidate fits rank+username-only |
| N3 rank marker (top 3 emphasis)                        | C42 animated badge (`AnimatedBadge`) / ds StatusPill on tokens | manifest C42 beUI animated badge                                  |
| N4 workspace picker (non-WO / multi-workspace)         | C42 select (`components/ui/Select.tsx`, s87 select)            | manifest C42 select; replaces the form+submit picker              |
| N5 review pager for the full ranking                   | C42 Morphing Page Dots (`MorphingPageDots`)                    | manifest C42; up to 5000 rows                                     |
| N6 approve / reject / generate buttons                 | C41 Loading Button (`LoadingButton`)                           | manifest C41                                                      |
| N7 approve / reject confirm                            | C34 Alert Dialog (`AlertDialog`, originui alert-dialog)        | manifest C34; consequential, audited, replaces auto-submit        |
| N8 decision / generate feedback                        | C42 toast (`Toast`) + `Alert` for persistent failure           | manifest C42 toast                                                |
| N9 loading skeletons                                   | R01 skeleton system (`PageSkeleton`, C49/C50)                  | existing                                                          |
| N10 error, not-found, not-permitted                    | R01 `FetchError`, C11 `GhostNotFound`, C45 `PermissionDenied`  | existing shell states (ERR-01/02)                                 |
| N11 empty state (no approved result / nothing pending) | existing `EmptyState` (C10 pattern)                            | existing                                                          |

## 3. Open items recorded before design

- PDN-P15W-1: brief says WO has review/approve; spec 024 FR-027/FR-028 and the RPC make it PO-only. Built per spec (WO sees list only, Review link hidden, `/review` = permission-denied). If the PO wants WO approval, spec + RPC change (Luna).
- PDN-P15W-2: reference "period selector": spec has one approved monthly result and no history read; not built.
- PDN-P15W-3 (copy): new strings (page subtitle/pager labels/confirm body) are NOT in the approved copy-proposal; kept to a minimum and listed in report.md as pending verification.
