-- T02-A-rules Migration 2/4: Authoritative responsibility window lifecycle, half-point first plans,
-- check-in coverage (+0.50 + 5 safeguards + mutual-cover hold), per-window deductions/strikes,
-- refused-review attribution & clawback, per-deduction disputes, and capability boundary.
-- Enforces T01 Conditions 1-14 and W01 Condition W1.
-- Undo: supabase/cleanup/20270331000200_tp_responsibility_writers_down.sql

-- ===========================================================================
-- 1. Capability boundary (Conditions 2, 3, 4; FUTURE.md owner-coaching seam)
-- ===========================================================================
-- Active coach check for points & responsibility: NEVER gated on intake_forms
-- (Condition 2) and NEVER excludes leaving staff beyond existing assignment
-- code (Condition 3). Future owner-coaching opens in this single helper.
create or replace function app_private.is_active_coach_in(
  p_workspace_id uuid,
  p_user_id uuid
) returns boolean
language sql
stable
security definer
set search_path to ''
as $fn$
  select p_workspace_id is not null
    and p_user_id is not null
    and exists (
      select 1
      from public.staff_profiles sp
      join public.workspace_memberships wm
        on wm.user_id = sp.user_id
       and wm.workspace_id = p_workspace_id
       and wm.revoked_at is null
      where sp.user_id = p_user_id
        and sp.role = 'trainer'::public.staff_role
    )
$fn$;

alter function app_private.is_active_coach_in(uuid, uuid) owner to postgres;
revoke all on function app_private.is_active_coach_in(uuid, uuid) from public, anon, authenticated;
grant execute on function app_private.is_active_coach_in(uuid, uuid) to postgres;

-- Single 1-argument is_coach_of(uuid) — never overloaded (Condition 4).
create or replace function app_private.is_coach_of(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $fn$
  select auth.uid() is not null
    and p_workspace_id is not null
    and app_private.is_active_coach_in(p_workspace_id, auth.uid())
    and app_private.has_workspace_access(p_workspace_id, 'read_form_answers')
$fn$;

alter function app_private.is_coach_of(uuid) owner to postgres;
revoke all on function app_private.is_coach_of(uuid) from public, anon, authenticated;
grant execute on function app_private.is_coach_of(uuid) to postgres;

-- ===========================================================================
-- 2. Answer-open receipt & audit-preserving answer reader (Cond 8, W1)
-- ===========================================================================
-- Checks authorization internally AND always writes form.answer_viewed to
-- audit_events whenever an answer is returned (W1 / owner decision 13).
-- Only p_record_open = true (used exclusively by coach_checkin_open for the
-- opened check-in) writes to app_private.checkin_answer_opens (Safeguard 5).
create or replace function app_private.read_form_answer_internal(
  p_workspace_id uuid,
  p_assignment_id uuid,
  p_view text,
  p_record_open boolean default false
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  client_user uuid;
  role public.staff_role;
  answer_result jsonb;
  viewed_revision integer;
begin
  if actor is null or p_view is null or p_view not in ('current', 'draft', 'history') then
    return null;
  end if;
  select c.auth_user_id into client_user
  from public.form_assignments a
  join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
  where a.workspace_id = p_workspace_id and a.id = p_assignment_id
    and c.approval_state = 'approved';
  if not found then return null; end if;
  if client_user is distinct from actor then
    role := app_private.current_staff_role();
    if role is null
      or not app_private.role_has_capability(role, 'read_form_answers')
      or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
      return null;
    end if;
  end if;

  if p_view = 'draft' then
    select d.answer_values, d.revision into answer_result, viewed_revision
    from public.form_answer_drafts d
    where d.workspace_id = p_workspace_id and d.assignment_id = p_assignment_id;
  elsif p_view = 'history' then
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'revision', r.revision,
        'answers', r.answer_values,
        'correction_actor', c.actor_user_id,
        'corrected_at', c.created_at,
        'correction_note', c.correction_note
      )) order by r.revision), max(r.revision)
    into answer_result, viewed_revision
    from public.form_answer_revisions r
    left join app_private.form_corrections c
      on c.workspace_id = r.workspace_id and c.assignment_id = r.assignment_id
     and c.revision = r.revision
    where r.workspace_id = p_workspace_id and r.assignment_id = p_assignment_id;
  else
    select r.answer_values, r.revision into answer_result, viewed_revision
    from public.form_answer_revisions r
    where r.workspace_id = p_workspace_id and r.assignment_id = p_assignment_id
    order by r.revision desc limit 1;
  end if;

  if answer_result is null then return null; end if;

  -- W1 / Condition 8: every answer handed to a person writes form.answer_viewed.
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'form.answer_viewed', 'form_answer_' || p_view, p_assignment_id,
    p_workspace_id, jsonb_build_object('view', p_view, 'revision', viewed_revision));

  -- Safeguard 5 receipt: only when p_record_open = true, non-draft view, staff actor,
  -- and submitted weekly check-in.
  if coalesce(p_record_open, false)
    and p_view in ('current', 'history')
    and client_user is distinct from actor then
    insert into app_private.checkin_answer_opens(workspace_id, assignment_id, actor_user_id, opened_at)
    select s.workspace_id, s.assignment_id, actor, clock_timestamp()
    from app_private.form_submissions s
    join public.form_assignments a
      on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id
     and p.trigger_kind = 'weekly_checkin'
    where s.workspace_id = p_workspace_id
      and s.assignment_id = p_assignment_id
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    on conflict (workspace_id, assignment_id, actor_user_id) do nothing;
  end if;

  return answer_result;
end
$fn$;

