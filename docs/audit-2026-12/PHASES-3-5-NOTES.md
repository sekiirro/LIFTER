# Audit 2026-12: database, code quality and performance notes (phases 3-5)

Checked on a local Supabase stack built from every migration on this branch
(CLI 2.122.0), plus static checks on `app/`, `lib/`, `components/`, `workers/`.
Nothing here needs a production change unless stated.

## Phase 3: database and RLS (automated catalog checks)

| Check                                                                        | Result                                                                                                                                                                                |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public` tables without RLS                                                  | none                                                                                                                                                                                  |
| Tables or functions granting anything to `anon`                              | only `client_signup`, `client_signup_admit`, `registration_link_open` (public signup/registration by design)                                                                          |
| `SECURITY DEFINER` functions in `public`/`app_private` without `search_path` | none; all pin `search_path=''`                                                                                                                                                        |
| Policies with `using (true)`                                                 | only for the internal `branding_definer` role                                                                                                                                         |
| Policies for `anon`/`PUBLIC`                                                 | none                                                                                                                                                                                  |
| Exposed API schemas                                                          | `public`, `graphql_public` only (`app_private` is not exposed)                                                                                                                        |
| `public` definer RPCs callable by `authenticated`                            | 206; every one checks `auth.uid()`/a role or capability guard itself or delegates to a guarded overload/`app_private` core (21 without an obvious guard keyword were read one by one) |
| Direct table writes for `authenticated`                                      | only `staff_profiles`, `workspace_memberships`, `workspaces`, each limited by column grants and Platform Owner policies                                                               |
| Storage buckets                                                              | private; branding buckets have no size/MIME limit (Low, see private report)                                                                                                           |

## Phase 4: code quality (static)

- `eslint-disable`: 0. `@ts-ignore`/`@ts-expect-error`/`@ts-nocheck`: 0. `any` casts: 0.
- `console.*` in shipped code: 11, all fixed event codes with no personal data
  (cron worker failure codes, staff-notification "omitted" warnings).
- `dangerouslySetInnerHTML`: 0. TODO/FIXME: 0.
- Largest modules are UI (`FormBuilder.tsx` 2.4k lines, `ClientNotes.tsx` 1.4k); splitting them
  belongs to the deferred front-end task.

## Phase 5: performance (catalog checks, Low)

- 5 redundant indexes: a non-unique `(..., col DESC)` index next to a unique index on the same
  columns (`form_answer_revisions`, `exercise_override_versions`, `p7_monthly_quality_revisions`,
  `p7_trainer_quality_settings`, `workforce_strike_corrections`). A btree scans both ways, so the
  extra index only adds write cost. Safe to drop later; not changed here (small tables today).
- 116 foreign keys in `public` have no index starting with the FK column. Most point to
  `staff_profiles` actor columns with `on delete restrict`, which matters only when such a row is
  deleted. Add indexes when a table grows or a query plan shows a scan; no measured benefit today.
