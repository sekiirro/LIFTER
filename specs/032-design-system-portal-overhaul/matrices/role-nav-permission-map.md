# Role Navigation & Permission Map (P9 FR-009 / T008)

**Document path**: `specs/032-design-system-portal-overhaul/matrices/role-nav-permission-map.md`  
**Authority**: S79-PO-10 (D1–D5), S79-PO-12 (P9 program approval), S78-R121, spec 032 FR-009 / FR-031.  
**Baseline commit**: `13b064405e9e5ce2daec8c3a1f9331869e6b7697` (origin/main).  
**Input sources**: `~/.lifter/runs/s79-luna-routeaudit/findings.md`, `~/.lifter/backlog/redesign-roadmap.md` (RD-01..RD-11).

---

## 1. Roles & Multi-Role Resolution

LIFTER defines five primary user roles across the platform:

1. **Platform Owner (`platform_owner`)**: System-wide administrative and operational authority, tenancy manager, catalog creator, quality auditor, and payroll authority.
2. **Workspace Owner (`workspace_owner`)**: Tenant-level manager with permissions for client approvals, staff coaching, branding, reporting, and form assignments within assigned workspaces.
3. **Trainer (`trainer`)**: Coaching staff member managing assigned clients, workout/nutrition delivery, exercise library contributions, check-ins, and intake forms.
4. **Sales (`sales`)**: Commercial staff member managing client registration links, payment receipts, and viewing sales performance projections.
5. **Client (`client` / `actor.role === null`)**: End-user client viewing assigned plans, recording measurements, submitting forms, and viewing subscription status.

### How Multi-Role Users Resolve Today

The current architecture resolves roles and prevents multi-role ambiguity through database constraints and actor mapping:

1. **Single Staff Role Constraint in Database**:
   - `staff_profiles` enforces `user_id uuid primary key references auth.users(id)` with `role public.staff_role not null` (`supabase/migrations/20261027120000_tenancy.sql:4-8`).
   - A staff member can only have exactly one row in `staff_profiles` and therefore exactly one staff role.

2. **Dual-Identity Prevention (Staff vs. Client)**:
   - Database triggers strictly prohibit an auth user from holding both a staff profile and a client record:
     - `guard_account_identity_kind()` raises `identity_kind_conflict` (`23514`) if a staff profile is created for an existing client (`supabase/migrations/20261031121000_client_accounts_model.sql:201-208`).
     - `guard_client_signup_insert()` and `check_client_signup_integrity()` reject client registration if a `staff_profiles` row exists (`supabase/migrations/20261031121000_client_accounts_model.sql:224-230, 246-248`).

3. **Multi-Workspace Memberships**:
   - Staff users may belong to multiple workspaces via `workspace_memberships` (`supabase/migrations/20261027120000_tenancy.sql:18-25`).
   - In `lib/auth/actor.ts:5-20`, `actorFromRows` filters unrevoked memberships (`revoked_at === null`) into `actor.activeWorkspaceIds`.

4. **Runtime Actor Resolution**:
   - `loadActorRows` in `lib/auth/actor.ts:23-40` executes:
     `client.from('staff_profiles').select('role').eq('user_id', userId).maybeSingle()`
   - If a staff record exists, `actor.role = staff.role`. If no staff record exists, `actor.role = null` (representing a Client).

5. **Shell Navigation Role Resolution**:
   - In `app/(app)/layout.tsx:17-26`, `navigationRole` is mapped:
     - `platform_owner` -> `'platform_owner'`
     - `trainer` -> `'trainer'`
     - `workspace_owner` -> `'workspace_owner'`
     - `null` -> `'client'`
     - `sales` -> `null` (Sales receives no shell navigation)
   - In `lib/design/navigation.ts:34-38`, `getNavigation(role)` returns `{ status: 'defined', items: NAV_CONFIG[role] }` only for `'trainer'` and `'client'`. For `'platform_owner'`, `'workspace_owner'`, and `'sales'`, it returns `{ status: 'needs-decision', role }`, resulting in empty shell navigation rails (`components/shell/AppShell.tsx:71-81`).

---

## 2. Per-Role Route & Permission Matrices

Each table lists every page route under `app/` that the role may reach, including server-side guards, data dependencies, empty-data behavior, and available creation actions.

### 2.1 Platform Owner (`platform_owner`)

Total reachable non-showcase routes: **36** (31 functional application routes, 3 public/auth routes, 2 shared client notices).