alter function app_private.read_form_answer_internal(uuid, uuid, text, boolean) owner to postgres;
revoke all on function app_private.read_form_answer_internal(uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function app_private.read_form_answer_internal(uuid, uuid, text, boolean) to postgres;

create or replace function public.read_form_answer(
  p_workspace_id uuid,
  p_assignment_id uuid,
  p_view text
) returns jsonb
language sql
security definer
set search_path to ''
as $fn$
  select app_private.read_form_answer_internal(p_workspace_id, p_assignment_id, p_view, false)
$fn$;

alter function public.read_form_answer(uuid, uuid, text) owner to postgres;
revoke all on function public.read_form_answer(uuid, uuid, text) from public, anon;
grant execute on function public.read_form_answer(uuid, uuid, text) to postgres, authenticated;

-- ===========================================================================
-- 3. Per-window penalty & strike booking helpers (NO Level 5 lock inside!)
-- ===========================================================================
-- Books the -0.50 checkin_delay deduction for one already-locked check-in window.
-- Window #1 uses source_key = task_id (assignment_id) for full rollback parity
-- with wo-final-2 (Condition 10); Window #2+ uses source_key = window.id.
create or replace function app_private.rw_record_checkin_window_deduction(
  p_window_id uuid,
  p_eval_at timestamptz default clock_timestamp()
) returns uuid
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  w app_private.responsibility_windows%rowtype;
  v_source_key uuid;
  v_source_hash text;
  v_trigger_month date;
  v_entry_id uuid;
  v_prior_hash text;
  v_eval_at timestamptz := coalesce(p_eval_at, clock_timestamp());
begin
  select * into w
  from app_private.responsibility_windows
  where id = p_window_id
  for update;
  if not found then return null; end if;

  if w.task_kind <> 'checkin'
    or w.responsible_trainer_id is null
    or w.deadline_at is null
    or w.pre_install_unbilled then
    return null;
  end if;

  if not app_private.p7_may_charge_checkin(w.workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  if w.deduction_entry_id is not null then
    return w.deduction_entry_id;
  end if;

  -- Strict boundary: exactly at deadline is on time (Case 12).
  if w.deadline_at >= v_eval_at then
    return null;
  end if;

  -- If this window was answered on time (and not rejected), never charge it.
  if w.end_reason = 'answered'
    and app_private.p7_checkin_answered_in_time(w.workspace_id, w.task_id, w.deadline_at) then
    return null;
  end if;

  v_trigger_month := app_private.p7_month_for_trigger(w.deadline_at);
  perform app_private.p7_lock_period(w.workspace_id, v_trigger_month);

  if w.window_no = 1 then
    v_source_key := w.task_id;
    v_source_hash := pg_catalog.md5(
      w.workspace_id::text || '|' || w.task_id::text || '|' || w.responsible_trainer_id::text ||
      '|-0.50|' || pg_catalog.to_char(w.deadline_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') ||
      '|p7-checkin-delay-v1'
    );
  else
    v_source_key := w.id;
    v_source_hash := pg_catalog.md5(
      w.workspace_id::text || '|' || w.id::text || '|' || w.responsible_trainer_id::text ||
      '|-0.50|' || pg_catalog.to_char(w.deadline_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') ||
      '|p7-checkin-delay-v2'
    );
  end if;

  select e.id, e.source_hash into v_entry_id, v_prior_hash
  from public.p7_adjustment_entries e
  where e.workspace_id = w.workspace_id and e.source_key = v_source_key;
  if found then
    if v_prior_hash is distinct from v_source_hash then
      raise exception 'p7_checkin_idempotency_conflict' using errcode = '23505';
    end if;
    update app_private.responsibility_windows
    set missed_at = coalesce(missed_at, w.deadline_at),
        deduction_entry_id = v_entry_id
    where id = w.id;
    return v_entry_id;
  end if;

  insert into public.p7_adjustment_entries(
    workspace_id, staff_user_id, points, effective_month, original_month,
    source_key, source_hash, reason_code
  ) values (
    w.workspace_id, w.responsible_trainer_id, -0.50, v_trigger_month, v_trigger_month,
    v_source_key, v_source_hash, 'checkin_delay'
  )
  on conflict (workspace_id, source_key) do nothing
  returning id into v_entry_id;

  if v_entry_id is null then
    select e.id, e.source_hash into v_entry_id, v_prior_hash
    from public.p7_adjustment_entries e
    where e.workspace_id = w.workspace_id and e.source_key = v_source_key;
    if v_prior_hash is distinct from v_source_hash then
      raise exception 'p7_checkin_idempotency_conflict' using errcode = '23505';
    end if;
  else
    insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (auth.uid(), 'workforce.checkin_delay_penalty_recorded', 'p7_adjustment_entries', v_entry_id,
      w.workspace_id, jsonb_build_object('reference', v_source_key::text));
  end if;

  update app_private.responsibility_windows
  set missed_at = coalesce(missed_at, w.deadline_at),
      deduction_entry_id = v_entry_id
  where id = w.id;

  return v_entry_id;
end
$fn$;

alter function app_private.rw_record_checkin_window_deduction(uuid, timestamptz) owner to postgres;
revoke all on function app_private.rw_record_checkin_window_deduction(uuid, timestamptz) from public, anon, authenticated;
grant execute on function app_private.rw_record_checkin_window_deduction(uuid, timestamptz) to postgres;

-- Books 'Late' transition + -0.50 deduction for one overdue check-in window.
create or replace function app_private.rw_book_checkin_window_penalty(
  p_window_id uuid,
  p_eval_at timestamptz default clock_timestamp()
) returns uuid
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  w app_private.responsibility_windows%rowtype;
  v_entry_id uuid;
  v_eval_at timestamptz := coalesce(p_eval_at, clock_timestamp());
begin
  select * into w
  from app_private.responsibility_windows
  where id = p_window_id
  for update;
  if not found then return null; end if;

  if w.task_kind <> 'checkin'
    or w.responsible_trainer_id is null
    or w.deadline_at is null
    or w.deadline_at >= v_eval_at
    or w.pre_install_unbilled then
    return null;
  end if;

  if w.end_reason = 'answered'
    and app_private.p7_checkin_answered_in_time(w.workspace_id, w.task_id, w.deadline_at) then
    return null;
  end if;

  -- Book deduction first so the AFTER INSERT trigger on Late transition is an instant no-op.
  v_entry_id := app_private.rw_record_checkin_window_deduction(w.id, v_eval_at);

  -- Record per-window 'Late' transition (skip if Window #1 already has a legacy Late row).
  if not (
    w.window_no = 1
    and exists (
      select 1 from app_private.workforce_checkin_transitions t
      where t.workspace_id = w.workspace_id
        and t.assignment_id = w.task_id
        and t.status = 'Late'
        and t.window_id is null
    )
  ) then
    insert into app_private.workforce_checkin_transitions(
      workspace_id, assignment_id, status, occurred_at, window_id
    ) values (
      w.workspace_id, w.task_id, 'Late', w.deadline_at, w.id
    )
    on conflict (workspace_id, assignment_id, window_id) where status = 'Late' and window_id is not null do nothing;
  end if;

  return v_entry_id;
end
$fn$;

alter function app_private.rw_book_checkin_window_penalty(uuid, timestamptz) owner to postgres;
revoke all on function app_private.rw_book_checkin_window_penalty(uuid, timestamptz) from public, anon, authenticated;
grant execute on function app_private.rw_book_checkin_window_penalty(uuid, timestamptz) to postgres;

-- Books strike (and -1.00 plan_delay when pair is delivered) for one missed initial_plan window.
-- Window #1 preserves legacy strike/delay source keys for idempotency & rollback parity.
create or replace function app_private.rw_book_plan_window_breach(
  p_window_id uuid,
  p_eval_at timestamptz,
  p_pair_delivered_at timestamptz default null,
  p_confirmer uuid default null
) returns boolean
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  w app_private.responsibility_windows%rowtype;
  v_strike_source text;
  v_strike_id uuid;
  v_strike_inserted boolean := false;
  v_opaque_hex text;
  v_opaque_source uuid;
  v_delay_entry_id uuid;
  v_event_id uuid;
  v_rows integer;
begin
  select * into w
  from app_private.responsibility_windows
  where id = p_window_id
  for update;
  if not found then return false; end if;

  if w.task_kind <> 'initial_plan'
    or w.responsible_trainer_id is null
    or w.deadline_at is null
    or w.deadline_at >= p_eval_at then
    return false;
  end if;

  -- Condition 9: pre-install rebuilt plan windows never book a strike or -1.00 deduction.
  if w.pre_install_unbilled then
    if w.missed_at is null then
      update app_private.responsibility_windows
      set missed_at = w.deadline_at
      where id = w.id;
    end if;
    return false;
  end if;

  -- Mark window missed
  if w.missed_at is null then
    update app_private.responsibility_windows
    set missed_at = w.deadline_at
    where id = w.id;
  end if;

  -- 1. Strike (once per missed window)
  if w.window_no = 1 then
    v_strike_source := pg_catalog.encode(extensions.digest(
      pg_catalog.convert_to(w.workspace_id::text || ':' || w.task_id::text || ':f15-d03-strike-v1', 'UTF8'),
      'sha256'), 'hex');
  else
    v_strike_source := pg_catalog.encode(extensions.digest(
      pg_catalog.convert_to(w.workspace_id::text || ':' || w.task_id::text || ':' || w.id::text || ':f15-d03-strike-v2', 'UTF8'),
      'sha256'), 'hex');
  end if;

  if w.strike_event_id is null then
    insert into public.workforce_strike_events(workspace_id, trainer_user_id, source_key, breach_at)
    values (w.workspace_id, w.responsible_trainer_id, v_strike_source, w.deadline_at)
    on conflict (workspace_id, source_key) do nothing
    returning id into v_strike_id;

    if v_strike_id is not null then
      v_strike_inserted := true;
    else
      select s.id into v_strike_id
      from public.workforce_strike_events s
      where s.workspace_id = w.workspace_id and s.source_key = v_strike_source;
    end if;

    if v_strike_id is not null then
      update app_private.responsibility_windows
      set strike_event_id = v_strike_id
      where id = w.id;
    end if;
  end if;

  -- 2. Plan delay -1.00 (booked only once pair is delivered after deadline, per R7/R8)
  if p_pair_delivered_at is not null
    and p_pair_delivered_at > w.deadline_at
    and w.deduction_entry_id is null then
    if w.window_no = 1 then
      v_opaque_hex := pg_catalog.encode(extensions.digest(
        pg_catalog.convert_to(w.workspace_id::text || ':' || w.client_id::text || ':f15-d03-plan-delay-v1', 'UTF8'),
        'sha256'), 'hex');
    else
      v_opaque_hex := pg_catalog.encode(extensions.digest(
        pg_catalog.convert_to(w.workspace_id::text || ':' || w.task_id::text || ':' || w.id::text || ':f15-d03-plan-delay-v2', 'UTF8'),
        'sha256'), 'hex');
    end if;
    v_opaque_source := (
      pg_catalog.substr(v_opaque_hex, 1, 8) || '-' ||
      pg_catalog.substr(v_opaque_hex, 9, 4) || '-' ||
      pg_catalog.substr(v_opaque_hex, 13, 4) || '-' ||
      pg_catalog.substr(v_opaque_hex, 17, 4) || '-' ||
      pg_catalog.substr(v_opaque_hex, 21, 12)
    )::uuid;

    insert into public.p7_adjustment_entries(
      workspace_id, staff_user_id, points, effective_month, original_month,
      source_key, source_hash, reason_code
    ) values (
      w.workspace_id, w.responsible_trainer_id, -1.00,
      app_private.p7_month_for_trigger(w.deadline_at),
      app_private.p7_month_for_trigger(w.deadline_at),
      v_opaque_source, v_opaque_hex, 'plan_delay'
    )
    on conflict (workspace_id, source_key) do nothing
    returning id into v_delay_entry_id;

    get diagnostics v_rows = row_count;
    if v_rows > 0 then
      insert into public.workforce_plan_delay_events(
        workspace_id, trainer_user_id, confirmer_user_id, breach_at, source_key
      ) values (
        w.workspace_id, w.responsible_trainer_id, p_confirmer, w.deadline_at, v_opaque_source
      )
      on conflict (workspace_id, source_key) do nothing
      returning id into v_event_id;

      if v_event_id is not null then
        insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
        values (null, 'workforce.plan_delay_recorded', 'workforce_plan_delay_events', v_event_id,
          w.workspace_id, pg_catalog.jsonb_build_object('reference', v_opaque_source));
      end if;
    else
      select e.id into v_delay_entry_id
      from public.p7_adjustment_entries e
      where e.workspace_id = w.workspace_id and e.source_key = v_opaque_source;
    end if;

    if v_delay_entry_id is not null then
      update app_private.responsibility_windows
      set deduction_entry_id = v_delay_entry_id
      where id = w.id;
    end if;
  end if;

  return v_strike_inserted;
end
$fn$;

alter function app_private.rw_book_plan_window_breach(uuid, timestamptz, timestamptz, uuid) owner to postgres;
revoke all on function app_private.rw_book_plan_window_breach(uuid, timestamptz, timestamptz, uuid) from public, anon, authenticated;
grant execute on function app_private.rw_book_plan_window_breach(uuid, timestamptz, timestamptz, uuid) to postgres;

-- Update AFTER INSERT trigger on Late transitions to route windowed rows cleanly.
create or replace function app_private.p7_checkin_late_penalty_after_insert()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  if new.status <> 'Late' then return new; end if;
  if not app_private.p7_may_charge_checkin(new.workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if new.window_id is not null then
    perform app_private.rw_record_checkin_window_deduction(new.window_id, clock_timestamp());
  else
    perform app_private.p7_record_checkin_delay_penalty(new.workspace_id, new.assignment_id);
  end if;
  return new;
end
$fn$;

alter function app_private.p7_checkin_late_penalty_after_insert() owner to postgres;
revoke all on function app_private.p7_checkin_late_penalty_after_insert() from public, anon, authenticated;
grant execute on function app_private.p7_checkin_late_penalty_after_insert() to postgres;

-- ===========================================================================
-- 4. Opening Window #1 on check-in submission and initial-intake SLA creation
-- ===========================================================================
create or replace function app_private.capture_workforce_checkin_pending()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_client_id uuid;
  v_trainer uuid;
begin
  select a.client_id into v_client_id
  from public.form_assignments a
  join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id
  where a.workspace_id = new.workspace_id
    and a.id = new.assignment_id
    and p.trigger_kind = 'weekly_checkin'
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$';

  if found then
    insert into app_private.workforce_checkin_transitions(
      workspace_id, assignment_id, status, occurred_at
    ) values (new.workspace_id, new.assignment_id, 'Pending', new.submitted_at)
    on conflict (workspace_id, assignment_id, status) where status <> 'Late' do nothing;

    select h.trainer_user_id into v_trainer
    from public.client_trainer_assignments h
    where h.workspace_id = new.workspace_id
      and h.client_id = v_client_id
      and h.assigned_at <= new.submitted_at
      and (h.ended_at is null or h.ended_at > new.submitted_at)
    order by h.assigned_at desc, h.id desc
    limit 1;
    if v_trainer is null
      and not exists (
        select 1 from public.client_trainer_assignments h
        where h.workspace_id = new.workspace_id
          and h.client_id = v_client_id
          and h.assigned_at <= new.submitted_at
      )
    then
      v_trainer := app_private.current_assigned_trainer(new.workspace_id, v_client_id);
    end if;
    if v_trainer is not null and not app_private.is_active_coach_in(new.workspace_id, v_trainer) then
      v_trainer := null;
    end if;

    insert into app_private.responsibility_windows(
      workspace_id, client_id, task_kind, task_id, source_assignment_id,
      window_no, responsible_trainer_id, started_at, deadline_at, start_reason
    ) values (
      new.workspace_id,
      v_client_id,
      'checkin',
      new.assignment_id,
      new.assignment_id,
      1,
      v_trainer,
      new.submitted_at,
      case when v_trainer is not null then new.submitted_at + interval '24 hours' else null end,
      case when v_trainer is not null then 'sent' else 'unassigned_gap' end
    )
    on conflict (workspace_id, task_kind, task_id, window_no) do nothing;
  end if;
  return new;
end
$fn$;

alter function app_private.capture_workforce_checkin_pending() owner to postgres;
revoke all on function app_private.capture_workforce_checkin_pending() from public, anon, authenticated;
grant execute on function app_private.capture_workforce_checkin_pending() to postgres;

create or replace function app_private.rw_open_initial_plan_window_trg()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_sub record;
  v_trainer uuid;
  v_submitted_at timestamptz;
begin
  if new.rule_id <> 'cairo-d03-v1' then
    return new;
  end if;

  select s.id as subscription_id, s.client_id, fs.submitted_at
    into v_sub
  from public.form_assignments fa
  join app_private.form_submissions fs
    on fs.workspace_id = fa.workspace_id and fs.assignment_id = fa.id
  left join app_private.form_assignment_policies fp
    on fp.workspace_id = fa.workspace_id and fp.id = fa.policy_id
  join app_private.form_assignment_consumptions consumed
    on consumed.workspace_id = fa.workspace_id
   and consumed.assignment_id = fa.id
   and consumed.client_id = fa.client_id
   and consumed.form_id = fa.form_id
  join public.subscriptions s
    on s.workspace_id = consumed.workspace_id
   and s.id = consumed.subscription_id
   and s.client_id = consumed.client_id
   and s.kind = 'initial'
  where fa.workspace_id = new.workspace_id
    and fa.id = new.assignment_id
    and fa.occurrence_key = 'initial:' || s.client_id::text
    and coalesce(fp.trigger_kind, 'onboarding') in ('joining', 'onboarding')
  limit 1;

  if not found then
    return new;
  end if;

  -- Skip if initial pair was already completed
  if exists (
    select 1 from public.plan_deliveries w
    where w.workspace_id = new.workspace_id and w.subscription_id = v_sub.subscription_id and w.plan_kind = 'workout'
  ) and exists (
    select 1 from public.plan_deliveries n
    where n.workspace_id = new.workspace_id and n.subscription_id = v_sub.subscription_id and n.plan_kind = 'nutrition'
  ) then
    return new;
  end if;

  v_submitted_at := coalesce(v_sub.submitted_at, clock_timestamp());
  v_trainer := app_private.current_assigned_trainer(new.workspace_id, v_sub.client_id);
  if v_trainer is not null and not app_private.is_active_coach_in(new.workspace_id, v_trainer) then
    v_trainer := null;
  end if;

  insert into app_private.responsibility_windows(
    workspace_id, client_id, task_kind, task_id, source_assignment_id,
    window_no, responsible_trainer_id, started_at, deadline_at, start_reason
  ) values (
    new.workspace_id,
    v_sub.client_id,
    'initial_plan',
    v_sub.subscription_id,
    new.assignment_id,
    1,
    v_trainer,
    v_submitted_at,
    case when v_trainer is not null then new.deadline_at else null end,
    case when v_trainer is not null then 'sent' else 'unassigned_gap' end
  )
  on conflict (workspace_id, task_kind, task_id, window_no) do nothing;

  return new;
end
$fn$;

alter function app_private.rw_open_initial_plan_window_trg() owner to postgres;
revoke all on function app_private.rw_open_initial_plan_window_trg() from public, anon, authenticated;
grant execute on function app_private.rw_open_initial_plan_window_trg() to postgres;

drop trigger if exists workforce_initial_plan_window_on_sla on app_private.form_submission_slas;
create trigger workforce_initial_plan_window_on_sla
  after insert on app_private.form_submission_slas
  for each row execute function app_private.rw_open_initial_plan_window_trg();

-- Keep responsibility_windows in sync if a legacy path or test inserts 'Followed Up' directly
-- into workforce_checkin_transitions (no-op when confirm_trainer_checkin_followup_locked already closed it).
create or replace function app_private.rw_close_checkin_on_followed_up_trg()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  if new.status = 'Followed Up' then
    update app_private.responsibility_windows
    set ended_at = greatest(started_at, new.occurred_at),
        end_reason = 'answered'
    where workspace_id = new.workspace_id
      and task_kind = 'checkin'
      and task_id = new.assignment_id
      and ended_at is null;
  end if;
  return new;
end
$fn$;

alter function app_private.rw_close_checkin_on_followed_up_trg() owner to postgres;
revoke all on function app_private.rw_close_checkin_on_followed_up_trg() from public, anon, authenticated;
grant execute on function app_private.rw_close_checkin_on_followed_up_trg() to postgres;

drop trigger if exists workforce_checkin_followed_up_closes_window on app_private.workforce_checkin_transitions;
create trigger workforce_checkin_followed_up_closes_window
  after insert on app_private.workforce_checkin_transitions
  for each row execute function app_private.rw_close_checkin_on_followed_up_trg();

-- Set submitted_by_client accurately in submit_form_assignment (Safeguard 4)
create or replace function public.submit_form_assignment(
  p_workspace_id uuid,
  p_assignment_id uuid,
  p_expected_revision integer,
  p_intent_key uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  snapshot jsonb;
  v_client_auth_user_id uuid;
  draft public.form_answer_drafts%rowtype;
  prior app_private.form_submission_intents%rowtype;
  request_hash bytea;
  submission_time timestamptz;
  local_day date;
  local_time time;
  start_day date;
  day_five date;
  deadline timestamptz;
  working_days integer := 0;
  next_revision integer;
  response jsonb;
begin
  if actor is null or p_workspace_id is null or p_assignment_id is null
    or p_expected_revision is null or p_expected_revision < 1 or p_intent_key is null then
    return jsonb_build_object('status','invalid');
  end if;
  if not app_private.f15_is_assigned_answer(p_workspace_id,p_assignment_id) then
    return jsonb_build_object('status','not_found');
  end if;
  select a.version_snapshot, c.auth_user_id
    into snapshot, v_client_auth_user_id
  from public.form_assignments a
  join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
  where a.workspace_id=p_workspace_id and a.id=p_assignment_id for update of a;
  if not found then return jsonb_build_object('status','not_found'); end if;
  select d.* into draft from public.form_answer_drafts d
  where d.workspace_id=p_workspace_id and d.assignment_id=p_assignment_id for update;
  if not found then return jsonb_build_object('status','incomplete'); end if;
  if draft.revision<>p_expected_revision then
    return jsonb_build_object('status','conflict','revision',draft.revision);
  end if;
  request_hash := extensions.digest(convert_to(jsonb_build_object(
    'expected_revision',p_expected_revision,'answers',draft.answer_values
  )::text,'UTF8'),'sha256');
  select i.* into prior from app_private.form_submission_intents i
  where i.workspace_id=p_workspace_id and i.assignment_id=p_assignment_id and i.intent_key=p_intent_key;
  if found then
    if prior.request_hash=request_hash then return prior.result; end if;
    return jsonb_build_object('status','conflict','revision',draft.revision);
  end if;
  if exists (select 1 from app_private.form_submissions s
    where s.workspace_id=p_workspace_id and s.assignment_id=p_assignment_id) then
    return jsonb_build_object('status','already_submitted');
  end if;
  if not app_private.f15_answer_values_valid(snapshot,draft.answer_values) then
    return jsonb_build_object('status','invalid');
  end if;
  if not app_private.f15_submission_complete(snapshot,draft.answer_values) then
    return jsonb_build_object('status','incomplete');
  end if;

  submission_time := clock_timestamp();
  local_day := (submission_time at time zone 'Africa/Cairo')::date;
  local_time := (submission_time at time zone 'Africa/Cairo')::time;
  start_day := local_day;
  if extract(dow from start_day)=5 or local_time >= time '18:00' then
    start_day := start_day + 1;
    while extract(dow from start_day)=5 loop start_day := start_day+1; end loop;
  end if;
  day_five := start_day;
  while working_days < 5 loop
    if extract(dow from day_five)<>5 then working_days := working_days+1; end if;
    if working_days<5 then day_five := day_five+1; end if;
  end loop;
  deadline := (day_five+1)::timestamp at time zone 'Africa/Cairo';
  select coalesce(max(r.revision),0)+1 into next_revision
  from public.form_answer_revisions r
  where r.workspace_id=p_workspace_id and r.assignment_id=p_assignment_id;
  next_revision := greatest(next_revision,draft.revision+1);
  insert into public.form_answer_revisions(workspace_id,assignment_id,revision,answer_values)
  values(p_workspace_id,p_assignment_id,next_revision,draft.answer_values);
  insert into app_private.form_submissions(workspace_id,assignment_id,revision,submitted_at,submitted_by_client)
  values(p_workspace_id,p_assignment_id,next_revision,submission_time,(v_client_auth_user_id is not distinct from actor));
  insert into app_private.form_submission_slas(
    workspace_id,assignment_id,rule_id,start_date,day_five_date,deadline_at
  ) values(p_workspace_id,p_assignment_id,'cairo-d03-v1',start_day,day_five,deadline);
  response := jsonb_build_object('status','submitted','revision',next_revision,
    'submitted_at',submission_time,'start_date',start_day,'day_five_date',day_five,
    'deadline_at',deadline,'rule_id','cairo-d03-v1');
  insert into app_private.form_submission_intents(workspace_id,assignment_id,intent_key,request_hash,result)
  values(p_workspace_id,p_assignment_id,p_intent_key,request_hash,response);
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values(actor,'form.submitted','form_submissions',p_assignment_id,p_workspace_id,
    jsonb_build_object('revision',next_revision,'rule_id','cairo-d03-v1'));
  return response;
end
$fn$;

alter function public.submit_form_assignment(uuid, uuid, integer, uuid) owner to postgres;
revoke all on function public.submit_form_assignment(uuid, uuid, integer, uuid) from public, anon;
grant execute on function public.submit_form_assignment(uuid, uuid, integer, uuid) to postgres, authenticated;

-- ===========================================================================
-- 5. Reassignment & trainer-unavailable transitions (Two-Phase Locking, Cond 5)
-- ===========================================================================
-- Caller already holds Level 5 (f11.responsible_trainer.workspace), Level 6 (clients FOR UPDATE),
-- and Level 7 (client_trainer_assignments FOR UPDATE).
create or replace function app_private.rw_handle_client_assigned(
  p_workspace_id uuid,
  p_client_id uuid,
  p_new_trainer_id uuid,
  p_at timestamptz default clock_timestamp()
) returns void
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_at timestamptz := coalesce(p_at, clock_timestamp());
  v_step_at timestamptz;
  v_task_id uuid;
  w app_private.responsibility_windows%rowtype;
  v_next_deadline timestamptz;
begin
  if p_workspace_id is null or p_client_id is null or p_new_trainer_id is null then
    return;
  end if;

  -- PHASE 1: Acquire ALL Level 8-11 locks for this client in strict ascending order
  -- BEFORE any Level 15 period/pay locks in Phase 2 (Condition 5).
  perform s.id
  from public.subscriptions s
  where s.workspace_id = p_workspace_id and s.client_id = p_client_id and s.kind = 'initial'
  order by s.id
  for update;

  for v_task_id in
    select distinct rw.task_id
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id
      and rw.client_id = p_client_id
      and rw.task_kind = 'checkin'
      and rw.ended_at is null
    order by rw.task_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('p7-checkin-followup:' || p_workspace_id::text || ':' || v_task_id::text, 0)
    );
  end loop;

  perform fs.assignment_id
  from app_private.form_submissions fs
  where fs.workspace_id = p_workspace_id
    and fs.assignment_id in (
      select rw.task_id from app_private.responsibility_windows rw
      where rw.workspace_id = p_workspace_id and rw.client_id = p_client_id
        and rw.task_kind = 'checkin' and rw.ended_at is null
    )
  order by fs.assignment_id
  for update;

  perform rw.id
  from app_private.responsibility_windows rw
  where rw.workspace_id = p_workspace_id
    and rw.client_id = p_client_id
    and rw.ended_at is null
  order by rw.task_kind, rw.task_id, rw.window_no
  for update;

  -- PHASE 2: Book overdue accountability and open fresh windows where applicable.
  for w in
    select *
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id
      and rw.client_id = p_client_id
      and rw.ended_at is null
    order by rw.task_kind, rw.task_id, rw.window_no
  loop
    if w.responsible_trainer_id is null then
      -- Gap without a coach ends; new coach receives a full fresh window (U5, R6).
      v_step_at := greatest(v_at, w.started_at);
      v_next_deadline := case
        when w.task_kind = 'checkin' then v_step_at + interval '24 hours'
        else app_private.f15_cairo_plan_deadline(v_step_at)
      end;

      update app_private.responsibility_windows
      set ended_at = v_step_at, end_reason = 'assigned'
      where id = w.id;

      insert into app_private.responsibility_windows(
        workspace_id, client_id, task_kind, task_id, source_assignment_id,
        window_no, responsible_trainer_id, started_at, deadline_at, start_reason
      ) values (
        w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
        w.window_no + 1, p_new_trainer_id, v_step_at, v_next_deadline, 'no_coach_before'
      );

    elsif w.deadline_at < v_at then
      -- Already overdue at transfer (strict <): book old coach inside the transfer (Case 14/18/27),
      -- close old window as 'transferred', and grant new coach a fresh window!
      v_step_at := greatest(v_at, w.started_at);
      if w.task_kind = 'checkin' then
        if not w.pre_install_unbilled then
          perform app_private.rw_book_checkin_window_penalty(w.id, v_step_at);
        else
          update app_private.responsibility_windows
          set missed_at = coalesce(missed_at, w.deadline_at)
          where id = w.id;
        end if;
      else
        if not w.pre_install_unbilled then
          perform app_private.rw_book_plan_window_breach(w.id, v_step_at, null, null);
        else
          update app_private.responsibility_windows
          set missed_at = coalesce(missed_at, w.deadline_at)
          where id = w.id;
        end if;
      end if;

      v_next_deadline := case
        when w.task_kind = 'checkin' then v_step_at + interval '24 hours'
        else app_private.f15_cairo_plan_deadline(v_step_at)
      end;

      update app_private.responsibility_windows
      set ended_at = v_step_at, end_reason = 'transferred'
      where id = w.id;

      insert into app_private.responsibility_windows(
        workspace_id, client_id, task_kind, task_id, source_assignment_id,
        window_no, responsible_trainer_id, started_at, deadline_at, start_reason
      ) values (
        w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
        w.window_no + 1, p_new_trainer_id, v_step_at, v_next_deadline, 'transfer'
      );
    end if;
    -- Else (w.deadline_at >= v_at): still within deadline — old coach keeps window & deadline (Case 13/26)!
  end loop;
end
$fn$;

alter function app_private.rw_handle_client_assigned(uuid, uuid, uuid, timestamptz) owner to postgres;
revoke all on function app_private.rw_handle_client_assigned(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function app_private.rw_handle_client_assigned(uuid, uuid, uuid, timestamptz) to postgres;

-- Caller already holds Level 5 (for all affected workspaces ascending) and Level 6 (all affected clients FOR UPDATE).
-- Transitions ALL open windows owned by p_trainer_user_id in p_workspace_ids (even for clients previously
-- transferred to another coach while p_trainer_user_id still held an in-time window!).
create or replace function app_private.rw_handle_trainer_unavailable(
  p_workspace_ids uuid[],
  p_trainer_user_id uuid,
  p_at timestamptz default clock_timestamp()
) returns void
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_at timestamptz := coalesce(p_at, clock_timestamp());
  v_step_at timestamptz;
  v_rec record;
  w app_private.responsibility_windows%rowtype;
  v_current_coach uuid;
  v_next_deadline timestamptz;
begin
  if p_trainer_user_id is null or p_workspace_ids is null or cardinality(p_workspace_ids) = 0 then
    return;
  end if;

  -- PHASE 1: Acquire ALL Level 8-11 locks across ALL open windows of this departing trainer
  -- in strict ascending order BEFORE any Phase 2 period/pay locks (Condition 5).
  perform s.id
  from public.subscriptions s
  where (s.workspace_id, s.id) in (
    select rw.workspace_id, rw.task_id
    from app_private.responsibility_windows rw
    where rw.workspace_id = any(p_workspace_ids)
      and rw.responsible_trainer_id = p_trainer_user_id
      and rw.task_kind = 'initial_plan'
      and rw.ended_at is null
  )
  order by s.workspace_id, s.id
  for update;

  for v_rec in
    select distinct rw.workspace_id, rw.task_id
    from app_private.responsibility_windows rw
    where rw.workspace_id = any(p_workspace_ids)
      and rw.responsible_trainer_id = p_trainer_user_id
      and rw.task_kind = 'checkin'
      and rw.ended_at is null
    order by rw.workspace_id, rw.task_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('p7-checkin-followup:' || v_rec.workspace_id::text || ':' || v_rec.task_id::text, 0)
    );
  end loop;

  perform fs.assignment_id
  from app_private.form_submissions fs
  where (fs.workspace_id, fs.assignment_id) in (
    select rw.workspace_id, rw.task_id
    from app_private.responsibility_windows rw
    where rw.workspace_id = any(p_workspace_ids)
      and rw.responsible_trainer_id = p_trainer_user_id
      and rw.task_kind = 'checkin'
      and rw.ended_at is null
  )
  order by fs.workspace_id, fs.assignment_id
  for update;

  perform rw.id
  from app_private.responsibility_windows rw
  where rw.workspace_id = any(p_workspace_ids)
    and rw.responsible_trainer_id = p_trainer_user_id
    and rw.ended_at is null
  order by rw.workspace_id, rw.task_kind, rw.task_id, rw.window_no
  for update;

  -- PHASE 2: Book overdue accountability (if deadline < v_at), close as coach_unavailable,
  -- and open a fresh window for the client's current active coach (if any) or unassigned_gap.
  for w in
    select *
    from app_private.responsibility_windows rw
    where rw.workspace_id = any(p_workspace_ids)
      and rw.responsible_trainer_id = p_trainer_user_id
      and rw.ended_at is null
    order by rw.workspace_id, rw.task_kind, rw.task_id, rw.window_no
  loop
    v_step_at := greatest(v_at, w.started_at);
    if w.deadline_at < v_at then
      if w.task_kind = 'checkin' then
        if not w.pre_install_unbilled then
          perform app_private.rw_book_checkin_window_penalty(w.id, v_step_at);
        else
          update app_private.responsibility_windows
          set missed_at = coalesce(missed_at, w.deadline_at)
          where id = w.id;
        end if;
      else
        if not w.pre_install_unbilled then
          perform app_private.rw_book_plan_window_breach(w.id, v_step_at, null, null);
        else
          update app_private.responsibility_windows
          set missed_at = coalesce(missed_at, w.deadline_at)
          where id = w.id;
        end if;
      end if;
    end if;

    update app_private.responsibility_windows
    set ended_at = v_step_at, end_reason = 'coach_unavailable'
    where id = w.id;

    v_current_coach := app_private.current_assigned_trainer(w.workspace_id, w.client_id);
    if v_current_coach = p_trainer_user_id
      or (v_current_coach is not null and not app_private.is_active_coach_in(w.workspace_id, v_current_coach)) then
      v_current_coach := null;
    end if;

    if v_current_coach is not null then
      v_next_deadline := case
        when w.task_kind = 'checkin' then v_step_at + interval '24 hours'
        else app_private.f15_cairo_plan_deadline(v_step_at)
      end;
      insert into app_private.responsibility_windows(
        workspace_id, client_id, task_kind, task_id, source_assignment_id,
        window_no, responsible_trainer_id, started_at, deadline_at, start_reason
      ) values (
        w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
        w.window_no + 1, v_current_coach, v_step_at, v_next_deadline, 'transfer'
      );
    else
      insert into app_private.responsibility_windows(
        workspace_id, client_id, task_kind, task_id, source_assignment_id,
        window_no, responsible_trainer_id, started_at, deadline_at, start_reason
      ) values (
        w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
        w.window_no + 1, null, v_step_at, null, 'unassigned_gap'
      );
    end if;
  end loop;
end
$fn$;

alter function app_private.rw_handle_trainer_unavailable(uuid[], uuid, timestamptz) owner to postgres;
revoke all on function app_private.rw_handle_trainer_unavailable(uuid[], uuid, timestamptz) from public, anon, authenticated;
grant execute on function app_private.rw_handle_trainer_unavailable(uuid[], uuid, timestamptz) to postgres;

-- Wire into assign_client_responsible_trainer
create or replace function public.assign_client_responsible_trainer(
  p_workspace_id uuid,
  p_client_id uuid,
  p_trainer_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  client_row public.clients%rowtype;
  membership_id uuid;
  current_row public.client_trainer_assignments%rowtype;
  v_at timestamptz := clock_timestamp();
begin
  if actor is null or not app_private.has_workspace_access(p_workspace_id, 'manage_staff_access') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_workspace_id is null or p_client_id is null or p_trainer_user_id is null then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || p_workspace_id::text, 0)
  );
  select * into client_row from public.clients c
    where c.workspace_id = p_workspace_id and c.id = p_client_id for update;
  if not found or not app_private.has_workspace_access(p_workspace_id, 'manage_staff_access') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if client_row.approval_state <> 'approved' or client_row.deletion_state <> 'active' then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  select m.id into membership_id from public.workspace_memberships m
    join public.staff_profiles p on p.user_id = m.user_id and p.role = 'trainer'::public.staff_role
    where m.workspace_id = p_workspace_id and m.user_id = p_trainer_user_id and m.revoked_at is null
      and not exists (
        select 1 from app_private.account_deletion_intents i
        where i.target_user_id = p_trainer_user_id
      );
  if membership_id is null then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into current_row from public.client_trainer_assignments a
    where a.workspace_id = p_workspace_id and a.client_id = p_client_id and a.ended_at is null for update;
  if found and current_row.trainer_user_id = p_trainer_user_id then
    return jsonb_build_object('status', 'ok', 'assignment_id', current_row.id);
  end if;
  if found then
    update public.client_trainer_assignments set ended_at = statement_timestamp(), ended_by = actor, ended_by_system = false
      where id = current_row.id;
  end if;
  insert into public.client_trainer_assignments(workspace_id, client_id, trainer_user_id, assigned_by, workspace_membership_id)
    values(p_workspace_id, p_client_id, p_trainer_user_id, actor, membership_id) returning * into current_row;

  perform app_private.rw_handle_client_assigned(p_workspace_id, p_client_id, p_trainer_user_id, v_at);

  return jsonb_build_object('status', 'ok', 'assignment_id', current_row.id);
end
$fn$;

alter function public.assign_client_responsible_trainer(uuid, uuid, uuid) owner to postgres;
revoke all on function public.assign_client_responsible_trainer(uuid, uuid, uuid) from public, anon;
grant execute on function public.assign_client_responsible_trainer(uuid, uuid, uuid) to postgres, authenticated;

-- Wire into write_client_trainer_distribution
create or replace function app_private.write_client_trainer_distribution(
  p_job_id uuid,
  p_lease_token uuid,
  p_client_id uuid
) returns text
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  work public.jobs%rowtype;
  target_workspace uuid;
  approval_id uuid;
  client_row public.clients%rowtype;
  current_row public.client_trainer_assignments%rowtype;
  trainer_id uuid;
  membership_id uuid;
  result_outcome text;
  deletion_intent_created_at timestamptz;
begin
  select j.* into work from public.jobs j
  where j.id = p_job_id and j.kind = 'client.distribution'
    and j.status = 'running' and j.lease_token = p_lease_token
    and j.lease_expires_at > pg_catalog.statement_timestamp()
  for update;
  if not found then return null; end if;
  if work.outcome is not null then return work.outcome; end if;
  if jsonb_typeof(work.payload) <> 'object'
    or work.payload->>'client_id' is distinct from p_client_id::text
    or work.payload->>'approval_id' is null
    or work.workspace_id is null then
    raise exception 'invalid_distribution_job' using errcode = '22023';
  end if;
  target_workspace := work.workspace_id;
  approval_id := (work.payload->>'approval_id')::uuid;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'f11.responsible_trainer.workspace:' || target_workspace::text, 0
    )
  );
  select c.* into client_row from public.clients c
  where c.workspace_id = target_workspace and c.id = p_client_id
  for update;
  if not found or client_row.approval_state <> 'approved'
    or client_row.deletion_state <> 'active'
    or client_row.deactivated_at is not null
    or not exists (
      select 1 from app_private.registration_approval_events e
      where e.id = approval_id and e.workspace_id = target_workspace
        and e.client_id = p_client_id
    ) then
    result_outcome := 'no_op_client_not_approved';
  else
    select a.* into current_row from public.client_trainer_assignments a
    where a.workspace_id = target_workspace and a.client_id = p_client_id
      and a.ended_at is null
    for update;
    if found then
      result_outcome := case when current_row.assignment_source = 'po_manual'
        then 'no_op_po_override_exists'
        else 'no_op_active_assignment_exists' end;
    else
      select a.* into current_row from public.client_trainer_assignments a
      where a.workspace_id = target_workspace and a.client_id = p_client_id
        and a.assignment_source = 'po_manual' and a.ended_at is not null
      order by a.ended_at desc, a.id desc limit 1;
      if found then
        select i.created_at into deletion_intent_created_at
        from app_private.account_deletion_intents i
        where i.target_user_id = current_row.trainer_user_id
          and i.target_kind = 'staff'
        order by i.created_at desc limit 1;
        if deletion_intent_created_at is not null and current_row.ended_by_system
          and not exists (
            select 1 from public.audit_events e
            where e.occurred_at >= current_row.assigned_at
              and e.occurred_at < deletion_intent_created_at
              and (
                (e.action = 'staff_role.changed'
                  and e.target_table = 'staff_profiles'
                  and e.target_id = current_row.trainer_user_id
                  and e.details->>'from' = 'trainer'
                  and e.details->>'to' <> 'trainer')
                or (e.action = 'membership.revoked'
                  and e.target_table = 'workspace_memberships'
                  and e.target_id = current_row.workspace_membership_id)
              )
          ) then
          result_outcome := 'no_eligible';
        else
          result_outcome := 'no_op_po_override_exists';
        end if;
      else
        with eligible as (
          select m.user_id, m.id as membership_id,
            (
              select count(*)::bigint
              from public.client_trainer_assignments active
              join public.clients active_client
                on active_client.workspace_id = active.workspace_id
               and active_client.id = active.client_id
              where active.workspace_id = m.workspace_id
                and active.trainer_user_id = m.user_id
                and active.ended_at is null
                and active_client.approval_state = 'approved'
                and active_client.deletion_state = 'active'
                and active_client.deactivated_at is null
            ) as assigned_count,
            (
              select max(history.assigned_at)
              from public.client_trainer_assignments history
              where history.workspace_id = m.workspace_id
                and history.trainer_user_id = m.user_id
            ) as last_assigned_at
          from public.workspace_memberships m
          join public.staff_profiles p on p.user_id = m.user_id
            and p.role = 'trainer'::public.staff_role
          where m.workspace_id = target_workspace
            and m.revoked_at is null
            and not exists (
              select 1 from app_private.account_deletion_intents di
              where di.target_user_id = m.user_id
            )
        )
        select e.user_id, e.membership_id into trainer_id, membership_id
        from eligible e
        order by e.assigned_count, e.last_assigned_at nulls first,
          e.last_assigned_at, e.user_id
        limit 1;
        if trainer_id is null then
          result_outcome := 'no_eligible';
        else
          insert into public.client_trainer_assignments(
            workspace_id, client_id, trainer_user_id, assignment_source,
            assigned_by, workspace_membership_id, source_approval_id
          ) values (
            target_workspace, p_client_id, trainer_id, 'system_distribution',
            null, membership_id, approval_id
          );
          perform app_private.rw_handle_client_assigned(target_workspace, p_client_id, trainer_id, clock_timestamp());
          result_outcome := 'assigned';
        end if;
      end if;
    end if;
  end if;

  update public.jobs j set outcome = result_outcome,
    completed_at = pg_catalog.statement_timestamp()
  where j.id = p_job_id and j.lease_token = p_lease_token and j.status = 'running';
  if not found then raise exception 'distribution_lease_lost' using errcode = '40001'; end if;
  return result_outcome;
end
$fn$;

alter function app_private.write_client_trainer_distribution(uuid, uuid, uuid) owner to postgres;
revoke all on function app_private.write_client_trainer_distribution(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function app_private.write_client_trainer_distribution(uuid, uuid, uuid) to postgres;

-- Wire into end_assignments_on_membership_revocation (locks active clients + open-window clients asc)
create or replace function app_private.end_assignments_on_membership_revocation()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || new.workspace_id::text, 0)
  );
  if old.revoked_at is null and new.revoked_at is not null then
    perform c.id
    from public.clients c
    where c.workspace_id = new.workspace_id
      and (
        exists (
          select 1 from public.client_trainer_assignments a
          where a.workspace_id = c.workspace_id and a.client_id = c.id
            and a.trainer_user_id = new.user_id and a.ended_at is null
        )
        or exists (
          select 1 from app_private.responsibility_windows rw
          where rw.workspace_id = c.workspace_id and rw.client_id = c.id
            and rw.responsible_trainer_id = new.user_id and rw.ended_at is null
        )
      )
    order by c.id
    for update of c;

    perform app_private.end_client_trainer_assignments(new.workspace_id, new.user_id, new.revoked_by);

    if coalesce(current_setting('app_private.rw_defer_unavailable', true), '') <> '1' then
      perform app_private.rw_handle_trainer_unavailable(
        array[new.workspace_id], new.user_id, clock_timestamp()
      );
    end if;
  end if;
  return new;
end
$fn$;

alter function app_private.end_assignments_on_membership_revocation() owner to postgres;
revoke all on function app_private.end_assignments_on_membership_revocation() from public, anon, authenticated;
grant execute on function app_private.end_assignments_on_membership_revocation() to postgres;

-- Wire into end_assignments_on_trainer_role_change (locks all affected workspaces & clients asc)
create or replace function app_private.end_assignments_on_trainer_role_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  lock_workspace uuid;
  v_workspaces uuid[] := '{}'::uuid[];
  actor_id uuid := auth.uid();
begin
  for lock_workspace in
    select affected.workspace_id from (
      select m.workspace_id from public.workspace_memberships m where m.user_id = new.user_id
      union
      select a.workspace_id from public.client_trainer_assignments a
        where a.trainer_user_id = new.user_id and a.ended_at is null
      union
      select rw.workspace_id from app_private.responsibility_windows rw
        where rw.responsible_trainer_id = new.user_id and rw.ended_at is null
    ) affected
    order by affected.workspace_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || lock_workspace::text, 0)
    );
    v_workspaces := array_append(v_workspaces, lock_workspace);
  end loop;

  if old.role = 'trainer'::public.staff_role and new.role <> 'trainer'::public.staff_role then
    perform c.id
    from public.clients c
    where (
      exists (
        select 1 from public.client_trainer_assignments a
        where a.workspace_id = c.workspace_id and a.client_id = c.id
          and a.trainer_user_id = new.user_id and a.ended_at is null
      )
      or exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = c.workspace_id and rw.client_id = c.id
          and rw.responsible_trainer_id = new.user_id and rw.ended_at is null
      )
    )
    order by c.workspace_id, c.id
    for update of c;

    update public.client_trainer_assignments a
    set ended_at = statement_timestamp(),
        ended_by = actor_id,
        ended_by_system = (actor_id is null)
    where a.trainer_user_id = new.user_id and a.ended_at is null;

    if cardinality(v_workspaces) > 0 then
      perform app_private.rw_handle_trainer_unavailable(v_workspaces, new.user_id, clock_timestamp());
    end if;
  end if;
  return new;
