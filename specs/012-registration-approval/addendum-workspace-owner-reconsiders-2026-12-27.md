# Addendum: a Workspace Owner may reconsider a rejection (owner, 2026-12-27)

Replaces "only the PO may reconsider" in the acceptance scenarios, FR-026 and ND-F12-5. The database already allowed it; the app now does too.

- A Workspace Owner with `approve_registration` may reconsider a rejected registration of their own workspace. Trainers and Sales may not.
- "Reconsider" opens the normal review. Only the last button, after the day of the payment and the confirmation, approves it and records the first payment, once. Closing it keeps the rejection.
- Rights and state are checked again at that moment. A repeated press gives the same answer.
- Correcting a recorded payment stays with the platform owner.