| Route                                 | File Path                                               | Server Guard / Permission Check                                                                               | Data Needed                                        | Current Behaviour on Empty Data                                                      | Creation Actions & Permission Gate                                                                           |
| ------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `/`                                   | `app/(app)/page.tsx`                                    | `requireActor()` (`app/(app)/page.tsx:11`)                                                                    | None (reads locale cookie)                         | Renders raw link list (`app/(app)/page.tsx:15-60`)                                   | None                                                                                                         |
| `/workspaces`                         | `app/(app)/workspaces/page.tsx`                         | `actor.role === 'platform_owner'` (`app/(app)/workspaces/page.tsx:9`)                                         | Workspaces list (`workspaces` table)               | Renders empty workspace list with creation form                                      | `createWorkspaceAction` gated by `manage_workspaces`; membership grant/revoke gated by `manage_staff_access` |
| `/packages`                           | `app/(app)/packages/page.tsx`                           | `actor.role === 'platform_owner'` (`app/(app)/packages/page.tsx:19`)                                          | Workspaces, package catalog and versions           | Renders empty state (`packages.noWorkspace` line 36)                                 | Create/publish package version gated by `set_package_pricing`                                                |
| `/branding`                           | `app/(dashboard)/branding/page.tsx`                     | `actor.role` not null (`app/(dashboard)/branding/page.tsx:28`) & `filterBrandingWorkspaces`                   | Workspaces, branding publication / draft           | `notFound()` if 0 workspaces (`app/(dashboard)/branding/page.tsx:39`)                | Update draft, publish branding gated by `manage_branding`                                                    |
| `/catalog-variations`                 | `app/(app)/catalog-variations/page.tsx`                 | `!actor.role` notFound (`app/(app)/catalog-variations/page.tsx:19`) & `authoringWorkspaces`                   | Workspaces, global exercise catalog                | Renders `EmptyState` (`catalog.videoVariationNoWorkspace` line 38)                   | Attach video variation gated by `coaching_work` / PO                                                         |
| `/check-ins`                          | `app/(app)/check-ins/page.tsx`                          | `roleHasCapability(actor.role, 'assign_intake_form')` (`app/(app)/check-ins/page.tsx:26`)                     | Workspaces, intake form configuration              | `notFound()` if 0 workspaces (`app/(app)/check-ins/page.tsx:36`)                     | Configure check-in form gated by `assign_intake_form`                                                        |
| `/clients`                            | `app/(app)/clients/page.tsx`                            | `roleHasCapability(actor.role, 'coaching_work')` (`app/(app)/clients/page.tsx:61`)                            | Workspaces, client directory rows                  | Renders `EmptyState` if 0 workspaces (line 97); `NoResults` if 0 clients (line 240)  | Filter/search directory                                                                                      |
| `/clients/[clientId]`                 | `app/(app)/clients/[clientId]/page.tsx`                 | `isUuid(clientId)` line 22 & `coaching_work` line 25                                                          | Client profile, client notes, goal                 | `notFound()` if client ID does not exist (line 39)                                   | Create client note, update goal gated by `coaching_work`                                                     |
| `/clients/[clientId]/progress`        | `app/(app)/clients/[clientId]/progress/page.tsx`        | `isUuid(clientId)` line 30 & `coaching_work` line 33                                                          | Client progress measurements, timeline             | `notFound()` if client does not exist (line 42, 45)                                  | `correctMeasurementAction` gated by `coaching_work`                                                          |
| `/exercise-library`                   | `app/(app)/exercise-library/page.tsx`                   | Role in `['platform_owner', 'workspace_owner', 'trainer']` (`app/(app)/exercise-library/page.tsx:98`)         | Exercise catalog search results                    | Renders empty search results list (line 201)                                         | Navigates to `/exercise-library/new`                                                                         |
| `/exercise-library/new`               | `app/(app)/exercise-library/new/page.tsx`               | Role check line 29; scope='global' permitted for PO line 40                                                   | Workspaces (for workspace scope) or global catalog | `notFound()` if workspace scope and 0 workspaces (line 72); renders for global scope | Create exercise definition in global catalog gated by PO                                                     |
| `/exercise-library/[exerciseId]`      | `app/(app)/exercise-library/[exerciseId]/page.tsx`      | Role check line 47 & `UUID.test(exerciseId)` line 53                                                          | Exercise details, media, alternatives              | `notFound()` if exercise ID missing (line 118)                                       | Attach media, update exercise metadata                                                                       |
| `/exercise-library/[exerciseId]/edit` | `app/(app)/exercise-library/[exerciseId]/edit/page.tsx` | `actor.role === 'platform_owner'` (`app/(app)/exercise-library/[exerciseId]/edit/page.tsx:30`)                | Exercise definition, alternatives                  | `notFound()` if exercise ID missing or inactive (line 36, 38)                        | Edit global exercise definition gated by PO                                                                  |
| `/forms`                              | `app/(app)/forms/page.tsx`                              | `roleHasCapability(actor.role, 'author_forms')` (`app/(app)/forms/page.tsx:17`)                               | Workspaces list (`workspaces` table)               | `notFound()` if 0 workspaces (`app/(app)/forms/page.tsx:27`)                         | Create form template, publish form, assign form gated by `author_forms`                                      |
| `/forms/[assignmentId]`               | `app/(client)/forms/[assignmentId]/page.tsx`            | `uuidPattern.test(assignmentId)` (`app/(client)/forms/[assignmentId]/page.tsx:24`)                            | Form assignment by UUID                            | `notFound()` if assignment not found (line 26)                                       | Submit form responses gated by assignment token/session                                                      |
| `/payments`                           | `app/(app)/payments/page.tsx`                           | `roleHasCapability(actor.role, 'record_payment')` (`app/(app)/payments/page.tsx:25`)                          | Workspaces, payment queue items                    | Renders `EmptyState` if 0 workspaces (line 43); renders empty queue                  | Record payment receipt gated by `record_payment`                                                             |
| `/payments/[subscriptionId]`          | `app/(app)/payments/[subscriptionId]/page.tsx`          | `roleHasCapability(actor.role, 'record_payment')` line 24 & query params line 28                              | Subscription payment status and history            | `notFound()` if query params missing (line 29)                                       | Record manual payment receipt gated by `record_payment`                                                      |
| `/payroll`                            | `app/(app)/payroll/page.tsx`                            | `requireActor()` line 24; role check line 30                                                                  | Eligible employees, monthly payroll records        | Renders empty payroll manager with null totals                                       | Create salary, record bonus/deduction, approve payroll gated by PO                                           |
| `/registration-approvals`             | `app/(app)/registration-approvals/page.tsx`             | `roleHasCapability('approve_registration')` & PO/WO check (`app/(app)/registration-approvals/page.tsx:27-28`) | Workspaces, pending registrations                  | Renders `EmptyState` if 0 workspaces (line 48); renders empty queue                  | Approve or reject registration gated by `approve_registration`                                               |
| `/registration-approvals/[clientId]`  | `app/(app)/registration-approvals/[clientId]/page.tsx`  | `roleHasCapability('approve_registration')` & PO/WO line 26-28; workspace query line 32                       | Pending client registration record                 | `notFound()` if workspace missing or client invalid (line 32, 38)                    | Approve or reject registration gated by `approve_registration`                                               |
| `/registration-links`                 | `app/(app)/registration-links/page.tsx`                 | `!actor.role` notFound line 22; `generate_registration_link` line 39                                          | Workspaces, active package offers                  | Renders `EmptyState` if 0 workspaces (line 48); renders manager                      | Generate client registration link gated by `generate_registration_link`                                      |
| `/reports`                            | `app/(app)/reports/page.tsx`                            | Role check PO/WO (`app/(app)/reports/page.tsx:194`)                                                           | Workspaces, reporting aggregates RPCs              | Renders `EmptyState` if 0 workspaces (line 232)                                      | Trigger PO export CSV gated by PO (`/api/reports/po-export`)                                                 |
| `/trainer-check-ins`                  | `app/(app)/trainer-check-ins/page.tsx`                  | Re-exports `/workforce/check-ins` (`app/(app)/trainer-check-ins/page.tsx:1`)                                  | Workspaces, trainer checkins                       | Renders empty checkins list                                                          | Confirm followup, resolve dispute gated by PO                                                                |
| `/workforce/check-ins`                | `app/(app)/workforce/check-ins/page.tsx`                | Role check PO or trainer (`app/(app)/workforce/check-ins/page.tsx:34`)                                        | Workspaces, trainer checkins                       | Renders empty checkins list                                                          | Confirm followup, resolve dispute gated by PO                                                                |
| `/workforce/finalize`                 | `app/(app)/workforce/finalize/page.tsx`                 | `actor.role === 'platform_owner'` (`app/(app)/workforce/finalize/page.tsx:27`)                                | Workspaces, ended Cairo months                     | Renders empty finalize view                                                          | Finalize workforce month gated by PO                                                                         |
| `/workforce/quality`                  | `app/(app)/workforce/quality/page.tsx`                  | `actor.role === 'platform_owner'` (`app/(app)/workforce/quality/page.tsx:31`)                                 | Workspaces, monthly trainer quality records        | `notFound()` if 0 workspaces (`app/(app)/workforce/quality/page.tsx:115`)            | Record monthly quality score gated by PO                                                                     |
| `/workforce/report`                   | `app/(app)/workforce/report/page.tsx`                   | `actor.role === 'platform_owner'` (`app/(app)/workforce/report/page.tsx:35`)                                  | Workspaces, workforce report data                  | Renders empty report with null data                                                  | Log workforce dispute gated by PO                                                                            |
| `/workforce/strikes`                  | `app/(app)/workforce/strikes/page.tsx`                  | `actor.role === 'platform_owner'` (`app/(app)/workforce/strikes/page.tsx:35`)                                 | Workspaces, strike review records                  | Renders denied screen if 0 workspaces (line 42); renders empty list                  | Correct strike record gated by PO                                                                            |
| `/workspace-leaderboard`              | `app/(app)/workspace-leaderboard/page.tsx`              | `actor.role !== null` line 27 & `canViewWorkspaceLeaderboard` line 32                                         | Viewable workspaces, approved leaderboard          | `notFound()` if 0 workspaces (`app/(app)/workspace-leaderboard/page.tsx:33`)         | None (read-only leaderboard)                                                                                 |
| `/workspace-leaderboard/review`       | `app/(app)/workspace-leaderboard/review/page.tsx`       | `canDecideLeaderboard(actor)` (`app/(app)/workspace-leaderboard/review/page.tsx:28`)                          | Workspaces, pending candidate entries              | `notFound()` if 0 workspaces (`app/(app)/workspace-leaderboard/review/page.tsx:33`)  | Generate & publish leaderboard gated by `canDecideLeaderboard` (PO)                                          |
| `/workouts/print`                     | `app/workouts/print/page.tsx`                           | `revision` param line 13 & `loadAuthorizedWorkoutExportPayload` line 15                                       | Authorized workout plan revision                   | `notFound()` if revision missing or unauthorized (line 13, 20)                       | None (print export view)                                                                                     |
| `/account/status`                     | `app/(client)/account/status/page.tsx`                  | None (middleware auth required; `app/(client)/account/status/page.tsx:9`)                                     | Client status self check                           | Renders registration status                                                          | None                                                                                                         |
| `/subscription-expired`               | `app/(client)/subscription-expired/page.tsx`            | None (middleware auth required; `app/(client)/subscription-expired/page.tsx:8`)                               | Static locale copy                                 | Renders expired notice                                                               | None                                                                                                         |
| `/login`                              | `app/login/page.tsx`                                    | Public route (`middleware.ts:46`)                                                                             | None                                               | Renders sign-in form                                                                 | Sign-in, staff password reset request                                                                        |
| `/auth/recovery`                      | `app/auth/recovery/page.tsx`                            | Public route (`middleware.ts:47`)                                                                             | `token_hash` query param                           | Renders password recovery form                                                       | Set new password                                                                                             |
| `/register/[token]`                   | `app/register/[token]/page.tsx`                         | Public token route (`middleware.ts:43`)                                                                       | Registration token                                 | Renders expired/invalid state if token invalid                                       | Client registration submission                                                                               |

