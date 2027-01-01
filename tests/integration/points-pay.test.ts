import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, createStaff, sql } from './harness';
import { clientContext } from './registration-approval-fixture';

/** Points and pay, as approved by the platform owner on 2026-12-25. Everything goes through the real functions as real people. */
const db = sql();
type Ctx = Awaited<ReturnType<typeof clientContext>>;
let f: Ctx;
let salesB: Awaited<ReturnType<typeof createStaff>>;
let last: string, now: string, next: string, older: string;
afterAll(async () => {
  await db.end();
  await admin().auth.admin.deleteUser(salesB.userId);
});
beforeAll(async () => {
  f = await clientContext();
  salesB = await createStaff('sales', 'points-pay-b');
  const [m] =
    await db`select to_char(t,'YYYY-MM-DD') as now, to_char(t - interval '1 month','YYYY-MM-DD') as last,
    to_char(t - interval '2 month','YYYY-MM-DD') as older, to_char(t + interval '1 month','YYYY-MM-DD') as next
    from (select app_private.p7_month_for_trigger(now())::timestamp as t) x`;
  ({ now, last, next, older } = m as unknown as Record<string, string> & {
    now: string;
    last: string;
    next: string;
    older: string;
  });
});

const po = async (name: string, args: Record<string, unknown>) => {
  const r = await f.po.client.rpc(name, args);
  if (r.error)
    throw new Error(
      `${r.error.message}${r.error.details ? ` ${r.error.details}` : ''}`,
    );
  return r.data as never;
};
type Row = {
  total_minor: string | null;
  blocked: string | null;
  salary: { amount_minor: string } | null;
  inputs: { reason: string | null }[];
  snapshot: {
    id: string;
    version: number;
    amount_minor: string;
    stale: boolean;
  } | null;
  points: {
    status: string;
    net: string;
    incentive_minor: string;
    stopped_minor: string;
    value_minor: string | null;
    waits: string[];
    older: { month: string; amount_minor: string }[];
  } | null;
};
const row = async (who: string, month = now) =>
  (
    (await po('po_payroll_month', {
      p_month: month,
      p_employee_ids: [who],
    })) as { rows: Row[] }
  ).rows[0]!;
const salary = (
  who: string,
  month = now,
  amount = '1400000',
  currency = 'EGP',
  rev = 0,
) =>
  po('p7_set_basic_salary', {
    p_employee_id: who,
    p_effective_month: month,
    p_market: currency === 'EGP' ? 'Egypt' : 'International',
    p_amount_minor: amount,
    p_currency: currency,
    p_expected_revision: rev,
    p_idempotency_key: randomUUID(),
  });
const value = (
  who: string,
  month: string,
  minor: number,
  rev = 0,
  currency = 'EGP',
) =>
  po('p7_set_point_value', {
    p_employee_id: who,
    p_effective_month: month,
    p_amount_minor: minor,
    p_currency: currency,
    p_expected_revision: rev,
    p_idempotency_key: randomUUID(),
  }) as Promise<{ status: string; earliest?: string }>;
const points = (ws: string, who: string, month: string, n: string) =>
  po('p7_post_point_adjustment', {
    p_workspace_id: ws,
    p_staff_user_id: who,
    p_operation: n.startsWith('-') ? 'deduct' : 'add',
    p_points: n,
    p_effective_month: month,
    p_original_entry_kind: null,
    p_original_entry_id: null,
    p_reason: 'Synthetic',
    p_idempotency_key: randomUUID(),
  }) as Promise<{
    status: string;
    effective_month: string;
    original_month: string;
  }>;
const close = (ws: string, month: string) =>
  po('p7_finalize_month', { p_workspace_id: ws, p_month: month }) as Promise<{
    status: string;
  }>;
const review = (who: string, month = now) =>
  po('p7_create_payroll_snapshot', {
    p_employee_id: who,
    p_effective_month: month,
    p_idempotency_key: randomUUID(),
  }) as Promise<{
    id: string;
    version: number;
    amount_minor: string;
    currency: string;
  }>;
const pay = (
  who: string,
  s: { id: string; version: number; amount_minor: string; currency: string },
  month = now,
) =>
  po('p7_approve_external_payroll', {
    p_employee_id: who,
    p_effective_month: month,
    p_snapshot_id: s.id,
    p_snapshot_version: s.version,
    p_amount_minor: s.amount_minor,
    p_currency: s.currency,
    p_idempotency_key: randomUUID(),
  });
