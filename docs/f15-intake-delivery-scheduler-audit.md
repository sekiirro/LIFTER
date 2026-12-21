# F15 Intake Delivery Scheduler Audit

## Summary of Investigation

Prior to UI Lab migration `20270215010000_forms_draft_sending_rules.sql`:

1. **Conflated `schedulerActive` signal in `public.read_forms_sending_rules`**:
   - Migrations `20270108130000_forms_sending_rules_read.sql` and `20270108130100_forms_sending_rules_workspace_exists.sql` queried `cron.job` for `jobname = 'lifter-f15-alerts'` and exposed the boolean result as `schedulerActive`.
   - In the UI (`StudioDelivery.tsx`), `schedulerActive` was rendered as _"Automatic sending is on / off"_.

2. **What `'lifter-f15-alerts'` actually does**:
   - Defined in `20261112022800_f15_alert_schedules.sql`, `'lifter-f15-alerts'` executes `app_private.f15_alert_schedule_run()` -> `app_private.evaluate_forms_alerts_core(clock_timestamp(), 250)`.
   - Its sole responsibility is evaluating **late-submission and missed-deadline trainer/client alerts**, not creating or delivering intake `form_assignments`.
   - Per `20261112022800_f15_alert_schedules.sql` line 308, even `'lifter-f15-alerts'` is intentionally unscheduled in migrations until explicitly activated under production release gates. In the live UI Lab database (`cron.job`), zero cron jobs are currently scheduled (`[]`).

3. **What is missing for automated intake form delivery**:
   - `public.materialize_intake_assignment_occurrence(p_workspace_id, p_form_id, p_occurrence_key)` and `app_private.materialize_intake_assignment_occurrence_core(p_workspace_id, p_form_id, p_occurrence_key, p_evaluation_date)` implement deterministic assignment materialization for `all_active_clients`, `new_clients`, `specific_clients` across `manual`, `joining`, `onboarding`, `renewal`, and `recurring` triggers (strictly gated on published versions `v.status = 'published'` and valid `terms_policy_version`).
   - However, **no background pg_cron runner, queue worker, or event consumer currently exists in the repository to invoke `materialize_intake_assignment_occurrence_core` automatically** on a schedule (e.g., `'lifter-f15-intake-delivery'` for daily `recurring` / event-driven `joining`/`renewal` policies).
   - Compare with Weekly Check-ins (`20261118200200_f23_weekly_checkin_schedule.sql` and `20270128110200_f23_checkin_deadline_notice.sql`), which have an explicit `app_private.f23_weekly_checkin_run()` function and `'lifter-f23-weekly-checkins'` job definition.

4. **Safe Changes Applied (UI Lab)**:
   - `public.read_forms_sending_rules` now separates:
     - `schedulerActive`: checks `cron.job.jobname = 'lifter-f15-intake-delivery'` (accurately reporting `false` because no automatic intake delivery cron exists or is enabled).
     - `alertsSchedulerActive`: checks `cron.job.jobname = 'lifter-f15-alerts'` separately for late-submission alerts.
   - No background `cron.schedule` jobs were activated, and no unapproved scheduling semantics were introduced.
