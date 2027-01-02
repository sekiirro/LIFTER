-- T02-A-rules Migration 1/4: Responsibility windows schema, answer-open receipts,
-- coverage claims, half-point ledger constraints, per-window transitions/evaluations/disputes,
-- p7_point_lines classification, and p7_route_closed_period support.
-- Strictly additive for wo-final-2 app compatibility. Works with and without 20270330040000-040200.
-- Undo: supabase/cleanup/20270331000100_tp_responsibility_windows_schema_down.sql

-- ---------------------------------------------------------------------------
-- 1. Deterministic opaque UUID helper & Cairo 5-working-day D-03 deadline helper
-- ---------------------------------------------------------------------------
create or replace function app_private.uuid_from_md5(p_input text)
returns uuid
language sql
immutable
security definer
set search_path to ''
as $fn$
  select (
    pg_catalog.substr(h, 1, 8) || '-' ||
    pg_catalog.substr(h, 9, 4) || '-' ||
    pg_catalog.substr(h, 13, 4) || '-' ||
    pg_catalog.substr(h, 17, 4) || '-' ||
    pg_catalog.substr(h, 21, 12)
  )::uuid
  from (select pg_catalog.md5(p_input) as h) x
$fn$;

alter function app_private.uuid_from_md5(text) owner to postgres;
revoke all on function app_private.uuid_from_md5(text) from public, anon, authenticated;
grant execute on function app_private.uuid_from_md5(text) to postgres;

create or replace function app_private.f15_cairo_plan_deadline(p_started_at timestamptz)
returns timestamptz
language plpgsql
immutable
security definer
set search_path to ''
as $fn$
declare
  local_day date;
  local_time time;
  start_day date;
  day_five date;
  working_days integer := 0;
begin
  if p_started_at is null or not pg_catalog.isfinite(p_started_at) then
    raise exception 'invalid_started_at' using errcode = '22023';
  end if;
  local_day := (p_started_at at time zone 'Africa/Cairo')::date;
  local_time := (p_started_at at time zone 'Africa/Cairo')::time;
  start_day := local_day;
  if extract(dow from start_day) = 5 or local_time >= time '18:00' then
    start_day := start_day + 1;
    while extract(dow from start_day) = 5 loop
      start_day := start_day + 1;
    end loop;
  end if;
  day_five := start_day;
  while working_days < 5 loop
    if extract(dow from day_five) <> 5 then
      working_days := working_days + 1;
    end if;
    if working_days < 5 then
      day_five := day_five + 1;
    end if;
  end loop;
  return (day_five + 1)::timestamp at time zone 'Africa/Cairo';
end
$fn$;

alter function app_private.f15_cairo_plan_deadline(timestamptz) owner to postgres;
revoke all on function app_private.f15_cairo_plan_deadline(timestamptz) from public, anon, authenticated;
grant execute on function app_private.f15_cairo_plan_deadline(timestamptz) to postgres;

