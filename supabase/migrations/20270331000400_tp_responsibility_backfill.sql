-- T02-A-rules Migration 4/4: Idempotent set-based backfill of responsibility_windows
-- (weekly check-ins + initial plans), open-window rebuild for pre-install transfers /
-- coach departures / post-gap assignments, p7_checkin_evaluations.window_id,
-- workforce_checkin_disputes (window_id, penalty_entry_id), and R10 half-delivered initial pairs.
-- Enforces Condition 9 (installation charges nobody by itself; rebuilt windows are
-- pre_install_unbilled = true for both check-ins and initial plans) and Condition 11
-- (R10 deliverer active trainer at delivered_at).
-- Undo: supabase/cleanup/20270331000400_tp_responsibility_backfill_down.sql

do $backfill$
declare
  v_eval_start timestamptz;
  v_now timestamptz := clock_timestamp();
  v_rec record;
  v_rule text;
  v_source_key uuid;
  v_group_key uuid;
  v_month date;
  v_fact_id uuid;
  w app_private.responsibility_windows%rowtype;
  v_cur_trainer uuid;
  v_cur_assigned_at timestamptz;
  v_w1_active boolean;
  v_left_at timestamptz;
  v_step_at timestamptz;
  v_w2_start timestamptz;
  v_w2_deadline timestamptz;
