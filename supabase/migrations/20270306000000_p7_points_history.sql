-- Points: one reading of every point, automatic evaluation of overdue check-ins, and a dispute that remembers its month.
-- No rule changes: what earns or costs a point, and how much, stays exactly as it was. Existing rows are not touched.

/* ------------------------------------------------------------------ one reading */

-- Every point there is, whoever wrote it, in one shape. The report, the closing, the profile and the salary all read this.
-- `original_month` is the month a point belongs to; `effective_month` is the month it counts in.
create view app_private.p7_point_lines as
  select e.workspace_id, e.staff_user_id, e.id, 'earned'::text as source,
    case when e.rule_version = 'p7-activation-v1' then 'activation' else 'acquisition' end as kind,
    e.points::numeric(10,2) as points, e.effective_month, e.original_month, e.recorded_at
  from public.p7_earned_points e
  union all
  select a.workspace_id, a.staff_user_id, a.id, 'adjustment',
    case when a.reversal_of_entry_id is not null then 'dispute'
      when a.reason_code = 'plan_delay' then 'plan_delay'
      when a.reason_code = 'checkin_delay' then 'checkin_delay'
      when a.reason_code in ('refund_reversal', 'sales_acquisition_refund') then 'refund'
      else 'manual' end,
    a.points::numeric(10,2), a.effective_month,
    -- Points given back before this migration were stored without the month of the deduction they undo.
    coalesce(undone.original_month, undone.effective_month, a.original_month, a.effective_month),
    a.recorded_at
  from public.p7_adjustment_entries a
  left join public.p7_adjustment_entries undone on undone.id = a.reversal_of_entry_id
  union all
  select q.workspace_id, q.trainer_id, q.id, 'quality', 'results', q.net_points::numeric(10,2),
    (q.month || '-01')::date, (q.month || '-01')::date, q.created_at
  from (
    select distinct on (r.workspace_id, r.trainer_id, r.month, r.category)
      r.id, r.workspace_id, r.trainer_id, r.month, r.net_points, r.created_at
    from public.p7_monthly_quality_revisions r
    order by r.workspace_id, r.trainer_id, r.month, r.category, r.revision desc
  ) q;
alter view app_private.p7_point_lines owner to postgres;
revoke all on app_private.p7_point_lines from public, anon, authenticated, service_role;
comment on view app_private.p7_point_lines is 'Internal: every point in one shape, with the month it counts in and the month it belongs to.';

-- What a closed month adds up to, split by the month each point belongs to. Frozen together with the totals.
alter table public.p7_month_snapshots add column split jsonb
  constraint p7_month_snapshots_split_check check (split is null or jsonb_typeof(split) = 'object');
comment on column public.p7_month_snapshots.split is
  'staff id -> original month -> points. Null for months closed before the split was kept; those are read from the ledger, which cannot change after closing.';

-- Months closed before today are read from their rows, so those rows must still add up to what was frozen. If one does not,
-- nothing of this may go in before somebody has looked at it.
do $$
declare differs text;
begin
  select string_agg(distinct s.workspace_id || ' ' || s.effective_month, ', ') into differs
  from public.p7_month_snapshots s
  cross join lateral (
    select coalesce(t.key::uuid, l.staff_user_id) as staff, coalesce(t.value::numeric, 0) as frozen, coalesce(l.points, 0) as counted
    from jsonb_each_text(s.totals) t
    full join (select x.staff_user_id, sum(x.points) as points from app_private.p7_point_lines x
      where x.workspace_id = s.workspace_id and x.effective_month = s.effective_month group by x.staff_user_id) l
      on l.staff_user_id = t.key::uuid) d
  where d.frozen <> d.counted;
  if differs is not null then raise exception 'p7_closed_month_differs: %', differs; end if;
end $$;

/* ----------------------------------------------------- overdue check-ins, by themselves */

-- The rule was always there, but nothing ran it. From here on a schedule does.
-- `starts_at` keeps the past out: only a check-in whose 24 hours end after this moment is ever charged automatically.
create table app_private.p7_checkin_evaluator (
  only_row boolean primary key default true check (only_row),
  starts_at timestamptz not null,
  last_run_at timestamptz,
  last_result jsonb
);
insert into app_private.p7_checkin_evaluator (starts_at) values (now());