-- ---------------------------------------------------------------------------
-- 2. app_private.responsibility_windows (authoritative task responsibility & deadline)
-- ---------------------------------------------------------------------------
create table app_private.responsibility_windows (
  id                     uuid primary key default gen_random_uuid(),
  workspace_id           uuid not null references public.workspaces(id) on delete restrict,
  client_id              uuid not null,
  task_kind              text not null check (task_kind in ('checkin', 'initial_plan')),
  task_id                uuid not null,
  source_assignment_id   uuid null,
  window_no              integer not null check (window_no >= 1),
  responsible_trainer_id uuid null references public.staff_profiles(user_id) on delete restrict,
  started_at             timestamptz not null check (pg_catalog.isfinite(started_at)),
  deadline_at            timestamptz null check (deadline_at is null or (pg_catalog.isfinite(deadline_at) and deadline_at > started_at)),
  start_reason           text not null check (start_reason in (
    'sent', 'transfer', 'no_coach_before', 'unassigned_gap', 'migration_backfill'
  )),
  ended_at               timestamptz null check (ended_at is null or (pg_catalog.isfinite(ended_at) and ended_at >= started_at)),
  end_reason             text null check (end_reason is null or end_reason in (
    'answered', 'transferred', 'coach_unavailable', 'assigned'
  )),
  missed_at              timestamptz null check (missed_at is null or pg_catalog.isfinite(missed_at)),
  deduction_entry_id     uuid null references public.p7_adjustment_entries(id) on delete restrict,
  strike_event_id        uuid null references public.workforce_strike_events(id) on delete restrict,
  pre_install_unbilled   boolean not null default false,
  created_at             timestamptz not null default clock_timestamp() check (pg_catalog.isfinite(created_at)),

  foreign key (workspace_id, client_id) references public.clients(workspace_id, id) on delete cascade,
  unique (workspace_id, task_kind, task_id, window_no),
  check ((responsible_trainer_id is null) = (start_reason = 'unassigned_gap')),
  check ((responsible_trainer_id is null) = (deadline_at is null)),
  check ((ended_at is null) = (end_reason is null)),
  check (missed_at is null or responsible_trainer_id is not null)
);

create unique index responsibility_windows_one_open_idx
  on app_private.responsibility_windows (workspace_id, task_kind, task_id)
  where ended_at is null;

create index responsibility_windows_open_coach_idx
  on app_private.responsibility_windows (workspace_id, responsible_trainer_id, task_kind, deadline_at, task_id)
  where ended_at is null and responsible_trainer_id is not null;

create index responsibility_windows_open_ws_idx
  on app_private.responsibility_windows (workspace_id, task_kind, deadline_at, task_id)
  where ended_at is null;

create index responsibility_windows_open_client_idx
  on app_private.responsibility_windows (workspace_id, client_id, task_kind)
  where ended_at is null;

create index responsibility_windows_checkin_due_idx
  on app_private.responsibility_windows (workspace_id, deadline_at, id)
  where task_kind = 'checkin' and responsible_trainer_id is not null and missed_at is null and ended_at is null and not pre_install_unbilled;

create index responsibility_windows_plan_due_idx
  on app_private.responsibility_windows (workspace_id, deadline_at, id)
  where task_kind = 'initial_plan' and responsible_trainer_id is not null and (strike_event_id is null or deduction_entry_id is null);

create unique index responsibility_windows_deduction_idx
  on app_private.responsibility_windows (workspace_id, deduction_entry_id)
  where deduction_entry_id is not null;

create index responsibility_windows_source_asgn_idx
  on app_private.responsibility_windows (workspace_id, source_assignment_id)
  where source_assignment_id is not null;

create index responsibility_windows_open_asgn_idx
  on app_private.responsibility_windows (workspace_id, task_kind, source_assignment_id)
  include (responsible_trainer_id, started_at, deadline_at)
  where ended_at is null and source_assignment_id is not null;

create index responsibility_windows_coach_period_idx
  on app_private.responsibility_windows (workspace_id, responsible_trainer_id, task_kind, deadline_at)
  where responsible_trainer_id is not null;

alter table app_private.responsibility_windows owner to postgres;
alter table app_private.responsibility_windows enable row level security;
alter table app_private.responsibility_windows force row level security;
revoke all on table app_private.responsibility_windows from public, anon, authenticated;
create policy responsibility_windows_postgres_only
  on app_private.responsibility_windows to postgres using (true) with check (true);

insert into app_private.retention_purge_allowlist(table_oid, can_delete, can_update, traverse)
values ('app_private.responsibility_windows'::regclass, true, false, true)
on conflict (table_oid) do update set can_delete = true, can_update = false, traverse = true;

-- ---------------------------------------------------------------------------
-- 3. app_private.checkin_answer_opens (Condition 5 receipt; outlives 30d audit)
-- ---------------------------------------------------------------------------
create table app_private.checkin_answer_opens (
  workspace_id  uuid not null,
  assignment_id uuid not null,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  opened_at     timestamptz not null default clock_timestamp() check (pg_catalog.isfinite(opened_at)),
  primary key (workspace_id, assignment_id, actor_user_id),
  foreign key (workspace_id, assignment_id)
    references app_private.form_submissions(workspace_id, assignment_id) on delete cascade
);

