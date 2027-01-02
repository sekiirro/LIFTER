import { randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym, PLATFORM_OWNER } from './owner-gym-fixture';

/** A coach's own salary in one call (20270331010300): the same figures as the three functions it replaces. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
type Tx = TransactionSql;
type Month = Record<string, unknown> & { month: string; status: string };

const undo = new Error('undo');
const inRollback = (fn: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
const as = async (tx: Tx, user: string | null) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${user ? JSON.stringify({ sub: user, role: 'authenticated' }) : ''}, true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
};
const salary = async (tx: Tx) =>
  (await tx`select public.coach_my_salary('2026-01-01', '2026-12-01') as j`)[0]!
    .j as { months: Month[] };
const refused = (tx: Tx) =>
  tx
    .savepoint(
      (s) => s`select public.coach_my_salary('2026-12-01', '2026-12-01')`,
    )
    .then(
      () => null,
      (e: { code: string }) => e.code,
    );
const money = (minor: string | null) =>
  minor === null ? null : (Number(minor) / 100).toFixed(2);

/** A salary, a bonus and a deduction for Karim in November. */
async function paid(tx: Tx) {
  await tx.unsafe('set local session_replication_role = replica');
  await tx`delete from public.p7_salary_revisions where employee_id = ${KARIM}`;
  await tx`delete from public.p7_monetary_payroll_inputs where employee_id = ${KARIM}`;
  await tx`insert into public.p7_salary_revisions ${tx({
    employee_id: KARIM,
    effective_month: '2026-11-01',
    revision: 1,
    amount_minor: 500000,
    currency: 'EGP',
    market: 'Egypt',
    actor_id: OWNER,
    idempotency_key: randomUUID(),
    request_hash: 'x',
  })}`;
  for (const [category, amount] of [
    ['incentive', 25000],
    ['deduction', 10000],
  ] as const)
    await tx`insert into public.p7_monetary_payroll_inputs ${tx({
      employee_id: KARIM,
      effective_month: '2026-11-01',
      category,
      amount_minor: amount,
      currency: 'EGP',
      reason: 'test',
      reason_ref: randomUUID(),
      actor_id: OWNER,
      idempotency_key: randomUUID(),
      request_hash: 'x',
    })}`;
  await tx.unsafe('set local session_replication_role = origin');
}

