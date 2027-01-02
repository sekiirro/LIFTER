/**
 * GitHub CI integration coverage for T01-pay-month machinery (20270331021600, rule OFF).
 * Does NOT require 20270331021700_p7_trainer_pay_month_activate.sql (safe for turn 38).
 * Tests requiring 021700 (rule ON + hourly cron job) live in p7-trainer-pay-month-on.test.ts.
 *
 * Contract: C:/workspace/LIFTER-TP/runs/T01-pay-month/CONTRACT.md (v2) + A-REVIEW.md.
 * All tests use isolated synthetic workspaces/staff inside rolled-back transactions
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
        ${wsId}, ${staffId}, ${ruleVersion}, ${randomUUID()}, ${`pay-month-off-${i}`},
        ${pointsEach}, ${month}::date, ${month}::date,
        (${month}::date::timestamp + interval '10 days') at time zone 'Africa/Cairo'
      )`;
  }
}

describe('P7 Trainer Pay Month — 20270331021600 machinery (rule OFF, turn 38)', () => {
  it('installs policy, immutable trainer closing table, helpers, and PO-only preflight', async () => {
    const [cat] = await db`
      select
        to_regclass('app_private.p7_pay_month_policy')::text as policy_tbl,
        to_regclass('public.p7_trainer_month_closings')::text as closings_tbl,
        to_regprocedure('app_private.p7_points_month_of(uuid,date)')::text as fwd_fn,
        to_regprocedure('app_private.p7_salary_month_of(uuid,date)')::text as rev_fn,
        to_regprocedure('app_private.p7_points_pay_for_salary(uuid[],date)')::text as sal_fn,
        to_regprocedure('app_private.p7_close_trainer_month(uuid,date,uuid)')::text as close_fn,
        to_regprocedure('app_private.p7_close_trainer_due_months_run(date)')::text as proc_fn,
        to_regprocedure('public.po_pay_month_preflight()')::text as preflight_fn,
        (select rule_start_month::text from app_private.p7_pay_month_policy where only_row) as rule_start_month`;
    expect(cat).toEqual({
      policy_tbl: 'app_private.p7_pay_month_policy',
      closings_tbl: 'p7_trainer_month_closings',
      fwd_fn: 'app_private.p7_points_month_of(uuid,date)',
      rev_fn: 'app_private.p7_salary_month_of(uuid,date)',
      sal_fn: 'app_private.p7_points_pay_for_salary(uuid[],date)',
      close_fn: 'app_private.p7_close_trainer_month(uuid,date,uuid)',
      proc_fn: 'app_private.p7_close_trainer_due_months_run(date)',
      preflight_fn: 'po_pay_month_preflight()',
      rule_start_month: '2026-12-01',
    });
  });

  it('rule OFF: preserves M-1 / P+1 mapping, real points pay, unapproved snapshot watermark (stale: false), and legacy approval without points_rule', async () => {
    const ctx = await clientContext();
    const trainer = await createMember(
      'trainer',
      'pm-off-t',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const sales = await createMember(
      'sales',
      'pm-off-s',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const rollback = new Error('rollback');

    await expect(
      db.begin(async (tx) => {
        await tx`update app_private.p7_pay_month_policy set trainer_same_month = false where only_row`;

        // Helper mapping under OFF: both roles stay M-1 / P+1
        const [map] = await tx`
          select
            app_private.p7_points_month_of(${trainer.userId}, date '2025-11-01')::text as t_fwd,
            app_private.p7_salary_month_of(${trainer.userId}, date '2025-10-01')::text as t_rev,
            app_private.p7_points_month_of(${sales.userId}, date '2025-11-01')::text as s_fwd,
            app_private.p7_salary_month_of(${sales.userId}, date '2025-10-01')::text as s_rev`;
        expect(map).toEqual({
          t_fwd: '2025-10-01',
          t_rev: '2025-11-01',
          s_fwd: '2025-10-01',
          s_rev: '2025-11-01',
        });

        // Real points (5.00 trainer, 4.00 sales) in Oct 2025 + workspace close + real point value (1000 minor = 10 EGP)
        await seedEarnedPoints(
          tx,
          ctx.wsA.id,
          trainer.userId,
          '2025-10-01',
          10,
          0.5,
        );
        await seedEarnedPoints(
          tx,
          ctx.wsA.id,
          sales.userId,
          '2025-10-01',
          8,
          0.5,
        );
        await tx`select app_private.p7_close_month(${ctx.wsA.id}, date '2025-10-01', null)`;

        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ctx.po.userId, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;
        await tx`select public.p7_set_basic_salary(${trainer.userId}, date '2025-11-01', 'Egypt', 500000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_basic_salary(${sales.userId}, date '2025-11-01', 'Egypt', 400000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_point_value(${trainer.userId}, date '2025-10-01', 1000, 'EGP', 0, ${randomUUID()})`;
        await tx`select public.p7_set_point_value(${sales.userId}, date '2025-10-01', 1000, 'EGP', 0, ${randomUUID()})`;

        const [tSnap] =
          await tx`select public.p7_create_payroll_snapshot(${trainer.userId}, date '2025-11-01', ${randomUUID()}) as res`;
        const [sSnap] =
          await tx`select public.p7_create_payroll_snapshot(${sales.userId}, date '2025-11-01', ${randomUUID()}) as res`;
        expect(tSnap?.res.amount_minor).toBe('505000');
        expect(sSnap?.res.amount_minor).toBe('404000');

        await tx`set local role none`;
        const offRows = await tx`
          select employee_id, state->>'total_minor' as total_minor, state->'snapshot'->>'stale' as stale
          from app_private.p7_payroll_rows(array[${trainer.userId}, ${sales.userId}]::uuid[], date '2025-11-01')`;
        const byId = Object.fromEntries(offRows.map((r) => [r.employee_id, r]));
        expect(byId[trainer.userId]).toEqual({
          employee_id: trainer.userId,
          total_minor: '505000',
          stale: 'false',
        });
        expect(byId[sales.userId]).toEqual({
          employee_id: sales.userId,
          total_minor: '404000',
          stale: 'false',
        });

        // Approve both under rule OFF: lineage stays legacy (no points_rule / points_month added)
        await tx`set local role authenticated`;
        await tx`
          select public.p7_approve_external_payroll(
            ${trainer.userId}, date '2025-11-01', (${tSnap?.res.id})::uuid, 1, 505000, 'EGP', ${randomUUID()}
          )`;
        await tx`
          select public.p7_approve_external_payroll(
            ${sales.userId}, date '2025-11-01', (${sSnap?.res.id})::uuid, 1, 404000, 'EGP', ${randomUUID()}
          )`;

        await tx`set local role none`;
        const [tLin] =
          await tx`select lineage from public.p7_payroll_snapshots where id = (${tSnap?.res.id})::uuid`;
        const [sLin] =
          await tx`select lineage from public.p7_payroll_snapshots where id = (${sSnap?.res.id})::uuid`;
        expect(tLin?.lineage.points_rule).toBeUndefined();
        expect(sLin?.lineage.points_rule).toBeUndefined();

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('preflight: blocks on a running stranded month (even with net 0 and no value) and returns rule_start_month and will_close', async () => {
    const ctx = await clientContext();
    const trainer = await createMember(
      'trainer',
      'pm-pf-t',
      ctx.wsA.id,
      ctx.po.userId,
    );
    const rollback = new Error('rollback');

    await expect(
      db.begin(async (tx) => {
        await tx`update app_private.p7_pay_month_policy set trainer_same_month = false where only_row`;
        const [cur] =
          await tx`select app_private.p7_month_for_trigger(statement_timestamp())::text as cur_month`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ctx.po.userId, role: 'authenticated' })}, true)`;
        await tx`set local role authenticated`;

        // Approve current running month under old rule (no value) -> stranded running month blocks activation (A-REVIEW #4)
        await tx`select public.p7_set_basic_salary(${trainer.userId}, ${cur!.cur_month}::date, 'Egypt', 500000, 'EGP', 0, ${randomUUID()})`;
        const [snap] =
          await tx`select public.p7_create_payroll_snapshot(${trainer.userId}, ${cur!.cur_month}::date, ${randomUUID()}) as res`;
        await tx`
          select public.p7_approve_external_payroll(
            ${trainer.userId}, ${cur!.cur_month}::date, (${snap?.res.id})::uuid, 1, 500000, 'EGP', ${randomUUID()}
          )`;

        const [pf] = await tx`select public.po_pay_month_preflight() as res`;
        expect(pf?.res.status).toBe('ok');
        expect(pf?.res.rule_start_month).toBe('2026-12-01');
        expect(Array.isArray(pf?.res.will_close)).toBe(true);
        const hit = (
          pf?.res.rows as Array<{
            employee_id: string;
            kind: string;
            blocks: boolean;
          }>
        ).find(
          (r) => r.employee_id === trainer.userId && r.kind === 'stranded_a',
        );
        expect(hit?.blocks).toBe(true);

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });

  it('p7_close_trainer_month is idempotent, records line-only trainers in covered_trainers, and enforces append-only immutability', async () => {
    const ctx = await clientContext();
    const lineOnlyTrainer = await createMember(
      'trainer',
      'pm-line-only',
      ctx.wsB.id,
      ctx.po.userId,
    );
    const rollback = new Error('rollback');

    await expect(
      db.begin(async (tx) => {
        await seedEarnedPoints(
          tx,
          ctx.wsA.id,
          lineOnlyTrainer.userId,
          '2025-12-01',
          2,
          0.5,
        );
        const [cl1] =
          await tx`select app_private.p7_close_trainer_month(${ctx.wsA.id}, date '2025-12-01', null) as res`;
        const [cl2] =
          await tx`select app_private.p7_close_trainer_month(${ctx.wsA.id}, date '2025-12-01', null) as res`;
        expect(cl1?.res.status).toBe('finalized');
        expect(cl1?.res.closing_id).toBe(cl2?.res.closing_id);

        const [cov] = await tx`
          select ${lineOnlyTrainer.userId}::uuid = any(covered_trainers) as has_line_only
          from public.p7_trainer_month_closings
          where workspace_id = ${ctx.wsA.id} and effective_month = date '2025-12-01'`;
        expect(cov?.has_line_only).toBe(true);

        await expect(
          tx`delete from public.p7_trainer_month_closings where workspace_id = ${ctx.wsA.id} and effective_month = date '2025-12-01'`,
        ).rejects.toThrow(/p7_ledger_immutable/);

        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
});
