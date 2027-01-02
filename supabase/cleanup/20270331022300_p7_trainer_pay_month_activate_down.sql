-- Undo for 20270331022300_p7_trainer_pay_month_activate.sql (resequenced from 021700).
-- Refuses to deactivate if any approved salary carries points_rule or points_elsewhere.

begin;

do $$
declare
  v_marked integer := 0;
begin
  select count(*) into v_marked
  from public.p7_payroll_approvals a
  join public.p7_payroll_snapshots s on s.id = a.snapshot_id
  where s.lineage ? 'points_rule' or s.lineage ? 'points_elsewhere';

  if v_marked > 0 then
    raise exception 'cannot_deactivate_pay_month_with_marked_approvals: % approved row(s)', v_marked
      using errcode = '23514';
  end if;

  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid)
    from cron.job
    where jobname = 'lifter-p7-trainer-month';
  end if;

  update app_private.p7_pay_month_policy
  set trainer_same_month = false,
      activated_at = null
  where only_row;
end
$$;

delete from supabase_migrations.schema_migrations where version = '20270331022300';

notify pgrst, 'reload schema';

commit;
