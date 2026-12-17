# Implementation Plan: Subscription expiry notices and scoped client list

**Branch**: `s71-028-expiry` | **Date**: 2026-11-27 | **Spec**: [spec.md](spec.md)

## Summary

Extend the current F22 client inbox, F23 staff notice inbox, F13 expiry projection, staff/client read surfaces, and existing authorized directory/report route to deliver approved expiry notices and a scoped expiring/expired list. Expose the existing directory projection's exact effective-expiry instant and subscription ID to the WO home Expiring card through that same authorized bounded read. No duplicate inbox, directory page, report page, or cron job. S71-PO-1 makes this the first/highest-priority P8 spec and supersedes the v1-scope.md P8 hardening deferral.

## Technical Context

**Language/Version**: TypeScript/Next.js app and PostgreSQL/Supabase as in repository; no code changed in this spec PR.
**Primary Dependencies**: Existing F13 projector; F22/F23 notice tables and RPCs; existing client directory/report route; existing pg_cron owner-only activation patterns.
**Storage**: Existing private notice tables and authoritative subscription/lifecycle records.
**Testing**: Planned unit, RPC/contract, and integration authorization/idempotency suites; not run in this docs-only spec lane.
**Target Platform**: Existing LIFTER web app, Supabase, current Worker cron deployment.
**Project Type**: Web application plus database RPC/jobs.
**Performance Goals**: No numeric target specified; use bounded pagination, indexed due-stage reads, and existing route performance measurement.
**Constraints**: This S88 C18 backend lane adds only the explicitly approved gated schedule for the existing evaluator; no new inbox/list/evaluator. Current F26 retention (`specs/026-retention-purge/spec.md` FR-004 / S70-R47) and owner-only scheduling gates remain authoritative.
**Scale/Scope**: P8 expiry behavior for subscriptions/workspaces already represented in F13.

## Constitution Check

- I Strict Workspace Isolation: PASS; current actor/workspace/object checks plus private forced-RLS tables.
- III PO Governance & Least Privilege: PASS; PO/own-WO/all Trainers with coaching access in the client workspace; Sales denied by default; Trainer authorization is rechecked at send/read/list.
- VII Privacy & Health Data: PASS; inbox state stores IDs/codes only; names resolve at current authorized read; no health values in logs/audit.
- VIII Bilingual Accessible UI: PASS; extend existing surfaces, complete state matrix; proposed copy only pending per-screen PO approval.
- IX Reliable Idempotent Operations: PASS; deterministic recipient/subscription/stage uniqueness and concurrency-safe producer.
- Constitution conflict: none. No amendment proposed.

## Reuse decisions

| Area                  | Existing source                                                                                                                                                  | Decision                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Effective expiry      | F13 entitlement projector and lifecycle events                                                                                                                   | Use the current projected expiry; never create a competing expiry calculator.                                                                                                                                                                                                                                                                                                                |
| Client notices        | `app_private.client_inbox_notices`, `f22_enqueue_client_notice`, `read_client_notices`, `mark_client_notice_read`                                                | Extend approved kind and dismiss/read fields/RPCs. Existing recipient is client self only.                                                                                                                                                                                                                                                                                                   |
| Staff notifications   | F15 `read_form_alert_inbox` / `mark_form_alert_read`, `app/api/forms/alerts/route.ts`; F23 `staff_inbox_notices`, `read_staff_notices`, `mark_staff_notice_read` | Create ONE shared notifications surface in the staff app shell that lists F15 form alerts, F23 notices, and expiry kinds. Reuse existing APIs; no duplicate inbox, table, worker, or Realtime publication. The gated expiry pg_cron schedule is separately specified in FR-014. Copy is PROPOSED.                                                                                            |
| Staff unread state    | Existing F15 form-alert and F23 staff-notice rows, RPC adapters, and notification Server Action                                                                  | Add an unread RPC for each existing source and route both through the shared action. Preserve F15 recipient authorization and F23 recipient/current-workspace access predicates; only `read_at` may change; repeated unread calls are idempotent. No RLS/policy or existing table-grant change; grant authenticated execute only on the new RPCs. Authority: S91-PO-7 and S91-PO-9 item 1.A. |
| Staff directory/list  | Existing `/clients` route and staff directory RPC                                                                                                                | Add expiry filter/status to its current authorized query and UI. Do not create an expiry list page.                                                                                                                                                                                                                                                                                          |
| WO home Expiring card | Existing authorized staff directory RPC and server-side adapter                                                                                                  | Return subscription ID and F13 effective expiry instant with existing expiring/expired rows; preserve workspace authorization, state filtering and bounded reads.                                                                                                                                                                                                                            |
| Scheduler             | Existing evaluator `app_private.f23_subscription_expiry_notices_run()` and pg_cron owner-only activation patterns in F23/F11                                     | Register 05:00 and 06:00 UTC cron triggers with a Cairo 08:00 guard, preserving PO-selected 08:00 Africa/Cairo across standard/daylight time. Owner-only activation/deactivation; no migration-time activation. Evaluator writes are idempotent.                                                                                                                                             |
| F15 late alerts       | F11 T057 and F15 forms inbox/scheduler                                                                                                                           | Keep separate form deadlines/stages and behavior; no new client-late or Trainer-late schedule.                                                                                                                                                                                                                                                                                               |
| Retention             | F26 approved 30-day rules and existing purge activation gate                                                                                                     | Extend F26's existing purge allowlist/flow for notice rows (`specs/026-retention-purge/spec.md` FR-004 / S70-R47); currently applies no dispute retention hold (S76-PO-1 1C); do not add another purge cron or alter the approved clock.                                                                                                                                                     |
| P7 audit privacy      | F27 role-safe P7 data/audit boundary                                                                                                                             | Expiry notices and list must not query or reveal P7 audit details.                                                                                                                                                                                                                                                                                                                           |

