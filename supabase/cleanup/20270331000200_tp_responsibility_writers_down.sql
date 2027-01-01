-- Undo 20270331000200
-- Restores exact wo-final-2 bodies, signatures, and ACLs; drops new objects.

begin;

drop trigger if exists workforce_checkin_followed_up_closes_window on app_private.workforce_checkin_transitions;
drop function if exists app_private.rw_close_checkin_on_followed_up_trg();
drop trigger if exists workforce_initial_plan_window_on_sla on app_private.form_submission_slas;
drop function if exists public.open_workforce_checkin_dispute(uuid, uuid, text, uuid, uuid);

CREATE OR REPLACE FUNCTION app_private.capture_workforce_checkin_pending()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (
    select 1 from public.form_assignments a
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id
    where a.workspace_id = new.workspace_id and a.id = new.assignment_id
      and p.trigger_kind = 'weekly_checkin'
      and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  ) then
    insert into app_private.workforce_checkin_transitions(
      workspace_id, assignment_id, status, occurred_at
    ) values (new.workspace_id, new.assignment_id, 'Pending', new.submitted_at)
    on conflict (workspace_id, assignment_id, status) do nothing;
  end if;
  return new;
end
$function$;
alter function app_private.capture_workforce_checkin_pending() owner to postgres;
revoke all on function app_private.capture_workforce_checkin_pending() from public, anon, authenticated;
grant execute on function app_private.capture_workforce_checkin_pending() to postgres;

CREATE OR REPLACE FUNCTION app_private.deletion_execute_step_b(p_intent_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  intent app_private.account_deletion_intents%rowtype;
  u auth.users%rowtype;
  v_owner_count bigint;
  v_staff public.staff_profiles%rowtype;
  v_lock_ws uuid;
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

  -- Global lock order (S64-R46(2)):
  -- 1) f3_platform_owner_state FOR UPDATE
  select owner_count into v_owner_count
  from app_private.f3_platform_owner_state
  where singleton
  for update;

  -- 2) per-target-user advisory lock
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

    -- 3) per-workspace advisory locks ascending
    for v_lock_ws in
      select affected.ws_id from (
        select m.workspace_id as ws_id from public.workspace_memberships m
        where m.user_id = intent.target_user_id and m.revoked_at is null
        union
        select a.workspace_id as ws_id from public.client_trainer_assignments a
        where a.trainer_user_id = intent.target_user_id and a.ended_at is null
      ) affected
      order by affected.ws_id
    loop
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || v_lock_ws::text, 0)
      );
    end loop;

    -- 4) clients rows FOR UPDATE ascending + 5) active assignments FOR UPDATE
    perform c.id
    from public.clients c
    join public.client_trainer_assignments a
      on a.workspace_id = c.workspace_id and a.client_id = c.id
    where a.trainer_user_id = intent.target_user_id and a.ended_at is null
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

    -- Revoke all active workspace memberships with authorized_by_user_id (S64-R46(4)).
    update public.workspace_memberships
    set revoked_at = now(),
        revoked_by = intent.authorized_by_user_id
    where user_id = intent.target_user_id and revoked_at is null;

    -- Reassign each captured client by FR-028 (b)-(e), (h) or record deletion-lifecycle no-op.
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
  else
    -- Client account step (B)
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
end $function$;
alter function app_private.deletion_execute_step_b(p_intent_id uuid) owner to postgres;
revoke all on function app_private.deletion_execute_step_b(p_intent_id uuid) from public, anon, authenticated;
grant execute on function app_private.deletion_execute_step_b(p_intent_id uuid) to postgres;

CREATE OR REPLACE FUNCTION app_private.end_assignments_on_membership_revocation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Lock before examining the revocation transition or touching assignment history.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || new.workspace_id::text, 0)
  );
  if old.revoked_at is null and new.revoked_at is not null then
    perform 1 from public.clients c join public.client_trainer_assignments a
      on a.workspace_id = c.workspace_id and a.client_id = c.id
      where a.workspace_id = new.workspace_id and a.trainer_user_id = new.user_id and a.ended_at is null
      order by c.id for update of c;
    perform app_private.end_client_trainer_assignments(new.workspace_id, new.user_id, new.revoked_by);
  end if;
  return new;
end $function$;
alter function app_private.end_assignments_on_membership_revocation() owner to postgres;
revoke all on function app_private.end_assignments_on_membership_revocation() from public, anon, authenticated;
grant execute on function app_private.end_assignments_on_membership_revocation() to postgres;

CREATE OR REPLACE FUNCTION app_private.end_assignments_on_trainer_role_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  lock_workspace uuid;
  actor_id uuid := auth.uid();
begin
  for lock_workspace in
    select affected.workspace_id from (
      select m.workspace_id from public.workspace_memberships m where m.user_id = new.user_id
      union
      select a.workspace_id from public.client_trainer_assignments a
        where a.trainer_user_id = new.user_id and a.ended_at is null
    ) affected
    order by affected.workspace_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('f11.responsible_trainer.workspace:' || lock_workspace::text, 0)
    );
  end loop;

  if old.role = 'trainer'::public.staff_role and new.role <> 'trainer'::public.staff_role then
    perform 1 from public.clients c join public.client_trainer_assignments a
      on a.workspace_id = c.workspace_id and a.client_id = c.id
      where a.trainer_user_id = new.user_id and a.ended_at is null
      order by c.workspace_id, c.id for update of c;
    update public.client_trainer_assignments a
    set ended_at = statement_timestamp(),
        ended_by = actor_id,
        ended_by_system = (actor_id is null)
    where a.trainer_user_id = new.user_id and a.ended_at is null;
  end if;
  return new;