---

### 2.2 Workspace Owner (`workspace_owner`)

Total reachable non-showcase routes: **25** (20 functional application routes, 3 public/auth routes, 2 shared client notices).

| Route                                | File Path                                              | Server Guard / Permission Check                                                                               | Data Needed                                   | Current Behaviour on Empty Data                                                     | Creation Actions & Permission Gate                                      |
| ------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `/`                                  | `app/(app)/page.tsx`                                   | `requireActor()` (`app/(app)/page.tsx:11`)                                                                    | None (reads locale cookie)                    | Renders raw link list (`app/(app)/page.tsx:15-60`)                                  | None                                                                    |
| `/branding`                          | `app/(dashboard)/branding/page.tsx`                    | `actor.role` not null (`app/(dashboard)/branding/page.tsx:28`) & `manage_branding`                            | Active workspaces, branding publication/draft | `notFound()` if 0 workspaces (`app/(dashboard)/branding/page.tsx:39`)               | Update draft, publish branding gated by `manage_branding`               |
| `/catalog-variations`                | `app/(app)/catalog-variations/page.tsx`                | `!actor.role` notFound (`app/(app)/catalog-variations/page.tsx:19`) & `authoringWorkspaces`                   | Active workspaces, global exercise catalog    | Renders `EmptyState` if 0 workspaces (line 38)                                      | Attach video variation gated by `coaching_work`                         |
| `/check-ins`                         | `app/(app)/check-ins/page.tsx`                         | `roleHasCapability(actor.role, 'assign_intake_form')` (`app/(app)/check-ins/page.tsx:26`)                     | Active workspaces, intake form configuration  | `notFound()` if 0 workspaces (`app/(app)/check-ins/page.tsx:36`)                    | Configure check-in form gated by `assign_intake_form`                   |
| `/clients`                           | `app/(app)/clients/page.tsx`                           | `roleHasCapability(actor.role, 'coaching_work')` (`app/(app)/clients/page.tsx:61`)                            | Active workspaces, client directory rows      | Renders `EmptyState` if 0 workspaces (line 97); `NoResults` if 0 clients (line 240) | Filter/search directory                                                 |
| `/clients/[clientId]`                | `app/(app)/clients/[clientId]/page.tsx`                | `isUuid(clientId)` line 22 & `coaching_work` line 25                                                          | Client profile in workspace, notes, goal      | `notFound()` if client ID does not exist (line 39)                                  | Create client note, update goal gated by `coaching_work`                |
| `/clients/[clientId]/progress`       | `app/(app)/clients/[clientId]/progress/page.tsx`       | `isUuid(clientId)` line 30 & `coaching_work` line 33                                                          | Client progress measurements, timeline        | `notFound()` if client does not exist (line 42, 45)                                 | `correctMeasurementAction` gated by `coaching_work`                     |
| `/exercise-library`                  | `app/(app)/exercise-library/page.tsx`                  | Role in `['platform_owner', 'workspace_owner', 'trainer']` (`app/(app)/exercise-library/page.tsx:98`)         | Workspace exercise library search results     | Renders empty search results list (line 201)                                        | Navigates to `/exercise-library/new`                                    |
| `/exercise-library/new`              | `app/(app)/exercise-library/new/page.tsx`              | Role check line 29; scope forced to 'workspace' for WO line 42                                                | Active workspaces, alternative options        | `notFound()` if 0 active workspaces (`app/(app)/exercise-library/new/page.tsx:72`)  | Create workspace-private exercise gated by `coaching_work`              |
| `/exercise-library/[exerciseId]`     | `app/(app)/exercise-library/[exerciseId]/page.tsx`     | Role check line 47 & `UUID.test(exerciseId)` line 53                                                          | Exercise details, active workspaces           | `notFound()` if exercise ID missing (line 118)                                      | Attach media, add exercise notes                                        |
| `/forms`                             | `app/(app)/forms/page.tsx`                             | `roleHasCapability(actor.role, 'author_forms')` (`app/(app)/forms/page.tsx:17`)                               | Active workspaces list (`workspaces` table)   | `notFound()` if 0 active workspaces (`app/(app)/forms/page.tsx:23, 27`)             | Create form template, publish form, assign form gated by `author_forms` |
| `/forms/[assignmentId]`              | `app/(client)/forms/[assignmentId]/page.tsx`           | `uuidPattern.test(assignmentId)` (`app/(client)/forms/[assignmentId]/page.tsx:24`)                            | Form assignment by UUID                       | `notFound()` if assignment not found (line 26)                                      | Submit form responses gated by assignment token/session                 |
| `/payments`                          | `app/(app)/payments/page.tsx`                          | `roleHasCapability(actor.role, 'record_payment')` (`app/(app)/payments/page.tsx:25`)                          | Active workspaces, payment queue items        | Renders `EmptyState` if 0 workspaces (line 43); renders empty queue                 | Record payment receipt gated by `record_payment`                        |
| `/payments/[subscriptionId]`         | `app/(app)/payments/[subscriptionId]/page.tsx`         | `roleHasCapability(actor.role, 'record_payment')` line 24 & query params line 28                              | Subscription payment status and history       | `notFound()` if query params missing (line 29)                                      | Record manual payment receipt gated by `record_payment`                 |
| `/registration-approvals`            | `app/(app)/registration-approvals/page.tsx`            | `roleHasCapability('approve_registration')` & PO/WO check (`app/(app)/registration-approvals/page.tsx:27-28`) | Active workspaces, pending registrations      | Renders `EmptyState` if 0 workspaces (line 48); renders empty queue                 | Approve or reject registration gated by `approve_registration`          |
| `/registration-approvals/[clientId]` | `app/(app)/registration-approvals/[clientId]/page.tsx` | `roleHasCapability('approve_registration')` & PO/WO line 26-28; workspace query line 32                       | Pending client registration record            | `notFound()` if workspace missing or client invalid (line 32, 38)                   | Approve or reject registration gated by `approve_registration`          |
| `/registration-links`                | `app/(app)/registration-links/page.tsx`                | `!actor.role` notFound line 22; `generate_registration_link` line 39                                          | Active workspaces, active package offers      | Renders `EmptyState` if 0 workspaces (line 48); renders manager                     | Generate client registration link gated by `generate_registration_link` |
| `/reports`                           | `app/(app)/reports/page.tsx`                           | Role check PO/WO (`app/(app)/reports/page.tsx:194`)                                                           | Active workspaces, reporting aggregates RPCs  | Renders `EmptyState` if 0 workspaces (line 232)                                     | View monthly collections and installment reports                        |
| `/workspace-leaderboard`             | `app/(app)/workspace-leaderboard/page.tsx`             | `actor.role !== null` line 27 & `canViewWorkspaceLeaderboard` line 32                                         | Active workspaces, approved leaderboard       | `notFound()` if 0 workspaces (`app/(app)/workspace-leaderboard/page.tsx:33`)        | None (read-only leaderboard)                                            |
| `/workouts/print`                    | `app/workouts/print/page.tsx`                          | `revision` param line 13 & `loadAuthorizedWorkoutExportPayload` line 15                                       | Authorized workout plan revision              | `notFound()` if revision missing or unauthorized (line 13, 20)                      | None (print export view)                                                |
| `/account/status`                    | `app/(client)/account/status/page.tsx`                 | None (middleware auth required; `app/(client)/account/status/page.tsx:9`)                                     | Client status self check                      | Renders registration status                                                         | None                                                                    |
| `/subscription-expired`              | `app/(client)/subscription-expired/page.tsx`           | None (middleware auth required; `app/(client)/subscription-expired/page.tsx:8`)                               | Static locale copy                            | Renders expired notice                                                              | None                                                                    |
| `/login`                             | `app/login/page.tsx`                                   | Public route (`middleware.ts:46`)                                                                             | None                                          | Renders sign-in form                                                                | Sign-in, staff password reset request                                   |
| `/auth/recovery`                     | `app/auth/recovery/page.tsx`                           | Public route (`middleware.ts:47`)                                                                             | `token_hash` query param                      | Renders password recovery form                                                      | Set new password                                                        |
| `/register/[token]`                  | `app/register/[token]/page.tsx`                        | Public token route (`middleware.ts:43`)                                                                       | Registration token                            | Renders expired/invalid state if token invalid                                      | Client registration submission                                          |