/** They already worked there two months ago. */
const longAgo = (ws: string, who: string) =>
  db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.workspace_memberships set granted_at = now() - interval '100 days' where workspace_id=${ws} and user_id=${who}`;
  });

describe('points and pay', () => {
  /* The owner, 31 Dec 2026: a coach's December points are in December's salary, so these two pay last month with last month. */
  it('pays 14,000 + 11 x 100 = 15,100, only after closing, and never changes it afterwards', async () => {
    const who = f.trainerA.userId,
      ws = f.wsA.id;
    await longAgo(ws, who);
    await salary(who, last);
    expect(await row(who, last)).toMatchObject({
      total_minor: '1400000',
      points: null,
      blocked: null,
    });
    expect(await value(who, last, 10000)).toMatchObject({ status: 'ok' });
    await points(ws, who, last, '12.00');
    await points(ws, who, last, '-1.00');
    expect(await row(who, last)).toMatchObject({
      total_minor: '1400000',
      blocked: 'points_month_open',
      points: { status: 'waiting', net: '11.00', waits: [ws] },
    });
    await expect(review(who, last)).rejects.toThrow(/points_month_open/);

    expect(await close(ws, last)).toMatchObject({ status: 'finalized' });
    const [frozen] =
      await db`select totals->>${who} as total, split->${who} as split from public.p7_month_snapshots where workspace_id=${ws} and effective_month=${last}`;
    expect(frozen).toEqual({ total: '11.00', split: { [last]: '11.00' } });
    const first = await review(who, last);
    expect(first.amount_minor).toBe('1510000');

    // A new value after the review: that review can no longer be paid.
    await value(who, last, 20000, 1);
    expect((await row(who, last)).snapshot).toMatchObject({ stale: true });
    await expect(pay(who, first, last)).rejects.toThrow(
      /stale_payroll_snapshot/,
    );
    await value(who, last, 10000, 2);
    const s = await review(who, last);
    await pay(who, s, last);

    // Paid. Everything that could change it is refused, and it reads as it was approved.
    await expect(salary(who, last, '1600000', 'EGP', 1)).rejects.toThrow(
      /payroll_already_approved/,
    );
    await expect(review(who, last)).rejects.toThrow(/payroll_already_approved/);
    await expect(
      po('p7_post_monetary_payroll_input', {
        p_employee_id: who,
        p_effective_month: last,
        p_category: 'incentive',
        p_amount_minor: '50000',
        p_currency: 'EGP',
        p_reason_ref: randomUUID(),
        p_supersedes_input_id: null,
        p_idempotency_key: randomUUID(),
        p_reason: 'Late',
      }),
    ).rejects.toThrow(/payroll_already_approved/);
    expect(await value(who, last, 90000, 3)).toEqual({
      status: 'already_paid',
      earliest: now,
    });
    expect(await value(who, now, 30000)).toMatchObject({ status: 'ok' });
    expect(await row(who, last)).toMatchObject({
      total_minor: '1510000',
      blocked: null,
      points: {
        status: 'paid',
        net: '11.00',
        value_minor: '10000',
        incentive_minor: '110000',
      },
    });
    // The coach sees one amount and nothing about how it was made.
    const own = await f.trainerA.client.rpc('trainer_self_payroll', {
      p_workspace_id: ws,
      p_month: last,
    });
    expect(own.data).toMatchObject({
      points_incentive_minor: '110000',
      approved_total_minor: '1510000',
    });
    expect(JSON.stringify(own.data)).not.toMatch(/value|"10000"/);
  });

  it('never lets points below zero touch the base salary', async () => {
    const who = f.trainerB.userId,
      ws = f.wsB.id;
    await longAgo(ws, who);
    await salary(who, last);
    await value(who, last, 10000);
    await points(ws, who, last, '-2.50');
    await close(ws, last);
    expect(await row(who, last)).toMatchObject({
      total_minor: '1400000',
      points: {
        status: 'ready',
        net: '-2.50',
        incentive_minor: '0',
        stopped_minor: '25000',
      },
    });
    expect((await review(who, last)).amount_minor).toBe('1400000');
  });

  it('gives a late correction the value of its own month', async () => {
    const who = f.salesA.userId,
      ws = f.wsA.id;
    await longAgo(ws, who);
    await close(ws, older);
    await value(who, older, 10000);
    await value(who, now, 50000);
    const late = await points(ws, who, older, '1.00');
    expect(late).toMatchObject({
      status: 'ok',
      effective_month: now,
      original_month: older,
    });
    await points(ws, who, now, '2.00');
    const r = (await po('po_points_pay', {
      p_points_month: now,
      p_employee_ids: [who],
      p_trial_minor: null,
    })) as { rows: Row['points'][] };
    expect(r.rows[0]).toMatchObject({
      status: 'open',
      net: '3.00',
      incentive_minor: '110000',
      older: [{ month: older, amount_minor: '10000' }],
    });
    // Asking "what if" writes nothing.
    const trial = (await po('po_points_pay', {
      p_points_month: now,
      p_employee_ids: [who],
      p_trial_minor: 100000,
    })) as { rows: Row['points'][] };
    expect(trial.rows[0]).toMatchObject({ incentive_minor: '210000' });
    const [n] =
      await db`select count(*)::int as n from public.p7_point_values where employee_id=${who}`;
    expect(n!.n).toBe(2);
  });

  it('needs a written reason for every amount typed by hand', async () => {
    const who = f.trainerB.userId;
    await salary(who, now);
    const extra = (p_reason: string) =>
      po('p7_post_monetary_payroll_input', {
        p_employee_id: who,
        p_effective_month: now,
        p_category: 'incentive',
        p_amount_minor: '50000',
        p_currency: 'EGP',
        p_reason_ref: randomUUID(),
        p_supersedes_input_id: null,
        p_idempotency_key: randomUUID(),
        p_reason,
      });
    await expect(extra('  ')).rejects.toThrow(/payroll_reason_required/);
    await expect(extra('x'.repeat(501))).rejects.toThrow(
      /payroll_reason_required/,
    );
    await extra(' Eid gift ');
    expect((await row(who)).inputs).toMatchObject([{ reason: 'Eid gift' }]);
  });

  it('checks the currency of the salary the points are paid with', async () => {
    const who = salesB.userId;
    await salary(who, now);
    await salary(who, next, '90000', 'USD');
    expect(await value(who, last, 10000)).toMatchObject({ status: 'ok' });
    expect(await value(who, now, 10000)).toMatchObject({
      status: 'currency_mismatch',
      currency: 'USD',
    });
    expect(await value(who, last, 10000)).toMatchObject({ status: 'stale' });
  });

  it('survives two sessions at once: one value, one payment, and no point lost between closing and paying', async () => {
    const { userId: who } = f.salesA,
      ws = f.wsA.id;
    const twice = await Promise.all([
      value(who, next, 1000),
      value(who, next, 2000),
    ]);
    expect(twice.map((x) => x.status).sort()).toEqual(['ok', 'stale']);

    await salary(who);
    await points(ws, who, now, '1.00');
    // Last month is already closed in this workspace, so a point for it moves on by itself, with or without the salary being paid.
    const s = await review(who);
    const results = await Promise.allSettled([
      pay(who, s),
      pay(who, s),
      points(ws, who, last, '1.00'),
    ]);
    expect(
      results.slice(0, 2).filter((x) => x.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(results[2]).toMatchObject({
      status: 'fulfilled',
      value: { effective_month: now, original_month: last },
    });
    const [n] =
      await db`select count(*)::int as n from public.p7_payroll_approvals where employee_id=${who}`;
    expect(n!.n).toBe(1);
  });

  it('answers only the platform owner', async () => {
    const calls: [string, Record<string, unknown>][] = [
      ['po_payroll_month', { p_month: now, p_employee_ids: null }],
      [
        'po_points_pay',
        { p_points_month: last, p_employee_ids: null, p_trial_minor: null },
      ],
      [
        'p7_get_payroll_month',
        { p_employee_id: f.trainerA.userId, p_effective_month: now },
      ],
      [
        'p7_set_point_value',
        {
          p_employee_id: f.trainerA.userId,
          p_effective_month: now,
          p_amount_minor: 1,
          p_currency: 'EGP',
          p_expected_revision: 1,
          p_idempotency_key: randomUUID(),
        },
      ],
      ['po_person_points', { p_person: f.trainerA.userId, p_months: 6 }],
      ['po_team_read', {}],
      ['po_save_staff_looks', { p_looks: {}, p_only_missing: true }],
      ['po_claim_staff_invitation', { p_user_id: f.trainerA.userId }],
      ['po_staff_handover', { p_user_id: f.trainerA.userId }],
    ];
    for (const [name, args] of calls)
      for (const actor of [f.trainerA, f.salesA, f.woA]) {
        const r = await actor.client.rpc(name, args);
        expect(r.error?.code, `${name}`).toBe('42501');
        expect(r.data, name).toBeNull();
      }
    for (const actor of [f.po, f.trainerA, f.woA])
      expect(
        (await actor.client.from('p7_point_values').select('*')).error,
      ).not.toBeNull();
  });
});

describe('the Team page', () => {
  it('shows one history of points that adds up to what the salary says', async () => {
    const who = f.trainerA.userId;
    const r = (await po('po_person_points', {
      p_person: who,
      p_months: 6,
    })) as {
      events: { month: string; c: number }[];
      months: {
        month: string;
        net: number;
        closed: boolean;
        pay: { status: string; incentive_minor: string } | null;
      }[];
      value_from: string;
    };
    expect(r.months).toHaveLength(6);
    const m = r.months.find((x) => x.month === last.slice(0, 7))!;
    expect(m).toMatchObject({
      net: 1100,
      closed: true,
      pay: { status: 'paid', incentive_minor: '110000' },
    });
    for (const x of r.months)
      expect(
        r.events
          .filter((e) => e.month === x.month)
          .reduce((n, e) => n + e.c, 0),
      ).toBe(x.net);
    expect(r.value_from).toBe(now.slice(0, 7));
  });

  it('keeps a chosen look, and refuses anything that is not a drawing', async () => {
    const who = f.trainerA.userId,
      look = {
        head: 'Pomp',
        face: 'Cheeky',
        body: 'Hoodie',
        skin: 1,
        hair: 0,
        wear: 0,
        ground: 3,
      };
    const save = (l: unknown, missing = false) =>
      po('po_save_staff_looks', {
        p_looks: { [who]: l },
        p_only_missing: missing,
      }) as Promise<{ status: string; saved?: number }>;
    expect(await save(look, true)).toEqual({ status: 'ok', saved: 1 });
    expect(await save({ ...look, face: 'Calm' }, true)).toEqual({
      status: 'ok',
      saved: 0,
    });
    expect(await save({ ...look, glasses: 'Glasses 2' })).toEqual({
      status: 'ok',
      saved: 1,
    });
    for (const bad of [
      { ...look, head: '<script>' },
      { ...look, skin: '1' },
      { ...look, url: 'x' },
      { head: 'Pomp' },
      'Pomp',
      null,
    ])
      expect(await save(bad)).toEqual({ status: 'invalid' });
    const team = (await po('po_team_read', {})) as {
      people: { user_id: string; look: unknown }[];
    };
    expect(team.people.find((p) => p.user_id === who)!.look).toEqual({
      ...look,
      glasses: 'Glasses 2',
    });
  });

  it('takes somebody who is being removed off the team, keeps them in the history, and answers a second press', async () => {
    const who = f.trainerB.userId;
    for (let i = 0; i < 2; i++)
      expect(await po('po_delete_staff', { p_user_id: who })).toEqual({
        status: 'ok',
      });
    const team = (await po('po_team_read', {})) as {
      people: { user_id: string }[];
      gone: { user_id: string; name: string }[];
    };
    expect(team.people.some((p) => p.user_id === who)).toBe(false);
    expect(team.gone.filter((p) => p.user_id === who)).toHaveLength(1);
    const found = (await po('po_people_directory_search', {
      p_q: '',
      p_role: 'trainer',
      p_workspace_id: f.wsB.id,
      p_page: 1,
      p_limit: 50,
    })) as { rows: { user_id: string }[] };
    expect(found.rows.some((p) => p.user_id === who)).toBe(false);
    expect(await po('po_claim_staff_invitation', { p_user_id: who })).toEqual({
      status: 'not_found',
    });
  });

  it('moves a point once', async () => {
    const [e] =
      await db`select id from public.p7_adjustment_entries where staff_user_id=${f.salesA.userId} and workspace_id=${f.wsA.id} and points=2 limit 1`;
    await db`insert into public.workspace_memberships(workspace_id,user_id,granted_by) values (${f.wsA.id},${salesB.userId},${f.po.userId})`;
    const move = () =>
      f.po.client.rpc('p7_reattribute_point_entry', {
        p_workspace_id: f.wsA.id,
        p_original_entry_kind: 'adjustment',
        p_original_entry_id: e!.id,
        p_target_staff_user_id: salesB.userId,
        p_reason: 'Their client',
        p_idempotency_key: randomUUID(),
      });
    const both = await Promise.all([move(), move()]);
    expect(
      both.filter(
        (x) => !x.error && (x.data as { status: string }).status === 'ok',
      ),
    ).toHaveLength(1);
    const [n] =
      await db`select sum(points)::text as sum from public.p7_adjustment_entries where original_entry_id=${e!.id}`;
    expect(n!.sum).toBe('0.00');
  });
});