-- One line per overdue check-in that was looked at, so "was it evaluated, and what came of it" always has an answer.
create table app_private.p7_checkin_evaluations (
  workspace_id uuid not null,
  assignment_id uuid not null,
  due_at timestamptz not null,
  outcome text not null check (outcome in ('deducted', 'already_deducted', 'no_trainer', 'failed')),
  entry_id uuid references public.p7_adjustment_entries(id) on delete restrict,
  attempts integer not null default 1 check (attempts > 0),
  error text,
  evaluated_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id, assignment_id),
  foreign key (workspace_id, assignment_id) references app_private.form_submissions(workspace_id, assignment_id) on delete cascade,
  check ((outcome in ('deducted', 'already_deducted')) = (entry_id is not null)),
  check ((outcome = 'failed') = (error is not null))
);
alter table app_private.p7_checkin_evaluator owner to postgres;
alter table app_private.p7_checkin_evaluations owner to postgres;
alter table app_private.p7_checkin_evaluator enable row level security;
alter table app_private.p7_checkin_evaluator force row level security;
alter table app_private.p7_checkin_evaluations enable row level security;
alter table app_private.p7_checkin_evaluations force row level security;
create policy p7_checkin_evaluator_postgres_only on app_private.p7_checkin_evaluator to postgres using (true) with check (true);
create policy p7_checkin_evaluations_postgres_only on app_private.p7_checkin_evaluations to postgres using (true) with check (true);
revoke all on app_private.p7_checkin_evaluator, app_private.p7_checkin_evaluations from public, anon, authenticated, service_role;

-- The one place that says what "answered in time" means.
create function app_private.p7_checkin_answered_in_time(p_workspace_id uuid, p_assignment_id uuid, p_due_at timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from app_private.workforce_checkin_transitions t
    where t.workspace_id = p_workspace_id and t.assignment_id = p_assignment_id
      and t.status = 'Followed Up' and t.occurred_at <= p_due_at)
$$;
alter function app_private.p7_checkin_answered_in_time(uuid, uuid, timestamptz) owner to postgres;
revoke all on function app_private.p7_checkin_answered_in_time(uuid, uuid, timestamptz) from public, anon, authenticated, service_role;