_Note_: Workforce management routes (`/payroll`, `/trainer-check-ins`, `/workforce/check-ins`, `/workforce/finalize`, `/workforce/report`, `/workforce/sales-projection`, `/workforce/strikes`) return HTTP 200 but render an explicit `denied` state without functional capabilities. Routes `/packages`, `/workspaces`, `/workforce/quality`, `/exercise-library/[id]/edit`, `/workspace-leaderboard/review`, and all client-only routes return HTTP 404.

---

### 2.3 Trainer (`trainer`)

Total reachable non-showcase routes: **23** (18 functional application routes, 3 public/auth routes, 2 shared client notices).

| Route                            | File Path                                          | Server Guard / Permission Check                                                                       | Data Needed                                  | Current Behaviour on Empty Data                                                     | Creation Actions & Permission Gate                                      |
| -------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `/`                              | `app/(app)/page.tsx`                               | `requireActor()` (`app/(app)/page.tsx:11`)                                                            | None (reads locale cookie)                   | Renders raw link list (`app/(app)/page.tsx:15-60`)                                  | None                                                                    |
| `/catalog-variations`            | `app/(app)/catalog-variations/page.tsx`            | `!actor.role` notFound (`app/(app)/catalog-variations/page.tsx:19`) & `authoringWorkspaces`           | Active workspaces, global exercise catalog   | Renders `EmptyState` if 0 workspaces (line 38)                                      | Attach video variation gated by `coaching_work`                         |
| `/check-ins`                     | `app/(app)/check-ins/page.tsx`                     | `roleHasCapability(actor.role, 'assign_intake_form')` (`app/(app)/check-ins/page.tsx:26`)             | Active workspaces, intake form configuration | `notFound()` if 0 workspaces (`app/(app)/check-ins/page.tsx:36`)                    | Configure check-in form gated by `assign_intake_form`                   |
| `/clients`                       | `app/(app)/clients/page.tsx`                       | `roleHasCapability(actor.role, 'coaching_work')` (`app/(app)/clients/page.tsx:61`)                    | Active workspaces, assigned clients          | Renders `EmptyState` if 0 workspaces (line 97); `NoResults` if 0 clients (line 240) | Filter/search directory                                                 |
| `/clients/[clientId]`            | `app/(app)/clients/[clientId]/page.tsx`            | `isUuid(clientId)` line 22 & `coaching_work` line 25                                                  | Client profile in workspace, notes, goal     | `notFound()` if client ID does not exist (line 39)                                  | Create client note, update goal gated by `coaching_work`                |
| `/clients/[clientId]/progress`   | `app/(app)/clients/[clientId]/progress/page.tsx`   | `isUuid(clientId)` line 30 & `coaching_work` line 33                                                  | Client progress measurements, timeline       | `notFound()` if client does not exist (line 42, 45)                                 | `correctMeasurementAction` gated by `coaching_work`                     |
| `/exercise-library`              | `app/(app)/exercise-library/page.tsx`              | Role in `['platform_owner', 'workspace_owner', 'trainer']` (`app/(app)/exercise-library/page.tsx:98`) | Workspace exercise library search results    | Renders empty search results list (line 201)                                        | Navigates to `/exercise-library/new`                                    |
| `/exercise-library/new`          | `app/(app)/exercise-library/new/page.tsx`          | Role check line 29; scope forced to 'workspace' line 42                                               | Active workspaces, alternative options       | `notFound()` if 0 active workspaces (`app/(app)/exercise-library/new/page.tsx:72`)  | Create workspace-private exercise gated by `coaching_work`              |
| `/exercise-library/[exerciseId]` | `app/(app)/exercise-library/[exerciseId]/page.tsx` | Role check line 47 & `UUID.test(exerciseId)` line 53                                                  | Exercise details, active workspaces          | `notFound()` if exercise ID missing (line 118)                                      | Attach media, add exercise notes                                        |
| `/forms`                         | `app/(app)/forms/page.tsx`                         | `roleHasCapability(actor.role, 'author_forms')` (`app/(app)/forms/page.tsx:17`)                       | Active workspaces list (`workspaces` table)  | `notFound()` if 0 active workspaces (`app/(app)/forms/page.tsx:23, 27`)             | Create form template, publish form, assign form gated by `author_forms` |
| `/forms/[assignmentId]`          | `app/(client)/forms/[assignmentId]/page.tsx`       | `uuidPattern.test(assignmentId)` (`app/(client)/forms/[assignmentId]/page.tsx:24`)                    | Form assignment by UUID                      | `notFound()` if assignment not found (line 26)                                      | Submit form responses gated by assignment token/session                 |
| `/payments`                      | `app/(app)/payments/page.tsx`                      | `roleHasCapability(actor.role, 'record_payment')` (`app/(app)/payments/page.tsx:25`)                  | Active workspaces, payment queue items       | Renders `EmptyState` if 0 workspaces (line 43); renders empty queue                 | Record payment receipt gated by `record_payment`                        |
| `/payments/[subscriptionId]`     | `app/(app)/payments/[subscriptionId]/page.tsx`     | `roleHasCapability(actor.role, 'record_payment')` line 24 & query params line 28                      | Subscription payment status and history      | `notFound()` if query params missing (line 29)                                      | Record manual payment receipt gated by `record_payment`                 |
| `/registration-links`            | `app/(app)/registration-links/page.tsx`            | `!actor.role` notFound line 22; `generate_registration_link` line 39                                  | Active workspaces, active package offers     | Renders `EmptyState` if 0 workspaces (line 48); renders manager                     | Generate client registration link gated by `generate_registration_link` |
| `/trainer-check-ins`             | `app/(app)/trainer-check-ins/page.tsx`             | Re-exports `/workforce/check-ins` (`app/(app)/trainer-check-ins/page.tsx:1`)                          | Active workspaces, assigned checkins         | Renders empty checkins list                                                         | `confirmTrainerFollowupAction` gated by `trainer`                       |
| `/workforce/check-ins`           | `app/(app)/workforce/check-ins/page.tsx`           | Role check PO or trainer (`app/(app)/workforce/check-ins/page.tsx:34`)                                | Active workspaces, assigned checkins         | Renders empty checkins list                                                         | `confirmTrainerFollowupAction` gated by `trainer`                       |
| `/workspace-leaderboard`         | `app/(app)/workspace-leaderboard/page.tsx`         | `actor.role !== null` line 27 & `canViewWorkspaceLeaderboard` line 32                                 | Active workspaces, approved leaderboard      | `notFound()` if 0 workspaces (`app/(app)/workspace-leaderboard/page.tsx:33`)        | None (read-only leaderboard)                                            |
| `/workouts/print`                | `app/workouts/print/page.tsx`                      | `revision` param line 13 & `loadAuthorizedWorkoutExportPayload` line 15                               | Authorized workout plan revision             | `notFound()` if revision missing or unauthorized (line 13, 20)                      | None (print export view)                                                |
| `/account/status`                | `app/(client)/account/status/page.tsx`             | None (middleware auth required; `app/(client)/account/status/page.tsx:9`)                             | Client status self check                     | Renders registration status                                                         | None                                                                    |
| `/subscription-expired`          | `app/(client)/subscription-expired/page.tsx`       | None (middleware auth required; `app/(client)/subscription-expired/page.tsx:8`)                       | Static locale copy                           | Renders expired notice                                                              | None                                                                    |
| `/login`                         | `app/login/page.tsx`                               | Public route (`middleware.ts:46`)                                                                     | None                                         | Renders sign-in form                                                                | Sign-in, staff password reset request                                   |
| `/auth/recovery`                 | `app/auth/recovery/page.tsx`                       | Public route (`middleware.ts:47`)                                                                     | `token_hash` query param                     | Renders password recovery form                                                      | Set new password                                                        |
| `/register/[token]`              | `app/register/[token]/page.tsx`                    | Public token route (`middleware.ts:43`)                                                               | Registration token                           | Renders expired/invalid state if token invalid                                      | Client registration submission                                          |

