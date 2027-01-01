-- Undo 20270331000400_tp_responsibility_backfill.sql
-- Financial immutability: NEVER deletes rows from public.p7_earned_points (R10 half-points
-- stay immutable in the ledger, and 000100_down preserves safe classification for them).
-- Removes only backfilled operational metadata (Window #1 backfill rows and Window #2
-- pre_install_unbilled rebuilt rows) and this migration's ledger line.

begin;

-- Clear backfilled window references on disputes & evaluations for windows deleted below
alter table app_private.workforce_checkin_disputes disable trigger workforce_checkin_disputes_append_only;
update app_private.workforce_checkin_disputes set window_id = null, penalty_entry_id = null
where window_id in (
  select rw.id from app_private.responsibility_windows rw
  where (rw.start_reason in ('migration_backfill', 'unassigned_gap') or rw.pre_install_unbilled)
    and rw.deduction_entry_id is null
    and rw.strike_event_id is null
);
alter table app_private.workforce_checkin_disputes enable trigger workforce_checkin_disputes_append_only;

update app_private.p7_checkin_evaluations e
set window_id = null
where e.window_id in (
  select rw.id from app_private.responsibility_windows rw
  where (rw.start_reason in ('migration_backfill', 'unassigned_gap') or rw.pre_install_unbilled)
    and rw.deduction_entry_id is null
    and rw.strike_event_id is null
)
and not exists (
  select 1 from app_private.p7_checkin_evaluations other
  where other.workspace_id = e.workspace_id
    and other.assignment_id = e.assignment_id
    and other.window_id is null
);

delete from app_private.responsibility_windows
where (start_reason in ('migration_backfill', 'unassigned_gap') or pre_install_unbilled)
  and deduction_entry_id is null
  and strike_event_id is null;

delete from supabase_migrations.schema_migrations where version = '20270331000400';
notify pgrst, 'reload schema';
commit;
