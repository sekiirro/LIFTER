-- T01-pay-month (20270331022300, resequenced from unapplied 021700 after Q1 022100 and N2 022200):
-- Activate trainer same-month pay rule & schedule hourly trainer closing.
-- Preflight check, policy flip, and cron schedule execute in one transaction:
-- if preflight finds any blocking row (stranded month still running, positive stranded month with value,
-- or positive unrevised source with value), the migration raises and rolls back cleanly with nothing changed.

do $$
declare
  v_blocking integer := 0;
begin
  select count(*) into v_blocking
  from app_private.p7_pay_month_preflight_rows() r
  where r.blocks;

  if v_blocking > 0 then
    raise exception 'p7_pay_month_preflight_blocked: % blocking row(s) must be resolved before activation', v_blocking
      using errcode = '23514';
  end if;

  update app_private.p7_pay_month_policy
  set trainer_same_month = true,
      activated_at = clock_timestamp(),
      rule_start_month = date '2026-12-01'
  where only_row;

  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'lifter-p7-trainer-month',
      '2 * * * *',
      'call app_private.p7_close_trainer_due_months_run();'
    );
  end if;
end
$$;

notify pgrst, 'reload schema';