_Note_: Routes `/branding`, `/packages`, `/registration-approvals`, `/registration-approvals/[clientId]`, `/workspaces`, `/workforce/quality`, `/exercise-library/[id]/edit`, `/workspace-leaderboard/review`, and all client-only routes return HTTP 404. Routes `/reports`, `/payroll`, `/workforce/finalize`, `/workforce/report`, `/workforce/sales-projection`, and `/workforce/strikes` render a `denied` state.

---

### 2.4 Sales (`sales`)

Total reachable non-showcase routes: **11** (5 primary functional routes, 1 restricted staff route, 3 public/auth routes, 2 shared client notices).

| Route                         | File Path                                       | Server Guard / Permission Check                                                      | Data Needed                                        | Current Behaviour on Empty Data                                     | Creation Actions & Permission Gate                                      |
| ----------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `/`                           | `app/(app)/page.tsx`                            | `requireActor()` (`app/(app)/page.tsx:11`)                                           | None (reads locale cookie)                         | Renders raw link list (`app/(app)/page.tsx:15-60`)                  | None                                                                    |
| `/payments`                   | `app/(app)/payments/page.tsx`                   | `roleHasCapability(actor.role, 'record_payment')` (`app/(app)/payments/page.tsx:25`) | Active workspaces, payment queue items             | Renders `EmptyState` if 0 workspaces (line 43); renders empty queue | Record payment receipt gated by `record_payment`                        |
| `/payments/[subscriptionId]`  | `app/(app)/payments/[subscriptionId]/page.tsx`  | `roleHasCapability(actor.role, 'record_payment')` line 24 & query params line 28     | Subscription payment status and history            | `notFound()` if query params missing (line 29)                      | Record manual payment receipt gated by `record_payment`                 |
| `/registration-links`         | `app/(app)/registration-links/page.tsx`         | `!actor.role` notFound line 22; `generate_registration_link` line 39                 | Active workspaces, active package offers           | Renders `EmptyState` if 0 workspaces (line 48); renders manager     | Generate client registration link gated by `generate_registration_link` |
| `/workforce/sales-projection` | `app/(app)/workforce/sales-projection/page.tsx` | `actor.role === 'sales'` (`app/(app)/workforce/sales-projection/page.tsx:43`)        | Active workspaces, salesperson monthly projections | Renders `SalesMonthlyTotalView` with empty metrics (line 59)        | None (read-only projection metrics)                                     |
| `/catalog-variations`         | `app/(app)/catalog-variations/page.tsx`         | `!actor.role` notFound (`app/(app)/catalog-variations/page.tsx:19`)                  | None (sales fails `authoringWorkspaces` line 23)   | Renders `Alert tone="error"` (`catalog.errorTitle` line 27)         | None (coaching permission denied)                                       |
| `/account/status`             | `app/(client)/account/status/page.tsx`          | None (middleware auth required; `app/(client)/account/status/page.tsx:9`)            | Client status self check                           | Renders registration status                                         | None                                                                    |
| `/subscription-expired`       | `app/(client)/subscription-expired/page.tsx`    | None (middleware auth required; `app/(client)/subscription-expired/page.tsx:8`)      | Static locale copy                                 | Renders expired notice                                              | None                                                                    |
| `/login`                      | `app/login/page.tsx`                            | Public route (`middleware.ts:46`)                                                    | None                                               | Renders sign-in form                                                | Sign-in, staff password reset request                                   |
| `/auth/recovery`              | `app/auth/recovery/page.tsx`                    | Public route (`middleware.ts:47`)                                                    | `token_hash` query param                           | Renders password recovery form                                      | Set new password                                                        |
| `/register/[token]`           | `app/register/[token]/page.tsx`                 | Public token route (`middleware.ts:43`)                                              | Registration token                                 | Renders expired/invalid state if token invalid                      | Client registration submission                                          |

_Note_: Routes `/branding`, `/check-ins`, `/clients`, `/clients/[id]`, `/clients/[id]/progress`, `/exercise-library`, `/exercise-library/new`, `/exercise-library/[id]`, `/exercise-library/[id]/edit`, `/forms`, `/packages`, `/registration-approvals`, `/registration-approvals/[id]`, `/workspace-leaderboard`, `/workspace-leaderboard/review`, `/workspaces`, `/workforce/quality`, and all client-only routes return HTTP 404. Routes `/reports`, `/payroll`, `/trainer-check-ins`, `/workforce/check-ins`, `/workforce/finalize`, `/workforce/report`, and `/workforce/strikes` render a `denied` state.

---

### 2.5 Client (`actor.role === null`)

Total reachable non-showcase routes: **13** (8 functional application routes, 3 public/auth routes, 2 shared client notices).