end
$fn$;

alter function app_private.end_assignments_on_trainer_role_change() owner to postgres;
revoke all on function app_private.end_assignments_on_trainer_role_change() from public, anon, authenticated;
grant execute on function app_private.end_assignments_on_trainer_role_change() to postgres;

-- Wire into deletion_execute_step_b (strict two-phase locking across Step B reassignments + windows)
create or replace function app_private.deletion_execute_step_b(p_intent_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  intent app_private.account_deletion_intents%rowtype;
  u auth.users%rowtype;
  v_owner_count bigint;
  v_staff public.staff_profiles%rowtype;
  v_lock_ws uuid;
  v_all_ws uuid[] := '{}'::uuid[];
  v_client public.clients%rowtype;
  v_proof text;
  v_assignment record;
  v_trainer_id uuid;
  v_membership_id uuid;
  v_assignments_snapshot jsonb;
begin
  select * into intent from app_private.account_deletion_intents i
  where i.id = p_intent_id for update;
  if not found then return false; end if;
  if intent.state in ('release_pending', 'auth_release_in_progress', 'completed') then
    return true;
  end if;
  if intent.state <> 'banned_pending_db' or intent.banned_at is null then
    return false;
  end if;

  select * into u from auth.users where id = intent.target_user_id for share;
  if not found or u.banned_until is null or u.banned_until <= clock_timestamp() then
    return false;
  end if;

  select owner_count into v_owner_count
  from app_private.f3_platform_owner_state
  where singleton
  for update;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.staff_deletion_target:' || intent.target_user_id::text, 0)
  );

  if intent.target_kind = 'staff' then
    select * into v_staff from public.staff_profiles where user_id = intent.target_user_id for update;
    if v_staff.role = 'platform_owner'::public.staff_role then
      if v_owner_count is null or v_owner_count < 1 or not exists (
        select 1 from public.staff_profiles p
        where p.user_id <> intent.target_user_id
          and p.role = 'platform_owner'::public.staff_role
          and not exists (
            select 1 from app_private.account_deletion_intents di
            where di.target_user_id = p.user_id
          )
      ) then
        raise exception using errcode = '42501', message = 'not_permitted';
      end if;
    end if;

    -- 3) per-workspace advisory locks ascending (include workspaces with open responsibility windows)
    for v_lock_ws in
      select affected.ws_id from (
        select m.workspace_id as ws_id from public.workspace_memberships m
        where m.user_id = intent.target_user_id and m.revoked_at is null
        union
        select a.workspace_id as ws_id from public.client_trainer_assignments a
        where a.trainer_user_id = intent.target_user_id and a.ended_at is null
        union
        select rw.workspace_id as ws_id from app_private.responsibility_windows rw
        where rw.responsible_trainer_id = intent.target_user_id and rw.ended_at is null
      ) affected
      order by affected.ws_id
    loop
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || v_lock_ws::text, 0)
      );
      v_all_ws := array_append(v_all_ws, v_lock_ws);
    end loop;

    -- 4) clients rows FOR UPDATE ascending (active assignments + open responsibility windows)
    perform c.id
    from public.clients c
    where (
      exists (
        select 1 from public.client_trainer_assignments a
        where a.workspace_id = c.workspace_id and a.client_id = c.id
          and a.trainer_user_id = intent.target_user_id and a.ended_at is null
      )
      or exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = c.workspace_id and rw.client_id = c.id
          and rw.responsible_trainer_id = intent.target_user_id and rw.ended_at is null
      )
    )
    order by c.workspace_id, c.id
    for update of c;

    select coalesce(jsonb_agg(jsonb_build_object(
      'assignment_id', a.id,
      'workspace_id', a.workspace_id,
      'client_id', a.client_id,
      'approval_state', c.approval_state,
      'deletion_state', c.deletion_state,
      'deactivated_at', c.deactivated_at
    ) order by a.workspace_id, a.client_id), '[]'::jsonb)
    into v_assignments_snapshot
    from public.client_trainer_assignments a
    join public.clients c
      on c.workspace_id = a.workspace_id and c.id = a.client_id
    where a.trainer_user_id = intent.target_user_id and a.ended_at is null;

    update public.client_trainer_assignments a
    set ended_at = statement_timestamp(),
        ended_by = null,
        ended_by_system = true
    where a.trainer_user_id = intent.target_user_id and a.ended_at is null;

    -- Defer trigger-level window transition until after replacement assignments are inserted
    -- so all Level 8-11 locks are taken in one phase before any Level 15 period locks.
    perform set_config('app_private.rw_defer_unavailable', '1', true);
    update public.workspace_memberships
    set revoked_at = now(),
        revoked_by = intent.authorized_by_user_id
    where user_id = intent.target_user_id and revoked_at is null;
    perform set_config('app_private.rw_defer_unavailable', '', true);

    for v_assignment in
      select
        (item->>'workspace_id')::uuid as workspace_id,
        (item->>'client_id')::uuid as client_id,
        item->>'approval_state' as approval_state,
        item->>'deletion_state' as deletion_state,
        (item->>'deactivated_at') is not null as is_deactivated
      from jsonb_array_elements(v_assignments_snapshot) as item
    loop
      if v_assignment.deletion_state <> 'active'
        or v_assignment.is_deactivated
        or v_assignment.approval_state <> 'approved' then
        insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
        values (
          null,
          'account_deletion.reassignment_skipped',
          'clients',
          v_assignment.client_id,
          v_assignment.workspace_id,
          jsonb_build_object(
            'intent_id', intent.id,
            'reason', case when v_assignment.deletion_state <> 'active' then 'deletion_lifecycle' else 'ineligible' end
          )
        );
        continue;
      end if;

      v_trainer_id := null;
      v_membership_id := null;
      with eligible as (
        select m.user_id, m.id as membership_id,
          (
            select count(*)::bigint
            from public.client_trainer_assignments active
            join public.clients active_client
              on active_client.workspace_id = active.workspace_id
             and active_client.id = active.client_id
            where active.workspace_id = m.workspace_id
              and active.trainer_user_id = m.user_id
              and active.ended_at is null
              and active_client.approval_state = 'approved'
              and active_client.deletion_state = 'active'
              and active_client.deactivated_at is null
          ) as assigned_count,
          (
            select max(history.assigned_at)
            from public.client_trainer_assignments history
            where history.workspace_id = m.workspace_id
              and history.trainer_user_id = m.user_id
          ) as last_assigned_at
        from public.workspace_memberships m
        join public.staff_profiles p on p.user_id = m.user_id
          and p.role = 'trainer'::public.staff_role
        where m.workspace_id = v_assignment.workspace_id
          and m.revoked_at is null
          and not exists (
            select 1 from app_private.account_deletion_intents di
            where di.target_user_id = m.user_id
          )
      )
      select e.user_id, e.membership_id into v_trainer_id, v_membership_id
      from eligible e
      order by e.assigned_count, e.last_assigned_at nulls first, e.last_assigned_at, e.user_id
      limit 1;

      if v_trainer_id is not null then
        insert into public.client_trainer_assignments (
          workspace_id, client_id, trainer_user_id, assignment_source,
          assigned_by, workspace_membership_id, source_deletion_intent_id
        ) values (
          v_assignment.workspace_id, v_assignment.client_id, v_trainer_id, 'trainer_deletion',
          null, v_membership_id, intent.id
        );
      end if;
    end loop;

    if cardinality(v_all_ws) > 0 then
      perform app_private.rw_handle_trainer_unavailable(v_all_ws, intent.target_user_id, clock_timestamp());
    end if;
  else
    -- Client account step (B): Condition 1 — closing/deleting a client cancels no open window.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || intent.workspace_id::text, 0)
    );
    select * into v_client from public.clients c
    where c.workspace_id = intent.workspace_id and c.id = intent.client_id
    for update;
    if not found or v_client.deletion_state <> 'deletion_pending' then
      return false;
    end if;

    update public.client_trainer_assignments a
    set ended_at = statement_timestamp(),
        ended_by = null,
        ended_by_system = true
    where a.workspace_id = intent.workspace_id
      and a.client_id = intent.client_id
      and a.ended_at is null;

    v_proof := app_private.deletion_transition_proof(intent.id, 'release_pending');
    if v_proof is null then
      raise exception using errcode = '55000', message = 'deletion_proof_unavailable';
    end if;
    perform set_config('app_private.deletion_transition_proof', v_proof, true);
    update public.clients
    set deletion_state = 'release_pending'
    where workspace_id = intent.workspace_id and id = intent.client_id;
    perform set_config('app_private.deletion_transition_proof', '', true);
  end if;

  update app_private.account_deletion_intents
  set state = 'release_pending',
      db_released_at = clock_timestamp(),
      last_error_code = null
  where id = intent.id;

  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  values (
    null,
    'account_deletion.release_pending',
    'account_deletion_intents',
    intent.id,
    intent.workspace_id,
    jsonb_build_object('target_kind', intent.target_kind)
  );

  return true;
