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

## Turning it on

No migration turns automatic sending on, so a database that was just built sends nothing by itself. That includes a Lab database that was built or restored without its `cron` rows: this is why sending was off in the Lab from 2026-12-22 to 2026-12-26. The studio says so on every sending rule. As the database owner (`postgres`), once per database:

```sql
select app_private.forms_sending_activate();
select * from app_private.forms_sending_status();
```

This turns on both jobs. They can still be switched one by one (`f15_intake_delivery_schedule_activate`, `f23_weekly_checkin_schedule_activate`).

| Job                          | When              | What                                                              |
| ---------------------------- | ----------------- | ----------------------------------------------------------------- |
| `lifter-f15-intake-delivery` | every 5 minutes   | forms sent on joining, on renewal, on repeat and on a chosen day  |
| `lifter-f23-weekly-checkins` | 5 past every hour | weekly check-ins, their reminders, and the notice at the deadline |

Production: only with the owner's approval, see OP-04 in `docs/13-production-readiness.md`.

**What leaves the database:** nothing. Both jobs write rows: forms waiting in the client portal, and notices in its inbox. There is no email, push or Telegram in them, and the database has no extension that can call out (`pg_net`, `http`, `dblink`).

## Who gets nothing (`20270319001000_forms_automatic_sending.sql`)

- Clients of a suspended workspace. When it opens again, that day's forms still go out. Earlier days are not caught up.
- Clients whose account is deleted or being deleted. The row stays approved for good, so every kind of sending asks for `deletion_state = 'active'`.
- As before: clients who are deactivated, not approved, frozen, expired or refunded.

## When a run fails

- One workspace that fails never stops the others. Its day is not written down, so the next run tries again until the day is over.
- The weekly job runs one step, `app_private.f23_weekly_checkin_tick()`. Check-ins, reminders and deadline notices each succeed or fail alone.
- A whole day without the database running: a form for a chosen day still goes out on one of the next three days, and forms on joining and renewal go out later. A weekly check-in or a repeating form of that day is not sent.

## Monitoring

- In the page: `public.read_forms_studio(workspace_id)` returns `automatic` and `automaticWeekly`.
- `select * from app_private.forms_sending_status();` shows both jobs, their last run, how many forms it sent and its last error.
- `select * from app_private.form_delivery_scheduler_runs order by ran_at desc limit 50;`
- `select * from cron.job_run_details where jobid in (select jobid from cron.job where jobname like 'lifter-f%') order by start_time desc limit 20;`

## Turning it off

```sql
select app_private.forms_sending_deactivate();
```

Forms that were sent, rules and history stay. The immediate deliveries on approval and renewal (`f15_approval_auto_delivery`, `f15_renewal_auto_delivery`) look at the job and stop with it. A client's first form does not depend on it: approval itself hands that over.
