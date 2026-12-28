# Addendum: a partial refund keeps the plan (owner, 2026-12-27)

Replaces, for refunds recorded from migration `20270328000000` on, the sentences in FR-014, FR-019, PO-1, `ledger-architecture.md` and SC-005 that make the **first** refund terminal whatever its amount.

| Outcome        | What goes back                                             | Plan, app, seat | Unpaid instalments   |
| -------------- | ---------------------------------------------------------- | --------------- | -------------------- |
| Partial refund | the stated amount, less than what can still go back        | stay            | stay due             |
| Full refund    | everything that can still go back, in one or several steps | end, as before  | cancelled, as before |

- Partial refunds add up under the same cap. The one that reaches it is the full refund.
- Refunds recorded before this keep their effect: a client closed by one stays closed. `app_private.refunds_plan_kept` lists the refunds after which the plan went on; a refund that is not in it ended the plan.
- A payment that was partly given back can't also be taken back as a mistake. Other payments of the plan can.
- After a partial refund a client can renew. They can upgrade too: `addendum-upgrade-credit-and-downgrade-2026-12-27.md` says with what credit.
- The reason is needed: `other` with words, or `coach` with a chosen coach of the workspace and points. The points go off once, in the running Cairo month, in the same transaction, as `refund_staff_fault`. When all of a first purchase goes back, this answers the staff-fault question instead of being taken a second time.
- Unchanged: only the platform owner refunds; any refund takes the seller's acquisition point back once (027 FR-011); FIFO and proportional commission; renewals are not part of the group (FR-042).
- A smaller package was decided later the same day: see the same addendum.