begin
  select e.starts_at into v_eval_start
  from app_private.p7_checkin_evaluator e
  limit 1;
  v_eval_start := coalesce(v_eval_start, '-infinity'::timestamptz);

  -- -------------------------------------------------------------------------
  -- 1. Backfill Window #1 (history) for all submitted weekly check-ins
  --    - Uses existing checkin_delay entry's staff_user_id if already charged.
  --    - Otherwise uses trainer assigned at deadline (if past due) or at submitted_at,
  --      preserving wo-final-2 billing parity on Window #1 (Condition 9).
  --    - Marks overdue check-ins with deadline < evaluator.starts_at and no existing
  --      deduction as pre_install_unbilled = true so installation/evaluator never
  --      retroactively charges pre-cutoff history.
  --    - Still-open check-ins whose coach changed after deadline, became unavailable,
  --      or were assigned after a gap are rebuilt into Window #2 in Step 2B below.
  -- -------------------------------------------------------------------------
  with wc as (
    select
      s.workspace_id,
      a.client_id,
      s.assignment_id,
      s.submitted_at,
      s.submitted_at + interval '24 hours' as due_at,
      fu.occurred_at as answered_at,
      lt.occurred_at as late_at,
      pen.id as penalty_entry_id,
      pen.staff_user_id as penalty_staff_id
    from app_private.form_submissions s
    join public.form_assignments a
      on a.workspace_id = s.workspace_id and a.id = s.assignment_id
    join app_private.form_assignment_policies p
      on p.workspace_id = a.workspace_id and p.id = a.policy_id and p.trigger_kind = 'weekly_checkin'
    left join lateral (
      select t.occurred_at from app_private.workforce_checkin_transitions t
      where t.workspace_id = s.workspace_id and t.assignment_id = s.assignment_id and t.status = 'Followed Up'
      order by t.occurred_at desc, t.id desc limit 1
    ) fu on true
    left join lateral (
      select t.occurred_at from app_private.workforce_checkin_transitions t
      where t.workspace_id = s.workspace_id and t.assignment_id = s.assignment_id and t.status = 'Late'
      order by t.occurred_at asc, t.id asc limit 1
    ) lt on true
    left join public.p7_adjustment_entries pen
      on pen.workspace_id = s.workspace_id and pen.source_key = s.assignment_id
     and pen.reason_code = 'checkin_delay' and pen.points = -0.50
    where a.occurrence_key ~ '^weekly_checkin:[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = s.workspace_id
          and rw.task_kind = 'checkin'
          and rw.task_id = s.assignment_id
      )
  ), resolved as (
    select
      wc.*,
      coalesce(
        wc.penalty_staff_id,
        case when wc.due_at <= v_now then at_due.trainer_user_id else null end,
        at_sent.trainer_user_id
      ) as resp_trainer
    from wc
    left join lateral (
      select h.trainer_user_id from public.client_trainer_assignments h
      where h.workspace_id = wc.workspace_id and h.client_id = wc.client_id
        and h.assigned_at <= wc.due_at and (h.ended_at is null or h.ended_at > wc.due_at)
      order by h.assigned_at desc, h.id desc limit 1
    ) at_due on wc.penalty_staff_id is null and wc.due_at <= v_now
    left join lateral (
      select h.trainer_user_id from public.client_trainer_assignments h
      where h.workspace_id = wc.workspace_id and h.client_id = wc.client_id
        and h.assigned_at <= wc.submitted_at and (h.ended_at is null or h.ended_at > wc.submitted_at)
      order by h.assigned_at desc, h.id desc limit 1
    ) at_sent on wc.penalty_staff_id is null
  )
  insert into app_private.responsibility_windows(
    workspace_id, client_id, task_kind, task_id, source_assignment_id,
    window_no, responsible_trainer_id, started_at, deadline_at, start_reason,
    ended_at, end_reason, missed_at, deduction_entry_id, pre_install_unbilled
  )
  select
    r.workspace_id,
    r.client_id,
    'checkin',
    r.assignment_id,
    r.assignment_id,
    1,
    r.resp_trainer,
    r.submitted_at,
    case when r.resp_trainer is not null then r.due_at else null end,
    case when r.resp_trainer is not null then 'migration_backfill' else 'unassigned_gap' end,
    r.answered_at,
    case when r.answered_at is not null then 'answered' else null end,
    case when r.resp_trainer is not null and (r.penalty_entry_id is not null or r.late_at is not null)
      then r.due_at else null end,
    r.penalty_entry_id,
    (r.resp_trainer is not null and r.penalty_entry_id is null and r.due_at < v_eval_start)
  from resolved r
  on conflict (workspace_id, task_kind, task_id, window_no) do nothing;

  -- Link legacy p7_checkin_evaluations rows to their backfilled Window #1
  update app_private.p7_checkin_evaluations v
  set window_id = rw.id
  from app_private.responsibility_windows rw
  where v.window_id is null
    and rw.workspace_id = v.workspace_id
    and rw.task_kind = 'checkin'
    and rw.task_id = v.assignment_id
    and rw.window_no = 1;

  -- -------------------------------------------------------------------------
  -- 2. Backfill Window #1 (history) for all initial plan intakes
  --    - Uses existing strike / plan_delay trainer, else trainer at deadline
  --      (if past due), else trainer at intake submission.
  --    - Does NOT assign a post-gap current coach into Window #1 (Step 2B opens
  --      a fresh pre_install_unbilled Window #2 from their assignment time).
  -- -------------------------------------------------------------------------
  with init_intakes as (
    select distinct on (s.workspace_id, s.id)
      s.workspace_id,
      s.id as subscription_id,
      s.client_id,
      fa.id as assignment_id,
      fs.submitted_at,
      sla.deadline_at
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
      and not exists (
        select 1 from app_private.responsibility_windows rw
        where rw.workspace_id = s.workspace_id
          and rw.task_kind = 'initial_plan'
          and rw.task_id = s.id
      )
    order by s.workspace_id, s.id, sla.deadline_at, fa.id
  ), enriched as (
    select
      ii.*,
      case when wd.delivered_at is not null and nd.delivered_at is not null
        then greatest(wd.delivered_at, nd.delivered_at) else null end as pair_done_at,
      st.id as strike_id,
      st.trainer_user_id as strike_trainer_id,
      dl.id as delay_entry_id,
      dl.staff_user_id as delay_trainer_id,
      coalesce(
        st.trainer_user_id,
        dl.staff_user_id,
        case when ii.deadline_at <= v_now then at_due.trainer_user_id else null end,
        at_sent.trainer_user_id
      ) as resp_trainer
    from init_intakes ii
    left join lateral (
      select min(d.delivered_at) as delivered_at from public.plan_deliveries d
      where d.workspace_id = ii.workspace_id and d.subscription_id = ii.subscription_id and d.plan_kind = 'workout'
    ) wd on true
    left join lateral (
      select min(d.delivered_at) as delivered_at from public.plan_deliveries d
      where d.workspace_id = ii.workspace_id and d.subscription_id = ii.subscription_id and d.plan_kind = 'nutrition'
    ) nd on true
    left join public.workforce_strike_events st
      on st.workspace_id = ii.workspace_id
     and st.source_key = pg_catalog.encode(extensions.digest(
       pg_catalog.convert_to(ii.workspace_id::text || ':' || ii.subscription_id::text || ':f15-d03-strike-v1', 'UTF8'),
       'sha256'), 'hex')
    left join public.p7_adjustment_entries dl
      on dl.workspace_id = ii.workspace_id
     and dl.reason_code = 'plan_delay'
     and dl.source_key = (
       select (
         pg_catalog.substr(h, 1, 8) || '-' || pg_catalog.substr(h, 9, 4) || '-' ||
         pg_catalog.substr(h, 13, 4) || '-' || pg_catalog.substr(h, 17, 4) || '-' ||
         pg_catalog.substr(h, 21, 12)
       )::uuid
       from (select pg_catalog.encode(extensions.digest(
         pg_catalog.convert_to(ii.workspace_id::text || ':' || ii.client_id::text || ':f15-d03-plan-delay-v1', 'UTF8'),
         'sha256'), 'hex') as h) x
     )
    left join lateral (
      select a.trainer_user_id from public.client_trainer_assignments a
      join public.workspace_memberships m
        on m.workspace_id = a.workspace_id and m.id = a.workspace_membership_id and m.user_id = a.trainer_user_id
      where a.workspace_id = ii.workspace_id and a.client_id = ii.client_id
        and a.assigned_at <= ii.deadline_at and (a.ended_at is null or a.ended_at > ii.deadline_at)
        and m.granted_at <= ii.deadline_at and (m.revoked_at is null or m.revoked_at > ii.deadline_at)
      order by a.assigned_at desc, a.id desc limit 1
    ) at_due on ii.deadline_at <= v_now
    left join lateral (
      select a.trainer_user_id from public.client_trainer_assignments a
      where a.workspace_id = ii.workspace_id and a.client_id = ii.client_id
        and a.assigned_at <= ii.submitted_at and (a.ended_at is null or a.ended_at > ii.submitted_at)
      order by a.assigned_at desc, a.id desc limit 1
    ) at_sent on true
  )
  insert into app_private.responsibility_windows(
    workspace_id, client_id, task_kind, task_id, source_assignment_id,
    window_no, responsible_trainer_id, started_at, deadline_at, start_reason,
    ended_at, end_reason, missed_at, deduction_entry_id, strike_event_id
  )
  select
    e.workspace_id,
    e.client_id,
    'initial_plan',
    e.subscription_id,
    e.assignment_id,
    1,
    e.resp_trainer,
    e.submitted_at,
    case when e.resp_trainer is not null then e.deadline_at else null end,
    case when e.resp_trainer is not null then 'migration_backfill' else 'unassigned_gap' end,
    e.pair_done_at,
    case when e.pair_done_at is not null then 'answered' else null end,
    case when e.resp_trainer is not null and (e.strike_id is not null or e.delay_entry_id is not null)
      then e.deadline_at else null end,
    e.delay_entry_id,
    e.strike_id
  from enriched e
  on conflict (workspace_id, task_kind, task_id, window_no) do nothing;

  -- -------------------------------------------------------------------------
  -- 2B. Rebuild current open responsibility (Window #2) for STILL-OPEN check-ins
  --     and STILL-OPEN initial plans (U2, U4, U5, R6, Cond 9):
  --     - Window #1 holds historical responsibility at submission/deadline (and any
  --       existing deduction/strike or wo-final-2 billable Window #1).
  --     - If the client had no coach in Window #1 and now has an active coach ->
  --       close Window #1 ('assigned') and open Window #2 ('no_coach_before') from
  --       cur.assigned_at with the full window (24h check-in / 5-day Cairo plan).
  --     - If Window #1's coach is no longer active -> close Window #1
  --       ('coach_unavailable') and open Window #2 for the client's current active
  --       coach ('transfer') or a gap ('unassigned_gap') if none.
  --     - If Window #1's coach is still active, and the client changed to another
  --       active coach AFTER Window #1's deadline (cur.assigned_at > w.deadline_at)
  --       -> close Window #1 ('transferred') and open Window #2 ('transfer') for the
  --       current active coach from cur.assigned_at with the full window.
  --     - If the client changed coach BEFORE or AT Window #1's deadline and the old
  --       coach is still active -> old coach keeps Window #1 (U2).
  --     - If multiple pre-install transfers occurred, only Window #1 (history) and
  --       the latest active assignment (Window #2, who holds the work now) are
  --       rebuilt; intermediate pre-install transfers are never billed.
  --     - Every rebuilt Window #2 has pre_install_unbilled = true (Condition 9:
  --       wo-final-2 would never have charged the new coach for it).
  -- -------------------------------------------------------------------------
  for w in
    select rw.*
    from app_private.responsibility_windows rw
    where rw.window_no = 1
      and rw.ended_at is null
      and rw.start_reason in ('migration_backfill', 'unassigned_gap')
      and not exists (
        select 1 from app_private.responsibility_windows rw2
        where rw2.workspace_id = rw.workspace_id
          and rw2.task_kind = rw.task_kind
          and rw2.task_id = rw.task_id
          and rw2.window_no = 2
      )
    order by rw.workspace_id, rw.task_kind, rw.task_id
  loop
    v_cur_trainer := null;
    v_cur_assigned_at := null;
    select a.trainer_user_id, a.assigned_at
      into v_cur_trainer, v_cur_assigned_at
    from public.client_trainer_assignments a
    join public.workspace_memberships m
      on m.workspace_id = a.workspace_id
     and m.id = a.workspace_membership_id
     and m.user_id = a.trainer_user_id
     and m.revoked_at is null
    join public.staff_profiles sp
      on sp.user_id = a.trainer_user_id
     and sp.role = 'trainer'::public.staff_role
    where a.workspace_id = w.workspace_id
      and a.client_id = w.client_id
      and a.ended_at is null
    order by a.assigned_at desc, a.id desc
    limit 1;

    if w.responsible_trainer_id is null then
      -- Gap in Window #1: if client now has an active coach, close gap and open Window #2.
      if v_cur_trainer is not null then
        v_step_at := greatest(v_cur_assigned_at, w.started_at);
        v_w2_deadline := case
          when w.task_kind = 'checkin' then v_step_at + interval '24 hours'
          else app_private.f15_cairo_plan_deadline(v_step_at)
        end;

        update app_private.responsibility_windows
        set ended_at = v_step_at, end_reason = 'assigned'
        where id = w.id;

        insert into app_private.responsibility_windows(
          workspace_id, client_id, task_kind, task_id, source_assignment_id,
          window_no, responsible_trainer_id, started_at, deadline_at,
          start_reason, pre_install_unbilled
        ) values (
          w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
          2, v_cur_trainer, v_step_at, v_w2_deadline,
          'no_coach_before', true
        )
        on conflict (workspace_id, task_kind, task_id, window_no) do nothing;
      end if;

    else
      v_w1_active := app_private.is_active_coach_in(w.workspace_id, w.responsible_trainer_id);

      if not v_w1_active then
        -- Window #1's coach is no longer an active trainer in this workspace.
        select coalesce(
          (select max(a.ended_at) from public.client_trainer_assignments a
           where a.workspace_id = w.workspace_id and a.client_id = w.client_id
             and a.trainer_user_id = w.responsible_trainer_id and a.ended_at is not null),
          (select max(m.revoked_at) from public.workspace_memberships m
           where m.workspace_id = w.workspace_id and m.user_id = w.responsible_trainer_id
             and m.revoked_at is not null),
          v_cur_assigned_at,
          v_now
        ) into v_left_at;
        v_step_at := greatest(v_left_at, w.started_at);

        update app_private.responsibility_windows
        set ended_at = v_step_at,
            end_reason = 'coach_unavailable',
            missed_at = case
              when w.deadline_at is not null and w.deadline_at < v_step_at
                then coalesce(missed_at, w.deadline_at)
              else missed_at
            end
        where id = w.id;

        if v_cur_trainer is not null then
          v_w2_start := greatest(v_cur_assigned_at, v_step_at);
          v_w2_deadline := case
            when w.task_kind = 'checkin' then v_w2_start + interval '24 hours'
            else app_private.f15_cairo_plan_deadline(v_w2_start)
          end;
          insert into app_private.responsibility_windows(
            workspace_id, client_id, task_kind, task_id, source_assignment_id,
            window_no, responsible_trainer_id, started_at, deadline_at,
            start_reason, pre_install_unbilled
          ) values (
            w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
            2, v_cur_trainer, v_w2_start, v_w2_deadline,
            'transfer', true
          )
          on conflict (workspace_id, task_kind, task_id, window_no) do nothing;
        else
          insert into app_private.responsibility_windows(
            workspace_id, client_id, task_kind, task_id, source_assignment_id,
            window_no, responsible_trainer_id, started_at, deadline_at,
            start_reason, pre_install_unbilled
          ) values (
            w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
            2, null, v_step_at, null,
            'unassigned_gap', true
          )
          on conflict (workspace_id, task_kind, task_id, window_no) do nothing;
        end if;

      elsif v_cur_trainer is not null and v_cur_trainer <> w.responsible_trainer_id then
        -- Client transferred to another active coach: rebuild Window #2 ONLY if assigned AFTER deadline.
        -- If assigned on or before deadline while old coach is still active, old coach keeps Window #1 (U2).
        if w.deadline_at is not null and v_cur_assigned_at > w.deadline_at then
          v_step_at := greatest(v_cur_assigned_at, w.started_at);
          v_w2_deadline := case
            when w.task_kind = 'checkin' then v_step_at + interval '24 hours'
            else app_private.f15_cairo_plan_deadline(v_step_at)
          end;

          update app_private.responsibility_windows
          set ended_at = v_step_at,
              end_reason = 'transferred',
              missed_at = coalesce(missed_at, w.deadline_at)
          where id = w.id;

          insert into app_private.responsibility_windows(
            workspace_id, client_id, task_kind, task_id, source_assignment_id,
            window_no, responsible_trainer_id, started_at, deadline_at,
            start_reason, pre_install_unbilled
          ) values (
            w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
            2, v_cur_trainer, v_step_at, v_w2_deadline,
            'transfer', true
          )
          on conflict (workspace_id, task_kind, task_id, window_no) do nothing;
        end if;

      elsif v_cur_trainer is null then
        -- Old coach is still active in workspace, but client currently has no active coach.
        select max(a.ended_at) into v_left_at
        from public.client_trainer_assignments a
        where a.workspace_id = w.workspace_id
          and a.client_id = w.client_id
          and a.trainer_user_id = w.responsible_trainer_id
          and a.ended_at is not null;

        if v_left_at is not null and w.deadline_at is not null and v_left_at > w.deadline_at then
          v_step_at := greatest(v_left_at, w.started_at);

          update app_private.responsibility_windows
          set ended_at = v_step_at,
              end_reason = 'transferred',
              missed_at = coalesce(missed_at, w.deadline_at)
          where id = w.id;

          insert into app_private.responsibility_windows(
            workspace_id, client_id, task_kind, task_id, source_assignment_id,
            window_no, responsible_trainer_id, started_at, deadline_at,
            start_reason, pre_install_unbilled
          ) values (
            w.workspace_id, w.client_id, w.task_kind, w.task_id, w.source_assignment_id,
            2, null, v_step_at, null,
            'unassigned_gap', true
          )
          on conflict (workspace_id, task_kind, task_id, window_no) do nothing;
        end if;
      end if;
    end if;
  end loop;

  -- -------------------------------------------------------------------------
  -- 3. Backfill window_id & penalty_entry_id on existing workforce_checkin_disputes
  --    (temporarily bypass append-only trigger for this one-time column population)
  -- -------------------------------------------------------------------------
  alter table app_private.workforce_checkin_disputes disable trigger workforce_checkin_disputes_append_only;
  update app_private.workforce_checkin_disputes d
  set
    window_id = coalesce(d.window_id, rw.id),
    penalty_entry_id = coalesce(d.penalty_entry_id, pen.id)
  from app_private.responsibility_windows rw
  left join public.p7_adjustment_entries pen
    on pen.workspace_id = rw.workspace_id
   and pen.source_key = rw.task_id
   and pen.reason_code = 'checkin_delay'
   and pen.points = -0.50
  where (d.window_id is null or d.penalty_entry_id is null)
    and rw.workspace_id = d.workspace_id
    and rw.task_kind = 'checkin'
    and rw.task_id = d.assignment_id
    and rw.window_no = 1;
  alter table app_private.workforce_checkin_disputes enable trigger workforce_checkin_disputes_append_only;

  -- -------------------------------------------------------------------------
  -- 4. R10 / Condition 11: Award +0.50 for any half-delivered initial plan pair
  --    still open at installation, ONLY when delivered_by had role 'trainer' AND
  --    an active membership at delivered_at. Closed/paid months route automatically
  --    via p7_earned_points_route_before_insert!
  -- -------------------------------------------------------------------------
  for v_rec in
    select distinct on (d.workspace_id, d.subscription_id, d.plan_kind)
      d.workspace_id,
      d.subscription_id,
      d.client_id,
      d.plan_kind,
      d.delivered_by,
      d.delivered_at
    from public.plan_deliveries d
    join public.subscriptions s
      on s.workspace_id = d.workspace_id and s.id = d.subscription_id and s.kind = 'initial'
    join public.staff_profiles sp
      on sp.user_id = d.delivered_by and sp.role = 'trainer'::public.staff_role
    where not exists (
      select 1 from public.plan_deliveries d2
      where d2.workspace_id = d.workspace_id
        and d2.subscription_id = d.subscription_id
        and d2.plan_kind <> d.plan_kind
    )
      and app_private.f19_client_unit_eligible(d.workspace_id, d.client_id, d.subscription_id)
      and exists (
        select 1 from public.workspace_memberships wm
        where wm.workspace_id = d.workspace_id
          and wm.user_id = d.delivered_by
          and wm.granted_at <= d.delivered_at
          and (wm.revoked_at is null or wm.revoked_at > d.delivered_at)
      )
    order by d.workspace_id, d.subscription_id, d.plan_kind, d.delivered_at asc, d.id asc
  loop
    v_rule := case when v_rec.plan_kind = 'nutrition'
      then 'p7-plan-nutrition-v1' else 'p7-plan-workout-v1' end;
    v_month := app_private.p7_month_for_trigger(v_rec.delivered_at);
    v_source_key := app_private.uuid_from_md5(
      'f19-plan:' || v_rec.workspace_id::text || ':' || v_rec.subscription_id::text || ':' || v_rec.plan_kind
    );
    v_group_key := app_private.uuid_from_md5(
      'client-init:' || v_rec.workspace_id::text || ':' || v_rec.subscription_id::text
    );

    v_fact_id := null;
    insert into public.p7_earned_points(
      workspace_id, staff_user_id, points, effective_month, original_month,
      trigger_at, rule_version, source_key, source_hash, client_group_key
    ) values (
      v_rec.workspace_id, v_rec.delivered_by, 0.50, v_month, v_month,
      v_rec.delivered_at, v_rule, v_source_key,
      pg_catalog.md5(v_rec.workspace_id::text || '|' || v_rec.delivered_by::text || '|0.50|' || v_rec.delivered_at::text || '|' || v_rule),
      v_group_key
    )
    on conflict (workspace_id, source_key) do nothing
    returning id into v_fact_id;

    if v_fact_id is not null then
      insert into public.audit_events(actor_user_id, action, target_table, target_id, workspace_id, details)
      values (null, 'workforce.earned_fact_recorded', 'p7_earned_points', v_fact_id,
        v_rec.workspace_id, jsonb_build_object('reference', v_source_key::text, 'migration', 'r10_half_plan'));
    end if;
  end loop;
end $backfill$;

analyze app_private.responsibility_windows;

notify pgrst, 'reload schema';
