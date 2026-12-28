# Addendum: upgrade after a partial refund, and moving to a smaller package (owner, 2026-12-27)

## Upgrade after a partial refund (completes FR-038, SC-034)

- The credit is what was collected for the original package minus what went back from it. The owner's example: 1,000 − 100 = 900, so a package of 1,500 costs 600 more.
- With an earlier upgrade and no renewal, the net upgrade charge counts too. After a renewal only the original payment counts, as before.
- A refund that ends the subscription still ends it: no upgrade. Unpaid instalments still stop an upgrade.
- Nothing recorded earlier changes. `app_private.subscription_upgrade_credit(workspace, subscription)` is the one place that knows the number.

## A smaller package (money rules approved by the owner, 2026-12-27)

> Owner, 2026-12-28: "Downgrade rules are approved as implemented. Previous refunds and manually adjusted dates block mid-term downgrades only within the current term. Sales keeps its point."

- From the client's subscription, platform owner only: now, on a date, or at the next renewal. Opening it and trying choices changes nothing.
- **Smaller is a lower level of service** (`tier_rank`). The same level for fewer days is a _shorter package_: said so, and only possible at a renewal. Costing less is neither, and isn't offered.
- **What goes back:** `(price of the term − new price) × usable days left ÷ days of the package`, rounded to the piaster. 1,400 to 750 after 40 of 90 days: 361.11. Frozen days are neither used nor left.
- The owner may write another amount, zero included, with a reason that stays in the record. Never everything: that is a refund, and ends the plan.
- The last day stays. The app and the plans stay open. A renewal afterwards starts from the smaller package. An upgrade credits what the next section says.
- **LIFTER's share** follows the money that really went back, by the rounding every refund has. No points move: neither the coach's nor the one Sales got for the sale.
- **Not inside a term**, on the page and in the database: something unpaid, a renewal paid ahead, money that went back from this term before, dates set by hand in this term, another length. Also: not on sale, not cheaper, nothing left. The next renewal stays open.
- **On a date** is an agreement (`app_private.subscription_downgrades.on_date`). Nothing runs by itself. When the day comes it waits in Priorities ("Package changes") and on the client's page, with today's numbers beside those of the agreement. It can be changed or cancelled. A renewal or an upgrade ends it.
- The change and its refund are written together (`public.po_move_to_smaller`), only when somebody says that the money went back. Everything is checked again then; another number than the one on screen is refused.
- `public.subscription_package_changes` keeps each change once, with its days, its proposal, what went back and why. It can't be rewritten.
- The money goes back from the payments of the term they are in, also a renewed one.

## The way back up (after the review of 2026-12-28, `20270328010500_review_corrections`)

- **Nothing went back in the renewed term they are in:** the credit is the original payment alone, less its own refunds. FR-038 and SC-034 as they are.
- **Something went back in it:** the credit is the smaller of that number and what is left of this term's money, which is the renewal and the upgrades since it began, less their refunds. Never below zero. Both 1,400 renewed at 1,400 and 750 renewed at 1,400, then down to 750 with 650 back: credit 750, and 650 to go up again.
- A refund in a term that is over doesn't count, unless it came out of the original payment.
- **An upgrade starts from the package they are on today**, whether a renewal, an upgrade or a smaller package brought them there. So the package they have is never offered again. A renewal paid ahead counts from the day it begins.
- **The last day stays** (owner, 2026-12-28; `20270328010600_same_term_keeps_its_end`) when the package they are on came from a smaller-package change in the term they are in and the new one has as many days. Freeze days and a renewal paid ahead stay in it too. 1,400 renewed until 28 March, down to 750, up to 1,400 or to a third package of 90 days: still 28 March.
- Every other upgrade counts its dates as FR-038 and FR-039 say: another number of days, a renewed term without a smaller package, or a smaller package in a term that is over.
- An upgrade that adds nothing is allowed. LIFTER's share of it is zero.
- Payments shows as gone back from the first purchase only what came out of it. What came out of a renewal is said beside the upgrade, where it counts.
- **All of a first purchase went back and it was nobody's fault** (`other`): the staff-fault question (027 FR-011) is answered with "no" in the same transaction, without deductions. Points that an earlier part cost a coach stay.
