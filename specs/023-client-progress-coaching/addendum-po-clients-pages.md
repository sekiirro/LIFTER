# Addendum: Platform Owner Clients pages and staff readings (Lab, 2026-12-27)

Owner-approved. Migration `20270327000000_po_client_pages.sql`. No table, no money rule and no date rule changes.

1. **Staff may add a measurement** (`record_client_measurement`): anyone with coaching work in that workspace, for an approved, active client, for a measurement the workspace's weekly form asks for, inside that form's limits, for a day of the last 366 days up to today (Cairo). One value per client, measurement and day; a second one is refused, the existing one is corrected instead. The row keeps who entered it, and it is audited. Corrections go through the existing `correct_progress_measurement` and keep every earlier value.
2. **Last day of access** is the day before the exclusive end date, in Cairo. Every page and the file use it.
3. **Frozen**: days left are the days from the return to the last day. The frozen days are never counted down and never counted twice. The end date already contains them.
4. **A client's subscriptions** (`client_terms`) are read from the first subscription, renewals, upgrades, date corrections and freezes, in the order they were recorded, by the same steps as `f13_project_entitlement`. An upgrade that keeps the first day is the same stretch with another package.
5. **Weeks**: a week is seven days that are not frozen, counted from the first activation, as the check-ins are asked. A renewal does not restart the count.
6. **The list** (`po_client_directory_v2`, same contract): shows the package in force after a renewal; a check-in the client never sent waits only while it is the newest one and the subscription is active; the order "Waiting" follows the moment something is due, not the seconds left, so pages do not move while they are turned.
7. **`po_client_place`, `po_client_rows`, `po_client_file`, `po_client_answers`, `po_client_csv`** answer only the Platform Owner. Reading answers and measurements, and every file, is recorded. The file has at most 10,000 clients, no notes and no health answers.
8. The Workspace Owner's and the trainer's lists, exports and records are unchanged.