end
$fn$;

alter function app_private.deletion_execute_step_b(uuid) owner to postgres;
revoke all on function app_private.deletion_execute_step_b(uuid) from public, anon, authenticated;
grant execute on function app_private.deletion_execute_step_b(uuid) to postgres;

-- ===========================================================================
-- 6. First plans (+0.50 / +0.50), retired legacy trigger, and plan strikes
-- ===========================================================================
-- Retire legacy +1 activation trigger (undo restores exact body).
create or replace function app_private.p7_earn_f19_activation()
returns trigger
language plpgsql
set search_path to ''
as $fn$
begin
  return new;
end
$fn$;

alter function app_private.p7_earn_f19_activation() owner to postgres;
revoke all on function app_private.p7_earn_f19_activation() from public, anon, authenticated;
grant execute on function app_private.p7_earn_f19_activation() to postgres;

-- R1: Manual Platform Owner activation gives nobody points (no productivity_units row).
create or replace function public.override_activate_subscription(
  p_workspace_id uuid,
  p_subscription_id uuid,
  p_recipient_trainer_user_id uuid,
  p_operation_key uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  prior app_private.f19_override_operations%rowtype;
  root_id uuid;
  requested_target_id uuid;
  lock_target_id uuid;
  prior_subscription_id uuid;
  client_id uuid;
  client_row public.clients%rowtype;
  target public.subscriptions%rowtype;
  assigned_trainer uuid;
  fingerprint bytea;
  v_receipt jsonb;
  activation_id uuid;
  entitlement jsonb;
begin
  if actor is null or not app_private.is_platform_owner() then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_workspace_id is null or p_subscription_id is null or p_recipient_trainer_user_id is null
    or p_operation_key is null then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  requested_target_id := app_private.f19_resolve_subscription_id(p_workspace_id, p_subscription_id);
  if requested_target_id is null then return jsonb_build_object('status', 'not_permitted'); end if;
  select o.subscription_id into prior_subscription_id
    from app_private.f19_override_operations o
    where o.workspace_id = p_workspace_id and o.actor_user_id = actor and o.operation_key = p_operation_key;
  lock_target_id := coalesce(
    app_private.f19_resolve_subscription_id(p_workspace_id, prior_subscription_id),
    requested_target_id);

  select s.client_id into client_id from public.subscriptions s
    where s.workspace_id = p_workspace_id and s.id = lock_target_id;
  if client_id is null then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into client_row from public.clients c
    where c.workspace_id = p_workspace_id and c.id = client_id for update;
  if not found or not app_private.is_platform_owner() then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  select * into target from public.subscriptions s
    where s.workspace_id = p_workspace_id and s.id = lock_target_id for update;
  if not found or not app_private.is_platform_owner() then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  select * into prior from app_private.f19_override_operations o
    where o.workspace_id = p_workspace_id and o.actor_user_id = actor and o.operation_key = p_operation_key;
  fingerprint := extensions.digest(convert_to(jsonb_build_object(
    'workspace_id', p_workspace_id,
    'subscription_id', requested_target_id,
    'recipient_trainer_user_id', p_recipient_trainer_user_id
  )::text, 'UTF8'), 'sha256');
  if found then
    if prior.request_fingerprint <> fingerprint or prior.subscription_id <> requested_target_id then
      return jsonb_build_object('status', 'key_conflict');
    end if;
    if prior.receipt is null then return jsonb_build_object('status', 'unavailable'); end if;
    return prior.receipt;
  end if;

  root_id := requested_target_id;

  if target.kind <> 'initial' or client_row.deactivated_at is not null
    or exists (select 1 from public.subscription_activations a
      where a.workspace_id = p_workspace_id and a.subscription_id = root_id) then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  entitlement := app_private.f13_project_entitlement(
    p_workspace_id, root_id, (statement_timestamp() at time zone 'Africa/Cairo')::date);
  if entitlement->>'status' = 'refunded' then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  assigned_trainer := app_private.current_assigned_trainer(p_workspace_id, client_id);
  if assigned_trainer is null then
    assigned_trainer := p_recipient_trainer_user_id;
  end if;
  if not app_private.is_active_coach_in(p_workspace_id, assigned_trainer) then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  insert into app_private.f19_override_operations(
    workspace_id, actor_user_id, operation_key, request_fingerprint, subscription_id)
  values (p_workspace_id, actor, p_operation_key, fingerprint, root_id)
  on conflict do nothing;
  if not found then
    select * into prior from app_private.f19_override_operations o
      where o.workspace_id = p_workspace_id and o.actor_user_id = actor and o.operation_key = p_operation_key;
    if prior.request_fingerprint <> fingerprint or prior.subscription_id <> root_id then
      return jsonb_build_object('status', 'key_conflict');
    end if;
    if prior.receipt is null then return jsonb_build_object('status', 'unavailable'); end if;
    return prior.receipt;
  end if;

  insert into public.subscription_activations(
    workspace_id, subscription_id, activated_at, delivery_event_id, activation_source,
    workout_delivery_id, nutrition_delivery_id)
  values (p_workspace_id, root_id, clock_timestamp(), p_operation_key, 'po_override', null, null)
  returning id into activation_id;

  -- R1: NO productivity_units row and NO earned points on manual PO activation.
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'subscription.activation_committed', 'subscription_activations', activation_id,
      p_workspace_id, jsonb_build_object('activation_source', 'po_override', 'client_id', client_id,
        'subscription_id', root_id, 'recipient_trainer_user_id', null,
        'operation_key', p_operation_key));
  v_receipt := jsonb_build_object('status', 'ok', 'subscription_id', root_id,
    'activation_id', activation_id, 'activation_source', 'po_override');
  update app_private.f19_override_operations o set receipt = v_receipt
    where o.workspace_id = p_workspace_id and o.actor_user_id = actor and o.operation_key = p_operation_key;
  return v_receipt;
end
$fn$;

