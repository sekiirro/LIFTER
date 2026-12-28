# Addendum: the Platform Owner's Packages page (Lab, 2026-12-27)

Owner approval: 2026-12-27, mockup "The Bands" and integration on the Lab without a second stop. The Workspace Owner keeps the page they have. Pricing, currency, rounding, commission and renewal rules are those of this specification; nothing in them changed.

## What is new

- **One read**, `po_packages_page`: groups with their selling days, level names, every package with every version, and the people on each version: links that still work, people waiting for approval, approved and not started, subscribed (paused ones too) and ended without renewing. A person stands on the last terms written for them: their own, a renewal's or an upgrade's. Refunded, deleted, deactivated and rejected people are left out.
- **Publishing**, `po_package_publish`: names the version that was in force when the change was begun. If another one is in force by now, nothing goes out and the page says which.
- **A new package**, `po_package_create`: the group if it is missing, the package, its first version and whether it is on sale, in one transaction. There is no half-made package.
- **On sale**, `po_package_sale`: putting one on sale also names the version that was seen. Stopping does not need to.
- **Selling days**, `po_package_days`, and **level names**, `po_package_levels`: all of it or none. A level name that was not changed is not written, so it goes on following the platform's.
- Every one of them checks the Platform Owner and the workspace itself, and goes through the publication, availability, period and name functions that were there before. The audit records are theirs.

## Rules the page keeps

- An answer that never came is looked up first. If it cannot be looked up it is "not sure", never "failed", and trying again is safe: the same thing asked twice is done once.
- Dragging a price only fills in the number. It never publishes, and any exact price can be typed.
- Half or double the price in force is asked about once more, and can be confirmed.
- "Look ahead" is a what-if. It never adds up money and says that nobody is committed to renew.
- The last selling day is shown and typed as the day itself; it is stored, as before, as the day after it.
- Two currencies are never compared or converted.

## Left out

Upgrade, downgrade and partial-refund policy.