| Route                   | File Path                                    | Server Guard / Permission Check                                                            | Data Needed                                  | Current Behaviour on Empty Data                                                            | Creation Actions & Permission Gate                                                              |
| ----------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `/`                     | `app/(app)/page.tsx`                         | `requireActor()` (`app/(app)/page.tsx:11`)                                                 | None (reads locale cookie)                   | Renders links to `/account/status` and `/plans` (`app/(app)/page.tsx:44-54`)               | None                                                                                            |
| `/account/settings`     | `app/(client)/account/settings/page.tsx`     | `actor.role === null` line 21 & `authorizeClientAccess` line 23                            | Client profile, username, leaderboard opt-in | `notFound()` if client profile does not exist (line 23, 27)                                | Update username (`updateUsernameAction`), opt out of leaderboard (`optOutAction`)               |
| `/account/status`       | `app/(client)/account/status/page.tsx`       | None (middleware auth required; `app/(client)/account/status/page.tsx:9`)                  | Client self status                           | Renders client approval / registration status                                              | None                                                                                            |
| `/forms/[assignmentId]` | `app/(client)/forms/[assignmentId]/page.tsx` | `uuidPattern.test(assignmentId)` line 24 & client assignment                               | Form assignment details, draft responses     | `notFound()` if assignment not found (line 26)                                             | Save draft, submit form responses                                                               |
| `/leaderboard`          | `app/(client)/leaderboard/page.tsx`          | None (redirect handler; `app/(client)/leaderboard/page.tsx:9`)                             | Redirects to `/progress#leaderboard`         | Redirects to `/progress#leaderboard`                                                       | None                                                                                            |
| `/plans`                | `app/(client)/plans/page.tsx`                | `actor.role === null` line 25 & `readClientPortalOverview` line 31                         | Client subscription, delivered plans         | `notFound()` if client record missing (line 31); renders `EmptyState` if 0 plans (line 65) | View delivered workout and nutrition plans                                                      |
| `/plans/[planId]`       | `app/(client)/plans/[planId]/page.tsx`       | `isUuid(planId)` line 50, `actor.role === null` line 52, `readClientPortalPlan` line 57    | Plan details, workout routines / food items  | `notFound()` if plan does not exist (line 57)                                              | Request food replacement (nutrition plan)                                                       |
| `/plans/[planId]/print` | `app/(client)/plans/[planId]/print/page.tsx` | `isUuid(planId)` line 35, `actor.role === null` line 37, `exportClientWorkoutPlan` line 47 | Workout plan export payload                  | `notFound()` if plan does not exist or not PDF (line 47)                                   | None (print export view)                                                                        |
| `/progress`             | `app/(client)/progress/page.tsx`             | `authorizeClientAccess` line 24 & `readClientSelfProgress` line 26                         | Client measurements, timeline, leaderboard   | `notFound()` if client access denied/missing (line 24, 26)                                 | Log measurement (`recordOwnMeasurementAction`), edit measurement (`updateOwnMeasurementAction`) |
| `/subscription-expired` | `app/(client)/subscription-expired/page.tsx` | None (middleware auth required; `app/(client)/subscription-expired/page.tsx:8`)            | Static locale copy                           | Renders expired notice                                                                     | None                                                                                            |
| `/login`                | `app/login/page.tsx`                         | Public route (`middleware.ts:46`)                                                          | None                                         | Renders sign-in form                                                                       | Sign-in, staff password reset request                                                           |
| `/auth/recovery`        | `app/auth/recovery/page.tsx`                 | Public route (`middleware.ts:47`)                                                          | `token_hash` query param                     | Renders password recovery form                                                             | Set new password                                                                                |
| `/register/[token]`     | `app/register/[token]/page.tsx`              | Public token route (`middleware.ts:43`)                                                    | Registration token                           | Renders expired/invalid state if token invalid                                             | Client registration submission                                                                  |

_Note_: All staff routes under `app/(app)` and `app/(dashboard)` return HTTP 404 or redirect because they require `actor.role !== null` or specific staff capabilities.

---

## 3. Current Navigation Sources per Role

### 3.1 Shell Navigation Components

1. **`PlatformOwnerHeader` (`components/shell/PlatformOwnerHeader.tsx:60-70`)**:
   - Rendered only for `role === 'platform_owner'` (`components/shell/AppShell.tsx:64-70`).
   - Contains a "More" dropdown with exactly two links:
     - `/workspaces` -> **Resolves** (route exists: `app/(app)/workspaces/page.tsx`).
     - `/workforce/quality` -> **Resolves** (route exists: `app/(app)/workforce/quality/page.tsx`).
   - Includes `StaffNotifications` bell component (`components/shell/StaffNotifications.tsx`).

2. **`ShellNavigation` (`components/shell/ShellNavigation.tsx:33-46` & `lib/design/navigation.ts:17-38`)**:
   - Active only for `trainer` and `client`.
   - Returns `{ status: 'needs-decision' }` for `platform_owner`, `workspace_owner`, and `sales` (`lib/design/navigation.ts:34-38`), rendering no shell rail or bottom bar for those roles (`components/shell/AppShell.tsx:71-81`).
   - Link generation (`components/shell/ShellNavigation.tsx:33-46`):
     - `home`: `/` -> **Resolves** (route exists: `app/(app)/page.tsx`).
     - `clients` (trainer only): `/registration-links` (or `/registration-links?workspace=...`) -> **Resolves** (route exists: `app/(app)/registration-links/page.tsx`).
     - `workout` (trainer/client): `/#workout` -> **Inert fragment** (lands at `/`; page has no matching anchor).
     - `nutrition` (trainer/client): `/#nutrition` -> **Inert fragment** (lands at `/`; page has no matching anchor).
     - `progress` (client): `/#progress` -> **Inert fragment** (lands at `/`; page has no matching anchor, despite `/progress` existing; defect RD-05).
     - `more` (trainer/client): `/#more` -> **Inert fragment** (lands at `/`; page has no matching anchor).

3. **`StaffLayout` (`app/(app)/layout.tsx:17-26`)**:
   - `sales` role maps `navigationRole = null` (`app/(app)/layout.tsx:26`).
   - The Sales portal receives zero shell navigation items or headers (defect RD-06).

### 3.2 Signed-In Home Page Links (`app/(app)/page.tsx:17-54`)

The signed-in home page is an unstyled link list (defect RD-07) gated by role and capability:

| Link Target               | Display Condition / Role                                                         | Resolution Status                                                                             |
| ------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `/packages`               | `actor.role === 'platform_owner'` (`page.tsx:17-19`)                             | **Resolves** (route exists: `app/(app)/packages/page.tsx`)                                    |
| `/reports`                | `actor.role === 'platform_owner'` or `'workspace_owner'` (`page.tsx:20-23`)      | **Resolves** (route exists: `app/(app)/reports/page.tsx`)                                     |
| `/registration-links`     | `roleHasCapability(actor.role, 'generate_registration_link')` (`page.tsx:24-27`) | **Resolves** (route exists: `app/(app)/registration-links/page.tsx`)                          |
| `/forms`                  | `roleHasCapability(actor.role, 'author_forms')` (`page.tsx:28-30`)               | **Resolves with data; 404 on empty workspaces** (defect RD-01, `app/(app)/forms/page.tsx:27`) |
| `/registration-approvals` | `roleHasCapability('approve_registration')` & PO/WO (`page.tsx:31-38`)           | **Resolves** (route exists: `app/(app)/registration-approvals/page.tsx`)                      |
| `/payments`               | `roleHasCapability(actor.role, 'record_payment')` (`page.tsx:39-43`)             | **Resolves** (route exists: `app/(app)/payments/page.tsx`)                                    |
| `/account/status`         | `actor.role === null` (Client) (`page.tsx:44-48`)                                | **Resolves** (route exists: `app/(client)/account/status/page.tsx`)                           |
| `/clients`                | `roleHasCapability(actor.role, 'coaching_work')` (`page.tsx:49-51`)              | **Resolves** (route exists: `app/(app)/clients/page.tsx`)                                     |
| `/plans`                  | `actor.role === null` (Client) (`page.tsx:52-54`)                                | **Resolves** (route exists: `app/(client)/plans/page.tsx`)                                    |

