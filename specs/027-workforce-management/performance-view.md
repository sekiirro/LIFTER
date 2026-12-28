# Performance, inside Team

Since 2026-12-27 the Platform Owner reads and answers everything about the team's work in one place: Team, Performance (`/team?view=performance`). It replaces the Platform Owner's pages for the points report, monthly quality, strikes, month closing and check-ins. The rules of this spec did not change; only where they are seen did.

## Where things went

| Before                                  | Now                                     |
| --------------------------------------- | --------------------------------------- |
| `/workforce`, `/workforce/report`       | Performance of that workspace and month |
| `/workforce/quality?trainer=`           | That coach, Results                     |
| `/workforce/strikes?trainer=`           | That coach, Late first plans            |
| `/workforce/finalize`                   | Review of that month                    |
| `/workforce/check-ins` (Platform Owner) | Waiting for you                         |

Old addresses redirect with their workspace, month and person. Workspace owners and trainers keep `/workforce/check-ins`, sales keep `/workforce/sales-projection`. Points added or moved by hand stay on the person's page in Team.

## What the figures mean

- A check-in belongs to the Cairo month in which its 24 hours end, for the coach responsible at that moment.
- **In time** = followed up inside 24 hours ÷ check-ins whose 24 hours ended, without those whose deduction the Platform Owner gave back. A follow-up that was not accepted is late. Fewer than five: shown as "k of n", never as a percentage, never ranked.
- **Usual reply** = the median time from the client's answer to a follow-up that stands. The average stands beside it.
- A result of zero and a result that was never written are different things everywhere. Happy and unhappy clients are one entry: writing one of them writes the other as zero, visibly, before it is saved.
- The default order is clients that wait first. Other orders are chosen by hand and never kept.
- Closing a month early stays possible, is never needed, and pays nobody.

## Reading and writing

One read, `po_performance_read(workspace, month)`: Platform Owner only, read-only, one workspace, with nothing but counts of the others. Every change goes through the functions this spec already had. Whatever is final asks in a second place, so a double press, a held key or a double tap never answers it.
