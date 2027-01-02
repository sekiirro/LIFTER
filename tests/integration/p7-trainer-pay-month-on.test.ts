/**
 * GitHub CI integration coverage for T01-pay-month ACTIVATED state (20270331022300, rule ON).
 *
 * REQUIRES 20270331022300_p7_trainer_pay_month_activate.sql installed (NOT in turn 38).
 * Machinery-only (rule OFF) tests for turn 38 live in p7-trainer-pay-month.test.ts.
 *
 * Contract: C:/workspace/LIFTER-TP/runs/T01-pay-month/CONTRACT.md (v2) + A-REVIEW.md.
 * All tests use isolated synthetic workspaces/staff inside rolled-back or self-cleaned transactions
 * and a test-only fixture rate (EGP 10 = 1000 minor). Never mutates real financial data.
 */
import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import type { Role } from '../../lib/auth/capabilities';
import { admin, checked, createStaff } from './harness';
import { clientContext, sql } from './registration-approval-fixture';

const db = sql();
afterAll(async () => db.end());

async function createMember(
  role: Role,
  label: string,
  workspaceId: string,
  grantedBy: string,
) {
  const staff = await createStaff(role, label);
  checked(
    await admin().from('workspace_memberships').insert({
      workspace_id: workspaceId,
      user_id: staff.userId,
      granted_by: grantedBy,
    }),
  );
  return staff;
}

async function seedEarnedPoints(
  tx: TransactionSql,
  wsId: string,
  staffId: string,
  month: string,
  count: number,
  pointsEach = 0.5,
  ruleVersion = 'p7-plan-workout-v1',
) {
  for (let i = 0; i < count; i++) {
    await tx`
      insert into public.p7_earned_points(
        workspace_id, staff_user_id, rule_version, source_key, source_hash,
        points, original_month, effective_month, trigger_at
      ) values (
        ${wsId}, ${staffId}, ${ruleVersion}, ${randomUUID()}, ${`pay-month-on-${i}`},
        ${pointsEach}, ${month}::date, ${month}::date,
        (${month}::date::timestamp + interval '10 days') at time zone 'Africa/Cairo'
      )`;
  }
}