## Scope split and reasoning

- **028 first**: highest priority named by S71-PO-1; a prerequisite for operational follow-through and combines only the shared expiry lifecycle plus scoped list.
- **029 PO drill-down**: report depth is independently shippable and is split from export because it reuses reporting readers and has different open dimension choices.
- **030 PO full export**: separate security-sensitive export with its own schema/package decision and audit/access lifecycle.
- **031 hardening**: external pen-test readiness and performance measurement share pre-production evidence gates but not product data flows; vendor/budget/timing and performance targets remain PO choices.
- Leaderboard is excluded because spec 024 already owns it (including legal gating).

## Clarifications and open decisions

S71-PO-1 scope is settled. S71-PO-6 records all-Trainer access and one new notice pair per new expiry date. S71-R12 records technical defaults for immediate-once T-3 when expiry is upcoming and less than 72 hours away, and the inclusive-now/exclusive-72-hour expiring window. S76-PO-1 (ruling S76-R6) settles staff notifications date formatting (028-06 A: day-first en-GB) and dispute retention hold scope (028-R1 1C: no dispute hold until an approved dispute source exists per F26 `specs/026-retention-purge/spec.md` FR-004 / S70-R47, with 2A/3A/4A/5B conditions binding when an approved source exists). No open PO ambiguities remain; proposed copy remains subject to per-screen approval.

## Proposed implementation slices

1. Add RED tests first for role/RLS denial, state/stage eligibility, F13 Cairo expiry-date-to-instant conversion, current recipient resolution, and lifecycle races. Serialize evaluation with the existing per-subscription lifecycle lock; recheck state/recipients after waits.
2. Extend existing notice-kind/read/dismiss RPC seams and evaluator schedule; prove owner-only activation, Cairo DST guard, repeated registration, evaluator idempotency, concurrent claims, lifecycle changes and safe errors.
3. Extend the current directory filter and build one shared staff notifications surface in the app shell. Verify F15/F23/expiry list composition, existing API reuse, all-Trainer coaching access RLS matrix, pagination, localization/accessibility states, and no P7 audit disclosure.
4. For staff mark-unread, first prove recipient/workspace/role denials and the read→unread→read round-trip across F15 and F23; then extend the F23 guard and add narrowly scoped idempotent RPCs plus the shared Server Action adapters. Preserve RLS, existing table grants, and all non-read fields.
5. Extend F26 purge allowlist (`specs/026-retention-purge/spec.md` FR-004 / S70-R47). Keep notice rows while the account is active; after closure/deletion apply the approved 30-day clock and holds already defined by approved sources (open refund lockouts). Feature 028 currently applies NO dispute retention hold (S76-PO-1 1C, S76-R6); dispute hold conditions (2A/3A/4A/5B) apply only once an approved dispute category/source exists. Keep audit's separate 30-day-from-creation clock. Existing purge activation gates remain unchanged.

## Structure Decision

Documentation lives under `specs/028-subscription-expiry/`. This S88 slice adds a gated pg_cron registration for the existing evaluator; it adds no evaluator, notification table, inbox, or duplicate UI surface.

## PO delivery gates

Per-screen AR/EN copy approval is still required before UI copy ships. The four MCQs gate only the listed product semantics. Sol Medium's independent critique found 3 HIGH and 3 MEDIUM items; all six have been addressed in the updated spec, data model, contract, tasks, and retention wording. Its report is in `checklists/critique-sol-medium.md`.