alter table app_private.checkin_answer_opens owner to postgres;
alter table app_private.checkin_answer_opens enable row level security;
alter table app_private.checkin_answer_opens force row level security;
revoke all on table app_private.checkin_answer_opens from public, anon, authenticated;
create policy checkin_answer_opens_postgres_only
  on app_private.checkin_answer_opens to postgres using (true) with check (true);

insert into app_private.retention_purge_allowlist(table_oid, can_delete, can_update, traverse)
values ('app_private.checkin_answer_opens'::regclass, true, false, true)
on conflict (table_oid) do update set can_delete = true, can_update = false, traverse = true;

-- ---------------------------------------------------------------------------
-- 4. app_private.checkin_coverage_claims (once per eligible check-in + mutual hold)
-- ---------------------------------------------------------------------------
create table app_private.checkin_coverage_claims (
  id                       uuid primary key default gen_random_uuid(),
  workspace_id             uuid not null references public.workspaces(id) on delete restrict,
  assignment_id            uuid not null,
  window_id                uuid not null references app_private.responsibility_windows(id) on delete cascade,
  performer_user_id        uuid not null references public.staff_profiles(user_id) on delete restrict,
  covered_trainer_user_id  uuid not null references public.staff_profiles(user_id) on delete restrict,
  claim_month              date not null check (extract(day from claim_month) = 1),
  status                   text not null check (status in ('earned', 'held', 'confirmed', 'revoked')),
  hold_reason              text null check (hold_reason is null or hold_reason = 'mutual_cover'),
  earned_point_id          uuid null references public.p7_earned_points(id) on delete restrict,
  clawback_entry_id        uuid null references public.p7_adjustment_entries(id) on delete restrict,
  rejection_penalty_id     uuid null references public.p7_adjustment_entries(id) on delete restrict,
  restored_entry_id        uuid null references public.p7_adjustment_entries(id) on delete restrict,
  created_at               timestamptz not null default clock_timestamp() check (pg_catalog.isfinite(created_at)),
  decided_at               timestamptz null check (decided_at is null or pg_catalog.isfinite(decided_at)),
  decided_by               uuid null references auth.users(id) on delete restrict,

  unique (workspace_id, assignment_id),
  check (performer_user_id <> covered_trainer_user_id),
  foreign key (workspace_id, assignment_id)
    references app_private.form_submissions(workspace_id, assignment_id) on delete cascade
);

create index checkin_coverage_claims_pair_month_idx
  on app_private.checkin_coverage_claims (workspace_id, claim_month, performer_user_id, covered_trainer_user_id);

create index checkin_coverage_claims_held_idx
  on app_private.checkin_coverage_claims (workspace_id, created_at desc)
  where status = 'held';

create index checkin_coverage_claims_performer_idx
  on app_private.checkin_coverage_claims (performer_user_id, claim_month, workspace_id);

create unique index checkin_coverage_claims_rej_pen_idx
  on app_private.checkin_coverage_claims (workspace_id, rejection_penalty_id)
  where rejection_penalty_id is not null;

alter table app_private.checkin_coverage_claims owner to postgres;
alter table app_private.checkin_coverage_claims enable row level security;
alter table app_private.checkin_coverage_claims force row level security;
revoke all on table app_private.checkin_coverage_claims from public, anon, authenticated;
create policy checkin_coverage_claims_postgres_only
  on app_private.checkin_coverage_claims to postgres using (true) with check (true);

insert into app_private.retention_purge_allowlist(table_oid, can_delete, can_update, traverse)
values ('app_private.checkin_coverage_claims'::regclass, true, false, true)
on conflict (table_oid) do update set can_delete = true, can_update = false, traverse = true;

-- ---------------------------------------------------------------------------
-- 5. Additive changes to existing tables
-- ---------------------------------------------------------------------------