end $function$;
alter function app_private.end_assignments_on_trainer_role_change() owner to postgres;
revoke all on function app_private.end_assignments_on_trainer_role_change() from public, anon, authenticated;
grant execute on function app_private.end_assignments_on_trainer_role_change() to postgres;

CREATE OR REPLACE FUNCTION app_private.is_coach_of(p_workspace_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and p_workspace_id is not null
    and app_private.current_staff_role() is not distinct from 'trainer'::public.staff_role
    and app_private.has_workspace_access(p_workspace_id, 'read_form_answers')
$function$;
alter function app_private.is_coach_of(p_workspace_id uuid) owner to postgres;
revoke all on function app_private.is_coach_of(p_workspace_id uuid) from public, anon, authenticated;
grant execute on function app_private.is_coach_of(p_workspace_id uuid) to postgres;

CREATE OR REPLACE FUNCTION app_private.p7_checkin_late_penalty_after_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status <> 'Late' then return new; end if;
  if not app_private.p7_may_charge_checkin(new.workspace_id) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  perform app_private.p7_record_checkin_delay_penalty(new.workspace_id, new.assignment_id);
  return new;
end $function$;
alter function app_private.p7_checkin_late_penalty_after_insert() owner to postgres;
revoke all on function app_private.p7_checkin_late_penalty_after_insert() from public, anon, authenticated;
grant execute on function app_private.p7_checkin_late_penalty_after_insert() to postgres;

CREATE OR REPLACE FUNCTION app_private.p7_close_month(p_workspace_id uuid, p_month date, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare snapshot_id uuid; totals jsonb; split jsonb; watermark timestamptz;
  month_end timestamptz; unsettled integer := 0; waiting integer := 0;
begin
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
    -- Recorded, and the platform owner has not answered. Closing does not wait for it: a rejection later counts in the
    -- month that is open then, marked as this one's.
    select count(*) into waiting
      from app_private.checkin_followups f
      join app_private.form_submissions s on s.workspace_id = f.workspace_id and s.assignment_id = f.assignment_id
      where f.workspace_id = p_workspace_id and f.state = 'reported'
        and f.reported_at <= s.submitted_at + interval '24 hours'
        and s.submitted_at < month_end - interval '24 hours'
        and s.submitted_at >= p_month::timestamp at time zone 'Africa/Cairo' - interval '24 hours';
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
    'effective_month', p_month) || case when unsettled > 0 then jsonb_build_object('unsettled', unsettled) else '{}'::jsonb end
    || case when waiting > 0 then jsonb_build_object('waiting', waiting) else '{}'::jsonb end;
end $function$;
alter function app_private.p7_close_month(p_workspace_id uuid, p_month date, p_actor uuid) owner to postgres;
revoke all on function app_private.p7_close_month(p_workspace_id uuid, p_month date, p_actor uuid) from public, anon, authenticated;
grant execute on function app_private.p7_close_month(p_workspace_id uuid, p_month date, p_actor uuid) to postgres;

CREATE OR REPLACE FUNCTION app_private.p7_earn_f19_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  activation record;
  trigger_month date;
  fact_id uuid;
  actor uuid := auth.uid();
begin
  select a.activated_at, a.activation_source, s.kind into activation
  from public.subscription_activations a
  join public.subscriptions s
    on s.workspace_id = a.workspace_id and s.id = a.subscription_id
  where a.workspace_id = new.workspace_id and a.id = new.activation_id
    and a.subscription_id = new.subscription_id;
  if not found or activation.activation_source not in ('plan_deliveries', 'po_override')
    or activation.kind <> 'initial' then
    return new;
  end if;

  trigger_month := app_private.p7_month_for_trigger(activation.activated_at);
  perform app_private.p7_lock_period(new.workspace_id, trigger_month);
  perform app_private.p7_recheck_f19_earned_actor(
    new.workspace_id, actor, activation.activation_source
  );

  insert into public.p7_earned_points(workspace_id, staff_user_id, points,
    effective_month, trigger_at, rule_version, source_key, source_hash)
  values (new.workspace_id, new.recipient_trainer_user_id, 1.00,
    trigger_month, activation.activated_at, 'p7-activation-v1', new.id,
    pg_catalog.md5(new.workspace_id::text || '|' || new.recipient_trainer_user_id::text ||
      '|1.00|' || activation.activated_at::text || '|p7-activation-v1'))
  on conflict (workspace_id, source_key) do nothing
  returning id into fact_id;
  if fact_id is not null then
    insert into public.audit_events(actor_user_id, action, target_table, target_id,
      workspace_id, details)
    values (actor, 'workforce.earned_fact_recorded', 'p7_earned_points', fact_id,
      new.workspace_id, jsonb_build_object('reference', new.id::text));
  end if;
  return new;
end
$function$;
alter function app_private.p7_earn_f19_activation() owner to postgres;
revoke all on function app_private.p7_earn_f19_activation() from public, anon, authenticated;
grant execute on function app_private.p7_earn_f19_activation() to postgres;

CREATE OR REPLACE FUNCTION app_private.p7_evaluate_checkins(p_workspace_id uuid DEFAULT NULL::uuid, p_due_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 500, p_ignore_start boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
alter function app_private.p7_evaluate_checkins(p_workspace_id uuid, p_due_before timestamp with time zone, p_limit integer, p_ignore_start boolean) owner to postgres;
revoke all on function app_private.p7_evaluate_checkins(p_workspace_id uuid, p_due_before timestamp with time zone, p_limit integer, p_ignore_start boolean) from public, anon, authenticated;
grant execute on function app_private.p7_evaluate_checkins(p_workspace_id uuid, p_due_before timestamp with time zone, p_limit integer, p_ignore_start boolean) to postgres;

CREATE OR REPLACE FUNCTION app_private.ready_and_publish_plan_impl(p_plan_id uuid, p_expected_draft_version bigint, p_expected_published_version bigint, p_operation_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  fingerprint bytea;
  v_receipt jsonb;
  entitlement jsonb;
  target_kind text;
  assigned_trainer uuid;
  new_activation uuid;
  workout_delivery uuid;
  nutrition_delivery uuid;
  first_of_kind boolean;
begin
  -- Resolve and authorize the resource before validating caller-controlled fields.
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

  -- If this publication completes the first workout/nutrition pair, resolve
  -- assignment under the already-held client and subscription locks.
  if target_kind = 'initial' and not exists (
    select 1 from public.subscription_activations a
    where a.workspace_id = root.workspace_id and a.subscription_id = target_id
  ) and exists (
    select 1 from public.plan_deliveries d where d.workspace_id = root.workspace_id
      and d.client_id = root.client_id and d.subscription_id = target_id
      and d.plan_kind <> root.plan_kind
  ) then
    assigned_trainer := app_private.current_assigned_trainer(root.workspace_id, root.client_id);
    if assigned_trainer is null then
      if not exists (
        select 1 from public.staff_profiles sp join public.workspace_memberships wm
          on wm.user_id = sp.user_id and wm.workspace_id = root.workspace_id and wm.revoked_at is null
        where sp.user_id = actor and sp.role = 'trainer'::public.staff_role
      ) then return jsonb_build_object('status', 'not_permitted'); end if;
      assigned_trainer := actor;
    elsif not exists (
      select 1 from public.staff_profiles sp join public.workspace_memberships wm
        on wm.user_id = sp.user_id and wm.workspace_id = root.workspace_id and wm.revoked_at is null
      where sp.user_id = assigned_trainer and sp.role = 'trainer'::public.staff_role
    ) then
      return jsonb_build_object('status', 'not_permitted');
    end if;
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

  -- Populate immutable revision contributors: every staff user who saved the draft
  -- since the previous revision plus the publisher.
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

  -- Clear draft-side contributors consumed for this revision
  delete from app_private.plan_draft_contributors
  where workspace_id = root.workspace_id and plan_id = root.id;

  -- F22 T022 (S57-PO-10): a first-plan delivery is the first delivery of this plan kind
  -- under the initial subscription. Later revisions, other plans of the same kind and
  -- renewals are not first-plan deliveries and emit no client notice.
  first_of_kind := target_kind = 'initial' and not exists (
    select 1 from public.plan_deliveries d
    where d.workspace_id = root.workspace_id and d.subscription_id = target_id
      and d.plan_kind = root.plan_kind);
  new_delivery := gen_random_uuid();
  insert into public.plan_deliveries(id, workspace_id, subscription_id, client_id, plan_id, plan_kind, revision_id, delivery_event_id, delivered_by)
    values(new_delivery, root.workspace_id, target_id, root.client_id, root.id, root.plan_kind, new_revision, p_operation_key, actor);

  if target_kind = 'initial' and not exists (
    select 1 from public.subscription_activations a
    where a.workspace_id = root.workspace_id and a.subscription_id = target_id
  ) then
    select w.id into workout_delivery from public.plan_deliveries w
      where w.workspace_id = root.workspace_id and w.subscription_id = target_id and w.plan_kind = 'workout'
      order by w.delivered_at, w.id limit 1;
    select n.id into nutrition_delivery from public.plan_deliveries n
      where n.workspace_id = root.workspace_id and n.subscription_id = target_id and n.plan_kind = 'nutrition'
      order by n.delivered_at, n.id limit 1;
    if workout_delivery is not null and nutrition_delivery is not null then
      insert into public.subscription_activations(workspace_id, subscription_id, activated_at, delivery_event_id,
        activation_source, workout_delivery_id, nutrition_delivery_id)
      values(root.workspace_id, target_id, clock_timestamp(), p_operation_key,
        'plan_deliveries', workout_delivery, nutrition_delivery)
      returning id into new_activation;
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
        values(actor, 'subscription.activation_committed', 'subscription_activations', new_activation,
          root.workspace_id, jsonb_build_object('activation_source', 'plan_deliveries',
            'client_id', root.client_id, 'subscription_id', target_id,
            'workout_delivery_id', workout_delivery, 'nutrition_delivery_id', nutrition_delivery));
      if assigned_trainer is not null and app_private.f19_client_unit_eligible(root.workspace_id, root.client_id, target_id) then
        insert into public.productivity_units(workspace_id, client_id, subscription_id, activation_id,
          recipient_trainer_user_id, unit_count)
        values(root.workspace_id, root.client_id, target_id, new_activation, assigned_trainer, 1);
      end if;
    end if;
  end if;

  -- F22 client notice, in this delivery transaction, keyed by the delivery id: exactly one
  -- per first-plan delivery (the notice seam is idempotent per workspace, client, kind and
  -- source key and the operation-key replay path above returns before this point). The
  -- delivery that created the activation row states activation too (the pair completes it).
  -- The seam is a no-op for a client that is not approved and active; any other failure
  -- aborts the delivery so a committed delivery never lacks its notice (FR-009).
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
end $function$;
alter function app_private.ready_and_publish_plan_impl(p_plan_id uuid, p_expected_draft_version bigint, p_expected_published_version bigint, p_operation_key uuid) owner to postgres;
revoke all on function app_private.ready_and_publish_plan_impl(p_plan_id uuid, p_expected_draft_version bigint, p_expected_published_version bigint, p_operation_key uuid) from public, anon, authenticated;
grant execute on function app_private.ready_and_publish_plan_impl(p_plan_id uuid, p_expected_draft_version bigint, p_expected_published_version bigint, p_operation_key uuid) to postgres;

CREATE OR REPLACE FUNCTION app_private.record_due_workforce_strikes(p_evaluation_at timestamp with time zone)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  source_row record;
  breach_trainer uuid;
  confirmer uuid;
  first_pair_at timestamptz;
  opaque_hex text;
  opaque_source uuid;
  strike_source text;
  source_hash text;
  event_id uuid;
  inserted integer := 0;
  rows_inserted integer;
begin
  if current_user <> 'postgres' then
    raise exception 'workforce_strike_runner_owner_required' using errcode = '42501';
  end if;
  if p_evaluation_at is null or not pg_catalog.isfinite(p_evaluation_at) then
    raise exception 'invalid_evaluation_at' using errcode = '22023';
  end if;

  for source_row in
    select distinct on (s.workspace_id, s.id)
      s.workspace_id, s.id as subscription_id, s.client_id, sla.deadline_at as breach_at
    from public.subscriptions s
    join app_private.form_assignment_consumptions consumed
      on consumed.workspace_id = s.workspace_id
      and consumed.subscription_id = s.id
      and consumed.client_id = s.client_id
    join public.form_assignments fa
      on fa.workspace_id = consumed.workspace_id
      and fa.id = consumed.assignment_id
      and fa.client_id = consumed.client_id
      and fa.form_id = consumed.form_id
      and fa.occurrence_key = 'initial:' || s.client_id::text
    left join app_private.form_assignment_policies fp
      on fp.workspace_id = fa.workspace_id and fp.id = fa.policy_id
    join app_private.form_submissions fs
      on fs.workspace_id = fa.workspace_id and fs.assignment_id = fa.id
    join app_private.form_submission_slas sla
      on sla.workspace_id = fs.workspace_id and sla.assignment_id = fs.assignment_id
      and sla.rule_id = 'cairo-d03-v1'
    where s.kind = 'initial'
      and coalesce(fp.trigger_kind, 'onboarding') in ('joining', 'onboarding')
      and sla.deadline_at <= p_evaluation_at
    order by s.workspace_id, s.id, sla.deadline_at, fa.id
  loop
    -- Preserve F19 source-lock order before the shared P7 period fence.
    perform 1 from public.clients c
    where c.workspace_id = source_row.workspace_id and c.id = source_row.client_id
    for update;
    if not found then continue; end if;
    perform 1 from public.subscriptions s
    where s.workspace_id = source_row.workspace_id and s.id = source_row.subscription_id
    for update;
    if not found then continue; end if;
    if exists (
      select 1 from public.subscription_activations a
      join public.plan_deliveries workout
        on workout.workspace_id = a.workspace_id
        and workout.id = a.workout_delivery_id
        and workout.subscription_id = a.subscription_id
        and workout.plan_kind = 'workout'
      join public.plan_deliveries nutrition
        on nutrition.workspace_id = a.workspace_id
        and nutrition.id = a.nutrition_delivery_id
        and nutrition.subscription_id = a.subscription_id
        and nutrition.plan_kind = 'nutrition'
      where a.workspace_id = source_row.workspace_id
        and a.subscription_id = source_row.subscription_id
        and a.activation_source = 'plan_deliveries'
        and a.activated_at <= source_row.breach_at
    ) then
      continue;
    end if;

    select a.trainer_user_id into breach_trainer
    from public.client_trainer_assignments a
    join public.workspace_memberships m
      on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id
      and m.user_id = a.trainer_user_id
    where a.workspace_id = source_row.workspace_id
      and a.client_id = source_row.client_id
      and a.assigned_at <= source_row.breach_at
      and (a.ended_at is null or a.ended_at > source_row.breach_at)
      and m.granted_at <= source_row.breach_at
      and (m.revoked_at is null or m.revoked_at > source_row.breach_at)
    order by a.assigned_at desc, a.id desc
    limit 1;
    if breach_trainer is null then continue; end if;

    opaque_hex := pg_catalog.encode(extensions.digest(
      pg_catalog.convert_to(source_row.workspace_id::text || ':' || source_row.client_id::text || ':f15-d03-plan-delay-v1','UTF8'),
      'sha256'), 'hex');
    opaque_source := (pg_catalog.substr(opaque_hex,1,8)||'-'||pg_catalog.substr(opaque_hex,9,4)||'-'||
      pg_catalog.substr(opaque_hex,13,4)||'-'||pg_catalog.substr(opaque_hex,17,4)||'-'||
      pg_catalog.substr(opaque_hex,21,12))::uuid;
    source_hash := opaque_hex;
    strike_source := pg_catalog.encode(extensions.digest(
      pg_catalog.convert_to(source_row.workspace_id::text || ':' || source_row.subscription_id::text || ':f15-d03-strike-v1','UTF8'),
      'sha256'), 'hex');

    insert into public.workforce_strike_events(workspace_id, trainer_user_id, source_key, breach_at)
    values (source_row.workspace_id, breach_trainer, strike_source, source_row.breach_at)
    on conflict (workspace_id, source_key) do nothing;
    get diagnostics rows_inserted = row_count;
    inserted := inserted + rows_inserted;

    -- The first successful pair is the activation's persisted delivery event.
    -- Its delivery actor is the confirmer; it never changes breach attribution.
    select a.activated_at, d.delivered_by into first_pair_at, confirmer
    from public.subscription_activations a
    left join public.plan_deliveries d
      on d.workspace_id = a.workspace_id and d.subscription_id = a.subscription_id
      and d.delivery_event_id = a.delivery_event_id
    where a.workspace_id = source_row.workspace_id
      and a.subscription_id = source_row.subscription_id
      and a.activation_source = 'plan_deliveries'
      and a.activated_at > source_row.breach_at
    order by a.activated_at, a.id
    limit 1;
    if first_pair_at is null then continue; end if;

    insert into public.p7_adjustment_entries(
      workspace_id, staff_user_id, points, effective_month, original_month,
      source_key, source_hash, reason_code
    ) values (
      source_row.workspace_id, breach_trainer, -1.00,
      app_private.p7_month_for_trigger(source_row.breach_at),
      app_private.p7_month_for_trigger(source_row.breach_at),
      opaque_source, source_hash, 'plan_delay'
    ) on conflict (workspace_id, source_key) do nothing;
    get diagnostics rows_inserted = row_count;
    if rows_inserted = 0 then continue; end if;

    insert into public.workforce_plan_delay_events(
      workspace_id, trainer_user_id, confirmer_user_id, breach_at, source_key
    ) values (
      source_row.workspace_id, breach_trainer, confirmer, source_row.breach_at, opaque_source
    ) returning id into event_id;
    insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (null, 'workforce.plan_delay_recorded', 'workforce_plan_delay_events', event_id,
      source_row.workspace_id, pg_catalog.jsonb_build_object('reference', opaque_source));
  end loop;
  return inserted;
end
$function$;
alter function app_private.record_due_workforce_strikes(p_evaluation_at timestamp with time zone) owner to postgres;
revoke all on function app_private.record_due_workforce_strikes(p_evaluation_at timestamp with time zone) from public, anon, authenticated;
grant execute on function app_private.record_due_workforce_strikes(p_evaluation_at timestamp with time zone) to postgres;

CREATE OR REPLACE FUNCTION app_private.write_client_trainer_distribution(p_job_id uuid, p_lease_token uuid, p_client_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Shared with manual assignment and the Trainer-deletion intent transaction.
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
          -- Step (B) already handled this Trainer's clients. A deletion with
          -- no eligible replacement is terminal; never create a late second
          -- assignment if another Trainer joins afterward.
          result_outcome := 'no_eligible';
        else
          -- Manual assignments ended by role change or membership departure
          -- stay unassigned and terminal, including system-actor transitions.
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
end $function$;
alter function app_private.write_client_trainer_distribution(p_job_id uuid, p_lease_token uuid, p_client_id uuid) owner to postgres;
revoke all on function app_private.write_client_trainer_distribution(p_job_id uuid, p_lease_token uuid, p_client_id uuid) from public, anon, authenticated;
grant execute on function app_private.write_client_trainer_distribution(p_job_id uuid, p_lease_token uuid, p_client_id uuid) to postgres;

CREATE OR REPLACE FUNCTION public.assign_client_responsible_trainer(p_workspace_id uuid, p_client_id uuid, p_trainer_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := auth.uid(); client_row public.clients%rowtype; membership_id uuid; current_row public.client_trainer_assignments%rowtype;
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
  return jsonb_build_object('status', 'ok', 'assignment_id', current_row.id);
end $function$;
alter function public.assign_client_responsible_trainer(p_workspace_id uuid, p_client_id uuid, p_trainer_user_id uuid) owner to postgres;
revoke all on function public.assign_client_responsible_trainer(p_workspace_id uuid, p_client_id uuid, p_trainer_user_id uuid) from public, anon;
grant execute on function public.assign_client_responsible_trainer(p_workspace_id uuid, p_client_id uuid, p_trainer_user_id uuid) to postgres, authenticated;

CREATE OR REPLACE FUNCTION public.confirm_checkin_followups(p_workspace_id uuid, p_assignment_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid := auth.uid(); one uuid; confirmed integer := 0; rejected integer := 0;
begin
  if actor is null or p_workspace_id is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_ids is null or cardinality(p_assignment_ids) not between 1 and 200 then return '{"status":"invalid_input"}'::jsonb; end if;
  for one in select distinct x from pg_catalog.unnest(p_assignment_ids) x where x is not null order by x loop
    -- Records the follow-up when nobody did, and refuses anything that is not an answered weekly check-in of this workspace.
    -- It also takes the lock a rejection takes, so the two answers cannot cross.
    perform public.confirm_trainer_checkin_followup(p_workspace_id, one);
    insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by)
      values (p_workspace_id, one, actor) on conflict do nothing;
    if found then
      confirmed := confirmed + 1;
      insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
      values (actor, 'audit.opaque_reference', 'opaque_reference', one, p_workspace_id, pg_catalog.jsonb_build_object('reference_id', one));
    elsif exists (select 1 from app_private.checkin_followup_confirmations c
      where c.workspace_id = p_workspace_id and c.assignment_id = one and c.outcome = 'rejected') then
      rejected := rejected + 1;
    end if;
  end loop;
  return pg_catalog.jsonb_build_object('status', 'ok', 'confirmed', confirmed, 'rejected', rejected);
end $function$;
alter function public.confirm_checkin_followups(p_workspace_id uuid, p_assignment_ids uuid[]) owner to postgres;
revoke all on function public.confirm_checkin_followups(p_workspace_id uuid, p_assignment_ids uuid[]) from public, anon;
grant execute on function public.confirm_checkin_followups(p_workspace_id uuid, p_assignment_ids uuid[]) to postgres, authenticated;

CREATE OR REPLACE FUNCTION public.confirm_trainer_checkin_followup(p_workspace_id uuid, p_assignment_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  role public.staff_role;
  submitted_at timestamptz;
  transition_id uuid;
  action_at timestamptz := clock_timestamp();
begin
  role := app_private.current_staff_role();
  if actor is null or role is null or role not in ('platform_owner'::public.staff_role,'trainer'::public.staff_role,'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_workspace_id is null or p_assignment_id is null then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'p7-checkin-followup:'||p_workspace_id::text||':'||p_assignment_id::text,0));
  role := app_private.current_staff_role();
  if actor is distinct from auth.uid() or role is null or role not in ('platform_owner'::public.staff_role,'trainer'::public.staff_role,'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select s.submitted_at into submitted_at
  from app_private.form_submissions s
  join public.form_assignments a on a.workspace_id=s.workspace_id and a.id=s.assignment_id
  join app_private.form_assignment_policies p
    on p.workspace_id=a.workspace_id and p.id=a.policy_id and p.trigger_kind='weekly_checkin'
  where s.workspace_id=p_workspace_id and s.assignment_id=p_assignment_id
    and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  for update of s;
  if not found then raise exception 'not_permitted' using errcode = '42501'; end if;
  role := app_private.current_staff_role();
  if actor is distinct from auth.uid() or role is null or role not in ('platform_owner'::public.staff_role,'trainer'::public.staff_role,'workspace_owner'::public.staff_role)
    or not app_private.has_workspace_access(p_workspace_id,'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  select t.id into transition_id from app_private.workforce_checkin_transitions t
    where t.workspace_id=p_workspace_id and t.assignment_id=p_assignment_id and t.status='Followed Up';
  if transition_id is not null then
    return jsonb_build_object('status','ok','transition_id',transition_id);
  end if;
  if action_at > submitted_at + interval '24 hours' then
    insert into app_private.workforce_checkin_transitions(workspace_id,assignment_id,status,occurred_at)
      values(p_workspace_id,p_assignment_id,'Late',submitted_at + interval '24 hours')
      on conflict (workspace_id,assignment_id,status) do nothing;
  end if;
  insert into app_private.workforce_checkin_transitions(
    workspace_id,assignment_id,status,actor_user_id,occurred_at
  ) values(p_workspace_id,p_assignment_id,'Followed Up',actor,action_at)
  returning id into transition_id;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
  values (actor,'audit.opaque_reference','opaque_reference',transition_id,p_workspace_id,
    jsonb_build_object('reference_id',transition_id));
  return jsonb_build_object('status','ok','transition_id',transition_id);
end
$function$;
alter function public.confirm_trainer_checkin_followup(p_workspace_id uuid, p_assignment_id uuid) owner to postgres;
revoke all on function public.confirm_trainer_checkin_followup(p_workspace_id uuid, p_assignment_id uuid) from public, anon;
grant execute on function public.confirm_trainer_checkin_followup(p_workspace_id uuid, p_assignment_id uuid) to postgres, authenticated;

CREATE OR REPLACE FUNCTION public.open_workforce_checkin_dispute(p_workspace_id uuid, p_assignment_id uuid, p_reason_code text, p_idempotency_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); request_hash text; prior app_private.workforce_checkin_disputes%rowtype; dispute_id uuid;
begin
  if actor is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then
    raise exception 'not_permitted' using errcode='42501';
  end if;
  if p_workspace_id is null or p_assignment_id is null or p_idempotency_key is null or p_reason_code is null
    or p_reason_code not in ('follow_up_not_recorded','recorded_time_incorrect','client_unreachable','wrong_trainer_attributed','system_or_technical_issue') then
    return jsonb_build_object('status','invalid_input');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('p7-checkin-followup:'||p_workspace_id::text||':'||p_assignment_id::text,0));
  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id,null) then raise exception 'not_permitted' using errcode='42501'; end if;
  request_hash:=pg_catalog.encode(extensions.digest(pg_catalog.convert_to(jsonb_build_object(
    'workspace_id',p_workspace_id,'assignment_id',p_assignment_id,'reason_code',p_reason_code,'actor',actor)::text,'UTF8'),'sha256'),'hex');
  select * into prior from app_private.workforce_checkin_disputes
    where workspace_id=p_workspace_id and idempotency_key=p_idempotency_key;
  if found then
    if prior.request_hash is distinct from request_hash then return jsonb_build_object('status','key_conflict'); end if;
    return jsonb_build_object('status','ok','dispute_id',prior.id,'replayed',true);
  end if;
  if not exists (select 1 from app_private.form_submissions s join public.form_assignments a
      on a.workspace_id=s.workspace_id and a.id=s.assignment_id
      where s.workspace_id=p_workspace_id and s.assignment_id=p_assignment_id
        and a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
    return jsonb_build_object('status','not_found');
  end if;
  if not exists (select 1 from app_private.workforce_checkin_transitions t
      where t.workspace_id=p_workspace_id and t.assignment_id=p_assignment_id and t.status in ('Late','Followed Up')) then
    return jsonb_build_object('status','invalid_state');
  end if;
  if not exists (select 1 from public.p7_adjustment_entries e
      where e.workspace_id=p_workspace_id and e.source_key=p_assignment_id
        and e.reason_code='checkin_delay' and e.points=-0.50) then
    return jsonb_build_object('status','missing_checkin_penalty');
  end if;
  if exists (select 1 from app_private.workforce_checkin_disputes d
      where d.workspace_id=p_workspace_id and d.assignment_id=p_assignment_id) then
    return jsonb_build_object('status','duplicate');
  end if;
  insert into app_private.workforce_checkin_disputes(workspace_id,assignment_id,reason_code,actor_user_id,idempotency_key,request_hash)
    values(p_workspace_id,p_assignment_id,p_reason_code,actor,p_idempotency_key,request_hash) returning id into dispute_id;
  if not exists (select 1 from app_private.workforce_checkin_transitions t
      where t.workspace_id=p_workspace_id and t.assignment_id=p_assignment_id and t.status='Disputed') then
    insert into app_private.workforce_checkin_transitions(workspace_id,assignment_id,status,actor_user_id,occurred_at)
      values(p_workspace_id,p_assignment_id,'Disputed',actor,clock_timestamp());
  end if;
  insert into public.audit_events(actor_user_id,action,target_table,target_id,workspace_id,details)
    values(actor,'audit.opaque_reference','opaque_reference',gen_random_uuid(),p_workspace_id,jsonb_build_object('reference_id',dispute_id));
  return jsonb_build_object('status','ok','dispute_id',dispute_id,'replayed',false);
end
$function$;
alter function public.open_workforce_checkin_dispute(p_workspace_id uuid, p_assignment_id uuid, p_reason_code text, p_idempotency_key uuid) owner to postgres;
revoke all on function public.open_workforce_checkin_dispute(p_workspace_id uuid, p_assignment_id uuid, p_reason_code text, p_idempotency_key uuid) from public, anon, service_role;
grant execute on function public.open_workforce_checkin_dispute(p_workspace_id uuid, p_assignment_id uuid, p_reason_code text, p_idempotency_key uuid) to postgres, authenticated;

CREATE OR REPLACE FUNCTION public.override_activate_subscription(p_workspace_id uuid, p_subscription_id uuid, p_recipient_trainer_user_id uuid, p_operation_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  prior app_private.f19_override_operations%rowtype;
  root_id uuid;
  requested_target_id uuid;
  lock_target_id uuid;
  prior_subscription_id uuid;
  target_id uuid;
  client_id uuid;
  client_row public.clients%rowtype;
  target public.subscriptions%rowtype;
  assigned_trainer uuid;
  fingerprint bytea;
  v_receipt jsonb;
  activation_id uuid;
  entitlement jsonb;
begin
  -- Authenticate the privileged actor before inspecting any caller parameter.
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

  -- Resolve both first requests and replay probes through the immutable F13 ledger.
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

  -- A committed exact retry is returned before active-state or Q9 refusal checks.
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

  -- From here onward this is a new request; only its resolved input target is used.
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
  if not exists (
    select 1 from public.staff_profiles sp
      join public.workspace_memberships wm on wm.user_id = sp.user_id
        and wm.workspace_id = p_workspace_id and wm.revoked_at is null
    where sp.user_id = assigned_trainer and sp.role = 'trainer'::public.staff_role
  ) then return jsonb_build_object('status', 'not_permitted'); end if;

  if not app_private.f19_client_unit_eligible(p_workspace_id, client_id, root_id) then
    assigned_trainer := null;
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
  if assigned_trainer is not null then
    insert into public.productivity_units(
      workspace_id, client_id, subscription_id, activation_id, recipient_trainer_user_id, unit_count)
    values (p_workspace_id, client_id, root_id, activation_id, assigned_trainer, 1);
  end if;
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
    values (actor, 'subscription.activation_committed', 'subscription_activations', activation_id,
      p_workspace_id, jsonb_build_object('activation_source', 'po_override', 'client_id', client_id,
        'subscription_id', root_id, 'recipient_trainer_user_id', assigned_trainer,
        'operation_key', p_operation_key));
  v_receipt := jsonb_build_object('status', 'ok', 'subscription_id', root_id,
    'activation_id', activation_id, 'activation_source', 'po_override');
  update app_private.f19_override_operations o set receipt = v_receipt
    where o.workspace_id = p_workspace_id and o.actor_user_id = actor and o.operation_key = p_operation_key;
  return v_receipt;
end $function$;
alter function public.override_activate_subscription(p_workspace_id uuid, p_subscription_id uuid, p_recipient_trainer_user_id uuid, p_operation_key uuid) owner to postgres;
revoke all on function public.override_activate_subscription(p_workspace_id uuid, p_subscription_id uuid, p_recipient_trainer_user_id uuid, p_operation_key uuid) from public, anon;
grant execute on function public.override_activate_subscription(p_workspace_id uuid, p_subscription_id uuid, p_recipient_trainer_user_id uuid, p_operation_key uuid) to postgres, authenticated;

CREATE OR REPLACE FUNCTION public.read_form_answer(p_workspace_id uuid, p_assignment_id uuid, p_view text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'form.answer_viewed', 'form_answer_' || p_view, p_assignment_id,
    p_workspace_id, jsonb_build_object('view', p_view, 'revision', viewed_revision));
  return answer_result;
end
$function$;
alter function public.read_form_answer(p_workspace_id uuid, p_assignment_id uuid, p_view text) owner to postgres;
revoke all on function public.read_form_answer(p_workspace_id uuid, p_assignment_id uuid, p_view text) from public, anon;
grant execute on function public.read_form_answer(p_workspace_id uuid, p_assignment_id uuid, p_view text) to postgres, authenticated;

CREATE OR REPLACE FUNCTION public.reject_checkin_followup(p_workspace_id uuid, p_assignment_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  written text := pg_catalog.btrim(coalesce(p_reason, ''), E' \t\n\r');
  followup app_private.checkin_followups%rowtype;
  due_at timestamptz;
  charged_before boolean;
  entry public.p7_adjustment_entries%rowtype;
begin
  if actor is null or p_workspace_id is null or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;
  if p_assignment_id is null or pg_catalog.length(written) not between 1 and 500 then return '{"status":"invalid_input"}'::jsonb; end if;
  -- The lock everybody takes who records, confirms or charges this check-in. Access may have changed while waiting for it.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'p7-checkin-followup:' || p_workspace_id::text || ':' || p_assignment_id::text, 0));
  if auth.uid() is distinct from actor or not app_private.is_platform_owner()
    or not app_private.has_workspace_access(p_workspace_id, 'read_form_answers') then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select f.* into followup from app_private.checkin_followups f
    where f.workspace_id = p_workspace_id and f.assignment_id = p_assignment_id;
  if not found then return '{"status":"not_recorded"}'::jsonb; end if;
  if followup.state <> 'reported' then return pg_catalog.jsonb_build_object('status', 'already_' || followup.state); end if;
  select s.submitted_at + interval '24 hours' into due_at from app_private.form_submissions s
    where s.workspace_id = p_workspace_id and s.assignment_id = p_assignment_id for update;
  if due_at > pg_catalog.clock_timestamp() then
    return pg_catalog.jsonb_build_object('status', 'too_early', 'from', due_at);
  end if;

  charged_before := exists (select 1 from public.p7_adjustment_entries e
    where e.workspace_id = p_workspace_id and e.source_key = p_assignment_id);
  insert into app_private.checkin_followup_confirmations (workspace_id, assignment_id, confirmed_by, outcome, reason)
    values (p_workspace_id, p_assignment_id, actor, 'rejected', written);
  -- Late in the history as well. A new line charges by itself; asking again covers a check-in that already had one.
  insert into app_private.workforce_checkin_transitions (workspace_id, assignment_id, status, occurred_at)
    values (p_workspace_id, p_assignment_id, 'Late', due_at) on conflict (workspace_id, assignment_id, status) do nothing;
  if not charged_before then perform app_private.p7_record_checkin_delay_penalty(p_workspace_id, p_assignment_id); end if;
  select e.* into entry from public.p7_adjustment_entries e
    where e.workspace_id = p_workspace_id and e.source_key = p_assignment_id;
  insert into public.audit_events (actor_user_id, action, target_table, target_id, workspace_id, details)
  values (actor, 'workforce.checkin_followup_rejected', 'opaque_reference', p_assignment_id, p_workspace_id,
    pg_catalog.jsonb_build_object('reference', p_assignment_id::text));
  return pg_catalog.jsonb_build_object('status', 'ok',
    'deduction', case when entry.id is null then 'no_trainer' when charged_before then 'already_deducted' else 'deducted' end,
    'counts_in', entry.effective_month, 'belongs_to', entry.original_month);
end $function$;
alter function public.reject_checkin_followup(p_workspace_id uuid, p_assignment_id uuid, p_reason text) owner to postgres;
revoke all on function public.reject_checkin_followup(p_workspace_id uuid, p_assignment_id uuid, p_reason text) from public, anon;
grant execute on function public.reject_checkin_followup(p_workspace_id uuid, p_assignment_id uuid, p_reason text) to postgres, authenticated;

CREATE OR REPLACE FUNCTION public.resolve_workforce_checkin_dispute(p_workspace_id uuid, p_dispute_id uuid, p_outcome text, p_additional_amount text, p_idempotency_key uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
end $function$;
alter function public.resolve_workforce_checkin_dispute(p_workspace_id uuid, p_dispute_id uuid, p_outcome text, p_additional_amount text, p_idempotency_key uuid, p_reason text) owner to postgres;
revoke all on function public.resolve_workforce_checkin_dispute(p_workspace_id uuid, p_dispute_id uuid, p_outcome text, p_additional_amount text, p_idempotency_key uuid, p_reason text) from public, anon;
grant execute on function public.resolve_workforce_checkin_dispute(p_workspace_id uuid, p_dispute_id uuid, p_outcome text, p_additional_amount text, p_idempotency_key uuid, p_reason text) to postgres, authenticated;

CREATE OR REPLACE FUNCTION public.submit_form_assignment(p_workspace_id uuid, p_assignment_id uuid, p_expected_revision integer, p_intent_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid := auth.uid();
  snapshot jsonb;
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
  select a.version_snapshot into snapshot from public.form_assignments a
  where a.workspace_id=p_workspace_id and a.id=p_assignment_id for update;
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
  insert into app_private.form_submissions(workspace_id,assignment_id,revision,submitted_at)
  values(p_workspace_id,p_assignment_id,next_revision,submission_time);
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
$function$;
alter function public.submit_form_assignment(p_workspace_id uuid, p_assignment_id uuid, p_expected_revision integer, p_intent_key uuid) owner to postgres;
revoke all on function public.submit_form_assignment(p_workspace_id uuid, p_assignment_id uuid, p_expected_revision integer, p_intent_key uuid) from public, anon;
grant execute on function public.submit_form_assignment(p_workspace_id uuid, p_assignment_id uuid, p_expected_revision integer, p_intent_key uuid) to postgres, authenticated;

drop function if exists app_private.confirm_trainer_checkin_followup_locked(uuid, uuid, uuid, timestamptz);
drop function if exists app_private.rw_handle_trainer_unavailable(uuid[], uuid, timestamptz);
drop function if exists app_private.rw_handle_client_assigned(uuid, uuid, uuid, timestamptz);
drop function if exists app_private.rw_open_initial_plan_window_trg();
drop function if exists app_private.rw_book_plan_window_breach(uuid, timestamptz, timestamptz, uuid);
drop function if exists app_private.rw_book_checkin_window_penalty(uuid, timestamptz);
drop function if exists app_private.rw_record_checkin_window_deduction(uuid, timestamptz);
drop function if exists app_private.read_form_answer_internal(uuid, uuid, text, boolean);
drop function if exists app_private.is_active_coach_in(uuid, uuid);

delete from supabase_migrations.schema_migrations where version = '20270331000200';
notify pgrst, 'reload schema';
commit;