### 3.3 External / Notification Link Builders

1. **Telegram Delivery Alert Builder (`lib/forms/telegram-delivery.ts:21`)**:
   - Generates text: `You have a new form alert. Open your in-app inbox: ${new URL('/forms/alerts', url).toString()}`.
   - Target route: `/forms/alerts`.
   - Resolution status: **404 Broken Deep Link** (defect RD-02).
   - Root cause: No page exists at `/forms/alerts`. The URL is caught by the dynamic client route `app/(client)/forms/[assignmentId]/page.tsx:24-26`, which rejects non-UUID `alerts` and calls `notFound()`.

---

## 4. Proposed Information Architecture per Role (PROPOSAL)

> [!IMPORTANT]
> **PROPOSAL**: The following IA groupings and mobile bottom-nav recommendations are derived **strictly and solely** from existing, implemented routes and verified permissions. No new features, permissions, or routes are invented. Final adoption is subject to architect approval.

### 4.1 Platform Owner Information Architecture (PROPOSAL)

#### Top-Level Groupings

1. **Overview & Tenancy**:
   - Role Dashboard (`/`)
   - Workspaces Manager (`/workspaces`)
   - Branding Configuration (`/branding`)
2. **Operations & Quality**:
   - Registration Approvals (`/registration-approvals`, `/registration-approvals/[clientId]`)
   - Client Directory & Notes (`/clients`, `/clients/[clientId]`, `/clients/[clientId]/progress`)
   - Forms Management (`/forms`, `/check-ins`)
   - Workforce Quality & Check-ins (`/workforce/quality`, `/workforce/check-ins`, `/trainer-check-ins`)
3. **Catalog & Programs**:
   - Package Management (`/packages`)
   - Exercise Library (`/exercise-library`, `/exercise-library/new`, `/exercise-library/[exerciseId]`, `/exercise-library/[exerciseId]/edit`)
   - Video Variations (`/catalog-variations`)
4. **Finance & Payroll**:
   - Payment Queue (`/payments`, `/payments/[subscriptionId]`)
   - Financial Reports & CSV Export (`/reports`)
   - Payroll Management (`/payroll`)
   - Month Finalization & Disputes (`/workforce/finalize`, `/workforce/report`, `/workforce/strikes`)
5. **Leaderboard**:
   - Leaderboard Review & Publishing (`/workspace-leaderboard/review`)
   - Workspace Leaderboard (`/workspace-leaderboard`)

#### Proposed Mobile Bottom Nav (Max 4 + "More")

1. **Home / Dashboard**: `/`
2. **Approvals**: `/registration-approvals`
3. **Clients**: `/clients`
4. **Reports**: `/reports`
5. **More**: Opens drawer with Workspaces (`/workspaces`), Packages (`/packages`), Exercises (`/exercise-library`), Quality (`/workforce/quality`), Payroll (`/payroll`), Forms (`/forms`), Payments (`/payments`), Sign Out.

---

### 4.2 Workspace Owner Information Architecture (PROPOSAL)

#### Top-Level Groupings

1. **Overview & Workspace**:
   - Role Dashboard (`/`)
   - Workspace Branding (`/branding`)
   - Financial & Collections Reports (`/reports`)
   - Workspace Leaderboard (`/workspace-leaderboard`)
2. **Clients & Coaching**:
   - Client Directory (`/clients`, `/clients/[clientId]`, `/clients/[clientId]/progress`)
   - Intake & Check-in Configuration (`/check-ins`)
   - Workout Export Print (`/workouts/print`)
3. **Sales & Approvals**:
   - Registration Approvals (`/registration-approvals`, `/registration-approvals/[clientId]`)
   - Registration Links (`/registration-links`)
   - Payments Queue (`/payments`, `/payments/[subscriptionId]`)
4. **Catalog & Forms**:
   - Forms Console (`/forms`)
   - Workspace Exercise Library (`/exercise-library`, `/exercise-library/new`, `/exercise-library/[exerciseId]`)
   - Video Variations (`/catalog-variations`)

#### Proposed Mobile Bottom Nav (Max 4 + "More")

1. **Home / Dashboard**: `/`
2. **Clients**: `/clients`
3. **Approvals**: `/registration-approvals`
4. **Payments**: `/payments`
5. **More**: Opens drawer with Reports (`/reports`), Forms (`/forms`), Exercise Library (`/exercise-library`), Registration Links (`/registration-links`), Branding (`/branding`), Leaderboard (`/workspace-leaderboard`), Sign Out.

---

### 4.3 Trainer Information Architecture (PROPOSAL)

#### Top-Level Groupings

1. **Overview & Check-ins**:
   - Role Dashboard (`/`)
   - Follow-up Check-ins (`/trainer-check-ins` / `/workforce/check-ins`)
   - Workspace Leaderboard (`/workspace-leaderboard`)
2. **Clients & Programs**:
   - Client Directory & Notes (`/clients`, `/clients/[clientId]`, `/clients/[clientId]/progress`)
   - Workout Export Print (`/workouts/print`)
3. **Exercise Library & Content**:
   - Exercise Library (`/exercise-library`, `/exercise-library/new`, `/exercise-library/[exerciseId]`)
   - Video Variations (`/catalog-variations`)
   - Forms Console & Assignments (`/forms`, `/check-ins`)
4. **Sales Support**:
   - Registration Links (`/registration-links`)
   - Payments Queue (`/payments`, `/payments/[subscriptionId]`)

#### Proposed Mobile Bottom Nav (Max 4 + "More")

1. **Home / Dashboard**: `/`
2. **Clients**: `/clients`
3. **Check-ins**: `/trainer-check-ins`
4. **Exercises**: `/exercise-library`
5. **More**: Opens drawer with Forms (`/forms`), Registration Links (`/registration-links`), Payments (`/payments`), Leaderboard (`/workspace-leaderboard`), Sign Out.

---

### 4.4 Sales Information Architecture (PROPOSAL)

#### Top-Level Groupings

1. **Overview & Projections**:
   - Role Dashboard (`/`)
   - Monthly Sales Projections (`/workforce/sales-projection`)
2. **Registration & Links**:
   - Registration Links Manager (`/registration-links`)
3. **Payments**:
   - Payment Queue & Recording (`/payments`, `/payments/[subscriptionId]`)

#### Proposed Mobile Bottom Nav (Max 4 + "More")

1. **Home / Dashboard**: `/`
2. **Registration Links**: `/registration-links`
3. **Payments**: `/payments`
4. **Projections**: `/workforce/sales-projection`
5. **More**: Opens drawer with Preferences, Account Status (`/account/status`), Sign Out.

---

### 4.5 Client Information Architecture (PROPOSAL)

#### Top-Level Groupings

1. **Overview & Status**:
   - Client Home (`/`)
   - Account Status (`/account/status`)
   - Subscription Status Notice (`/subscription-expired`)