describe('P7 Trainer Pay Month — 20270331022300 activated (rule ON; requires 022300)', () => {
  it('confirms 022300 activated trainer_same_month and scheduled lifter-p7-trainer-month when pg_cron is present', async () => {
    const [state] = await db`
      select
        (select trainer_same_month from app_private.p7_pay_month_policy where only_row) as trainer_same_month,
        (select rule_start_month::text from app_private.p7_pay_month_policy where only_row) as rule_start_month,
        exists(select 1 from pg_catalog.pg_extension where extname = 'pg_cron') as has_pg_cron`;
    expect(state?.trainer_same_month).toBe(true);
    expect(state?.rule_start_month).toBe('2026-12-01');
    if (state?.has_pg_cron) {
      const [job] = await db`
        select schedule, command, active,
               has_function_privilege(username, 'app_private.p7_close_trainer_due_months_run(date)', 'EXECUTE') as can_execute
        from cron.job
        where jobname = 'lifter-p7-trainer-month'`;
      expect(job).toEqual({
        schedule: '2 * * * *',
        command: 'call app_private.p7_close_trainer_due_months_run();',
        active: true,
        can_execute: true,
      });
    }
  });

  it('owner 50-point December example: base 10,000 + 50 pts * 10 EGP = 10,500 in Dec; Jan gets 0; unset rate invents nothing; year rollover & Feb', async () => {
    const ctx = await clientContext();
    const trainer = await createMember(
      'trainer',
      'pm-on-50pt',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const rollback = new Error('rollback');

    await expect(
      db.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ctx.po.userId, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;

        // Base 10,000 EGP (1,000,000 minor) for Dec 2025, Jan 2026, Feb 2026 (ended months -> deterministic regardless of wall clock)
        for (const m of ['2025-12-01', '2026-01-01', '2026-02-01']) {
          await tx`select public.p7_set_basic_salary(${trainer.userId}, ${m}::date, 'Egypt', 1000000, 'EGP', 0, ${randomUUID()})`;
        }

        // 50 eligible December points (100 * 0.50)
        await tx`set local role none`;
        await seedEarnedPoints(
          tx,
          ctx.wsA.id,
          trainer.userId,
          '2025-12-01',
          100,
          0.5,
        );
        await tx`select app_private.p7_close_trainer_month(${ctx.wsA.id}, date '2025-12-01', null)`;
        await tx`select app_private.p7_close_trainer_month(${ctx.wsA.id}, date '2026-01-01', null)`;
        await tx`select app_private.p7_close_trainer_month(${ctx.wsA.id}, date '2026-02-01', null)`;

        // Without a supplied point value: 10,000 known, points null (nothing invented)
        const [noValRow] = await tx`
          select state from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], date '2025-12-01')`;
        expect(noValRow?.state.total_minor).toBe('1000000');
        expect(noValRow?.state.points).toBeNull();

        // With test-only fixture rate 10 EGP/pt (1000 minor): Dec = 10,500 EGP (1,050,000 minor), Jan = 10,000 EGP (0 of those 50)
        await tx`set local role authenticated`;
        const [setVal] = await tx`
          select public.p7_set_point_value(${trainer.userId}, date '2025-12-01', 1000, 'EGP', 0, ${randomUUID()}) as res`;
        expect(setVal?.res.status).toBe('ok');

        await tx`set local role none`;
        const [decRow] = await tx`
          select state from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], date '2025-12-01')`;
        expect(decRow?.state.total_minor).toBe('1050000');
        expect(decRow?.state.points.points_month).toBe('2025-12-01');
        expect(decRow?.state.points.net).toBe('50.00');
        expect(decRow?.state.points.incentive_minor).toBe('50000');
        expect(decRow?.state.points.closings[0].kind).toBe('trainer');

        const [janRow] = await tx`
          select state from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], date '2026-01-01')`;
        expect(janRow?.state.total_minor).toBe('1000000');
        expect(janRow?.state.points.points_month).toBe('2026-01-01');
        expect(janRow?.state.points.net).toBe('0.00');
        expect(janRow?.state.points.incentive_minor).toBe('0');

        const [febRow] = await tx`
          select state from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], date '2026-02-01')`;
        expect(febRow?.state.points.points_month).toBe('2026-02-01');

        // Review and approve Dec: lineage freezes points_rule & points_month beside points (never inside points)
        await tx`set local role authenticated`;
        const [snap] = await tx`
          select public.p7_create_payroll_snapshot(${trainer.userId}, date '2025-12-01', ${randomUUID()}) as res`;
        await tx`
          select public.p7_approve_external_payroll(
            ${trainer.userId}, date '2025-12-01', (${snap?.res.id})::uuid, (${snap?.res.version})::int,
            (${snap?.res.amount_minor})::bigint, ${snap?.res.currency}, ${randomUUID()}
          )`;
        await tx`set local role none`;
        const [lin] =
          await tx`select lineage from public.p7_payroll_snapshots where id = (${snap?.res.id})::uuid`;
        expect(lin?.lineage.points_rule).toBe('same-month-v1');
        expect(lin?.lineage.points_month).toBe('2025-12-01');
        expect(lin?.lineage.points.points_month).toBe('2025-12-01');
        expect(lin?.lineage.points.points_rule).toBeUndefined();

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('covers every row of the case table: clean trainer, last old approval Nov, unpaid before Nov, sales, trainer->sales (elsewhere), mixed-role call', async () => {
    const ctx = await clientContext();
    const tClean = await createMember(
      'trainer',
      'pm-on-clean',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const tOldNov = await createMember(
      'trainer',
      'pm-on-oldnov',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const sales = await createMember(
      'sales',
      'pm-on-sales',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const switcher = await createMember(
      'trainer',
      'pm-on-switch',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const rollback = new Error('rollback');

    await expect(
      db.begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ctx.po.userId, role: 'authenticated' })}, true)`;

        // 1) Approve Nov 2025 under OLD rule (OFF) for tOldNov inside this rolled-back transaction
        await tx`update app_private.p7_pay_month_policy set trainer_same_month = false where only_row`;
        await tx`set local role authenticated`;
        await tx`select public.p7_set_basic_salary(${tOldNov.userId}, date '2025-11-01', 'Egypt', 500000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_point_value(${tOldNov.userId}, date '2025-10-01', 1000, 'EGP', 0, ${randomUUID()})`;
        await tx`set local role none`;
        await tx`select app_private.p7_close_month(${ctx.wsA.id}, date '2025-10-01', null)`;
        await tx`set local role authenticated`;
        const [oldSnap] =
          await tx`select public.p7_create_payroll_snapshot(${tOldNov.userId}, date '2025-11-01', ${randomUUID()}) as res`;
        await tx`
          select public.p7_approve_external_payroll(
            ${tOldNov.userId}, date '2025-11-01', (${oldSnap?.res.id})::uuid, 1, (${oldSnap?.res.amount_minor})::bigint, 'EGP', ${randomUUID()}
          )`;

        // 2) Turn rule ON
        await tx`set local role none`;
        await tx`update app_private.p7_pay_month_policy set trainer_same_month = true where only_row`;

        // Clean trainer: F is null -> M -> M
        const [c1] = await tx`
          select app_private.p7_points_month_of(${tClean.userId}, date '2025-12-01')::text as fwd,
                 app_private.p7_salary_month_of(${tClean.userId}, date '2025-12-01')::text as rev`;
        expect(c1).toEqual({ fwd: '2025-12-01', rev: '2025-12-01' });

        // Last old approval Nov: F = Dec -> unpaid Sep/Oct keep M-1, Dec takes Dec, Nov reverse is NULL (stranded)
        const [c2] = await tx`
          select app_private.p7_points_month_of(${tOldNov.userId}, date '2025-09-01')::text as sep_fwd,
                 app_private.p7_points_month_of(${tOldNov.userId}, date '2025-10-01')::text as oct_fwd,
                 app_private.p7_points_month_of(${tOldNov.userId}, date '2025-12-01')::text as dec_fwd,
                 app_private.p7_salary_month_of(${tOldNov.userId}, date '2025-10-01')::text as oct_rev,
                 app_private.p7_salary_month_of(${tOldNov.userId}, date '2025-11-01')::text as nov_rev,
                 app_private.p7_salary_month_of(${tOldNov.userId}, date '2025-12-01')::text as dec_rev`;
        expect(c2).toEqual({
          sep_fwd: '2025-08-01',
          oct_fwd: '2025-09-01',
          dec_fwd: '2025-12-01',
          oct_rev: '2025-11-01',
          nov_rev: null,
          dec_rev: '2025-12-01',
        });

        // A-REVIEW #5: p7_set_point_value refuses stranded Nov (earliest = Dec = F)
        await tx`set local role authenticated`;
        const [refusedStranded] = await tx`
          select public.p7_set_point_value(${tOldNov.userId}, date '2025-11-01', 1000, 'EGP', 0, ${randomUUID()}) as res`;
        expect(refusedStranded?.res).toEqual({
          status: 'already_paid',
          earliest: '2025-12-01',
        });

        // Sales: always M-1 / P+1
        await tx`set local role none`;
        const [s1] = await tx`
          select app_private.p7_points_month_of(${sales.userId}, date '2025-12-01')::text as fwd,
                 app_private.p7_salary_month_of(${sales.userId}, date '2025-11-01')::text as rev`;
        expect(s1).toEqual({ fwd: '2025-11-01', rev: '2025-12-01' });

        // Mixed-role call in p7_points_pay_for_salary: trainer gets Dec, sales gets Nov in one call
        const mixed = await tx`
          select employee_id, points_month::text, salary_month::text
          from app_private.p7_points_pay_for_salary(array[${tClean.userId}, ${sales.userId}]::uuid[], date '2025-12-01')
          order by employee_id`;
        const byId = Object.fromEntries(mixed.map((r) => [r.employee_id, r]));
        expect(byId[tClean.userId].points_month).toBe('2025-12-01');
        expect(byId[sales.userId].points_month).toBe('2025-11-01');

        // Trainer -> Sales (elsewhere): approve Nov 2025 as Trainer under same-month-v1, then switch to Sales
        await seedEarnedPoints(
          tx,
          ctx.wsA.id,
          switcher.userId,
          '2025-11-01',
          10,
          0.5,
        );
        await tx`select app_private.p7_close_trainer_month(${ctx.wsA.id}, date '2025-11-01', null)`;
        await tx`set local role authenticated`;
        await tx`select public.p7_set_basic_salary(${switcher.userId}, date '2025-11-01', 'Egypt', 400000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_basic_salary(${switcher.userId}, date '2025-12-01', 'Egypt', 400000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_point_value(${switcher.userId}, date '2025-11-01', 1000, 'EGP', 0, ${randomUUID()})`;
        const [swSnap] =
          await tx`select public.p7_create_payroll_snapshot(${switcher.userId}, date '2025-11-01', ${randomUUID()}) as res`;
        await tx`
          select public.p7_approve_external_payroll(
            ${switcher.userId}, date '2025-11-01', (${swSnap?.res.id})::uuid, 1, (${swSnap?.res.amount_minor})::bigint, 'EGP', ${randomUUID()}
          )`;

        // Switch role to sales
        await tx`set local role none`;
        await tx`update public.staff_profiles set role = 'sales' where user_id = ${switcher.userId}`;

        // A-REVIEW #1: p7_points_pay NEVER says elsewhere and NEVER zeroes amounts
        const [rawPts] = await tx`
          select status, net::text, incentive_minor::text
          from app_private.p7_points_pay(array[${switcher.userId}]::uuid[], date '2025-11-01')`;
        expect(rawPts?.status).toBe('ready');
        expect(rawPts?.net).toBe('5.00');
        expect(rawPts?.incentive_minor).toBe('5000');

        // p7_points_pay_for_salary for Dec salary (sales -> Nov points) says elsewhere with zero amounts & net preserved
        const [salPts] = await tx`
          select status, net::text, own::text, incentive_minor::text, own_minor::text, older
          from app_private.p7_points_pay_for_salary(array[${switcher.userId}]::uuid[], date '2025-12-01')`;
        expect(salPts).toEqual({
          status: 'elsewhere',
          net: '5.00',
          own: '5.00',
          incentive_minor: '0',
          own_minor: '0',
          older: [],
        });

        // A-REVIEW #2: approving Dec freezes top-level points_elsewhere and NO points key; p7_payroll_rows shows status elsewhere
        await tx`set local role authenticated`;
        const [decSwSnap] =
          await tx`select public.p7_create_payroll_snapshot(${switcher.userId}, date '2025-12-01', ${randomUUID()}) as res`;
        expect(decSwSnap?.res.amount_minor).toBe('400000');
        await tx`
          select public.p7_approve_external_payroll(
            ${switcher.userId}, date '2025-12-01', (${decSwSnap?.res.id})::uuid, 1, 400000, 'EGP', ${randomUUID()}
          )`;
        await tx`set local role none`;
        const [decLin] =
          await tx`select lineage from public.p7_payroll_snapshots where id = (${decSwSnap?.res.id})::uuid`;
        expect(decLin?.lineage.points).toBeUndefined();
        expect(decLin?.lineage.points_elsewhere).toBe('2025-11-01');
        const [decPayrollRow] = await tx`
          select state from app_private.p7_payroll_rows(array[${switcher.userId}]::uuid[], date '2025-12-01')`;
        expect(decPayrollRow?.state.points).toEqual({
          status: 'elsewhere',
          points_month: '2025-11-01',
        });

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('A-REVIEW #9: blocks trainer salary approval while own points month still runs even without a point value; allows ended month and sales', async () => {
    const ctx = await clientContext();
    const trainer = await createMember(
      'trainer',
      'pm-on-open-t',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const sales = await createMember(
      'sales',
      'pm-on-open-s',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const rollback = new Error('rollback');

    await expect(
      db.begin(async (tx) => {
        const [cur] = await tx`
          select app_private.p7_month_for_trigger(statement_timestamp())::text as cur_month,
                 (app_private.p7_month_for_trigger(statement_timestamp()) - interval '1 month')::date::text as prev_month`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ctx.po.userId, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;
        await tx`select public.p7_set_basic_salary(${trainer.userId}, ${cur!.cur_month}::date, 'Egypt', 500000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_basic_salary(${trainer.userId}, ${cur!.prev_month}::date, 'Egypt', 500000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_basic_salary(${sales.userId}, ${cur!.cur_month}::date, 'Egypt', 500000, 'EGP', 0, ${randomUUID()})`;

        // Current month trainer without value -> blocked with points_month_open
        await tx`set local role none`;
        const [tCurRow] = await tx`
          select state->>'blocked' as blocked from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], ${cur!.cur_month}::date)`;
        expect(tCurRow?.blocked).toBe('points_month_open');
        await tx`set local role authenticated`;
        await expect(
          tx.savepoint(async (sp) => {
            await sp`select public.p7_create_payroll_snapshot(${trainer.userId}, ${cur!.cur_month}::date, ${randomUUID()})`;
          }),
        ).rejects.toThrow(/points_month_open/);

        // Ended previous month trainer without value -> allowed
        await tx`set local role none`;
        const [tPrevRow] = await tx`
          select state->>'blocked' as blocked from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], ${cur!.prev_month}::date)`;
        expect(tPrevRow?.blocked).toBeNull();
        await tx`set local role authenticated`;
        const [prevSnap] = await tx`
          select public.p7_create_payroll_snapshot(${trainer.userId}, ${cur!.prev_month}::date, ${randomUUID()}) as res`;
        expect(prevSnap?.res.amount_minor).toBe('500000');

        // Current month sales without value -> allowed (points_month is prev_month <> cur_month)
        await tx`set local role none`;
        const [sCurRow] = await tx`
          select state->>'blocked' as blocked from app_private.p7_payroll_rows(array[${sales.userId}]::uuid[], ${cur!.cur_month}::date)`;
        expect(sCurRow?.blocked).toBeNull();

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('trainer closing: refuses monthly quality revisions (A-REVIEW #3), routes late points to open month, keeps review valid when workspace snapshot arrives later, multi-gym waiting', async () => {
    const ctx = await clientContext();
    const trainer = await createMember(
      'trainer',
      'pm-on-close-t',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const rollback = new Error('rollback');

    await expect(
      db.begin(async (tx) => {
        // Give trainer membership in wsB too (two gyms)
        await tx`
          insert into public.workspace_memberships(workspace_id, user_id, granted_by, granted_at)
          values (${ctx.wsB.id}, ${trainer.userId}, ${ctx.po.userId}, timestamptz '2025-11-01T00:00:00Z')
          on conflict do nothing`;
        await seedEarnedPoints(
          tx,
          ctx.wsA.id,
          trainer.userId,
          '2025-12-01',
          4,
          0.5,
        );

        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ctx.po.userId, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;
        await tx`select public.p7_set_basic_salary(${trainer.userId}, date '2025-12-01', 'Egypt', 600000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_point_value(${trainer.userId}, date '2025-12-01', 1000, 'EGP', 0, ${randomUUID()})`;

        // Close wsA only -> trainer waits on wsB
        await tx`set local role none`;
        const [clA] =
          await tx`select app_private.p7_close_trainer_month(${ctx.wsA.id}, date '2025-12-01', null) as res`;
        expect(clA?.res.status).toBe('finalized');

        const [waitRow] = await tx`
          select status, waits from app_private.p7_points_pay_for_salary(array[${trainer.userId}]::uuid[], date '2025-12-01')`;
        expect(waitRow?.status).toBe('waiting');
        expect(waitRow?.waits).toEqual([ctx.wsB.id]);

        // Monthly quality revision after trainer closing -> refused with p7_ledger_immutable
        await expect(
          tx.savepoint(async (sp) => {
            await sp`insert into public.p7_monthly_quality_revisions(
               workspace_id, trainer_id, month, category, revision,
               positive_count, negative_count, positive_weight, negative_weight, net_points,
               idempotency_key, created_by
             ) values (
               ${ctx.wsA.id}, ${trainer.userId}, '2025-12', 'transformation', 1,
               1, 0, 1.00, 0.00, 1.00,
               ${randomUUID()}, ${ctx.po.userId}
             )`;
          }),
        ).rejects.toThrow(/p7_ledger_immutable/);

        // Late earned point for Dec after trainer closing routes to current open month keeping original_month = 2025-12-01
        await tx`
          insert into public.p7_earned_points(
            workspace_id, staff_user_id, rule_version, source_key, source_hash,
            points, original_month, effective_month, trigger_at
          ) values (
            ${ctx.wsA.id}, ${trainer.userId}, 'p7-plan-nutrition-v1', ${randomUUID()}, 'late-after-tc',
            0.50, date '2025-12-01', date '2025-12-01', timestamptz '2025-12-20T10:00:00Z'
          )`;
        const [routed] = await tx`
          select original_month::text, effective_month::text
          from public.p7_earned_points where source_hash = 'late-after-tc'`;
        expect(routed?.original_month).toBe('2025-12-01');
        expect(routed?.effective_month).not.toBe('2025-12-01');

        // Close wsB -> review Dec salary -> then workspace snapshot arrives later -> review MUST stay stale: false
        await tx`select app_private.p7_close_trainer_month(${ctx.wsB.id}, date '2025-12-01', null)`;
        await tx`set local role authenticated`;
        const [revSnap] =
          await tx`select public.p7_create_payroll_snapshot(${trainer.userId}, date '2025-12-01', ${randomUUID()}) as res`;
        await tx`set local role none`;
        await tx`select app_private.p7_close_month(${ctx.wsA.id}, date '2025-12-01', null)`;
        await tx`select app_private.p7_close_month(${ctx.wsB.id}, date '2025-12-01', null)`;

        const [afterWsClose] = await tx`
          select state->'snapshot'->>'stale' as stale
          from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], date '2025-12-01')`;
        expect(afterWsClose?.stale).toBe('false');

        // Approve using the pre-workspace-snapshot review -> succeeds
        await tx`set local role authenticated`;
        const [approved] = await tx`
          select public.p7_approve_external_payroll(
            ${trainer.userId}, date '2025-12-01', (${revSnap?.res.id})::uuid, 1,
            (${revSnap?.res.amount_minor})::bigint, 'EGP', ${randomUUID()}
          ) as id`;
        expect(approved?.id).toBeTruthy();

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('negative net never touches base salary and changing point value between review and approval marks snapshot stale', async () => {
    const ctx = await clientContext();
    const trainer = await createMember(
      'trainer',
      'pm-on-neg',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const rollback = new Error('rollback');

    await expect(
      db.begin(async (tx) => {
        await tx`
          insert into public.p7_adjustment_entries(
            workspace_id, staff_user_id, points,
            effective_month, source_key, source_hash, reason_code
          ) values (
            ${ctx.wsA.id}, ${trainer.userId}, -2.00,
            date '2025-12-01', ${randomUUID()}, 'pm-on-neg-hash', 'checkin_delay'
          )`;
        await tx`select app_private.p7_close_trainer_month(${ctx.wsA.id}, date '2025-12-01', null)`;

        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ctx.po.userId, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;
        await tx`select public.p7_set_basic_salary(${trainer.userId}, date '2025-12-01', 'Egypt', 500000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_point_value(${trainer.userId}, date '2025-12-01', 1000, 'EGP', 0, ${randomUUID()})`;
        await tx`set local role none`;
        const [negRow] = await tx`
          select state->>'total_minor' as total, state->'points'->>'incentive_minor' as inc, state->'points'->>'stopped_minor' as stop
          from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], date '2025-12-01')`;
        expect(negRow).toEqual({ total: '500000', inc: '0', stop: '2000' });

        // Review before point value change -> change point value -> stale: true
        await tx`set local role authenticated`;
        await tx`select public.p7_create_payroll_snapshot(${trainer.userId}, date '2025-12-01', ${randomUUID()})`;
        await tx`select public.p7_set_point_value(${trainer.userId}, date '2025-12-01', 2000, 'EGP', 1, ${randomUUID()})`;
        await tx`set local role none`;
        const [staleRow] = await tx`
          select state->'snapshot'->>'stale' as stale
          from app_private.p7_payroll_rows(array[${trainer.userId}]::uuid[], date '2025-12-01')`;
        expect(staleRow?.stale).toBe('true');

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('A-SQL-REVIEW #1: calls p7_close_trainer_due_months_run outside a transaction with two gyms (one failing, one valid) and closes the valid gym', async () => {
    const ctx = await clientContext();
    const failingWs = ctx.wsA.id;
    const validWs = ctx.wsB.id;
    const trigName = `zz_fail_close_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const fnName = `app_private.${trigName}_fn`;

    const [origPolicy] = await db`
      select trainer_same_month, rule_start_month from app_private.p7_pay_month_policy where only_row`;

    try {
      await db`
        update app_private.p7_pay_month_policy
        set trainer_same_month = true, rule_start_month = date '2025-12-01'
        where only_row`;
      await db`
        update public.workspaces set created_at = timestamptz '2025-12-01T00:00:00Z'
        where id in (${failingWs}, ${validWs})`;

      await db.unsafe(`
        create function ${fnName}() returns trigger language plpgsql as $$
        begin
          if new.workspace_id = '${failingWs}'::uuid then
            raise exception 'synthetic_gym_close_failure';
          end if;
          return new;
        end $$;
        create trigger ${trigName}
          before insert on public.p7_trainer_month_closings
          for each row execute function ${fnName}();
      `);

      // Call the procedure OUTSIDE a transaction (commits per gym+month)
      await db`call app_private.p7_close_trainer_due_months_run(date '2026-01-01')`;

      const [res] = await db`
        select
          exists(select 1 from public.p7_trainer_month_closings where workspace_id = ${failingWs} and effective_month = date '2025-12-01') as failing_closed,
          exists(select 1 from public.p7_trainer_month_closings where workspace_id = ${validWs} and effective_month = date '2025-12-01') as valid_closed`;
      expect(res).toEqual({ failing_closed: false, valid_closed: true });
    } finally {
      await db.unsafe(`
        drop trigger if exists ${trigName} on public.p7_trainer_month_closings;
        drop function if exists ${fnName}();
      `);
      await db.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from public.p7_trainer_month_closings where workspace_id in (${failingWs}, ${validWs}) and effective_month = date '2025-12-01'`;
      });
      await db`
        update app_private.p7_pay_month_policy
        set trainer_same_month = ${origPolicy!.trainer_same_month},
            rule_start_month = ${origPolicy!.rule_start_month}
        where only_row`;
    }
  });
});
