# F15 Automatic Form Delivery Scheduler Architecture

## Overview

The F15 Automatic Form Delivery Scheduler materializes `public.form_assignments` for published, active intake form sending rules (`app_private.form_assignment_policies`) completely independently from:

- **Late-submission alert evaluation** (`lifter-f15-alerts` -> `app_private.f15_alert_schedule_run()`)
- **Weekly check-in schedule** (`lifter-f23-weekly-checkins` -> `app_private.f23_weekly_checkin_run()`)

## Migrations

1. `supabase/migrations/20270215010000_forms_draft_sending_rules.sql`
   - Adds `active boolean not null default true` on `app_private.form_assignment_policies`.
   - Adds `app_private.form_draft_sending_rules` for draft configuration and atomic promotion inside `app_private.publish_workspace_form`.
   - Separates `read_forms_sending_rules` telemetry: `schedulerActive` checks `cron.job.jobname = 'lifter-f15-intake-delivery'` and `alertsSchedulerActive` checks `cron.job.jobname = 'lifter-f15-alerts'`.
2. `supabase/migrations/20270216000000_f15_automatic_form_delivery_scheduler.sql`
   - Adds partial index `f15_active_auto_delivery_policies_idx` on `app_private.form_assignment_policies (workspace_id, trigger_kind, form_id)` for zero-scan idle cron ticks.
   - Adds bounded status table `app_private.form_delivery_scheduler_state` (`id = 1`) and activity-only log table `app_private.form_delivery_scheduler_runs`.
   - Adds `app_private.f15_deliver_single_policy(policy, today, only_client_id)` covering all automatic triggers:
     - **`recurring`**: Cairo calendar recurrence (`recurring:YYYY-MM-DD`), strict F13 `'active'` check, auto-resume after freeze with no missed-day catch-up.
     - **`renewal`**: per-renewal occurrence key `renewal:<renewal_id>`, honors latest `subscription_renewal_date_revisions.service_start_date` and freeze reflow, skips historical renewals recorded and started before policy configuration, delivers on F13 `'active'` on/after service start, automatically catches up missed days until delivered once.
     - **`joining` / `onboarding`**: per-client occurrence key `joining:<client_id>` / `onboarding:<client_id>`, supports `all_active_clients`, `new_clients` (`registration_approval_events.approved_at >= policy.configured_at`), and `specific_clients`, accepts F13 `'active'`, `'future'`, and `'awaiting_activation'`, and avoids duplicating an already-assigned `'initial:<client_id>'` onboarding assignment.
     - **`manual`**: never auto-scheduled.
   - Adds immediate event triggers (gated on `'lifter-f15-intake-delivery'` being active in `cron.job`):
     - `f15_approval_auto_delivery` on `app_private.registration_approval_events` for immediate joining/onboarding delivery.
     - `f15_renewal_auto_delivery` on `public.subscription_renewals` for same-day active renewals.
   - Adds owner-only `pg_cron` runner `app_private.f15_intake_delivery_run(p_today, p_workspace_id, p_trigger_source)` with per-policy fault isolation (`begin ... exception when others`) and advisory lock serialization (`f15-form:<workspace_id>:<form_id>`).

## Performance & Infrastructure Cost

- Runs natively inside PostgreSQL via `pg_cron` (`'*/5 * * * *'`), reusing existing DB scheduling infrastructure (`f15-alerts`, `f23-weekly-checkins`) with **zero Cloudflare Worker invocations or HTTP roundtrips**.
- Idle cron ticks perform a single partial-index scan and one singleton row upsert in `form_delivery_scheduler_state` (`form_delivery_scheduler_runs` inserts only when `assignments_created > 0` or `error_count > 0`).

## Production Activation Requirements

Migration `20270216000000` intentionally leaves `pg_cron` unscheduled so migrations stay deterministic across CI/test stacks. To activate in an approved environment as database owner (`postgres`):

```sql
select app_private.f15_intake_delivery_schedule_activate();
```

In UI Lab (`127.0.0.1:26441`), `'lifter-f15-intake-delivery'` is active on schedule `'*/5 * * * *'`.

## Monitoring

- Live scheduler state & UI surface: `public.read_forms_sending_rules(workspace_id)` returns live `schedulerActive`, `alertsSchedulerActive`, `lastDeliveryRunAt`, and `lastDeliveryRunStatus`.
- DB operational inspection (postgres owner):
  - `select jobid, jobname, schedule, active from cron.job where jobname = 'lifter-f15-intake-delivery';`
  - `select * from app_private.form_delivery_scheduler_state;`
  - `select * from app_private.form_delivery_scheduler_runs order by ran_at desc limit 50;`
  - `select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'lifter-f15-intake-delivery') order by start_time desc limit 20;`

## Rollback / Deactivation Procedure

To pause or stop automatic intake delivery cleanly without dropping assignments, audit logs, or policies:

```sql
select app_private.f15_intake_delivery_schedule_deactivate();
```

Event triggers (`f15_approval_auto_delivery`, `f15_renewal_auto_delivery`) and `read_forms_sending_rules` immediately observe the inactive cron entry and stop automatic delivery.