2. **Plans**:
   - Delivered Plans (`/plans`)
   - Plan Detail & Food Replacements (`/plans/[planId]`)
   - Plan Print / PDF Export (`/plans/[planId]/print`)
3. **Progress & Motivation**:
   - Body Measurements & Timeline (`/progress`)
   - Leaderboard Standings (`/progress#leaderboard`, via redirect `/leaderboard`)
4. **Forms & Intake**:
   - Assigned Forms (`/forms/[assignmentId]`)
5. **Account & Settings**:
   - Account Settings & Leaderboard Opt-in (`/account/settings`)

#### Proposed Mobile Bottom Nav (Max 4 + "More")

1. **Home**: `/`
2. **Plans**: `/plans`
3. **Progress**: `/progress`
4. **Forms**: `/forms/[assignmentId]` (or in-app alert inbox)
5. **More**: Opens drawer with Account Settings (`/account/settings`), Account Status (`/account/status`), Sign Out.

---

## 5. Navigation & Permission Gaps List

### 5.1 Routes Reachable by No Navigation (Orphaned Routes)

The following routes have valid server implementations and permissions but are omitted from shell navigation and the signed-in home page:

1. **Platform Owner**:
   - `/workforce/quality`: reachable only via "More" in `PlatformOwnerHeader.tsx:66-69`; missing from home page.
   - `/workspaces`: reachable only via "More" in `PlatformOwnerHeader.tsx:61-64`; missing from home page.
   - `/exercise-library`: missing from both shell and home; reachable only by direct URL.
   - `/exercise-library/new`: reachable only via link inside `/exercise-library` (`app/(app)/exercise-library/page.tsx:153`).
   - `/exercise-library/[exerciseId]`: reachable only by clicking an exercise in `/exercise-library`.
   - `/exercise-library/[exerciseId]/edit`: reachable only from exercise detail for PO.
   - `/catalog-variations`: completely orphaned; reachable only by direct URL.
   - `/check-ins`: completely orphaned; reachable only by direct URL (defect RD-03).
   - `/branding`: completely orphaned for PO; reachable only by direct URL.
   - `/payroll`: completely orphaned; reachable only by direct URL.
   - `/trainer-check-ins` / `/workforce/check-ins`: completely orphaned; reachable only by direct URL.
   - `/workforce/finalize`: completely orphaned; reachable only by direct URL.
   - `/workforce/report`: completely orphaned; reachable only by direct URL.
   - `/workforce/strikes`: completely orphaned; reachable only by direct URL.
   - `/workspace-leaderboard`: completely orphaned; reachable only by direct URL.
   - `/workspace-leaderboard/review`: completely orphaned; reachable only by direct URL.
   - `/workouts/print`: reachable only via print actions.

2. **Workspace Owner**:
   - Receives zero shell navigation items (`lib/design/navigation.ts:37` returns `needs-decision`).
   - Home page lists only 6 items (`/reports`, `/registration-links`, `/forms`, `/registration-approvals`, `/payments`, `/clients`).
   - Completely orphaned routes for WO: `/branding`, `/check-ins`, `/exercise-library`, `/exercise-library/new`, `/exercise-library/[id]`, `/catalog-variations`, `/workspace-leaderboard`.

3. **Trainer**:
   - Shell navigation contains only `/` and `/registration-links`; other items are inert fragments (`components/shell/ShellNavigation.tsx:41-45`).
   - Home page lists only 4 items (`/registration-links`, `/forms`, `/payments`, `/clients`).
   - Completely orphaned routes for Trainer: `/check-ins`, `/exercise-library`, `/exercise-library/new`, `/exercise-library/[id]`, `/catalog-variations`, `/trainer-check-ins`, `/workforce/check-ins`, `/workspace-leaderboard`.

4. **Sales**:
   - Receives zero shell navigation items (`app/(app)/layout.tsx:26` sets `navigationRole = null`).
   - Home page lists only 2 items (`/registration-links`, `/payments`).
   - Completely orphaned routes for Sales: `/workforce/sales-projection`, `/payments/[subscriptionId]`.

5. **Client**:
   - Shell navigation links for workout/nutrition/progress/more are inert (`components/shell/ShellNavigation.tsx:45`).
   - Home page lists only 2 items (`/account/status`, `/plans`).
   - Completely orphaned routes for Client: `/account/settings`, `/progress` (shell links to inert `/#progress`), `/plans/[planId]/print`.

---

### 5.2 Navigation Targets with No Route (Broken Links & Inert Targets)

1. **Broken Deep Link — Telegram Alerts**:
   - Source: `lib/forms/telegram-delivery.ts:21`.
   - Target URL: `/forms/alerts`.
   - Status: **404 Not Found** (defect RD-02).
   - Root cause: Caught by `app/(client)/forms/[assignmentId]/page.tsx:24-26`, which enforces UUID format and calls `notFound()` for `'alerts'`.

2. **Inert Shell Anchor Fragments**:
   - Source: `components/shell/ShellNavigation.tsx:45`.
   - Targets: `/#workout`, `/#nutrition`, `/#progress`, `/#more`.
   - Status: **Inert Fragment** (defect RD-05).
   - Root cause: Targets resolve to root `/`, but the home page has no element IDs matching `#workout`, `#nutrition`, `#progress`, or `#more`.

---

### 5.3 Permission Mismatches Between Navigation Visibility & Server Guards

1. **Empty-Data 404 Gates (PO Decisions D1 & RD-01..RD-04)**:
   - Server-side guards convert valid empty datasets into HTTP 404 (`notFound()`) after authorization passes:
     - `/forms` (`app/(app)/forms/page.tsx:27`): `if (error || !data?.length) notFound()` converts 0 workspaces into a 404 for authorized staff.
     - `/check-ins` (`app/(app)/check-ins/page.tsx:36`): `if (error || !data?.length) notFound()` converts 0 workspaces into a 404.
     - `/branding` (`app/(dashboard)/branding/page.tsx:39`): `if (!workspaces.length) notFound()` converts 0 workspaces into a 404.
     - `/workspace-leaderboard` (`app/(app)/workspace-leaderboard/page.tsx:33`): `if (!workspace) notFound()` converts 0 workspaces into a 404.
     - `/workspace-leaderboard/review` (`app/(app)/workspace-leaderboard/review/page.tsx:33`): `if (!workspace) notFound()` converts 0 workspaces into a 404.
     - `/workforce/quality` (`app/(app)/workforce/quality/page.tsx:115`): `if (!workspaceId) notFound()` converts 0 workspaces into a 404.
     - `/exercise-library/new` (`app/(app)/exercise-library/new/page.tsx:72`): `if (!workspaceId) notFound()` converts 0 workspaces into a 404.

2. **Client Progress Route Target Mismatch**:
   - `components/shell/ShellNavigation.tsx:45` generates `/#progress` for the `progress` nav key.
   - However, a valid, functional page route exists at `/progress` (`app/(client)/progress/page.tsx:22`).
   - The shell directs the user to an inert anchor on the home page instead of the implemented progress dashboard.

3. **Complete Shell Exclusion for Sales & Workspace Owner**:
   - `app/(app)/layout.tsx:26`: `actor.role === 'sales'` maps `navigationRole = null`, depriving Sales of shell navigation despite valid routes (`/payments`, `/registration-links`, `/workforce/sales-projection`).
   - `lib/design/navigation.ts:37`: `getNavigation('workspace_owner')` returns `needs-decision`, depriving Workspace Owners of shell navigation despite holding 20 authorized application routes.