alter function public.override_activate_subscription(uuid, uuid, uuid, uuid) owner to postgres;
revoke all on function public.override_activate_subscription(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.override_activate_subscription(uuid, uuid, uuid, uuid) to postgres, authenticated;

-- U1, R1, R2, R6-R8, Cond 2, Cond 5, Cond 14: half-point first plans + per-window plan breach booking
create or replace function app_private.ready_and_publish_plan_impl(
  p_plan_id uuid,
  p_expected_draft_version bigint,
  p_expected_published_version bigint,
  p_operation_key uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  root public.plan_roots%rowtype;
  draft public.plan_drafts%rowtype;
  client_row public.clients%rowtype;
  prior app_private.plan_delivery_operations%rowtype;
  target_id uuid;
  eligible_count integer;
  active_count integer;
  invalid_successor boolean;
  current_version bigint;
  new_revision uuid;
  new_delivery uuid;
  v_delivered_at timestamptz;
  fingerprint bytea;
  v_receipt jsonb;
  entitlement jsonb;
  target_kind text;
  new_activation uuid;
  v_pair_completed_at timestamptz;
  workout_delivery uuid;
  nutrition_delivery uuid;
  first_of_kind boolean;
  v_rule_version text;
  v_trigger_month date;
  v_source_key uuid;
  v_client_group_key uuid;
  v_fact_id uuid;
  w app_private.responsibility_windows%rowtype;
begin
  if actor is null then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into root from public.plan_roots p where p.id = p_plan_id;
  if not found or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;
  if p_plan_id is null or p_operation_key is null or p_expected_draft_version is null or p_expected_draft_version < 1
    or p_expected_published_version is null or p_expected_published_version < 0 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  fingerprint := extensions.digest(convert_to(jsonb_build_object('plan_id', p_plan_id,
    'draft_version', p_expected_draft_version, 'published_version', p_expected_published_version)::text, 'UTF8'), 'sha256');
  select * into client_row from public.clients c where c.workspace_id = root.workspace_id and c.id = root.client_id for update;
  if not found or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then
    return jsonb_build_object('status', 'not_permitted');
  end if;

  select * into prior from app_private.plan_delivery_operations o
    where o.workspace_id = root.workspace_id and o.actor_user_id = actor and o.operation_key = p_operation_key;
  if found then
    if prior.request_fingerprint <> fingerprint or prior.plan_id <> root.id then return jsonb_build_object('status', 'key_conflict'); end if;
    if prior.receipt is null then return jsonb_build_object('status', 'unavailable'); end if;
    perform 1 from public.subscriptions s where s.workspace_id = root.workspace_id
      and s.id = (prior.receipt->>'subscription_id')::uuid for update;
    select * into root from public.plan_roots p where p.workspace_id = root.workspace_id and p.id = p_plan_id for update;
    if not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then return jsonb_build_object('status', 'not_permitted'); end if;
    return prior.receipt;
  end if;

  if not app_private.f17_has_authoritative_submitted_intake(root.workspace_id, root.client_id) then
    return jsonb_build_object('status', 'not_permitted', 'reason', 'intake_required');
  end if;

  select exists(select 1 from app_private.f19_reattachment_candidates() c
    join public.subscriptions s on s.workspace_id = c.workspace_id and s.id = c.successor_subscription_id
    where s.workspace_id = root.workspace_id and s.client_id = root.client_id
      and not exists(select 1 from app_private.subscription_reattachments a where a.successor_subscription_id = s.id))
    into invalid_successor;
  if invalid_successor then return jsonb_build_object('status', 'not_permitted'); end if;
  select count(distinct app_private.f19_resolve_subscription_id(s.workspace_id, s.id))::integer into active_count
    from public.subscriptions s cross join lateral app_private.f13_project_entitlement(s.workspace_id, s.id,
      (statement_timestamp() at time zone 'Africa/Cairo')::date) as e(value)
    where s.workspace_id = root.workspace_id and s.client_id = root.client_id and e.value->>'status' in ('active', 'frozen');
  if active_count > 1 then return jsonb_build_object('status', 'not_permitted'); end if;
  select count(distinct resolved_id)::integer, (array_agg(resolved_id order by resolved_id))[1]
    into eligible_count, target_id from (
    select distinct app_private.f19_resolve_subscription_id(s.workspace_id, s.id) as resolved_id
    from public.subscriptions s cross join lateral app_private.f13_project_entitlement(s.workspace_id, s.id,
      (statement_timestamp() at time zone 'Africa/Cairo')::date) as e(value)
    where s.workspace_id = root.workspace_id and s.client_id = root.client_id
      and e.value->>'status' in ('awaiting_activation', 'active', 'frozen')
  ) eligible;
  if eligible_count <> 1 or target_id is null then return jsonb_build_object('status', 'not_permitted'); end if;
  perform 1 from public.subscriptions s where s.workspace_id = root.workspace_id and s.id = target_id for update;
  if not found or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then return jsonb_build_object('status', 'not_permitted'); end if;
  select * into root from public.plan_roots p where p.workspace_id = root.workspace_id and p.id = p_plan_id for update;
  select * into draft from public.plan_drafts d where d.workspace_id = root.workspace_id and d.plan_id = root.id for update;
  if not found or not app_private.has_workspace_access(root.workspace_id, 'coaching_work') then return jsonb_build_object('status', 'not_permitted'); end if;
  select coalesce(max(r.revision_number), 0) into current_version from public.plan_revisions r
    where r.workspace_id = root.workspace_id and r.plan_id = root.id;
  if draft.draft_version <> p_expected_draft_version or current_version <> p_expected_published_version then
    return jsonb_build_object('status', 'stale_version');
  end if;
  if root.plan_kind = 'workout' and app_private.workout_publish_stop(draft.content) is not null then
    return jsonb_build_object('status', 'invalid_document', 'reason', app_private.workout_publish_stop(draft.content));
  end if;
  if root.plan_kind = 'workout' and not coalesce(app_private.f17_workout_document_valid(draft.content), false) then
    return jsonb_build_object('status', 'invalid_document');
  end if;
  entitlement := app_private.f13_project_entitlement(root.workspace_id, target_id, (statement_timestamp() at time zone 'Africa/Cairo')::date);
  if entitlement->>'status' not in ('awaiting_activation', 'active', 'frozen') then return jsonb_build_object('status', 'not_permitted'); end if;
  select s.kind into target_kind from public.subscriptions s where s.workspace_id = root.workspace_id and s.id = target_id;

  -- PHASE 1 (Condition 5): lock ALL Level 11 initial_plan windows for target_id in ascending window_no
  -- BEFORE any Phase 2 period/pay locks!
  if target_kind = 'initial' then
    perform rw.id
    from app_private.responsibility_windows rw
    where rw.workspace_id = root.workspace_id
      and rw.task_kind = 'initial_plan'
      and rw.task_id = target_id
    order by rw.window_no
    for update;
  end if;

  insert into app_private.plan_delivery_operations(workspace_id, actor_user_id, operation_key, request_fingerprint, plan_id)
    values(root.workspace_id, actor, p_operation_key, fingerprint, root.id) on conflict do nothing;
  if not found then
    select * into prior from app_private.plan_delivery_operations o
      where o.workspace_id = root.workspace_id and o.actor_user_id = actor and o.operation_key = p_operation_key for update;
    if prior.request_fingerprint <> fingerprint or prior.plan_id <> root.id then return jsonb_build_object('status', 'key_conflict'); end if;
    if prior.receipt is null then return jsonb_build_object('status', 'unavailable'); end if;
    return prior.receipt;
  end if;

  new_revision := gen_random_uuid();
  insert into public.plan_revisions(id, workspace_id, plan_id, revision_number, source_draft_version, plan_kind, content, authored_by)
    values(new_revision, root.workspace_id, root.id, current_version + 1, draft.draft_version, root.plan_kind, draft.content, actor);

  insert into public.plan_revision_contributors (
    workspace_id, plan_id, revision_id, user_id, first_contributed_at
  )
  select root.workspace_id, root.id, new_revision, c.user_id, min(c.first_contributed_at)
  from (
    select user_id, first_contributed_at
    from app_private.plan_draft_contributors
    where workspace_id = root.workspace_id and plan_id = root.id
    union all
    select actor as user_id, clock_timestamp() as first_contributed_at
  ) c
  group by c.user_id;

  delete from app_private.plan_draft_contributors
  where workspace_id = root.workspace_id and plan_id = root.id;

  first_of_kind := target_kind = 'initial' and not exists (
    select 1 from public.plan_deliveries d
    where d.workspace_id = root.workspace_id and d.subscription_id = target_id
      and d.plan_kind = root.plan_kind);

  new_delivery := gen_random_uuid();
  insert into public.plan_deliveries(id, workspace_id, subscription_id, client_id, plan_id, plan_kind, revision_id, delivery_event_id, delivered_by)
    values(new_delivery, root.workspace_id, target_id, root.client_id, root.id, root.plan_kind, new_revision, p_operation_key, actor)
    returning delivered_at into v_delivered_at;

  -- PHASE 2a: Award +0.50 to actual delivering active coach on first delivery of this plan_kind
  -- (U1, R1, R2, Cond 2: is_active_coach_in does NOT depend on intake_forms!).
  if first_of_kind
    and app_private.f19_client_unit_eligible(root.workspace_id, root.client_id, target_id)
    and app_private.is_active_coach_in(root.workspace_id, actor) then
    v_rule_version := case when root.plan_kind = 'nutrition'
      then 'p7-plan-nutrition-v1' else 'p7-plan-workout-v1' end;
    v_trigger_month := app_private.p7_month_for_trigger(v_delivered_at);
    v_source_key := app_private.uuid_from_md5(
      'f19-plan:' || root.workspace_id::text || ':' || target_id::text || ':' || root.plan_kind
    );
    v_client_group_key := app_private.uuid_from_md5(
      'client-init:' || root.workspace_id::text || ':' || target_id::text
    );

    insert into public.p7_earned_points(
      workspace_id, staff_user_id, points, effective_month, original_month,
      trigger_at, rule_version, source_key, source_hash, client_group_key
    ) values (
      root.workspace_id, actor, 0.50, v_trigger_month, v_trigger_month,
      v_delivered_at, v_rule_version, v_source_key,
      pg_catalog.md5(root.workspace_id::text || '|' || actor::text || '|0.50|' || v_delivered_at::text || '|' || v_rule_version),
      v_client_group_key
    )
    on conflict (workspace_id, source_key) do nothing
    returning id into v_fact_id;

    if v_fact_id is not null then
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
      values (actor, 'workforce.earned_fact_recorded', 'p7_earned_points', v_fact_id,
        root.workspace_id, jsonb_build_object('reference', v_source_key::text));
    end if;
  end if;

  -- PHASE 2b: Check pair completion (activate if not already activated; close initial_plan window
  -- and book all missed windows' strikes & -1.00 plan_delay rows).
  if target_kind = 'initial' then
    select w_del.id into workout_delivery from public.plan_deliveries w_del
      where w_del.workspace_id = root.workspace_id and w_del.subscription_id = target_id and w_del.plan_kind = 'workout'
      order by w_del.delivered_at, w_del.id limit 1;
    select n_del.id into nutrition_delivery from public.plan_deliveries n_del
      where n_del.workspace_id = root.workspace_id and n_del.subscription_id = target_id and n_del.plan_kind = 'nutrition'
      order by n_del.delivered_at, n_del.id limit 1;

    if workout_delivery is not null and nutrition_delivery is not null then
      v_pair_completed_at := v_delivered_at;

      if not exists (
        select 1 from public.subscription_activations a
        where a.workspace_id = root.workspace_id and a.subscription_id = target_id
      ) then
        insert into public.subscription_activations(workspace_id, subscription_id, activated_at, delivery_event_id,
          activation_source, workout_delivery_id, nutrition_delivery_id)
        values(root.workspace_id, target_id, v_pair_completed_at, p_operation_key,
          'plan_deliveries', workout_delivery, nutrition_delivery)
        returning id into new_activation;

        insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
          values(actor, 'subscription.activation_committed', 'subscription_activations', new_activation,
            root.workspace_id, jsonb_build_object('activation_source', 'plan_deliveries',
              'client_id', root.client_id, 'subscription_id', target_id,
              'workout_delivery_id', workout_delivery, 'nutrition_delivery_id', nutrition_delivery));
      end if;

      -- Close any still-open initial_plan window
      update app_private.responsibility_windows rw
      set ended_at = greatest(v_pair_completed_at, rw.started_at), end_reason = 'answered'
      where rw.workspace_id = root.workspace_id
        and rw.task_kind = 'initial_plan'
        and rw.task_id = target_id
        and rw.ended_at is null;

      -- Book strikes & -1.00 plan_delay for EVERY missed billable initial_plan window (R7, R8, Cond 9)
      for w in
        select *
        from app_private.responsibility_windows rw
        where rw.workspace_id = root.workspace_id
          and rw.task_kind = 'initial_plan'
          and rw.task_id = target_id
          and rw.responsible_trainer_id is not null
          and rw.deadline_at is not null
          and not rw.pre_install_unbilled
          and (rw.missed_at is not null or rw.deadline_at < coalesce(rw.ended_at, v_pair_completed_at))
        order by rw.window_no
      loop
        perform app_private.rw_book_plan_window_breach(w.id, v_pair_completed_at, v_pair_completed_at, actor);
      end loop;
    end if;
  end if;

  if first_of_kind then
    perform app_private.f22_enqueue_client_notice(root.workspace_id, root.client_id,
      root.plan_kind || case when new_activation is not null
        then '_delivered_activated' else '_delivered' end,
      new_delivery);
  end if;

  v_receipt := jsonb_build_object('status', 'ok', 'plan_id', root.id, 'revision_id', new_revision,
    'revision_number', current_version + 1, 'delivery_id', new_delivery, 'subscription_id', target_id);
  update app_private.plan_delivery_operations o set receipt = v_receipt
    where o.workspace_id = root.workspace_id and o.actor_user_id = actor and o.operation_key = p_operation_key;
  return v_receipt;
end
$fn$;

alter function app_private.ready_and_publish_plan_impl(uuid, bigint, bigint, uuid) owner to postgres;
revoke all on function app_private.ready_and_publish_plan_impl(uuid, bigint, bigint, uuid) from public, anon, authenticated;
grant execute on function app_private.ready_and_publish_plan_impl(uuid, bigint, bigint, uuid) to postgres;

-- Strict Two-Phase Locking per-window strike & plan-delay runner (Cond 5, R6-R8)
create or replace function app_private.record_due_workforce_strikes(p_evaluation_at timestamptz)
returns integer
language plpgsql
set search_path to ''
as $fn$
declare
  v_window_ids uuid[];
  w app_private.responsibility_windows%rowtype;
  v_first_pair_at timestamptz;
  v_confirmer uuid;
  v_inserted integer := 0;
begin
  if current_user <> 'postgres' then
    raise exception 'workforce_strike_runner_owner_required' using errcode = '42501';
  end if;
  if p_evaluation_at is null or not pg_catalog.isfinite(p_evaluation_at) then
    raise exception 'invalid_evaluation_at' using errcode = '22023';
  end if;

  -- Snapshot candidate overdue windows (strict < boundary; skips pre_install_unbilled per Cond 9)
  select coalesce(array_agg(rw.id order by rw.workspace_id, rw.task_id, rw.window_no), '{}'::uuid[])
    into v_window_ids
  from app_private.responsibility_windows rw
  where rw.task_kind = 'initial_plan'
    and rw.responsible_trainer_id is not null
    and rw.deadline_at is not null
    and rw.deadline_at < p_evaluation_at
    and not rw.pre_install_unbilled
    and (rw.strike_event_id is null or rw.deduction_entry_id is null);

  if cardinality(v_window_ids) = 0 then
    return 0;
  end if;

  -- PHASE 1: Lock ALL clients (Level 6), subscriptions (Level 8), and responsibility_windows (Level 11)
  -- in strict ascending order BEFORE any Phase 2 period/pay locks!
  perform c.id
  from public.clients c
  where (c.workspace_id, c.id) in (
    select rw.workspace_id, rw.client_id
    from app_private.responsibility_windows rw
    where rw.id = any(v_window_ids)
  )
  order by c.workspace_id, c.id
  for update;

  perform s.id
  from public.subscriptions s
  where (s.workspace_id, s.id) in (
    select rw.workspace_id, rw.task_id
    from app_private.responsibility_windows rw
    where rw.id = any(v_window_ids)
  )
  order by s.workspace_id, s.id
  for update;

  perform rw.id
  from app_private.responsibility_windows rw
  where rw.id = any(v_window_ids)
  order by rw.workspace_id, rw.task_kind, rw.task_id, rw.window_no
  for update;

  -- PHASE 2: Evaluate and book strikes & (if pair delivered) -1.00 plan_delay
  for w in
    select *
    from app_private.responsibility_windows rw
    where rw.id = any(v_window_ids)
    order by rw.workspace_id, rw.task_id, rw.window_no
  loop
    if w.responsible_trainer_id is null or w.deadline_at is null or w.deadline_at >= p_evaluation_at or w.pre_install_unbilled then
      continue;
    end if;

    -- Determine first completed pair timestamp & confirmer (plan_deliveries activation or both deliveries)
    v_first_pair_at := null;
    v_confirmer := null;
    select a.activated_at, d.delivered_by into v_first_pair_at, v_confirmer
    from public.subscription_activations a
    left join public.plan_deliveries d
      on d.workspace_id = a.workspace_id and d.subscription_id = a.subscription_id
     and d.delivery_event_id = a.delivery_event_id
    where a.workspace_id = w.workspace_id
      and a.subscription_id = w.task_id
      and a.activation_source = 'plan_deliveries'
    order by a.activated_at, a.id
    limit 1;

    if v_first_pair_at is null then
      select greatest(w_del.delivered_at, n_del.delivered_at),
             case when w_del.delivered_at >= n_del.delivered_at then w_del.delivered_by else n_del.delivered_by end
        into v_first_pair_at, v_confirmer
      from (
        select delivered_at, delivered_by from public.plan_deliveries
        where workspace_id = w.workspace_id and subscription_id = w.task_id and plan_kind = 'workout'
        order by delivered_at, id limit 1
      ) w_del
      join (
        select delivered_at, delivered_by from public.plan_deliveries
        where workspace_id = w.workspace_id and subscription_id = w.task_id and plan_kind = 'nutrition'
        order by delivered_at, id limit 1
      ) n_del on true;
    end if;

    -- Delivered on or before deadline => on time!
    if v_first_pair_at is not null and v_first_pair_at <= w.deadline_at then
      if w.ended_at is null then
        update app_private.responsibility_windows
        set ended_at = greatest(v_first_pair_at, started_at), end_reason = 'answered'
        where id = w.id;
      end if;
      continue;
    end if;

    -- Closed before deadline (transferred / coach_unavailable before deadline) => not missed!
    if w.ended_at is not null and w.ended_at <= w.deadline_at and w.missed_at is null then
      continue;
    end if;

    if app_private.rw_book_plan_window_breach(w.id, p_evaluation_at, v_first_pair_at, v_confirmer) then
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  return v_inserted;
end
$fn$;

alter function app_private.record_due_workforce_strikes(timestamptz) owner to postgres;
revoke all on function app_private.record_due_workforce_strikes(timestamptz) from public, anon, authenticated;
grant execute on function app_private.record_due_workforce_strikes(timestamptz) to postgres;

-- ===========================================================================
-- 7. Check-in follow-up confirmation, coverage (+0.50 + 5 safeguards + mutual hold),
--    bulk confirmation (Two-Phase Locking), rejection (U3, R9, Cond 6, Cond 7)
-- ===========================================================================
-- Internal locked core: caller ALREADY holds Level 6 (client FOR SHARE), Level 9
-- (p7-checkin-followup), Level 10 (form_submissions FOR UPDATE), Level 11
-- (responsibility_windows FOR UPDATE), and has verified actor authorization.
create or replace function app_private.confirm_trainer_checkin_followup_locked(
  p_workspace_id uuid,
  p_assignment_id uuid,
  p_actor uuid,
  p_action_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  v_sub record;
  v_existing app_private.workforce_checkin_transitions%rowtype;
  v_open_win app_private.responsibility_windows%rowtype;
  v_transition_id uuid;
  v_current_coach uuid;
  v_was_coach_since_sent boolean;
  v_staff_corrected boolean;
  v_opened_answers boolean;
  v_claim app_private.checkin_coverage_claims%rowtype;
  v_claim_month date;
  v_is_mutual boolean;
  v_source_key uuid;
  v_ep_id uuid;
  v_coverage jsonb;
begin
  select s.submitted_at, s.submitted_by_client, a.client_id, c.auth_user_id as client_auth_user_id
    into v_sub
  from app_private.form_submissions s
  join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
  join app_private.form_assignment_policies p
    on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
  join public.clients c on c.workspace_id = a.workspace_id and c.id = a.client_id
  where s.workspace_id = p_workspace_id
    and s.assignment_id = p_assignment_id
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$';
  if not found then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  -- Check if already answered
  select t.* into v_existing
  from app_private.workforce_checkin_transitions t
  where t.workspace_id = p_workspace_id
    and t.assignment_id = p_assignment_id
    and t.status = 'Followed Up';

  if found then
    if v_existing.actor_user_id = p_actor then
      -- Same actor retrying / double-pressing: idempotent replay (no duplicate points)
      select c.* into v_claim
      from app_private.checkin_coverage_claims c
      where c.workspace_id = p_workspace_id and c.assignment_id = p_assignment_id;
      if found then
        v_coverage := jsonb_build_object(
          'eligible', true,
          'status', v_claim.status,
          'points', case when v_claim.status in ('earned', 'confirmed') then 0.50 else 0 end
        ) || case when v_claim.hold_reason is not null
          then jsonb_build_object('reason', v_claim.hold_reason) else '{}'::jsonb end;
      else
        v_coverage := jsonb_build_object('eligible', false, 'status', 'none', 'points', 0);
      end if;
      return jsonb_build_object(
        'status', 'ok',
        'transition_id', v_existing.id,
        'replayed', true,
        'coverage', v_coverage
      );
    else
      -- Different actor: NEVER reveal colleague name or id (Case 37, Privacy rule)
      return jsonb_build_object(
        'status', 'already_answered',
        'answered_at', v_existing.occurred_at
      );
    end if;
  end if;

  -- Find open responsibility window
  select rw.* into v_open_win
  from app_private.responsibility_windows rw
  where rw.workspace_id = p_workspace_id
    and rw.task_kind = 'checkin'
    and rw.task_id = p_assignment_id
    and rw.ended_at is null
  order by rw.window_no desc
  limit 1;

  -- If overdue right now (strict < boundary), book responsible coach's deduction BEFORE closing
  if v_open_win.id is not null
    and v_open_win.responsible_trainer_id is not null
    and v_open_win.deadline_at < p_action_at then
    if not v_open_win.pre_install_unbilled then
      declare v_late_entry uuid;
      begin
        v_late_entry := app_private.rw_book_checkin_window_penalty(v_open_win.id, p_action_at);
        if v_late_entry is not null then
          insert into app_private.p7_checkin_evaluations(
            workspace_id, assignment_id, window_id, due_at, outcome, entry_id
          ) values (
            p_workspace_id, p_assignment_id, v_open_win.id, v_open_win.deadline_at, 'deducted', v_late_entry
          )
          on conflict (workspace_id, window_id) where window_id is not null do nothing;
        end if;
      end;
    else
      update app_private.responsibility_windows
      set missed_at = coalesce(missed_at, v_open_win.deadline_at)
      where id = v_open_win.id;
    end if;
  end if;

  -- Record 'Followed Up' transition
  insert into app_private.workforce_checkin_transitions(
    workspace_id, assignment_id, status, actor_user_id, occurred_at
  ) values (
    p_workspace_id, p_assignment_id, 'Followed Up', p_actor, p_action_at
  )
  returning id into v_transition_id;

  -- Close open window as 'answered'
  if v_open_win.id is not null then
    update app_private.responsibility_windows
    set ended_at = greatest(p_action_at, started_at), end_reason = 'answered'
    where id = v_open_win.id;
  end if;

  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (p_actor, 'audit.opaque_reference', 'opaque_reference', v_transition_id, p_workspace_id,
    jsonb_build_object('reference_id', v_transition_id));

  -- Evaluate cross-coach coverage reward (+0.50 + all 5 safeguards + R2/R3/R4/R5)
  v_current_coach := app_private.current_assigned_trainer(p_workspace_id, v_sub.client_id);

  if not app_private.is_active_coach_in(p_workspace_id, p_actor) then
    v_coverage := jsonb_build_object('eligible', false, 'status', 'none', 'reason', 'actor_not_coach', 'points', 0);
  elsif v_open_win.id is null or v_open_win.responsible_trainer_id is null then
    v_coverage := jsonb_build_object('eligible', false, 'status', 'none', 'reason', 'no_responsible_coach', 'points', 0);
  elsif p_actor = v_open_win.responsible_trainer_id then
    v_coverage := jsonb_build_object('eligible', false, 'status', 'none', 'reason', 'own_responsibility', 'points', 0);
  elsif v_current_coach is not distinct from p_actor then
    v_coverage := jsonb_build_object('eligible', false, 'status', 'none', 'reason', 'own_client', 'points', 0);
  else
    -- Safeguard 3: not the client's coach since this check-in was sent (Case 33)
    select exists (
      select 1 from public.client_trainer_assignments cta
      where cta.workspace_id = p_workspace_id
        and cta.client_id = v_sub.client_id
        and cta.trainer_user_id = p_actor
        and cta.assigned_at <= p_action_at
        and (cta.ended_at is null or cta.ended_at >= v_sub.submitted_at)
    ) into v_was_coach_since_sent;

    -- Safeguard 4: client sent from own account & not entered/corrected by staff (Case 36)
    select exists (
      select 1 from app_private.form_corrections fc
      where fc.workspace_id = p_workspace_id
        and fc.assignment_id = p_assignment_id
        and fc.actor_user_id is distinct from v_sub.client_auth_user_id
    ) into v_staff_corrected;

    -- Safeguard 5: performer genuinely had this check-in's answers open (Case 39)
    select exists (
      select 1 from app_private.checkin_answer_opens o
      where o.workspace_id = p_workspace_id
        and o.assignment_id = p_assignment_id
        and o.actor_user_id = p_actor
    ) into v_opened_answers;

    if v_was_coach_since_sent then
      v_coverage := jsonb_build_object('eligible', false, 'status', 'none', 'reason', 'was_clients_coach', 'points', 0);
    elsif not coalesce(v_sub.submitted_by_client, false) or v_staff_corrected then
      v_coverage := jsonb_build_object('eligible', false, 'status', 'none', 'reason', 'not_client_submitted', 'points', 0);
    elsif not v_opened_answers then
      v_coverage := jsonb_build_object('eligible', false, 'status', 'none', 'reason', 'answers_not_opened', 'points', 0);
    else
      -- All 5 conditions passed! Check mutual coverage in same Cairo month (Level 12 pair lock).
      v_claim_month := app_private.p7_month_for_trigger(p_action_at);
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        'tp-coverage-pair:' || p_workspace_id::text || ':' ||
        least(p_actor, v_open_win.responsible_trainer_id)::text || ':' ||
        greatest(p_actor, v_open_win.responsible_trainer_id)::text || ':' ||
        v_claim_month::text, 0
      ));

      -- T01 Question 1: revoked cover does NOT hold the other direction!
      select exists (
        select 1 from app_private.checkin_coverage_claims rev
        where rev.workspace_id = p_workspace_id
          and rev.claim_month = v_claim_month
          and rev.performer_user_id = v_open_win.responsible_trainer_id
          and rev.covered_trainer_user_id = p_actor
          and rev.status in ('earned', 'held', 'confirmed')
      ) into v_is_mutual;

      if v_is_mutual then
        insert into app_private.checkin_coverage_claims(
          workspace_id, assignment_id, window_id, performer_user_id, covered_trainer_user_id,
          claim_month, status, hold_reason
        ) values (
          p_workspace_id, p_assignment_id, v_open_win.id, p_actor, v_open_win.responsible_trainer_id,
          v_claim_month, 'held', 'mutual_cover'
        )
        on conflict (workspace_id, assignment_id) do nothing;

        v_coverage := jsonb_build_object(
          'eligible', true,
          'status', 'held',
          'reason', 'mutual_cover',
          'points', 0
        );
      else
        v_source_key := app_private.uuid_from_md5(
          'cov:' || p_workspace_id::text || ':' || p_assignment_id::text
        );
        insert into public.p7_earned_points(
          workspace_id, staff_user_id, points, effective_month, original_month,
          trigger_at, rule_version, source_key, source_hash
        ) values (
          p_workspace_id, p_actor, 0.50, v_claim_month, v_claim_month,
          p_action_at, 'p7-checkin-coverage-v1', v_source_key,
          pg_catalog.md5(p_workspace_id::text || '|' || p_actor::text || '|0.50|' || p_action_at::text || '|p7-checkin-coverage-v1')
        )
        on conflict (workspace_id, source_key) do nothing
        returning id into v_ep_id;

        if v_ep_id is null then
          select e.id into v_ep_id
          from public.p7_earned_points e
          where e.workspace_id = p_workspace_id and e.source_key = v_source_key;
        else
          insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
          values (p_actor, 'workforce.earned_fact_recorded', 'p7_earned_points', v_ep_id,
            p_workspace_id, jsonb_build_object('reference', v_source_key::text));
        end if;

        insert into app_private.checkin_coverage_claims(
          workspace_id, assignment_id, window_id, performer_user_id, covered_trainer_user_id,
          claim_month, status, earned_point_id
        ) values (
          p_workspace_id, p_assignment_id, v_open_win.id, p_actor, v_open_win.responsible_trainer_id,
          v_claim_month, 'earned', v_ep_id
        )
        on conflict (workspace_id, assignment_id) do nothing;

        v_coverage := jsonb_build_object(
          'eligible', true,
          'status', 'earned',
          'points', 0.50
        );
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'transition_id', v_transition_id,
    'replayed', false,
    'coverage', v_coverage
  );
end
$fn$;

alter function app_private.confirm_trainer_checkin_followup_locked(uuid, uuid, uuid, timestamptz) owner to postgres;
revoke all on function app_private.confirm_trainer_checkin_followup_locked(uuid, uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function app_private.confirm_trainer_checkin_followup_locked(uuid, uuid, uuid, timestamptz) to postgres;

-- Public single-check-in follow-up RPC
create or replace function public.confirm_trainer_checkin_followup(
  p_workspace_id uuid,
  p_assignment_id uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  v_client_id uuid;
  action_at timestamptz := clock_timestamp();
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or role not in ('platform_owner'::public.staff_role, 'trainer'::public.staff_role, 'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_assignment_id is null then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  select a.client_id into v_client_id
  from public.form_assignments a
  where a.workspace_id = p_workspace_id and a.id = p_assignment_id;
  if not found then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  -- Lock order: Level 6 (clients FOR SHARE) -> Level 9 -> Level 10 -> Level 11
  perform 1 from public.clients c
  where c.workspace_id = p_workspace_id and c.id = v_client_id
  for share;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'p7-checkin-followup:' || p_workspace_id::text || ':' || p_assignment_id::text, 0));

  role := app_private.current_staff_role();
  if actor is distinct from auth.uid() or role is null or role not in ('platform_owner'::public.staff_role, 'trainer'::public.staff_role, 'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  perform 1 from app_private.form_submissions s
  where s.workspace_id = p_workspace_id and s.assignment_id = p_assignment_id
  for update;
  if not found then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  perform rw.id from app_private.responsibility_windows rw
  where rw.workspace_id = p_workspace_id
    and rw.task_kind = 'checkin'
    and rw.task_id = p_assignment_id
  order by rw.window_no
  for update;

  -- Final post-lock auth recheck
  role := app_private.current_staff_role();
  if actor is distinct from auth.uid() or role is null or role not in ('platform_owner'::public.staff_role, 'trainer'::public.staff_role, 'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  action_at := clock_timestamp();

  return app_private.confirm_trainer_checkin_followup_locked(
    p_workspace_id, p_assignment_id, actor, action_at
  );
end
$fn$;

alter function public.confirm_trainer_checkin_followup(uuid, uuid) owner to postgres;
revoke all on function public.confirm_trainer_checkin_followup(uuid, uuid) from public, anon;
grant execute on function public.confirm_trainer_checkin_followup(uuid, uuid) to postgres, authenticated;

-- Bulk confirmation by PO: Strict Two-Phase Locking (Cond 5) + releases 'held' mutual covers!
create or replace function public.confirm_checkin_followups(
  p_workspace_id uuid,
  p_assignment_ids uuid[]
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  v_ids uuid[];
  one uuid;
  confirmed integer := 0;
  rejected integer := 0;
  released integer := 0;
  v_now timestamptz := clock_timestamp();
  v_claim app_private.checkin_coverage_claims%rowtype;
  v_reported_at timestamptz;
  v_source_key uuid;
  v_ep_id uuid;
begin
  if actor is null or p_workspace_id is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_ids is null or cardinality(p_assignment_ids) not between 1 and 200 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;

  select coalesce(array_agg(distinct x order by x), '{}'::uuid[])
    into v_ids
  from pg_catalog.unnest(p_assignment_ids) x
  where x is not null;
  if cardinality(v_ids) = 0 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;

  -- PHASE 1 (Condition 5): Acquire ALL Level 6, 9, 10, 11, 12 locks in ascending order
  -- across the entire batch BEFORE booking ANY points (Level 15)!
  perform c.id
  from public.clients c
  where c.workspace_id = p_workspace_id
    and c.id in (
      select a.client_id from public.form_assignments a
      where a.workspace_id = p_workspace_id and a.id = any(v_ids)
    )
  order by c.id
  for share;

  foreach one in array v_ids loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      'p7-checkin-followup:' || p_workspace_id::text || ':' || one::text, 0));
  end loop;

  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  perform s.assignment_id
  from app_private.form_submissions s
  where s.workspace_id = p_workspace_id and s.assignment_id = any(v_ids)
  order by s.assignment_id
  for update;

  perform rw.id
  from app_private.responsibility_windows rw
  where rw.workspace_id = p_workspace_id
    and rw.task_kind = 'checkin'
    and rw.task_id = any(v_ids)
  order by rw.task_id, rw.window_no
  for update;

  perform cl.id
  from app_private.checkin_coverage_claims cl
  where cl.workspace_id = p_workspace_id and cl.assignment_id = any(v_ids)
  order by cl.assignment_id
  for update;

  v_now := clock_timestamp();

  -- PHASE 2: Record missing follow-ups, insert confirmations, and release any 'held' mutual covers.
  foreach one in array v_ids loop
    perform app_private.confirm_trainer_checkin_followup_locked(p_workspace_id, one, actor, v_now);

    insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by)
      values (p_workspace_id, one, actor)
      on conflict do nothing;

    if found then
      confirmed := confirmed + 1;
      insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (actor, 'audit.opaque_reference', 'opaque_reference', one, p_workspace_id,
        pg_catalog.jsonb_build_object('reference_id', one));

      -- Release any 'held' mutual-coverage claim now that PO confirmed the review!
      select cl.* into v_claim
      from app_private.checkin_coverage_claims cl
      where cl.workspace_id = p_workspace_id
        and cl.assignment_id = one
        and cl.status = 'held';

      if found then
        select f.reported_at into v_reported_at
        from app_private.checkin_followups f
        where f.workspace_id = p_workspace_id and f.assignment_id = one;

        v_source_key := app_private.uuid_from_md5(
          'cov:' || p_workspace_id::text || ':' || one::text
        );
        v_ep_id := null;
        insert into public.p7_earned_points(
          workspace_id, staff_user_id, points, effective_month, original_month,
          trigger_at, rule_version, source_key, source_hash
        ) values (
          p_workspace_id, v_claim.performer_user_id, 0.50,
          v_claim.claim_month, v_claim.claim_month,
          coalesce(v_reported_at, v_now), 'p7-checkin-coverage-v1', v_source_key,
          pg_catalog.md5(p_workspace_id::text || '|' || v_claim.performer_user_id::text || '|0.50|' ||
            coalesce(v_reported_at, v_now)::text || '|p7-checkin-coverage-v1')
        )
        on conflict (workspace_id, source_key) do nothing
        returning id into v_ep_id;

        if v_ep_id is null then
          select e.id into v_ep_id
          from public.p7_earned_points e
          where e.workspace_id = p_workspace_id and e.source_key = v_source_key;
        else
          insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
          values (actor, 'workforce.earned_fact_recorded', 'p7_earned_points', v_ep_id,
            p_workspace_id, jsonb_build_object('reference', v_source_key::text));
        end if;

        update app_private.checkin_coverage_claims
        set status = 'confirmed',
            earned_point_id = v_ep_id,
            decided_at = v_now,
            decided_by = actor
        where id = v_claim.id;

        released := released + 1;
      end if;

    elsif exists (
      select 1 from app_private.checkin_followup_confirmations c
      where c.workspace_id = p_workspace_id and c.assignment_id = one and c.outcome = 'rejected'
    ) then
      rejected := rejected + 1;
    end if;
  end loop;

  if released > 0 then
    return pg_catalog.jsonb_build_object(
      'status', 'ok',
      'confirmed', confirmed,
      'rejected', rejected,
      'released_covers', released
    );
  end if;
  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'confirmed', confirmed,
    'rejected', rejected
  );
end
$fn$;

alter function public.confirm_checkin_followups(uuid, uuid[]) owner to postgres;
revoke all on function public.confirm_checkin_followups(uuid, uuid[]) from public, anon;
grant execute on function public.confirm_checkin_followups(uuid, uuid[]) to postgres, authenticated;

-- Rejection: U3 (charge actual reviewer), R2 (owner reviewer -> 0), R9 + Cond 7 (only unreversed
-- deduction prevents second charge for same coach & window), Cond 6 (colleague cover month = review month),
-- plus coverage reward revocation/clawback!
create or replace function public.reject_checkin_followup(
  p_workspace_id uuid,
  p_assignment_id uuid,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  written text := pg_catalog.btrim(coalesce(p_reason, ''), E' \t\n\r');
  followup app_private.checkin_followups%rowtype;
  v_client_id uuid;
  v_submitted_at timestamptz;
  v_win app_private.responsibility_windows%rowtype;
  v_due_at timestamptz;
  v_claim app_private.checkin_coverage_claims%rowtype;
  v_has_claim boolean := false;
  v_clawback_key uuid;
  v_clawback_id uuid;
  v_reviewer_is_trainer boolean;
  v_deduction_in_force boolean := false;
  v_existing_entry public.p7_adjustment_entries%rowtype;
  v_orig_month date;
  v_source_key uuid;
  v_source_hash text;
  v_rej_entry public.p7_adjustment_entries%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if actor is null or p_workspace_id is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_id is null or pg_catalog.length(written) not between 1 and 500 then
    return '{"status":"invalid_input"}'::jsonb;
  end if;

  select a.client_id into v_client_id
  from public.form_assignments a
  where a.workspace_id = p_workspace_id and a.id = p_assignment_id;
  if found then
    perform 1 from public.clients c
    where c.workspace_id = p_workspace_id and c.id = v_client_id
    for share;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'p7-checkin-followup:' || p_workspace_id::text || ':' || p_assignment_id::text, 0));

  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select f.* into followup
  from app_private.checkin_followups f
  where f.workspace_id = p_workspace_id and f.assignment_id = p_assignment_id;
  if not found then return '{"status":"not_recorded"}'::jsonb; end if;
  if followup.state <> 'reported' then
    return pg_catalog.jsonb_build_object('status', 'already_' || followup.state);
  end if;

  select s.submitted_at into v_submitted_at
  from app_private.form_submissions s
  where s.workspace_id = p_workspace_id and s.assignment_id = p_assignment_id
  for update;

  -- Lock all windows for this check-in; select the window that was answered
  perform rw.id from app_private.responsibility_windows rw
  where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.task_id = p_assignment_id
  order by rw.window_no
  for update;

  select rw.* into v_win
  from app_private.responsibility_windows rw
  where rw.workspace_id = p_workspace_id and rw.task_kind = 'checkin' and rw.task_id = p_assignment_id
  order by (rw.end_reason = 'answered') desc, rw.window_no desc
  limit 1;

  v_due_at := coalesce(v_win.deadline_at, v_submitted_at + interval '24 hours');
  if v_due_at > v_now then
    return pg_catalog.jsonb_build_object('status', 'too_early', 'from', v_due_at);
  end if;

  -- Lock coverage claim if any
  select cl.* into v_claim
  from app_private.checkin_coverage_claims cl
  where cl.workspace_id = p_workspace_id and cl.assignment_id = p_assignment_id
  for update;
  v_has_claim := found;

  -- Record rejection confirmation
  insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by, outcome, reason)
  values (p_workspace_id, p_assignment_id, actor, 'rejected', written);

  -- 1. Revoke / claw back coverage reward if a claim exists (Case 40, Case 38, Case 44)
  if v_has_claim then
    if v_claim.status = 'held' then
      update app_private.checkin_coverage_claims
      set status = 'revoked', decided_at = v_now, decided_by = actor
      where id = v_claim.id;
    elsif v_claim.status in ('earned', 'confirmed') and v_claim.clawback_entry_id is null then
      v_clawback_key := app_private.uuid_from_md5(
        'cov-claw:' || p_workspace_id::text || ':' || p_assignment_id::text
      );
      perform app_private.p7_lock_period(p_workspace_id, v_claim.claim_month);
      insert into public.p7_adjustment_entries(
        workspace_id, staff_user_id, points, effective_month, original_month,
        source_key, source_hash, reason_code
      ) values (
        p_workspace_id, v_claim.performer_user_id, -0.50,
        v_claim.claim_month, v_claim.claim_month,
        v_clawback_key,
        pg_catalog.md5(p_workspace_id::text || '|' || p_assignment_id::text || '|' || v_claim.performer_user_id::text || '|-0.50|cov-claw-v1'),
        'coverage_clawback'
      )
      on conflict (workspace_id, source_key) do nothing
      returning id into v_clawback_id;

      if v_clawback_id is null then
        select e.id into v_clawback_id
        from public.p7_adjustment_entries e
        where e.workspace_id = p_workspace_id and e.source_key = v_clawback_key;
      end if;

      update app_private.checkin_coverage_claims
      set status = 'revoked',
          clawback_entry_id = v_clawback_id,
          decided_at = v_now,
          decided_by = actor
      where id = v_claim.id;
    end if;
  end if;

  -- 2. Attribute -0.50 refusal penalty to actual reviewer followup.reported_by (U3, R2, R9, Cond 6, Cond 7)
  v_reviewer_is_trainer :=
    v_has_claim
    or (v_win.responsible_trainer_id is not null and followup.reported_by = v_win.responsible_trainer_id)
    or exists (
      select 1 from public.staff_profiles sp
      where sp.user_id = followup.reported_by and sp.role = 'trainer'::public.staff_role
    );

  if not v_reviewer_is_trainer then
    -- R2: owner reviewed -> no deduction
    insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'workforce.checkin_followup_rejected', 'opaque_reference', p_assignment_id, p_workspace_id,
      pg_catalog.jsonb_build_object('reference', p_assignment_id::text));
    return pg_catalog.jsonb_build_object(
      'status', 'ok',
      'deduction', 'no_trainer',
      'counts_in', null,
      'belongs_to', null
    );
  end if;

  -- R9 + Condition 7: same coach + same window + deduction STILL IN FORCE (not reversed by valid dispute)
  if v_win.id is not null
    and v_win.responsible_trainer_id is not null
    and followup.reported_by = v_win.responsible_trainer_id
    and v_win.deduction_entry_id is not null then
    v_deduction_in_force := not exists (
      select 1 from public.p7_adjustment_entries rev
      where rev.workspace_id = p_workspace_id
        and rev.reversal_of_entry_id = v_win.deduction_entry_id
    );
    if v_deduction_in_force then
      select e.* into v_existing_entry
      from public.p7_adjustment_entries e
      where e.id = v_win.deduction_entry_id;

      insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (actor, 'workforce.checkin_followup_rejected', 'opaque_reference', p_assignment_id, p_workspace_id,
        pg_catalog.jsonb_build_object('reference', p_assignment_id::text));

      return pg_catalog.jsonb_build_object(
        'status', 'ok',
        'deduction', 'already_deducted',
        'counts_in', v_existing_entry.effective_month,
        'belongs_to', v_existing_entry.original_month
      );
    end if;
  end if;

  -- Determine original_month (Condition 6: colleague cover uses review month reported_at!)
  if v_win.id is not null
    and v_win.responsible_trainer_id is not null
    and followup.reported_by = v_win.responsible_trainer_id then
    v_orig_month := app_private.p7_month_for_trigger(coalesce(v_win.deadline_at, followup.reported_at));
  else
    v_orig_month := app_private.p7_month_for_trigger(followup.reported_at);
  end if;

  -- Determine deterministic source_key (reuse assignment_id for untouched Window #1 of same coach)
  if v_win.id is not null
    and v_win.window_no = 1
    and v_win.responsible_trainer_id is not null
    and followup.reported_by = v_win.responsible_trainer_id
    and v_win.deduction_entry_id is null
    and not exists (
      select 1 from public.p7_adjustment_entries e
      where e.workspace_id = p_workspace_id and e.source_key = p_assignment_id
    ) then
    v_source_key := p_assignment_id;
    v_source_hash := pg_catalog.md5(
      p_workspace_id::text || '|' || p_assignment_id::text || '|' || followup.reported_by::text ||
      '|-0.50|' || pg_catalog.to_char(v_win.deadline_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') ||
      '|p7-checkin-delay-v1'
    );
  else
    v_source_key := app_private.uuid_from_md5(
      'reject:' || p_workspace_id::text || ':' || p_assignment_id::text || ':' || followup.reported_by::text
    );
    v_source_hash := pg_catalog.md5(
      p_workspace_id::text || '|' || p_assignment_id::text || '|' || followup.reported_by::text ||
      '|-0.50|' || pg_catalog.to_char(followup.reported_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') ||
      '|p7-checkin-reject-v2'
    );
  end if;

  perform app_private.p7_lock_period(p_workspace_id, v_orig_month);

  insert into public.p7_adjustment_entries(
    workspace_id, staff_user_id, points, effective_month, original_month,
    source_key, source_hash, reason_code
  ) values (
    p_workspace_id, followup.reported_by, -0.50, v_orig_month, v_orig_month,
    v_source_key, v_source_hash, 'checkin_delay'
  )
  on conflict (workspace_id, source_key) do nothing
  returning * into v_rej_entry;

  if v_rej_entry.id is null then
    select e.* into v_rej_entry
    from public.p7_adjustment_entries e
    where e.workspace_id = p_workspace_id and e.source_key = v_source_key;
  else
    insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'workforce.checkin_delay_penalty_recorded', 'p7_adjustment_entries', v_rej_entry.id,
      p_workspace_id, jsonb_build_object('reference', v_source_key::text));
  end if;

  -- Link penalty to window (if same coach) and/or coverage claim (if cover)
  if v_win.id is not null
    and v_win.responsible_trainer_id is not null
    and followup.reported_by = v_win.responsible_trainer_id then
    update app_private.responsibility_windows
    set missed_at = coalesce(missed_at, v_win.deadline_at),
        deduction_entry_id = coalesce(deduction_entry_id, v_rej_entry.id)
    where id = v_win.id;

    if not (
      v_win.window_no = 1
      and exists (
        select 1 from app_private.workforce_checkin_transitions t
        where t.workspace_id = p_workspace_id and t.assignment_id = p_assignment_id
          and t.status = 'Late' and t.window_id is null
      )
    ) then
      insert into app_private.workforce_checkin_transitions(
        workspace_id, assignment_id, status, occurred_at, window_id
      ) values (
        p_workspace_id, p_assignment_id, 'Late', v_win.deadline_at, v_win.id
      )
      on conflict (workspace_id, assignment_id, window_id) where status = 'Late' and window_id is not null do nothing;
    end if;
  end if;

  if v_has_claim then
    update app_private.checkin_coverage_claims
    set rejection_penalty_id = v_rej_entry.id
    where id = v_claim.id;
  end if;

  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'workforce.checkin_followup_rejected', 'opaque_reference', p_assignment_id, p_workspace_id,
    pg_catalog.jsonb_build_object('reference', p_assignment_id::text));

  return pg_catalog.jsonb_build_object(
    'status', 'ok',
    'deduction', 'deducted',
    'counts_in', v_rej_entry.effective_month,
    'belongs_to', v_rej_entry.original_month
  );
end
$fn$;

alter function public.reject_checkin_followup(uuid, uuid, text) owner to postgres;
revoke all on function public.reject_checkin_followup(uuid, uuid, text) from public, anon;
grant execute on function public.reject_checkin_followup(uuid, uuid, text) to postgres, authenticated;

-- ===========================================================================
-- 8. Evaluator (Two-Phase Locking, Cond 5, Cond 9) & Month Close
-- ===========================================================================
create or replace function app_private.p7_evaluate_checkins(
  p_workspace_id uuid default null,
  p_due_before timestamptz default null,
  p_limit integer default 100,
  p_ignore_start boolean default false
) returns integer
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  start_at timestamptz;
  v_cutoff timestamptz := least(statement_timestamp(), coalesce(p_due_before, statement_timestamp()));
  v_window_ids uuid[];
  v_locked_clients uuid[];
  v_locked_tasks uuid[];
  v_locked_ids uuid[];
  v_rec record;
  w app_private.responsibility_windows%rowtype;
  v_had_entry boolean;
  v_entry uuid;
  charged integer := 0;
begin
  select case when p_ignore_start then '-infinity'::timestamptz else e.starts_at end into start_at
  from app_private.p7_checkin_evaluator e;

  -- Snapshot candidate due windows (strict < boundary; skips pre_install_unbilled per Cond 9)
  select coalesce(array_agg(cand.id order by cand.workspace_id, cand.task_id, cand.window_no), '{}'::uuid[])
    into v_window_ids
  from (
    select rw.id, rw.workspace_id, rw.task_id, rw.window_no
    from app_private.responsibility_windows rw
    where rw.task_kind = 'checkin'
      and (p_workspace_id is null or rw.workspace_id = p_workspace_id)
      and rw.responsible_trainer_id is not null
      and rw.deadline_at is not null
      and rw.deadline_at < v_cutoff
      and rw.deadline_at >= start_at
      and not rw.pre_install_unbilled
      and rw.deduction_entry_id is null
      and not exists (
        select 1 from app_private.p7_checkin_evaluations v
        where v.workspace_id = rw.workspace_id
          and v.window_id = rw.id
          and (v.outcome <> 'failed' or v.evaluated_at > statement_timestamp() - interval '1 hour')
      )
      and not (
        rw.ended_at is not null
        and rw.end_reason = 'answered'
        and app_private.p7_checkin_answered_in_time(rw.workspace_id, rw.task_id, rw.deadline_at)
      )
      and not (
        rw.ended_at is not null
        and rw.ended_at <= rw.deadline_at
        and rw.missed_at is null
        and (
          rw.end_reason <> 'answered'
          or exists (
            select 1 from app_private.checkin_followups f
            where f.workspace_id = rw.workspace_id
              and f.assignment_id = rw.task_id
              and f.state = 'rejected'
              and (
                f.reported_by is distinct from rw.responsible_trainer_id
                or exists (
                  select 1 from public.p7_adjustment_entries e
                  where e.workspace_id = rw.workspace_id
                    and e.source_key = app_private.uuid_from_md5('reject:' || rw.workspace_id::text || ':' || rw.task_id::text || ':' || f.reported_by::text)
                )
              )
          )
        )
      )
    order by rw.deadline_at, rw.id
    limit greatest(coalesce(p_limit, 100), 1)
  ) cand;

  if cardinality(v_window_ids) = 0 then
    return 0;
  end if;

  -- PHASE 1 (Condition 5 + non-blocking skip): Acquire Level 6, 9, 10, 11 locks in strict
  -- ascending order using SKIP LOCKED / pg_try_advisory_xact_lock BEFORE entering Phase 2
  -- period/pay locks. Busy clients (active transfer) or busy check-ins (active answer) are
  -- skipped without blocking and evaluated on the next 10-minute run if still due.
  select coalesce(array_agg(c.id), '{}'::uuid[])
    into v_locked_clients
  from (
    select c.id
    from public.clients c
    where (c.workspace_id, c.id) in (
      select rw.workspace_id, rw.client_id
      from app_private.responsibility_windows rw
      where rw.id = any(v_window_ids)
    )
    order by c.workspace_id, c.id
    for share skip locked
  ) c;

  if cardinality(v_locked_clients) = 0 then
    return 0;
  end if;

  v_locked_tasks := '{}'::uuid[];
  for v_rec in
    select distinct rw.workspace_id, rw.task_id
    from app_private.responsibility_windows rw
    where rw.id = any(v_window_ids)
      and rw.client_id = any(v_locked_clients)
    order by rw.workspace_id, rw.task_id
  loop
    if pg_catalog.pg_try_advisory_xact_lock(
      pg_catalog.hashtextextended('p7-checkin-followup:' || v_rec.workspace_id::text || ':' || v_rec.task_id::text, 0)
    ) then
      v_locked_tasks := array_append(v_locked_tasks, v_rec.task_id);
    end if;
  end loop;

  if cardinality(v_locked_tasks) = 0 then
    return 0;
  end if;

  select coalesce(array_agg(fs.assignment_id), '{}'::uuid[])
    into v_locked_tasks
  from (
    select fs.assignment_id
    from app_private.form_submissions fs
    where (fs.workspace_id, fs.assignment_id) in (
      select rw.workspace_id, rw.task_id
      from app_private.responsibility_windows rw
      where rw.id = any(v_window_ids)
        and rw.client_id = any(v_locked_clients)
        and rw.task_id = any(v_locked_tasks)
    )
    order by fs.workspace_id, fs.assignment_id
    for update skip locked
  ) fs;

  if cardinality(v_locked_tasks) = 0 then
    return 0;
  end if;

  select coalesce(array_agg(rw.id order by rw.workspace_id, rw.task_id, rw.window_no), '{}'::uuid[])
    into v_locked_ids
  from (
    select rw.id, rw.workspace_id, rw.task_id, rw.window_no
    from app_private.responsibility_windows rw
    where rw.id = any(v_window_ids)
      and rw.client_id = any(v_locked_clients)
      and rw.task_id = any(v_locked_tasks)
    order by rw.workspace_id, rw.task_kind, rw.task_id, rw.window_no
    for update skip locked
  ) rw;

  if cardinality(v_locked_ids) = 0 then
    return 0;
  end if;

  -- PHASE 2: Book deductions per locked window
  for w in
    select *
    from app_private.responsibility_windows rw
    where rw.id = any(v_locked_ids)
    order by rw.workspace_id, rw.task_id, rw.window_no
  loop
    begin
      if w.responsible_trainer_id is null or w.deadline_at is null or w.deadline_at >= v_cutoff or w.pre_install_unbilled then
        continue;
      end if;

      if w.ended_at is not null and w.end_reason = 'answered'
        and app_private.p7_checkin_answered_in_time(w.workspace_id, w.task_id, w.deadline_at) then
        continue;
      end if;

      -- Closed before deadline:
      --   - transferred / coach_unavailable / assigned before deadline => not missed
      --   - answered before deadline & rejected: if colleague/owner reviewed (U3/R2) or already billed, skip;
      --     only a pre-install rejected review by the same responsible coach with no entry yet falls through.
      if w.ended_at is not null and w.ended_at <= w.deadline_at and w.missed_at is null then
        if w.end_reason <> 'answered' then
          continue;
        end if;
        if exists (
          select 1 from app_private.checkin_followups f
          where f.workspace_id = w.workspace_id
            and f.assignment_id = w.task_id
            and f.state = 'rejected'
            and (
              f.reported_by is distinct from w.responsible_trainer_id
              or exists (
                select 1 from public.p7_adjustment_entries e
                where e.workspace_id = w.workspace_id
                  and e.source_key = app_private.uuid_from_md5('reject:' || w.workspace_id::text || ':' || w.task_id::text || ':' || f.reported_by::text)
              )
            )
        ) then
          continue;
        end if;
      end if;

      v_had_entry := (w.deduction_entry_id is not null)
        or exists (
          select 1 from public.p7_adjustment_entries e
          where e.workspace_id = w.workspace_id
            and e.source_key = case when w.window_no = 1 then w.task_id else w.id end
        );

      v_entry := app_private.rw_book_checkin_window_penalty(w.id, v_cutoff);

      insert into app_private.p7_checkin_evaluations as v (
        workspace_id, assignment_id, window_id, due_at, outcome, entry_id
      ) values (
        w.workspace_id, w.task_id, w.id, w.deadline_at,
        case when v_entry is null then 'no_trainer' when v_had_entry then 'already_deducted' else 'deducted' end,
        v_entry
      )
      on conflict (workspace_id, window_id) where window_id is not null do update
        set outcome = excluded.outcome,
            entry_id = excluded.entry_id,
            error = null,
            attempts = v.attempts + 1,
            evaluated_at = clock_timestamp();

      if v_entry is not null and not v_had_entry then
        charged := charged + 1;
      end if;
    exception when others then
      insert into app_private.p7_checkin_evaluations as v (
        workspace_id, assignment_id, window_id, due_at, outcome, error
      ) values (
        w.workspace_id, w.task_id, w.id, w.deadline_at, 'failed', left(sqlstate || ' ' || sqlerrm, 300)
      )
      on conflict (workspace_id, window_id) where window_id is not null do update
        set outcome = 'failed',
            entry_id = null,
            error = excluded.error,
            attempts = v.attempts + 1,
            evaluated_at = clock_timestamp()
        where v.outcome = 'failed';
    end;
  end loop;

  return charged;
end
$fn$;

alter function app_private.p7_evaluate_checkins(uuid, timestamptz, integer, boolean) owner to postgres;
revoke all on function app_private.p7_evaluate_checkins(uuid, timestamptz, integer, boolean) from public, anon, authenticated;
grant execute on function app_private.p7_evaluate_checkins(uuid, timestamptz, integer, boolean) to postgres;

create or replace function app_private.p7_close_month(
  p_workspace_id uuid,
  p_month date,
  p_actor uuid
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  snapshot_id uuid;
  totals jsonb;
  split jsonb;
  watermark timestamptz;
  month_start timestamptz;
  month_end timestamptz;
  unsettled integer := 0;
  waiting integer := 0;
  held_covers integer := 0;
begin
  if not exists (select 1 from public.p7_month_snapshots s
    where s.workspace_id = p_workspace_id and s.effective_month = p_month) then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-checkin-delay-run', 0));
    month_start := p_month::timestamp at time zone 'Africa/Cairo';
    month_end := (p_month + interval '1 month')::timestamp at time zone 'Africa/Cairo';
    perform app_private.p7_evaluate_checkins(p_workspace_id, month_end, 5000);

    select count(*) into unsettled
    from app_private.responsibility_windows rw
    where rw.workspace_id = p_workspace_id
      and rw.task_kind = 'checkin'
      and rw.responsible_trainer_id is not null
      and not rw.pre_install_unbilled
      and rw.deadline_at < month_end
      and rw.deadline_at >= (select e.starts_at from app_private.p7_checkin_evaluator e)
      and rw.deduction_entry_id is null
      and not exists (
        select 1 from app_private.p7_checkin_evaluations v
        where v.workspace_id = rw.workspace_id and v.window_id = rw.id and v.outcome <> 'failed'
      )
      and not (
        rw.ended_at is not null
        and rw.end_reason = 'answered'
        and app_private.p7_checkin_answered_in_time(rw.workspace_id, rw.task_id, rw.deadline_at)
      )
      and not (
        rw.ended_at is not null
        and rw.ended_at <= rw.deadline_at
        and rw.missed_at is null
        and (
          rw.end_reason <> 'answered'
          or exists (
            select 1 from app_private.checkin_followups f
            where f.workspace_id = rw.workspace_id
              and f.assignment_id = rw.task_id
              and f.state = 'rejected'
              and (
                f.reported_by is distinct from rw.responsible_trainer_id
                or exists (
                  select 1 from public.p7_adjustment_entries e
                  where e.workspace_id = rw.workspace_id
                    and e.source_key = app_private.uuid_from_md5('reject:' || rw.workspace_id::text || ':' || rw.task_id::text || ':' || f.reported_by::text)
                )
              )
          )
        )
      );

    select count(*) into waiting
    from app_private.checkin_followups f
    join app_private.responsibility_windows rw
      on rw.workspace_id = f.workspace_id
     and rw.task_kind = 'checkin'
     and rw.task_id = f.assignment_id
     and rw.end_reason = 'answered'
    where f.workspace_id = p_workspace_id
      and f.state = 'reported'
      and rw.deadline_at is not null
      and f.reported_at <= rw.deadline_at
      and rw.deadline_at < month_end
      and rw.deadline_at >= month_start;

    select count(*) into held_covers
    from app_private.checkin_coverage_claims cl
    where cl.workspace_id = p_workspace_id
      and cl.status = 'held'
      and cl.claim_month <= p_month;
  end if;

  perform app_private.p7_lock_period(p_workspace_id, p_month);
  if p_actor is not null and (p_actor is distinct from auth.uid() or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null)) then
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
  values (p_workspace_id, p_month, 'p7-net-points-v1', watermark, totals, split, p_actor)
  returning id into snapshot_id;
  insert into public.audit_events(actor_user_id, action, target_table, target_id,
    workspace_id, details)
  values (p_actor, 'workforce.month_finalized', 'p7_month_snapshots', snapshot_id,
    p_workspace_id, jsonb_build_object('reference', 'p7-month:' || snapshot_id::text));
  return jsonb_build_object('status', 'finalized', 'snapshot_id', snapshot_id,
    'effective_month', p_month)
    || case when unsettled > 0 then jsonb_build_object('unsettled', unsettled) else '{}'::jsonb end
    || case when waiting > 0 then jsonb_build_object('waiting', waiting) else '{}'::jsonb end
    || case when held_covers > 0 then jsonb_build_object('held_covers', held_covers) else '{}'::jsonb end;
end
$fn$;

alter function app_private.p7_close_month(uuid, date, uuid) owner to postgres;
revoke all on function app_private.p7_close_month(uuid, date, uuid) from public, anon, authenticated;
grant execute on function app_private.p7_close_month(uuid, date, uuid) to postgres;

-- ===========================================================================
-- 9. Per-deduction check-in disputes (Cases 42, 43, 44, Cond 7)
-- ===========================================================================
drop function if exists public.open_workforce_checkin_dispute(uuid, uuid, text, uuid);

create or replace function public.open_workforce_checkin_dispute(
  p_workspace_id uuid,
  p_assignment_id uuid,
  p_reason_code text,
  p_idempotency_key uuid,
  p_entry_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  request_hash text;
  prior app_private.workforce_checkin_disputes%rowtype;
  dispute_id uuid;
  v_candidates uuid[];
  v_entry_id uuid;
  v_window_id uuid;
begin
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_assignment_id is null or p_idempotency_key is null or p_reason_code is null
    or p_reason_code not in ('follow_up_not_recorded', 'recorded_time_incorrect', 'client_unreachable', 'wrong_trainer_attributed', 'system_or_technical_issue') then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'p7-checkin-followup:' || p_workspace_id::text || ':' || p_assignment_id::text, 0));

  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  request_hash := pg_catalog.encode(extensions.digest(pg_catalog.convert_to((
    jsonb_build_object(
      'workspace_id', p_workspace_id,
      'assignment_id', p_assignment_id,
      'reason_code', p_reason_code,
      'actor', actor
    ) || case when p_entry_id is null then '{}'::jsonb else jsonb_build_object('entry_id', p_entry_id) end
  )::text, 'UTF8'), 'sha256'), 'hex');

  select * into prior from app_private.workforce_checkin_disputes
  where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then
      return jsonb_build_object('status', 'key_conflict');
    end if;
    return jsonb_build_object('status', 'ok', 'dispute_id', prior.id, 'replayed', true);
  end if;

  if not exists (
    select 1 from app_private.form_submissions s
    join public.form_assignments a on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    where s.workspace_id = p_workspace_id and s.assignment_id = p_assignment_id
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  ) then
    return jsonb_build_object('status', 'not_found');
  end if;

  if not exists (
    select 1 from app_private.workforce_checkin_transitions t
    where t.workspace_id = p_workspace_id and t.assignment_id = p_assignment_id
      and t.status in ('Late', 'Followed Up')
  ) then
    return jsonb_build_object('status', 'invalid_state');
  end if;

  -- Collect all checkin_delay penalty entries belonging to this check-in
  select coalesce(array_agg(distinct e.id order by e.id), '{}'::uuid[])
    into v_candidates
  from public.p7_adjustment_entries e
  where e.workspace_id = p_workspace_id
    and e.reason_code = 'checkin_delay'
    and e.points = -0.50
    and (
      e.source_key = p_assignment_id
      or exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = p_workspace_id
          and rw.task_kind = 'checkin'
          and rw.task_id = p_assignment_id
          and rw.deduction_entry_id = e.id
      )
      or exists (
        select 1 from app_private.checkin_coverage_claims cl
        where cl.workspace_id = p_workspace_id
          and cl.assignment_id = p_assignment_id
          and cl.rejection_penalty_id = e.id
      )
    );

  if cardinality(v_candidates) = 0 then
    return jsonb_build_object('status', 'missing_checkin_penalty');
  end if;

  if p_entry_id is not null then
    if not (p_entry_id = any(v_candidates)) then
      return jsonb_build_object('status', 'missing_checkin_penalty');
    end if;
    v_entry_id := p_entry_id;
  elsif cardinality(v_candidates) = 1 then
    v_entry_id := v_candidates[1];
  else
    return jsonb_build_object('status', 'ambiguous_penalty', 'entry_ids', to_jsonb(v_candidates));
  end if;

  -- Duplicate check per deduction (penalty_entry_id), allowing independent disputes per trainer (Case 42)!
  if exists (
    select 1 from app_private.workforce_checkin_disputes d
    where d.workspace_id = p_workspace_id
      and (
        d.penalty_entry_id = v_entry_id
        or (d.penalty_entry_id is null and d.assignment_id = p_assignment_id and cardinality(v_candidates) = 1)
      )
  ) then
    return jsonb_build_object('status', 'duplicate');
  end if;

  select rw.id into v_window_id
  from app_private.responsibility_windows rw
  where rw.workspace_id = p_workspace_id
    and rw.task_kind = 'checkin'
    and rw.task_id = p_assignment_id
    and rw.deduction_entry_id = v_entry_id
  limit 1;

  insert into app_private.workforce_checkin_disputes(
    workspace_id, assignment_id, reason_code, actor_user_id, idempotency_key, request_hash,
    window_id, penalty_entry_id
  ) values (
    p_workspace_id, p_assignment_id, p_reason_code, actor, p_idempotency_key, request_hash,
    v_window_id, v_entry_id
  )
  returning id into dispute_id;

  if not exists (
    select 1 from app_private.workforce_checkin_transitions t
    where t.workspace_id = p_workspace_id and t.assignment_id = p_assignment_id and t.status = 'Disputed'
  ) then
    insert into app_private.workforce_checkin_transitions(
      workspace_id, assignment_id, status, actor_user_id, occurred_at
    ) values (p_workspace_id, p_assignment_id, 'Disputed', actor, clock_timestamp())
    on conflict (workspace_id, assignment_id, status) where status <> 'Late' do nothing;
  end if;

  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'audit.opaque_reference', 'opaque_reference', gen_random_uuid(), p_workspace_id,
    jsonb_build_object('reference_id', dispute_id));

  return jsonb_build_object('status', 'ok', 'dispute_id', dispute_id, 'penalty_entry_id', v_entry_id, 'replayed', false);
