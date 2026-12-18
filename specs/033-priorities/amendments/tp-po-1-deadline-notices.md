# Amendment TP-PO-1 (TP-BG-07): time-based Trainer notices

Staff inbox (`read_staff_notices`), additive. Migration `20270119400000_tp_trainer_deadline_notices.sql`.

| Kind               | Deadline (existing source)                                  | Raised when                                | Deep link                           |
| ------------------ | ----------------------------------------------------------- | ------------------------------------------ | ----------------------------------- |
| `plan_due_soon`    | D-03 `form_submission_slas.deadline_at`, initial assignment | ≤24h left, pair not delivered              | Client Details, undelivered lab tab |
| `plan_overdue`     | same                                                        | deadline reached, ≤7 days ago              | same                                |
| `checkin_due_soon` | weekly check-in `submitted_at + 24h`                        | ≤6h left, not Followed Up, no open dispute | Check-in review (`assignment`)      |
| `checkin_overdue`  | same                                                        | deadline reached, ≤7 days ago              | same                                |

- Recipient: the current responsible trainer only (`current_assigned_trainer`). Owner escalation stays with F15.
- Excluded: unapproved, deactivated or fully refunded clients.
- Reassignment: the deadline does not reset; the new trainer gets the notice and the previous one no longer sees it.
- Dedupe: (workspace, recipient, assignment, `deadline_soon`|`deadline_overdue`).
- Payload: client name, client id, deadline instant. No answers or health data.
- Producer: `public.run_trainer_deadline_notices()` (service_role), called by the existing every-minute cron worker; 250 per run.
- The client's own submission deadline is not a Trainer notice (deferred by PDN-S39-F15-01).