-- 5a. public.p7_earned_points: allow 0.50 strictly for the 3 approved rule versions + opaque client_group_key
alter table public.p7_earned_points
  drop constraint p7_earned_points_points_check;

alter table public.p7_earned_points
  add constraint p7_earned_points_points_check check (
    (rule_version in ('p7-plan-nutrition-v1', 'p7-plan-workout-v1', 'p7-checkin-coverage-v1') and points = 0.50)
    or (rule_version not in ('p7-plan-nutrition-v1', 'p7-plan-workout-v1', 'p7-checkin-coverage-v1') and points = 1.00)
  );

alter table public.p7_earned_points
  add column if not exists client_group_key uuid null;

create index if not exists p7_earned_points_staff_orig_month_idx
  on public.p7_earned_points (staff_user_id, original_month);

-- 5b. app_private.form_submissions: track client self-submission (Condition 4)
alter table app_private.form_submissions
  add column if not exists submitted_by_client boolean not null default true;

-- 5c. app_private.workforce_checkin_transitions: per-window 'Late' history
alter table app_private.workforce_checkin_transitions
  add column if not exists window_id uuid null
    references app_private.responsibility_windows(id) on delete cascade;

drop index if exists app_private.workforce_checkin_transitions_one_status;

create unique index workforce_checkin_transitions_one_non_late
  on app_private.workforce_checkin_transitions (workspace_id, assignment_id, status)
  where status <> 'Late';

create unique index workforce_checkin_transitions_one_late_per_window
  on app_private.workforce_checkin_transitions (workspace_id, assignment_id, window_id)
  where status = 'Late' and window_id is not null;

create unique index workforce_checkin_transitions_one_late_legacy
  on app_private.workforce_checkin_transitions (workspace_id, assignment_id)
  where status = 'Late' and window_id is null;

-- 5d. app_private.p7_checkin_evaluations: track evaluation per window
alter table app_private.p7_checkin_evaluations
  add column if not exists id uuid not null default gen_random_uuid(),
  add column if not exists window_id uuid null
    references app_private.responsibility_windows(id) on delete cascade;

alter table app_private.p7_checkin_evaluations
  drop constraint p7_checkin_evaluations_pkey;

alter table app_private.p7_checkin_evaluations
  add primary key (id);

create unique index p7_checkin_evaluations_window_uidx
  on app_private.p7_checkin_evaluations (workspace_id, window_id)
  where window_id is not null;

create unique index p7_checkin_evaluations_legacy_uidx
  on app_private.p7_checkin_evaluations (workspace_id, assignment_id)
  where window_id is null;

-- 5e. app_private.workforce_checkin_disputes: 1 dispute per deduction (penalty_entry_id)
alter table app_private.workforce_checkin_disputes
  add column if not exists window_id uuid null
    references app_private.responsibility_windows(id) on delete cascade,
  add column if not exists penalty_entry_id uuid null
    references public.p7_adjustment_entries(id) on delete restrict;

create unique index workforce_checkin_disputes_penalty_uidx
  on app_private.workforce_checkin_disputes (workspace_id, penalty_entry_id)
  where penalty_entry_id is not null;

-- ---------------------------------------------------------------------------
-- 6. Update app_private.p7_point_lines (never misclassify new kinds as Sales 'acquisition')
-- ---------------------------------------------------------------------------
create or replace view app_private.p7_point_lines as
select
  e.workspace_id,
  e.staff_user_id,
  e.id,
  'earned'::text as source,
  case e.rule_version
    when 'p7-activation-v1' then 'activation'::text
    when 'p7-plan-nutrition-v1' then 'plan_nutrition'::text
    when 'p7-plan-workout-v1' then 'plan_workout'::text
    when 'p7-checkin-coverage-v1' then 'checkin_coverage'::text
    when 'p7-sales-acquisition-v1' then 'acquisition'::text
    else 'other_earned'::text
  end as kind,
  e.points,
  e.effective_month,
  e.original_month,
  e.recorded_at
