# P9 synthetic datasets

Load a state from this worktree with the safe wrapper (Stack C example):

```powershell
node "C:/Users/NEW LAP/.lifter/tools/supabase-safe.mjs" --workdir "C:/Users/NEW LAP/Desktop/LFTR-s79-datasets" --stack C exec -- node scripts/p9/seed-dataset.mjs --stack C --state sparse
```

The loader accepts `empty`, `sparse`, `full`, and `overflow`. It rejects non-loopback URLs and API/database URLs on the wrong stack ports. It resets only the selected local stack through the safe wrapper before loading a state. Credentials are written only to `C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stack<X>.md`.

| State    | Auth users | Profiles | Workspaces | Memberships | Packages | Offers | Versions | Clients | Plans | Subscriptions | Forms | Assignments | Draft answers | Progress entries | Payments | Alerts | KPI rows |
| -------- | ---------: | -------: | ---------: | ----------: | -------: | -----: | -------: | ------: | ----: | ------------: | ----: | ----------: | ------------: | ---------------: | -------: | -----: | -------: |
| empty    |          5 |        0 |          0 |           0 |        0 |      0 |        0 |       0 |     0 |             0 |     0 |           0 |             0 |                0 |        0 |      0 |        0 |
| sparse   |          6 |        4 |          1 |           3 |        1 |      1 |        1 |       1 |     1 |             1 |     2 |           2 |             1 |                1 |        1 |      0 |        0 |
| full     |         18 |        5 |          2 |           5 |        8 |     16 |       16 |      12 |    12 |            12 |     4 |          24 |             8 |               12 |       12 |      0 |        0 |
| overflow |         42 |        5 |          2 |           5 |        8 |     24 |       24 |      36 |    36 |            36 |     4 |          72 |            24 |               36 |       36 |      0 |        0 |

Empty has authenticated users only. Sparse adds one workspace with a workspace owner, trainer, and sales member, one published offer, one registration-link client, a nutrition plan, a paid subscription, onboarding and weekly check-in forms, and a progress measurement. Full adds a second workspace, one trainer identity that belongs to both, 12 clients, plans and paid subscriptions, and 24 assigned forms (8 onboarding draft answers). It publishes 2 offer tiers in each of 4 package categories per workspace. Overflow adds 36 clients, plans and subscriptions, 3 offer tiers in each category, long mixed Arabic/English names and titles, and large currency values. Every client receives one weekly check-in assignment and records a synthetic body-weight measurement through the app RPC. Dashboard KPIs are computed from seeded entities, not stored as rows; no persistent alert dataset entity exists in this app build. Dataset loading and count assertions are covered by `tests/integration/p9-seed-dataset.test.ts`.