-- Who may cause the deduction: the schedule itself, the service, or staff who may read the check-in. Only the first is new.
create function app_private.p7_may_charge_checkin(p_workspace_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.role() is not distinct from 'service_role'
    or (auth.uid() is null and session_user in ('postgres', 'supabase_admin'))
    or (auth.uid() is not null and (
      app_private.is_platform_owner()
      or (coalesce(app_private.current_staff_role() in ('trainer'::public.staff_role, 'workspace_owner'::public.staff_role), false)
        and app_private.has_workspace_access(p_workspace_id, 'read_form_answers'))))
$$;
alter function app_private.p7_may_charge_checkin(uuid) owner to postgres;
revoke all on function app_private.p7_may_charge_checkin(uuid) from public, anon, authenticated, service_role;

create or replace function app_private.p7_checkin_late_penalty_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'Late' then return new; end if;
  if not app_private.p7_may_charge_checkin(new.workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  perform app_private.p7_record_checkin_delay_penalty(new.workspace_id, new.assignment_id);
  return new;
end $$;

-- As before: 0.5 once per check-in, for the trainer responsible when the 24 hours ended, in the month they ended.
create or replace function app_private.p7_record_checkin_delay_penalty(p_workspace_id uuid, p_assignment_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  submitted_at timestamptz;
  due_at timestamptz;
  v_client_id uuid;
  trainer_id uuid;
  trigger_month date;
  source_hash text;
  entry_id uuid;
  prior_hash text;
begin
  if not app_private.p7_may_charge_checkin(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select s.submitted_at, a.client_id into submitted_at, v_client_id
  from app_private.form_submissions s
  join public.form_assignments a
    on a.workspace_id=s.workspace_id and a.id=s.assignment_id
  join app_private.form_assignment_policies p
    on p.workspace_id=a.workspace_id and p.id=a.policy_id and p.trigger_kind='weekly_checkin'
  where s.workspace_id=p_workspace_id and s.assignment_id=p_assignment_id
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  for update of s;
  if not found then return false; end if;

  due_at := submitted_at + interval '24 hours';
  if due_at > statement_timestamp()
    or app_private.p7_checkin_answered_in_time(p_workspace_id, p_assignment_id, due_at) then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'f11.responsible_trainer.workspace:' || p_workspace_id::text,0
  ));
  if not app_private.p7_may_charge_checkin(p_workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select a.trainer_user_id into trainer_id
  from public.client_trainer_assignments a
  where a.workspace_id=p_workspace_id and a.client_id=v_client_id
    and a.assigned_at <= due_at and (a.ended_at is null or a.ended_at > due_at)
  order by a.assigned_at desc, a.id desc limit 1;
  if trainer_id is null then return false; end if;

  trigger_month := app_private.p7_month_for_trigger(due_at);
  perform app_private.p7_lock_period(p_workspace_id,trigger_month);
  source_hash := pg_catalog.md5(
    p_workspace_id::text || '|' || p_assignment_id::text || '|' || trainer_id::text ||
    '|-0.50|' || pg_catalog.to_char(due_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US') ||
    '|p7-checkin-delay-v1'
  );

  select e.source_hash into prior_hash
  from public.p7_adjustment_entries e
  where e.workspace_id=p_workspace_id and e.source_key=p_assignment_id;
  if found then
    if prior_hash is distinct from source_hash then
      raise exception 'p7_checkin_idempotency_conflict' using errcode = '23505';
    end if;
    return false;
  end if;

  insert into public.p7_adjustment_entries(
    workspace_id,staff_user_id,points,effective_month,source_key,source_hash,reason_code
  ) values (
    p_workspace_id,trainer_id,-0.50,trigger_month,p_assignment_id,source_hash,'checkin_delay'
  ) on conflict (workspace_id,source_key) do nothing
  returning id into entry_id;
  if entry_id is null then
    select e.source_hash into prior_hash
    from public.p7_adjustment_entries e
    where e.workspace_id=p_workspace_id and e.source_key=p_assignment_id;
    if prior_hash is distinct from source_hash then
      raise exception 'p7_checkin_idempotency_conflict' using errcode = '23505';
    end if;
    return false;
  end if;

  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values (auth.uid(),'workforce.checkin_delay_penalty_recorded','p7_adjustment_entries',entry_id,
    p_workspace_id,jsonb_build_object('reference',p_assignment_id::text));
  return true;
end $$;

-- The one evaluator. The schedule, the closing of a month and the service all call this.
-- Each check-in stands on its own: one that fails is written down and tried again an hour later, and stops nobody else.
create function app_private.p7_evaluate_checkins(
  p_workspace_id uuid default null, p_due_before timestamptz default null,
  p_limit integer default 500, p_ignore_start boolean default false
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  start_at timestamptz;
  item record;
  entry uuid;
  had_entry boolean;
  charged integer := 0;
begin
  select case when p_ignore_start then '-infinity'::timestamptz else e.starts_at end into start_at
  from app_private.p7_checkin_evaluator e;

  for item in
    select s.workspace_id, s.assignment_id, s.submitted_at + interval '24 hours' as due_at
    from app_private.form_submissions s
    join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    where (p_workspace_id is null or s.workspace_id = p_workspace_id)
      and s.submitted_at <= least(statement_timestamp(), p_due_before) - interval '24 hours'
      and s.submitted_at >= start_at - interval '24 hours'
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and not exists (
        select 1 from app_private.p7_checkin_evaluations v
        where v.workspace_id = s.workspace_id and v.assignment_id = s.assignment_id
          and (v.outcome <> 'failed' or v.evaluated_at > statement_timestamp() - interval '1 hour'))
      and not app_private.p7_checkin_answered_in_time(s.workspace_id, s.assignment_id, s.submitted_at + interval '24 hours')
    order by s.submitted_at, s.assignment_id
    limit p_limit
  loop
    begin
      -- Somebody is answering it this very moment: they write the same deduction themselves. The next run looks again.
      continue when not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(
        'p7-checkin-followup:' || item.workspace_id::text || ':' || item.assignment_id::text, 0));
      -- Answered in time while this run was on its way here.
      continue when app_private.p7_checkin_answered_in_time(item.workspace_id, item.assignment_id, item.due_at);
      had_entry := exists (select 1 from public.p7_adjustment_entries e
        where e.workspace_id = item.workspace_id and e.source_key = item.assignment_id);
      insert into app_private.workforce_checkin_transitions(workspace_id, assignment_id, status, occurred_at)
        values (item.workspace_id, item.assignment_id, 'Late', item.due_at)
        on conflict (workspace_id, assignment_id, status) do nothing;
      if not had_entry then
        perform app_private.p7_record_checkin_delay_penalty(item.workspace_id, item.assignment_id);
      end if;
      select e.id into entry from public.p7_adjustment_entries e
        where e.workspace_id = item.workspace_id and e.source_key = item.assignment_id;
      insert into app_private.p7_checkin_evaluations as v (workspace_id, assignment_id, due_at, outcome, entry_id)
        values (item.workspace_id, item.assignment_id, item.due_at,
          case when entry is null then 'no_trainer' when had_entry then 'already_deducted' else 'deducted' end, entry)
        on conflict (workspace_id, assignment_id) do update
          set outcome = excluded.outcome, entry_id = excluded.entry_id, error = null,
            attempts = v.attempts + 1, evaluated_at = clock_timestamp();
      if entry is not null and not had_entry then charged := charged + 1; end if;
    exception when others then
      insert into app_private.p7_checkin_evaluations as v (workspace_id, assignment_id, due_at, outcome, error)
        values (item.workspace_id, item.assignment_id, item.due_at, 'failed', left(sqlstate || ' ' || sqlerrm, 300))
        on conflict (workspace_id, assignment_id) do update
          set outcome = 'failed', entry_id = null, error = excluded.error,
            attempts = v.attempts + 1, evaluated_at = clock_timestamp()
          where v.outcome = 'failed';
    end;
  end loop;
  return charged;
end $$;
alter function app_private.p7_evaluate_checkins(uuid, timestamptz, integer, boolean) owner to postgres;
revoke all on function app_private.p7_evaluate_checkins(uuid, timestamptz, integer, boolean) from public, anon, authenticated, service_role;

-- What the schedule runs: one workspace at a time, each in its own transaction, so it never holds the locks of two at once.
-- A second run that starts before the first has ended leaves at once.
create procedure app_private.p7_checkin_delay_run() language plpgsql as $$
declare
  run_lock constant bigint := pg_catalog.hashtextextended('p7-checkin-delay-run', 0);
  ws uuid;
  charged integer := 0;
begin
  if not pg_catalog.pg_try_advisory_lock(run_lock) then return; end if;
  for ws in select w.id from public.workspaces w order by w.id loop
    charged := charged + app_private.p7_evaluate_checkins(ws);
    commit;
  end loop;
  update app_private.p7_checkin_evaluator set last_run_at = pg_catalog.clock_timestamp(), last_result = pg_catalog.jsonb_build_object(
    'deducted', charged,
    'failing', (select pg_catalog.count(*) from app_private.p7_checkin_evaluations v where v.outcome = 'failed'));
  commit;
  perform pg_catalog.pg_advisory_unlock(run_lock);
end $$;
alter procedure app_private.p7_checkin_delay_run() owner to postgres;
revoke all on procedure app_private.p7_checkin_delay_run() from public, anon, authenticated, service_role;

-- The service's own entry keeps its contract: one workspace, everything overdue, however old. Nothing in LIFTER calls it.
create or replace function public.run_p7_checkin_delay_evaluator(p_workspace_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' or p_workspace_id is null then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then return 0; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-checkin-delay-run', 0));
  return app_private.p7_evaluate_checkins(p_workspace_id, null, 5000, true);
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('lifter-p7-overdue-checkins', '*/10 * * * *', 'call app_private.p7_checkin_delay_run();');
  end if;
end $$;

/* --------------------------------------------------------------- closing a month */

-- Closing first settles what became overdue in that month, then freezes the totals and their split.
create or replace function public.p7_finalize_month(p_workspace_id uuid, p_month date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid; snapshot_id uuid; totals jsonb; split jsonb; watermark timestamptz;
  month_end timestamptz; unsettled integer := 0;
begin
  actor := auth.uid();
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_month is null or extract(day from p_month) <> 1
    or p_month >= app_private.p7_month_for_trigger(statement_timestamp()) then
    return jsonb_build_object('status', 'invalid_period');
  end if;

  if not exists (select 1 from public.p7_month_snapshots s
    where s.workspace_id = p_workspace_id and s.effective_month = p_month) then
    -- Not beside a scheduled run: either would skip what the other is busy with.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-checkin-delay-run', 0));
    month_end := (p_month + interval '1 month')::timestamp at time zone 'Africa/Cairo';
    perform app_private.p7_evaluate_checkins(p_workspace_id, month_end, 5000);
    -- Overdue in this month and still without an answer, because it failed or is being answered right now. It is not lost:
    -- it will count in the next month, marked as this one's. Whoever closes the month is told how many there are.
    select count(*) into unsettled
      from app_private.form_submissions s
      join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
      join app_private.form_assignment_policies p
        on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
      where s.workspace_id = p_workspace_id and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and s.submitted_at < month_end - interval '24 hours'
        and s.submitted_at >= (select e.starts_at from app_private.p7_checkin_evaluator e) - interval '24 hours'
        and not exists (select 1 from app_private.p7_checkin_evaluations v
          where v.workspace_id = s.workspace_id and v.assignment_id = s.assignment_id and v.outcome <> 'failed')
        and not app_private.p7_checkin_answered_in_time(s.workspace_id, s.assignment_id, s.submitted_at + interval '24 hours');
  end if;

  perform app_private.p7_lock_period(p_workspace_id, p_month);
  if actor is distinct from auth.uid() or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  select s.id into snapshot_id from public.p7_month_snapshots s
    where s.workspace_id = p_workspace_id and s.effective_month = p_month for update;
  if snapshot_id is not null then
    return jsonb_build_object('status', 'finalized', 'snapshot_id', snapshot_id,
      'effective_month', p_month);
  end if;

  watermark := clock_timestamp();
  with parts as (
    select l.staff_user_id, l.original_month, sum(l.points)::numeric(12,2) as points
    from app_private.p7_point_lines l
    where l.workspace_id = p_workspace_id and l.effective_month = p_month and l.recorded_at <= watermark
    group by l.staff_user_id, l.original_month
  ), people as (
    select staff_user_id, sum(points)::numeric(10,2)::text as points,
      jsonb_object_agg(original_month::text, points::text) as months
    from parts group by staff_user_id
  )
  select coalesce(jsonb_object_agg(staff_user_id::text, points), '{}'::jsonb),
    coalesce(jsonb_object_agg(staff_user_id::text, months), '{}'::jsonb)
    into totals, split from people;

  insert into public.p7_month_snapshots(workspace_id, effective_month, formula_version,
    source_watermark, totals, split, finalized_by)
  values (p_workspace_id, p_month, 'p7-net-points-v1', watermark, totals, split, actor)
  returning id into snapshot_id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id,
    workspace_id, details)
  values (actor, 'workforce.month_finalized', 'p7_month_snapshots', snapshot_id,
    p_workspace_id, jsonb_build_object('reference', 'p7-month:' || snapshot_id::text));
  return jsonb_build_object('status', 'finalized', 'snapshot_id', snapshot_id,
    'effective_month', p_month) || case when unsettled > 0 then jsonb_build_object('unsettled', unsettled) else '{}'::jsonb end;
end $$;

/* --------------------------------------------------------------------- disputes */

-- Same outcomes as before. New: a point given back keeps the month of the deduction it undoes, and the reason the
-- platform owner writes for taking off more is kept with the points.
drop function public.resolve_workforce_checkin_dispute(uuid, uuid, text, text, uuid);
create function public.resolve_workforce_checkin_dispute(
  p_workspace_id uuid, p_dispute_id uuid, p_outcome text, p_additional_amount text, p_idempotency_key uuid,
  p_reason text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor uuid:=auth.uid(); d app_private.workforce_checkin_disputes%rowtype;
  prior app_private.workforce_checkin_dispute_resolutions%rowtype; request_hash text; staff_id uuid;
  target_month date; penalty_month date; entry_result jsonb; entry_id uuid; signed_points text; penalty_entry_id uuid;
  written_reason text := nullif(pg_catalog.btrim(coalesce(p_reason,''), E' \t\n\r'), '');
begin
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
  if p_workspace_id is null or p_dispute_id is null or p_idempotency_key is null
    or p_outcome is null or p_outcome not in ('valid','falseFollowUp','additionalPenalty')
    or (p_outcome='additionalPenalty' and (p_additional_amount is null or p_additional_amount !~ '^(0|[1-9][0-9]{0,7})\.[0-9]{2}$'
      or p_additional_amount::numeric<=0))
    or (p_outcome<>'additionalPenalty' and p_additional_amount is not null)
    or length(written_reason) > 500 then
    return jsonb_build_object('status','invalid_input');
  end if;
  request_hash:=pg_catalog.encode(extensions.digest(pg_catalog.convert_to((jsonb_build_object(
    'workspace_id',p_workspace_id,'dispute_id',p_dispute_id,'outcome',p_outcome,'amount',p_additional_amount,'actor',actor)
    || case when written_reason is null then '{}'::jsonb else jsonb_build_object('reason',written_reason) end)::text,'UTF8'),'sha256'),'hex');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-dispute:'||p_workspace_id::text||':'||p_dispute_id::text,0));
  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
  select * into prior from app_private.workforce_checkin_dispute_resolutions
    where workspace_id=p_workspace_id and idempotency_key=p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then return jsonb_build_object('status','key_conflict'); end if;
    return jsonb_build_object('status','ok','dispute_id',prior.dispute_id,'ledger_entry_id',prior.ledger_entry_id,'replayed',true);
  end if;
  select * into d from app_private.workforce_checkin_disputes where workspace_id=p_workspace_id and id=p_dispute_id;
  if not found then return jsonb_build_object('status','not_found'); end if;
  if exists(select 1 from app_private.workforce_checkin_dispute_resolutions r where r.workspace_id=p_workspace_id and r.dispute_id=p_dispute_id)
    then return jsonb_build_object('status','already_resolved'); end if;
  select e.staff_user_id,e.id,coalesce(e.original_month,e.effective_month) into staff_id,penalty_entry_id,penalty_month
    from public.p7_adjustment_entries e
    where e.workspace_id=p_workspace_id and e.source_key=d.assignment_id and e.reason_code='checkin_delay' and e.points=-0.50;
  if not found then return jsonb_build_object('status','missing_checkin_penalty'); end if;
  if p_outcome='valid' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-point-key:'||p_idempotency_key::text,0));
    if auth.uid() is distinct from actor or not app_private.is_platform_owner()
      or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
    if exists(select 1 from public.p7_adjustment_entries e
      where e.workspace_id=p_workspace_id and e.idempotency_key=p_idempotency_key) then
      return jsonb_build_object('status','key_conflict');
    end if;
    target_month:=app_private.p7_month_for_trigger(clock_timestamp());
    perform app_private.p7_lock_period(p_workspace_id,target_month);
    if auth.uid() is distinct from actor or not app_private.is_platform_owner()
      or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
    insert into public.p7_adjustment_entries(workspace_id,staff_user_id,points,effective_month,original_month,
      source_key,source_hash,reason_code,reason,actor_user_id,operation,idempotency_key,reversal_of_entry_id)
    values(p_workspace_id,staff_id,0.50,target_month,penalty_month,p_idempotency_key,request_hash,null,
      'Follow-up dispute '||p_dispute_id::text||' outcome valid',actor,'add',p_idempotency_key,penalty_entry_id)
    returning id into entry_id;
    insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
      values(actor,'workforce.point_adjustment_recorded','p7_adjustment_entries',entry_id,p_workspace_id,
        jsonb_build_object('reference',entry_id::text));
  elsif p_outcome='additionalPenalty' then
    target_month:=app_private.p7_month_for_trigger(clock_timestamp());
    signed_points:='-'||p_additional_amount;
    entry_result:=public.p7_post_point_adjustment(p_workspace_id,staff_id,
      'deduct',signed_points,target_month,null,null,
      coalesce(written_reason,'Follow-up dispute '||p_dispute_id::text||' outcome '||p_outcome),p_idempotency_key);
    if entry_result->>'status'<>'ok' then return entry_result; end if;
    entry_id:=(entry_result->>'entry_id')::uuid;
  end if;
  insert into app_private.workforce_checkin_dispute_resolutions(workspace_id,dispute_id,outcome,actor_user_id,
    ledger_entry_id,idempotency_key,request_hash)
    values(p_workspace_id,p_dispute_id,p_outcome,actor,entry_id,p_idempotency_key,request_hash);
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(actor,'audit.opaque_reference','opaque_reference',gen_random_uuid(),p_workspace_id,jsonb_build_object('reference_id',p_dispute_id));
  return jsonb_build_object('status','ok','dispute_id',p_dispute_id,'ledger_entry_id',entry_id,'replayed',false);
end $$;
alter function public.resolve_workforce_checkin_dispute(uuid, uuid, text, text, uuid, text) owner to postgres;
revoke all on function public.resolve_workforce_checkin_dispute(uuid, uuid, text, text, uuid, text) from public, anon, service_role;
grant execute on function public.resolve_workforce_checkin_dispute(uuid, uuid, text, text, uuid, text) to authenticated;