describe('a coach’s own salary', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('says what the three functions say, month by month, newest first', async () => {
    await inRollback(async (tx) => {
      await paid(tx);
      await as(tx, KARIM);
      const { months } = await salary(tx);
      expect(months.map((m) => m.month)).toEqual(
        Array.from(
          { length: 12 },
          (_, i) => `2026-${String(12 - i).padStart(2, '0')}`,
        ),
      );
      for (const m of months) {
        const day = `${m.month}-01`;
        const [pay] =
          await tx`select * from public.p7_get_own_compensation(${KARIM}, ${day}::date)`;
        const [own] =
          await tx`select public.trainer_self_payroll(${GYM}, ${day}::date) as j, public.my_salary_adjustments(${day}::date) as a`;
        expect([
          m.status,
          m.basic,
          m.approved_total,
          m.incentives,
          m.deductions,
          m.adjustments,
        ]).toEqual([
          'ok',
          pay!.basic_salary_amount,
          pay!.approved_snapshot_total,
          money(own!.j.incentive_total_minor),
          money(own!.j.deduction_total_minor),
          own!.a.adjustments,
        ]);
      }
      const nov = months.find((m) => m.month === '2026-11')!;
      expect([nov.basic, nov.incentives, nov.deductions]).toEqual([
        '5000.00',
        '250.00',
        '100.00',
      ]);
    });
  });

  /** November approved before the rule: it froze October's points. */
  async function approvedBefore(tx: Tx) {
    await paid(tx);
    await tx.unsafe('set local session_replication_role = replica');
    await tx`delete from public.p7_payroll_approvals where employee_id = ${KARIM}`;
    const lineage = tx.json({
      points: { points_month: '2026-10-01', incentive_minor: '20000' },
    });
    const [snapshot] = await tx<{ id: string }[]>`
      insert into public.p7_payroll_snapshots (employee_id, effective_month, version, salary_revision_id,
        amount_minor, currency, inputs_watermark, lineage, actor_id, idempotency_key, request_hash)
      select ${KARIM}, '2026-11-01', 99, r.id, 535000, 'EGP', 'x', ${lineage}, ${OWNER}, ${randomUUID()}, 'x'
      from public.p7_salary_revisions r where r.employee_id = ${KARIM} returning id`;
    await tx`insert into public.p7_payroll_approvals (employee_id, effective_month, snapshot_id, snapshot_version,
      amount_minor, currency, actor_id, idempotency_key, request_hash, approved_at)
      values (${KARIM}, '2026-11-01', ${snapshot!.id}, 99, 535000, 'EGP', ${OWNER}, ${randomUUID()}, 'x', '2026-11-30T23:30:00Z')`;
    await tx.unsafe('set local session_replication_role = origin');
  }
  const month = (months: Month[], m: string) =>
    months.find((x) => x.month === m)!;

  it('says which points a salary takes, and the day it was marked as paid', async () => {
    await inRollback(async (tx) => {
      await approvedBefore(tx);
      await tx`update app_private.p7_pay_month_policy set trainer_same_month = false`;
      await as(tx, KARIM);
      const off = (await salary(tx)).months;
      expect(month(off, '2026-12').points_from).toBe('2026-11');
      expect(month(off, '2026-11')).toMatchObject({
        points_from: '2026-10',
        points_status: 'paid',
        marked_paid_on: '2026-12-01',
      });

      await tx.unsafe('reset role');
      await tx`update app_private.p7_pay_month_policy set trainer_same_month = true`;
      await as(tx, KARIM);
      const on = (await salary(tx)).months;
      expect(month(on, '2026-12')).toMatchObject({
        points_from: '2026-12',
        approved: false,
        points_amount: null,
        marked_paid_on: null,
      });
      expect(month(on, '2026-11')).toMatchObject({ points_from: '2026-10' });
      expect(month(on, '2026-10')).toMatchObject({ points_from: '2026-09' });

      const [points] = await tx<
        { j: { months: Array<{ salary_month: string | null }> } }[]
      >`select public.coach_my_points('2026-10-01', '2026-12-01') as j`;
      expect(points!.j.months.map((m) => m.salary_month)).toEqual([
        '2026-11',
        null,
        '2026-12',
      ]);
    });
  });

  it('gives the owner each coach’s own points month and leaves sales as they were', async () => {
    await inRollback(async (tx) => {
      await tx.unsafe('reset role');
      const read = async () => {
        await as(tx, PLATFORM_OWNER);
        const [r] = await tx<
          {
            j: {
              coach?: Record<string, { points_month: string }>;
              points: Array<{ person: string }>;
              people: Array<{ id: string; role: string }>;
            };
          }[]
        >`select public.po_finance_people('2026-12-01') as j`;
        await tx.unsafe('reset role');
        const coaches = new Set(
          r!.j.people.filter((p) => p.role === 'trainer').map((p) => p.id),
        );
        return {
          coach: r!.j.coach ?? {},
          sales: JSON.stringify(
            r!.j.points.filter((p) => !coaches.has(p.person)),
          ),
        };
      };
      await tx`update app_private.p7_pay_month_policy set trainer_same_month = false`;
      const off = await read();
      await tx`update app_private.p7_pay_month_policy set trainer_same_month = true`;
      const on = await read();
      expect(off.coach[KARIM]!.points_month).toBe('2026-11');
      expect(on.coach[KARIM]!.points_month).toBe('2026-12');
      expect(on.sales).toBe(off.sales);

      /* November is before the rule's first month: the gym's own job closes it, two months on. */
      await tx`update app_private.p7_pay_month_policy set rule_start_month = '2026-12-01'`;
      await as(tx, PLATFORM_OWNER);
      const [nov] = await tx<
        { j: { coach: Record<string, { closes_on: string }> }; d: string }[]
      >`select public.po_finance_people('2026-11-01') as j, public.po_trainer_same_month('2026-11-01')::text as d`;
      expect([nov!.j.coach[KARIM]!.closes_on, nov!.d]).toEqual([
        '2027-01-01',
        '2027-01-01',
      ]);
    });
  });

  it('opens for a working coach only', async () => {
    await inRollback(async (tx) => {
      for (const who of [OWNER, null]) {
        await as(tx, who);
        expect(await refused(tx)).toBe('42501');
      }
      await tx.unsafe('reset role');
      await tx.unsafe('set local session_replication_role = replica');
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${OWNER} where user_id = ${KARIM}`;
      await as(tx, KARIM);
      expect(await refused(tx)).toBe('42501');
    });
  });
});