end
$fn$;

alter function public.open_workforce_checkin_dispute(uuid, uuid, text, uuid, uuid) owner to postgres;
revoke all on function public.open_workforce_checkin_dispute(uuid, uuid, text, uuid, uuid) from public, anon, service_role;
grant execute on function public.open_workforce_checkin_dispute(uuid, uuid, text, uuid, uuid) to postgres, authenticated;

-- Resolve dispute: targets d.penalty_entry_id; on 'valid' for a wrongly refused cover,
-- restores BOTH the -0.50 deduction AND the coverage clawback/held cover, each once (Case 43)!
create or replace function public.resolve_workforce_checkin_dispute(
  p_workspace_id uuid,
  p_dispute_id uuid,
  p_outcome text,
  p_additional_amount text,
  p_idempotency_key uuid,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
declare
  actor uuid := auth.uid();
  d app_private.workforce_checkin_disputes%rowtype;
  prior app_private.workforce_checkin_dispute_resolutions%rowtype;
  request_hash text;
  staff_id uuid;
  target_month date;
  penalty_month date;
  entry_result jsonb;
  entry_id uuid;
  signed_points text;
  penalty_entry_id uuid;
  written_reason text := nullif(pg_catalog.btrim(coalesce(p_reason, ''), E' \t\n\r'), '');
  v_claim app_private.checkin_coverage_claims%rowtype;
  v_restore_key uuid;
  v_restore_id uuid;
  v_ep_id uuid;
  v_reported_at timestamptz;
begin
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_dispute_id is null or p_idempotency_key is null
    or p_outcome is null or p_outcome not in ('valid', 'falseFollowUp', 'additionalPenalty')
    or (p_outcome = 'additionalPenalty' and (p_additional_amount is null
      or p_additional_amount !~ '^(0|[1-9][0-9]{0,7})\.[0-9]{2}$'
      or p_additional_amount::numeric <= 0))
    or (p_outcome <> 'additionalPenalty' and p_additional_amount is not null)
    or length(written_reason) > 500 then
    return jsonb_build_object('status', 'invalid_input');
  end if;

  request_hash := pg_catalog.encode(extensions.digest(pg_catalog.convert_to((jsonb_build_object(
    'workspace_id', p_workspace_id, 'dispute_id', p_dispute_id, 'outcome', p_outcome,
    'amount', p_additional_amount, 'actor', actor)
    || case when written_reason is null then '{}'::jsonb else jsonb_build_object('reason', written_reason) end
  )::text, 'UTF8'), 'sha256'), 'hex');

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'p7-dispute:' || p_workspace_id::text || ':' || p_dispute_id::text, 0));

  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, null) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select * into prior from app_private.workforce_checkin_dispute_resolutions
  where workspace_id = p_workspace_id and idempotency_key = p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then
      return jsonb_build_object('status', 'key_conflict');
    end if;
    return jsonb_build_object('status', 'ok', 'dispute_id', prior.dispute_id,
      'ledger_entry_id', prior.ledger_entry_id, 'replayed', true);
  end if;

  select * into d from app_private.workforce_checkin_disputes
  where workspace_id = p_workspace_id and id = p_dispute_id;
  if not found then return jsonb_build_object('status', 'not_found'); end if;

  if exists (
    select 1 from app_private.workforce_checkin_dispute_resolutions r
    where r.workspace_id = p_workspace_id and r.dispute_id = p_dispute_id
  ) then
    return jsonb_build_object('status', 'already_resolved');
  end if;

  if d.penalty_entry_id is not null then
    select e.staff_user_id, e.id, coalesce(e.original_month, e.effective_month)
      into staff_id, penalty_entry_id, penalty_month
    from public.p7_adjustment_entries e
    where e.workspace_id = p_workspace_id and e.id = d.penalty_entry_id
      and e.reason_code = 'checkin_delay' and e.points = -0.50;
  else
    select e.staff_user_id, e.id, coalesce(e.original_month, e.effective_month)
      into staff_id, penalty_entry_id, penalty_month
    from public.p7_adjustment_entries e
    where e.workspace_id = p_workspace_id and e.source_key = d.assignment_id
      and e.reason_code = 'checkin_delay' and e.points = -0.50;
  end if;
  if not found then return jsonb_build_object('status', 'missing_checkin_penalty'); end if;

  if p_outcome = 'valid' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
      'p7-point-key:' || p_idempotency_key::text, 0));
    if auth.uid() is distinct from actor or not app_private.is_platform_owner()
      or not app_private.has_workspace_access(p_workspace_id, null) then
      raise exception 'not_permitted' using errcode = '42501';
    end if;
    if exists (
      select 1 from public.p7_adjustment_entries e
      where e.workspace_id = p_workspace_id and e.idempotency_key = p_idempotency_key
    ) then
      return jsonb_build_object('status', 'key_conflict');
    end if;

    -- Lock any linked coverage claim BEFORE Level 15 period lock!
    select cl.* into v_claim
    from app_private.checkin_coverage_claims cl
    where cl.workspace_id = p_workspace_id and cl.rejection_penalty_id = penalty_entry_id
    for update;

    target_month := app_private.p7_month_for_trigger(clock_timestamp());
    perform app_private.p7_lock_period(p_workspace_id, target_month);
    if auth.uid() is distinct from actor or not app_private.is_platform_owner()
      or not app_private.has_workspace_access(p_workspace_id, null) then
      raise exception 'not_permitted' using errcode = '42501';
    end if;

    -- 1. Restore the -0.50 deduction
    insert into public.p7_adjustment_entries(
      workspace_id, staff_user_id, points, effective_month, original_month,
      source_key, source_hash, reason_code, reason, actor_user_id, operation,
      idempotency_key, reversal_of_entry_id
    ) values (
      p_workspace_id, staff_id, 0.50, target_month, penalty_month,
      p_idempotency_key, request_hash, null,
      'Follow-up dispute ' || p_dispute_id::text || ' outcome valid',
      actor, 'add', p_idempotency_key, penalty_entry_id
    )
    returning id into entry_id;

    insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'workforce.point_adjustment_recorded', 'p7_adjustment_entries', entry_id, p_workspace_id,
      jsonb_build_object('reference', entry_id::text));

    -- 2. If this was a wrongly refused colleague cover, restore the +0.50 coverage reward once (Case 43)
    if v_claim.id is not null and v_claim.restored_entry_id is null then
      if v_claim.clawback_entry_id is not null then
        v_restore_key := app_private.uuid_from_md5(
          'cov-restore:' || p_workspace_id::text || ':' || v_claim.id::text
        );
        insert into public.p7_adjustment_entries(
          workspace_id, staff_user_id, points, effective_month, original_month,
          source_key, source_hash, reason_code, reason, actor_user_id, operation,
          idempotency_key, reversal_of_entry_id
        ) values (
          p_workspace_id, v_claim.performer_user_id, 0.50, target_month, v_claim.claim_month,
          v_restore_key,
          pg_catalog.md5(p_workspace_id::text || '|' || v_claim.id::text || '|0.50|cov-restore-v1'),
          null,
          'Follow-up dispute ' || p_dispute_id::text || ' coverage restored',
          actor, 'add', null, v_claim.clawback_entry_id
        )
        on conflict (workspace_id, source_key) do nothing
        returning id into v_restore_id;

        if v_restore_id is not null then
          update app_private.checkin_coverage_claims
          set status = 'confirmed',
              restored_entry_id = v_restore_id,
              decided_at = clock_timestamp(),
              decided_by = actor
          where id = v_claim.id;

          insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
          values (actor, 'workforce.point_adjustment_recorded', 'p7_adjustment_entries', v_restore_id, p_workspace_id,
            jsonb_build_object('reference', v_restore_id::text));
        end if;
      elsif v_claim.earned_point_id is null then
        -- Was a 'held' mutual cover that got revoked before earning -> now earns +0.50 once
        select f.reported_at into v_reported_at
        from app_private.checkin_followups f
        where f.workspace_id = p_workspace_id and f.assignment_id = v_claim.assignment_id;

        v_restore_key := app_private.uuid_from_md5(
          'cov:' || p_workspace_id::text || ':' || v_claim.assignment_id::text
        );
        insert into public.p7_earned_points(
          workspace_id, staff_user_id, points, effective_month, original_month,
          trigger_at, rule_version, source_key, source_hash
        ) values (
          p_workspace_id, v_claim.performer_user_id, 0.50, target_month, v_claim.claim_month,
          coalesce(v_reported_at, clock_timestamp()), 'p7-checkin-coverage-v1', v_restore_key,
          pg_catalog.md5(p_workspace_id::text || '|' || v_claim.performer_user_id::text || '|0.50|' ||
            coalesce(v_reported_at, clock_timestamp())::text || '|p7-checkin-coverage-v1')
        )
        on conflict (workspace_id, source_key) do nothing
        returning id into v_ep_id;

        if v_ep_id is null then
          select e.id into v_ep_id
          from public.p7_earned_points e
          where e.workspace_id = p_workspace_id and e.source_key = v_restore_key;
        else
          insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
          values (actor, 'workforce.earned_fact_recorded', 'p7_earned_points', v_ep_id, p_workspace_id,
            jsonb_build_object('reference', v_restore_key::text));
        end if;

        update app_private.checkin_coverage_claims
        set status = 'confirmed',
            earned_point_id = v_ep_id,
            decided_at = clock_timestamp(),
            decided_by = actor
        where id = v_claim.id;
      end if;
    end if;

  elsif p_outcome = 'additionalPenalty' then
    target_month := app_private.p7_month_for_trigger(clock_timestamp());
    signed_points := '-' || p_additional_amount;
    entry_result := public.p7_post_point_adjustment(p_workspace_id, staff_id,
      'deduct', signed_points, target_month, null, null,
      coalesce(written_reason, 'Follow-up dispute ' || p_dispute_id::text || ' outcome ' || p_outcome),
      p_idempotency_key);
    if entry_result->>'status' <> 'ok' then return entry_result; end if;
    entry_id := (entry_result->>'entry_id')::uuid;
  end if;

  insert into app_private.workforce_checkin_dispute_resolutions(
    workspace_id, dispute_id, outcome, actor_user_id, ledger_entry_id, idempotency_key, request_hash
  ) values (
    p_workspace_id, p_dispute_id, p_outcome, actor, entry_id, p_idempotency_key, request_hash
  );

  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'audit.opaque_reference', 'opaque_reference', gen_random_uuid(), p_workspace_id,
    jsonb_build_object('reference_id', p_dispute_id));

  return jsonb_build_object('status', 'ok', 'dispute_id', p_dispute_id,
    'ledger_entry_id', entry_id, 'replayed', false);
end
$fn$;

alter function public.resolve_workforce_checkin_dispute(uuid, uuid, text, text, uuid, text) owner to postgres;
revoke all on function public.resolve_workforce_checkin_dispute(uuid, uuid, text, text, uuid, text) from public, anon;
grant execute on function public.resolve_workforce_checkin_dispute(uuid, uuid, text, text, uuid, text) to postgres, authenticated;

notify pgrst, 'reload schema';