from public.p7_earned_points e
union all
select
  a.workspace_id,
  a.staff_user_id,
  a.id,
  'adjustment'::text as source,
  case
    when a.reversal_of_entry_id is not null and undone.reason_code = 'coverage_clawback' then 'coverage_restore'::text
    when a.reversal_of_entry_id is not null then 'dispute'::text
    when a.reason_code = 'coverage_clawback' then 'coverage_clawback'::text
    when a.reason_code = 'plan_delay' then 'plan_delay'::text
    when a.reason_code = 'checkin_delay' then 'checkin_delay'::text
    when a.reason_code = any (array['refund_reversal'::text, 'sales_acquisition_refund'::text]) then 'refund'::text
    else 'manual'::text
  end as kind,
  a.points,
  a.effective_month,
  coalesce(undone.original_month, undone.effective_month, a.original_month, a.effective_month) as original_month,
  a.recorded_at
from public.p7_adjustment_entries a
left join public.p7_adjustment_entries undone on undone.id = a.reversal_of_entry_id
union all
select
  q.workspace_id,
  q.trainer_id as staff_user_id,
  q.id,
  'quality'::text as source,
  'results'::text as kind,
  q.net_points as points,
  ((q.month || '-01'::text))::date as effective_month,
  ((q.month || '-01'::text))::date as original_month,
  q.created_at as recorded_at
from (
  select distinct on (r.workspace_id, r.trainer_id, r.month, r.category)
    r.id, r.workspace_id, r.trainer_id, r.month, r.net_points, r.created_at
  from public.p7_monthly_quality_revisions r
  order by r.workspace_id, r.trainer_id, r.month, r.category, r.revision desc
) q;

alter view app_private.p7_point_lines owner to postgres;

-- ---------------------------------------------------------------------------
-- 7. Update app_private.p7_route_closed_period to recheck access for new earned kinds
-- ---------------------------------------------------------------------------
create or replace function app_private.p7_route_closed_period()
returns trigger
language plpgsql
set search_path to ''
as $fn$
declare
  candidate_month date;
  original_month date;
  actor uuid := auth.uid();
  source_kind text;
begin
  original_month := coalesce(new.original_month, new.effective_month);
  candidate_month := new.effective_month;

  if tg_table_name = 'p7_earned_points' then
    if new.rule_version = 'p7-activation-v1' then
      select a.activation_source into source_kind
      from public.productivity_units u
      join public.subscription_activations a
        on a.workspace_id = u.workspace_id and a.id = u.activation_id
        and a.subscription_id = u.subscription_id
      where u.workspace_id = new.workspace_id and u.id = new.source_key;
    elsif new.rule_version in ('p7-plan-nutrition-v1', 'p7-plan-workout-v1', 'p7-checkin-coverage-v1') then
      source_kind := 'plan_deliveries';
    end if;
  end if;

  for attempt in 1..120 loop
    perform app_private.p7_lock_period(new.workspace_id, candidate_month);
    if candidate_month < app_private.p7_month_for_trigger(clock_timestamp()) then
      perform app_private.p7_points_pay_lock(new.staff_user_id);
    end if;

    if source_kind is not null then
      perform app_private.p7_recheck_f19_earned_actor(
        new.workspace_id, actor, source_kind
      );
    end if;

    if not exists (
      select 1 from public.p7_month_snapshots s
      where s.workspace_id = new.workspace_id
        and s.effective_month = candidate_month
    ) and not app_private.p7_points_are_paid(new.staff_user_id, candidate_month) then
      new.effective_month := candidate_month;
      new.original_month := original_month;
      return new;
    end if;

    candidate_month := greatest(
      app_private.p7_month_for_trigger(clock_timestamp()),
      (candidate_month + interval '1 month')::date
    );
  end loop;

  raise exception 'p7_period_route_retry' using errcode = '40001';
end
$fn$;

alter function app_private.p7_route_closed_period() owner to postgres;

notify pgrst, 'reload schema';
