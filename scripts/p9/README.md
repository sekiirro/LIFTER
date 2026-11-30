# P9 synthetic datasets

Load a state from this worktree through the Stack C safe wrapper:

```powershell
node "C:/Users/NEW LAP/.lifter/tools/supabase-safe.mjs" --workdir "C:/Users/NEW LAP/Desktop/LFTR-s79-datasets" --stack C exec -- node scripts/p9/seed-dataset.mjs --stack C --state sparse
```

The loader accepts `empty`, `sparse`, `full`, and `overflow`. It rejects non-loopback URLs and wrong-stack ports, and resets only the selected stack. Credentials remain in `C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stack<X>.md`. The empty state provisions each role's identity (auth users plus the 4 staff_profiles role rows for platform_owner, workspace_owner, trainer, and sales) while keeping all workspaces, memberships, and domain rows at zero (ruling S78-R177).

Every seeded payment and activation is computed from the load-time Cairo date. Collections are within the last 60 days and on/after activation; activations are within the last 90 days. Full and overflow include a pending approval queue, approved clients, rejected clients, active/expiring/expired subscriptions, and unpaid/overdue scheduled installments. Registration uses `client_signup_admit` and `client_signup`; approval/rejection uses `registration_approve` / `registration_reject`, which record the first payment as part of approval. Weekly submissions use `save_form_draft` and `submit_form_assignment` as the client; trainer follow-up review uses `confirm_trainer_checkin_followup`.

Packages cover Egyptian and international categories with distinct EGP/USD prices, durations, and tiers.

| State    | Auth users | Profiles | Workspaces | Memberships | Packages | Offers | Versions | Exercises | Variations | Clients | Plans | Subscriptions | Forms | Assignments | Draft answers | Progress entries | Payments | Check-ins submitted | Awaiting review | Reviewed | Payroll salaries/snapshots/approvals | Quality rows |
| -------- | ---------: | -------: | ---------: | ----------: | -------: | -----: | -------: | --------: | ---------: | ------: | ----: | ------------: | ----: | ----------: | ------------: | ---------------: | -------: | ------------------: | --------------: | -------: | -----------------------------------: | -----------: |
| empty    |          5 |        4 |          0 |           0 |        0 |      0 |        0 |         0 |          0 |       0 |     0 |             0 |     0 |           0 |             0 |                0 |        0 |                   0 |               0 |        0 |                                0/0/0 |            0 |
| sparse   |          6 |        4 |          1 |           3 |        1 |      1 |        1 |         1 |          1 |       1 |     1 |             1 |     2 |           2 |             2 |                2 |        1 |                   1 |               1 |        0 |                                0/0/0 |            0 |
| full     |         18 |        5 |          2 |           5 |        8 |     16 |       16 |         1 |          2 |      12 |     7 |             9 |     4 |          16 |             9 |               10 |        9 |                   3 |               2 |        1 |                                3/3/3 |            2 |
| overflow |        256 |        5 |          1 |           4 |        4 |     12 |       12 |        51 |         51 |     250 |   119 |           184 |     2 |         303 |           252 |              238 |      184 |                 119 |             102 |       17 |                                3/3/3 |            1 |

## Per-state status counts

| State    | Pending approval | Approved | Rejected | Active (>7 days left) | Expiring (0–7 days) | Expired | Installments unpaid, not due | Installments overdue | Check-ins submitted | Awaiting trainer follow-up | Followed up |
| -------- | ---------------: | -------: | -------: | --------------------: | ------------------: | ------: | ---------------------------: | -------------------: | ------------------: | -------------------------: | ----------: |
| empty    |                0 |        0 |        0 |                     0 |                   0 |       0 |                            0 |                    0 |                   0 |                          0 |           0 |
| sparse   |                0 |        1 |        0 |                     1 |                   0 |       0 |                            0 |                    0 |                   1 |                          1 |           0 |
| full     |                2 |        9 |        1 |                     5 |                   2 |       2 |                            1 |                    1 |                   3 |                          2 |           1 |
| overflow |               46 |      184 |       20 |                    85 |                  34 |      65 |                           17 |                   17 |                 119 |                        102 |          17 |

Weekly form assignments are materialized by the app's Cairo weekly-check-in scheduler. A submission is awaiting trainer follow-up until a trainer calls the app follow-up RPC; `Followed Up` is the persisted review state available in this build. Full and overflow also use the PO payroll RPCs to record current-month salaries, snapshots and approvals for eligible trainer/sales identities, plus the monthly-quality RPC for assigned trainers.

## Raw SQL inserts

| Table                               | Reason no app RPC/server writer is available                                                                               |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `public.workspaces`                 | Workspaces are isolated audit fixtures; the current app has no workspace creation flow.                                    |
| `public.staff_profiles`             | Synthetic staff role identities are test provisioning records; the current app has no staff identity creation flow.        |
| `public.workspace_memberships`      | Cross-workspace fixture membership setup has no exposed app RPC in this build.                                             |
| `app_private.terms_policy_versions` | The form builder requires a published terms-policy fixture, and no public policy publication RPC exists.                   |
| `public.subscription_activations`   | The current app build has no activation writer; fixture activation timestamps support entitlement and check-in derivation. |

Registration/signup, approval/rejection, initial payment collection, form authoring/publishing, intake selection and weekly scheduling use the app RPCs. Form submissions and trainer follow-up reviews use authenticated client/trainer RPCs. No writes go directly to `app_private` for those records.

## Not seedable

| Route / entity                                               | Reason                                                                                                                                     |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `/workforce/check-ins` follow-up disputes                    | Dispute rows require a real follow-up dispute case and a product-grounded resolution; this dataset does not manufacture a dispute.         |
| `/workforce/strikes` and workforce report penalties          | Penalties require finalized payroll evidence; no seed path is exposed for synthetic penalties.                                             |
| Persistent alert inbox                                       | Alerts are evaluated from domain records and no durable seed-only alert entity is exposed.                                                 |
| `/workspace-leaderboard` and `/workspace-leaderboard/review` | Publication candidates require an input-grounded candidate and off-app verification before a PO decision; no synthetic decision is seeded. |
