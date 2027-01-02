-- Undo 20270331000100_tp_responsibility_windows_schema.sql
-- Financial immutability guarantee (T01 Condition 10):
--   - NEVER deletes or modifies rows in p7_earned_points, p7_adjustment_entries,
--     workforce_plan_delay_events, or workforce_strike_events.
--   - Pre-traffic mode (no 0.50 earned rows, no coverage clawbacks, no multi-window evaluations/transitions):
--     restores all original constraints, views, and drops new app_private tables.
--   - Post-traffic mode (new ledger lines exist): retains widened p7_earned_points CHECK,
--     nullable client_group_key, and safe p7_point_lines / p7_route_closed_period mappings so
--     already-booked 0.50 lines are never invalidated or mislabelled as Sales 'acquisition';
--     archives unresolved held coverage claims instead of dropping them.

begin;

do $undo$
declare
  has_new_ledger boolean;
  has_held_claims boolean;
begin
  has_new_ledger :=
    exists (
      select 1 from public.p7_earned_points
      where rule_version in ('p7-plan-nutrition-v1', 'p7-plan-workout-v1', 'p7-checkin-coverage-v1')
    )
    or exists (
      select 1 from public.p7_adjustment_entries
      where reason_code = 'coverage_clawback'
    );

  has_held_claims := exists (
    select 1 from app_private.checkin_coverage_claims where status = 'held'
  );

  -- Archive unresolved held claims if any exist post-traffic so PO can inspect them
  if has_held_claims then
    create table if not exists app_private.checkin_coverage_claims_rollback_archive (
      like app_private.checkin_coverage_claims including defaults
    );
    alter table app_private.checkin_coverage_claims_rollback_archive owner to postgres;
    insert into app_private.checkin_coverage_claims_rollback_archive
    select * from app_private.checkin_coverage_claims where status = 'held'
    on conflict do nothing;
  end if;

  -- Collapse multi-window evaluations & Late transitions safely so reverted wo-final-2
  -- unique indexes hold and reverted old evaluator NEVER double-charges already-charged check-ins!
  -- First, ensure every check-in that already had a window deduction has a legacy evaluation row
  -- pointing at its latest entry_id (so old evaluator skips it!).
  -- Temporarily collapse duplicates per (workspace_id, assignment_id) in p7_checkin_evaluations.
  with ranked as (
    select id, row_number() over (
      partition by workspace_id, assignment_id
      order by (entry_id is not null) desc, evaluated_at desc, id desc
    ) as rn
    from app_private.p7_checkin_evaluations
  )
  delete from app_private.p7_checkin_evaluations
  where id in (select id from ranked where rn > 1);

  -- Also ensure any check-in with an already-charged window has an evaluation row (prevents double charge)
  insert into app_private.p7_checkin_evaluations (workspace_id, assignment_id, due_at, outcome, entry_id)
  select distinct on (w.workspace_id, w.task_id)
    w.workspace_id, w.task_id, w.deadline_at, 'already_deducted', w.deduction_entry_id
  from app_private.responsibility_windows w
  join app_private.form_submissions fs
    on fs.workspace_id = w.workspace_id and fs.assignment_id = w.task_id
  where w.task_kind = 'checkin'
    and w.deduction_entry_id is not null
    and not exists (
      select 1 from app_private.p7_checkin_evaluations v
      where v.workspace_id = w.workspace_id and v.assignment_id = w.task_id
    )
  order by w.workspace_id, w.task_id, w.window_no desc;

  update app_private.p7_checkin_evaluations set window_id = null;

  -- Re-index p7_checkin_evaluations back to PK (workspace_id, assignment_id)
  drop index if exists app_private.p7_checkin_evaluations_window_uidx;
  drop index if exists app_private.p7_checkin_evaluations_legacy_uidx;
  alter table app_private.p7_checkin_evaluations drop constraint p7_checkin_evaluations_pkey;
  alter table app_private.p7_checkin_evaluations drop column if exists window_id;
  alter table app_private.p7_checkin_evaluations drop column if exists id;
  alter table app_private.p7_checkin_evaluations add primary key (workspace_id, assignment_id);

  -- Collapse multi-window Late transitions to earliest Late per (workspace_id, assignment_id)
  -- Temporarily bypass append-only trigger only for rollback deduplication
  alter table app_private.workforce_checkin_transitions disable trigger workforce_checkin_transitions_append_only;
  with dup_late as (
    select id, row_number() over (partition by workspace_id, assignment_id order by occurred_at asc, id asc) as rn
    from app_private.workforce_checkin_transitions
    where status = 'Late'
  )
  delete from app_private.workforce_checkin_transitions
  where id in (select id from dup_late where rn > 1);
  update app_private.workforce_checkin_transitions set window_id = null where window_id is not null;
  alter table app_private.workforce_checkin_transitions enable trigger workforce_checkin_transitions_append_only;

  drop index if exists app_private.workforce_checkin_transitions_one_non_late;
  drop index if exists app_private.workforce_checkin_transitions_one_late_per_window;
  drop index if exists app_private.workforce_checkin_transitions_one_late_legacy;
  alter table app_private.workforce_checkin_transitions drop column if exists window_id;
  create unique index workforce_checkin_transitions_one_status
    on app_private.workforce_checkin_transitions (workspace_id, assignment_id, status);

  -- Revert workforce_checkin_disputes columns
  drop index if exists app_private.workforce_checkin_disputes_penalty_uidx;
  alter table app_private.workforce_checkin_disputes disable trigger workforce_checkin_disputes_append_only;
  update app_private.workforce_checkin_disputes set window_id = null, penalty_entry_id = null
  where window_id is not null or penalty_entry_id is not null;
  alter table app_private.workforce_checkin_disputes enable trigger workforce_checkin_disputes_append_only;
  alter table app_private.workforce_checkin_disputes
    drop column if exists window_id,
    drop column if exists penalty_entry_id;

  -- Drop new operational tables & retention allowlist entries
  delete from app_private.retention_purge_allowlist
  where table_oid in (
    'app_private.checkin_coverage_claims'::regclass,
    'app_private.checkin_answer_opens'::regclass,
    'app_private.responsibility_windows'::regclass
  );
  drop table if exists app_private.checkin_coverage_claims;
  drop table if exists app_private.checkin_answer_opens;
  drop table if exists app_private.responsibility_windows;
  alter table app_private.form_submissions drop column if exists submitted_by_client;

  -- Only tighten p7_earned_points & revert p7_point_lines when NO new 0.50/coverage rows exist!
  if not has_new_ledger then
    alter table public.p7_earned_points drop constraint p7_earned_points_points_check;
    alter table public.p7_earned_points add constraint p7_earned_points_points_check check (points = 1.00);
    drop index if exists public.p7_earned_points_staff_orig_month_idx;
    alter table public.p7_earned_points drop column if exists client_group_key;

    execute $v$
      create or replace view app_private.p7_point_lines as
      select e.workspace_id, e.staff_user_id, e.id, 'earned'::text as source,
        case when e.rule_version = 'p7-activation-v1'::text then 'activation'::text else 'acquisition'::text end as kind,
        e.points, e.effective_month, e.original_month, e.recorded_at
      from public.p7_earned_points e
      union all
      select a.workspace_id, a.staff_user_id, a.id, 'adjustment'::text as source,
        case
          when a.reversal_of_entry_id is not null then 'dispute'::text
          when a.reason_code = 'plan_delay'::text then 'plan_delay'::text
          when a.reason_code = 'checkin_delay'::text then 'checkin_delay'::text
          when a.reason_code = any (array['refund_reversal'::text, 'sales_acquisition_refund'::text]) then 'refund'::text
          else 'manual'::text
        end as kind,
        a.points, a.effective_month,
        coalesce(undone.original_month, undone.effective_month, a.original_month, a.effective_month) as original_month,
        a.recorded_at
      from public.p7_adjustment_entries a
      left join public.p7_adjustment_entries undone on undone.id = a.reversal_of_entry_id
      union all
      select q.workspace_id, q.trainer_id as staff_user_id, q.id, 'quality'::text as source,
        'results'::text as kind, q.net_points as points,
        ((q.month || '-01'::text))::date as effective_month,
        ((q.month || '-01'::text))::date as original_month,
        q.created_at as recorded_at
      from (
        select distinct on (r.workspace_id, r.trainer_id, r.month, r.category)
          r.id, r.workspace_id, r.trainer_id, r.month, r.net_points, r.created_at
        from public.p7_monthly_quality_revisions r
        order by r.workspace_id, r.trainer_id, r.month, r.category, r.revision desc
      ) q
    $v$;
    alter view app_private.p7_point_lines owner to postgres;

    execute $f$
      create or replace function app_private.p7_route_closed_period()
      returns trigger language plpgsql set search_path to '' as $body$
      declare candidate_month date; original_month date; actor uuid := auth.uid(); source_kind text;
      begin
        original_month := coalesce(new.original_month, new.effective_month);
        candidate_month := new.effective_month;
        if tg_table_name = 'p7_earned_points' and new.rule_version = 'p7-activation-v1' then
          select a.activation_source into source_kind
          from public.productivity_units u
          join public.subscription_activations a
            on a.workspace_id = u.workspace_id and a.id = u.activation_id and a.subscription_id = u.subscription_id
          where u.workspace_id = new.workspace_id and u.id = new.source_key;
        end if;
        for attempt in 1..120 loop
          perform app_private.p7_lock_period(new.workspace_id, candidate_month);
          if candidate_month < app_private.p7_month_for_trigger(clock_timestamp()) then
            perform app_private.p7_points_pay_lock(new.staff_user_id);
          end if;
          if source_kind is not null then
            perform app_private.p7_recheck_f19_earned_actor(new.workspace_id, actor, source_kind);
          end if;
          if not exists (
            select 1 from public.p7_month_snapshots s
            where s.workspace_id = new.workspace_id and s.effective_month = candidate_month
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
      end $body$
    $f$;
    alter function app_private.p7_route_closed_period() owner to postgres;
  end if;
end $undo$;

drop function if exists app_private.f15_cairo_plan_deadline(timestamptz);
drop function if exists app_private.uuid_from_md5(text);

delete from supabase_migrations.schema_migrations where version = '20270331000100';
notify pgrst, 'reload schema';
commit;
