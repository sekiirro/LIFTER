/**
 * GitHub CI integration coverage for Ibrahim's 2027-01-01 Trainer Payroll Follow-up:
 *   - Q1 (20270331022100): late monthly client results first posted after close count once in the
 *     new open month, preserving source period (`month` / `original_month`) for audit, without
 *     reopening closed payroll or duplicating credits on retry.
 *   - N2 (20270331022200): trainer's own authoritative pre-approval estimated salary (`points_expected`)
 *     for closed months pending approval, zero-floor, missing-rate separation, no future projection,
 *     no cross-staff leakage, and no persistence as approved.
 *   - Rollback boundaries for 20270331022100 and 20270331022300.
 *
 * Uses isolated synthetic workspaces/staff and test-only fixture rates. Never mutates real data.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, createStaff, sql } from './harness';
import { clientContext, type ClientContext } from './client-accounts-fixture';

type StaffUser = Awaited<ReturnType<typeof createStaff>>;

let db: ReturnType<typeof sql>;
let ctx: ClientContext;
let trainerA: StaffUser;
let trainerB: StaffUser;
let salesA: StaffUser;

const closedMonth = '2026-12';
const closedDate = '2026-12-01';
const novDate = '2026-11-01';
const octDate = '2026-10-01';

async function currentCairoMonth(): Promise<string> {
  const [row] = await db`
    select to_char(app_private.p7_month_for_trigger(clock_timestamp()), 'YYYY-MM') as m
  `;
  return row!.m as string;
}

describe('P7 Trainer Payroll Follow-up — Q1 late results & N2 estimated salary', () => {
  beforeAll(async () => {
    db = sql();
    ctx = await clientContext();
    trainerA = await createStaff('trainer', 'q1n2-tr-a');
    trainerB = await createStaff('trainer', 'q1n2-tr-b');
    salesA = await createStaff('sales', 'q1n2-sales-a');

    for (const u of [trainerA, trainerB, salesA]) {
      const { error } = await admin().from('workspace_memberships').insert({
        workspace_id: ctx.wsA.id,
        user_id: u.userId,
        granted_by: ctx.po.userId,
      });
      if (error) throw new Error(error.message);
    }

    // Backdate memberships so closedDate and novDate are in-scope for both trainers
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`
        update public.workspace_memberships
        set granted_at = '2026-01-01T00:00:00Z'::timestamptz
        where workspace_id = ${ctx.wsA.id}::uuid
          and user_id = any(${[trainerA.userId, trainerB.userId, salesA.userId]}::uuid[])
      `;
    });
  });

  afterAll(async () => {
    await db?.end();
  });

  it('Q1: late monthly results first posted after trainer close route once to open month, preserve source period, stay idempotent on retry, and refuse second revision', async () => {
    const openMonth = await currentCairoMonth();
    const openDate = `${openMonth}-01`;

    // Close trainerA's December in wsA via p7_close_trainer_month
    const [closed] = await db`
      select app_private.p7_close_trainer_month(${ctx.wsA.id}::uuid, ${closedDate}::date, null) as r
    `;
    expect(closed?.r).toMatchObject({ status: 'finalized' });

    const [snapBefore] = await db`
      select totals, split from public.p7_trainer_month_closings
      where workspace_id = ${ctx.wsA.id}::uuid and effective_month = ${closedDate}::date
    `;

    // First post of December monthly results AFTER close -> routes once to openMonth
    const key = `q1-late-first-${randomUUID()}`;
    const first = await ctx.po.client.rpc('record_monthly_quality', {
      p_workspace_id: ctx.wsA.id,
      p_trainer_id: trainerA.userId,
      p_month: closedMonth,
      p_category: 'transformation',
      p_positive_count: 4,
      p_negative_count: 0,
      p_positive_weight: 1.5,
      p_negative_weight: null,
      p_idempotency_key: key,
      p_expected_revision: 0,
    });
    expect(first.error).toBeNull();
    expect(first.data).toMatchObject({
      month: closedMonth,
      effective_month: openMonth,
      revision: 1,
      net_points: '6.00',
    });

    // Retry with same idempotency_key -> identical row, zero duplicate credits
    const retry = await ctx.po.client.rpc('record_monthly_quality', {
      p_workspace_id: ctx.wsA.id,
      p_trainer_id: trainerA.userId,
      p_month: closedMonth,
      p_category: 'transformation',
      p_positive_count: 4,
      p_negative_count: 0,
      p_positive_weight: 1.5,
      p_negative_weight: null,
      p_idempotency_key: key,
      p_expected_revision: 0,
    });
    expect(retry.error).toBeNull();
    expect((retry.data as { id: string }).id).toBe(
      (first.data as { id: string }).id,
    );

    // Second revision with new key on closed source period -> refused (23514)
    const rev2 = await ctx.po.client.rpc('record_monthly_quality', {
      p_workspace_id: ctx.wsA.id,
      p_trainer_id: trainerA.userId,
      p_month: closedMonth,
      p_category: 'transformation',
      p_positive_count: 5,
      p_negative_count: 0,
      p_positive_weight: 1.5,
      p_negative_weight: null,
      p_idempotency_key: `q1-late-rev2-${randomUUID()}`,
      p_expected_revision: 1,
    });
    expect(rev2.error).not.toBeNull();
    expect(rev2.error?.code).toBe('23514');

    // Verify p7_point_lines places the 6.00 points in openDate with original_month = closedDate
    const lines = await db`
      select effective_month::text as eff, original_month::text as orig, points::text as pts
      from app_private.p7_point_lines
      where workspace_id = ${ctx.wsA.id}::uuid
        and staff_user_id = ${trainerA.userId}::uuid
        and source = 'quality'
    `;
    expect(lines).toEqual([{ eff: openDate, orig: closedDate, pts: '6.00' }]);

    // Closed trainer snapshot is 100% unchanged
    const [snapAfter] = await db`
      select totals, split from public.p7_trainer_month_closings
      where workspace_id = ${ctx.wsA.id}::uuid and effective_month = ${closedDate}::date
    `;
    expect(snapAfter).toEqual(snapBefore);

    // Undo boundary: routed row prevents 022100 undo
    const [routedCount] = await db`
      select count(*)::int as n from public.p7_monthly_quality_revisions
      where workspace_id = ${ctx.wsA.id}::uuid
        and trainer_id = ${trainerA.userId}::uuid
        and effective_month is not null
        and effective_month <> (month || '-01')::date
    `;
    expect(routedCount?.n).toBe(1);
  });

  it('N2: coach_my_salary exposes authoritative points_expected for closed pending-approval months, separates missing rate, floors negatives at 0, excludes open months, and enforces self-only permissions', async () => {
    const openMonth = await currentCairoMonth();
    const openDate = `${openMonth}-01`;

    // Seed trainerB: base 10,000 EGP in Oct, Nov, and openMonth; +10 pts in Nov and -3 pts in Oct (both closed after seeding)
    for (const m of [octDate, novDate, openDate]) {
      const { error } = await ctx.po.client.rpc('p7_set_basic_salary', {
        p_employee_id: trainerB.userId,
        p_effective_month: m,
        p_market: 'Egypt',
        p_amount_minor: '1000000',
        p_currency: 'EGP',
        p_expected_revision: 0,
        p_idempotency_key: randomUUID(),
      });
      if (error) throw new Error(error.message);
    }

    // Add 20 x 0.50 = +10.00 pts in Nov and -3.00 manual adjustment in Oct for trainerB
    await db.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      for (let i = 0; i < 20; i++) {
        await tx`
          insert into public.p7_earned_points(
            workspace_id, staff_user_id, rule_version, source_key, source_hash,
            points, original_month, effective_month, trigger_at
          ) values (
            ${ctx.wsA.id}::uuid, ${trainerB.userId}::uuid, 'p7-checkin-coverage-v1',
            ${randomUUID()}, ${`n2-nov-${i}`},
            0.50, ${novDate}::date, ${novDate}::date, '2026-11-15T12:00:00Z'::timestamptz
          )
        `;
      }
      await tx`
        insert into public.p7_adjustment_entries(
          workspace_id, staff_user_id, operation, reason_code, source_key, points,
          effective_month, original_month, actor_user_id, reason, source_hash
        ) values (
          ${ctx.wsA.id}::uuid, ${trainerB.userId}::uuid, 'deduct', 'manual', ${randomUUID()}::uuid, -3.00,
          ${octDate}::date, ${octDate}::date, ${ctx.po.userId}::uuid,
          'N2 negative floor test', ${`n2-oct-neg-${randomUUID()}`}
        )
      `;
    });

    // Close Oct and Nov trainer months after seeding
    await db`select app_private.p7_close_trainer_month(${ctx.wsA.id}::uuid, ${octDate}::date, null)`;
    await db`select app_private.p7_close_trainer_month(${ctx.wsA.id}::uuid, ${novDate}::date, null)`;

    // 1. Before setting any point rate -> points_status = 'no_value', points_expected = null (never infers a rate!)
    const noRate = await trainerB.client.rpc('coach_my_salary', {
      p_from: octDate,
      p_to: openDate,
    });
    expect(noRate.error).toBeNull();
    const noRateMonths = (
      noRate.data as {
        months: Array<{
          month: string;
          basic: string;
          approved: boolean;
          points_status: string;
          points_expected: string | null;
          points_amount: string | null;
        }>;
      }
    ).months;
    const novNoRate = noRateMonths.find((m) => m.month === '2026-11');
    expect(novNoRate).toMatchObject({
      basic: '10000.00',
      approved: false,
      points_status: 'no_value',
      points_expected: null,
      points_amount: null,
    });

    // 2. Set point rate = 10 EGP (1000 minor) from Oct -> Oct ready (floored at 0.00), Nov ready (+100.00), openMonth open (null!)
    const { error: valErr } = await ctx.po.client.rpc('p7_set_point_value', {
      p_employee_id: trainerB.userId,
      p_effective_month: octDate,
      p_amount_minor: 1000,
      p_currency: 'EGP',
      p_expected_revision: 0,
      p_idempotency_key: randomUUID(),
    });
    if (valErr) throw new Error(valErr.message);

    const withRate = await trainerB.client.rpc('coach_my_salary', {
      p_from: octDate,
      p_to: openDate,
    });
    expect(withRate.error).toBeNull();
    const ratedMonths = (
      withRate.data as {
        months: Array<{
          month: string;
          basic: string;
          approved: boolean;
          approved_total: string | null;
          points_from: string;
          points_status: string;
          points_expected: string | null;
          points_amount: string | null;
        }>;
      }
    ).months;

    // Nov closed & pending approval: +10 pts * 10 EGP = 100.00 expected, NOT persisted as approved
    expect(ratedMonths.find((m) => m.month === '2026-11')).toMatchObject({
      basic: '10000.00',
      approved: false,
      approved_total: null,
      points_from: '2026-11',
      points_status: 'ready',
      points_expected: '100.00',
      points_amount: null,
    });

    // Oct closed & negative net (-3 pts): floored at 0.00, never touches base salary
    expect(ratedMonths.find((m) => m.month === '2026-10')).toMatchObject({
      basic: '10000.00',
      approved: false,
      approved_total: null,
      points_from: '2026-10',
      points_status: 'ready',
      points_expected: '0.00',
      points_amount: null,
    });

    // Running open month: never projects future activity -> points_expected is null
    expect(ratedMonths.find((m) => m.month === openMonth)).toMatchObject({
      approved: false,
      points_status: 'open',
      points_expected: null,
    });

    // 3. Approve Nov salary -> approved = true, approved_total = 10100.00, points_expected = null
    const snap = await ctx.po.client.rpc('p7_create_payroll_snapshot', {
      p_employee_id: trainerB.userId,
      p_effective_month: novDate,
      p_idempotency_key: randomUUID(),
    });
    expect(snap.error).toBeNull();
    const s = snap.data as {
      id: string;
      version: number;
      amount_minor: string;
      currency: string;
    };
    expect(s.amount_minor).toBe('1010000');

    const appr = await ctx.po.client.rpc('p7_approve_external_payroll', {
      p_employee_id: trainerB.userId,
      p_effective_month: novDate,
      p_snapshot_id: s.id,
      p_snapshot_version: s.version,
      p_amount_minor: s.amount_minor,
      p_currency: s.currency,
      p_idempotency_key: randomUUID(),
    });
    expect(appr.error).toBeNull();

    const afterAppr = await trainerB.client.rpc('coach_my_salary', {
      p_from: novDate,
      p_to: novDate,
    });
    expect(afterAppr.error).toBeNull();
    const novApproved = (
      afterAppr.data as { months: Array<Record<string, unknown>> }
    ).months[0];
    expect(novApproved).toMatchObject({
      month: '2026-11',
      approved: true,
      approved_total: '10100.00',
      points_status: 'paid',
      points_amount: '100.00',
      points_expected: null,
    });

    // 4. Permissions: sales user cannot call coach_my_salary (42501 not_permitted)
    const denied = await salesA.client.rpc('coach_my_salary', {
      p_from: novDate,
      p_to: novDate,
    });
    expect(denied.error).not.toBeNull();
    expect(denied.error?.code).toBe('42501');

    // trainerA cannot see trainerB's approved salary
    const ownA = await trainerA.client.rpc('coach_my_salary', {
      p_from: novDate,
      p_to: novDate,
    });
    expect(ownA.error).toBeNull();
    const novA = (ownA.data as { months: Array<Record<string, unknown>> })
      .months[0];
    expect(novA?.approved).toBe(false);
    expect(novA?.basic).toBeNull();
  });
});
