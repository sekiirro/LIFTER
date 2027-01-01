import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** My Work's totals (20270331022000): each equals the plain sum of the coach's lines and coach_my_points. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const OWNER = '87ead29a-4e7a-40f1-8d5e-940d4d593c8d';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
type Tx = TransactionSql;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- database JSON, read key by key in assertions
type J = Record<string, any>;

const undo = new Error('undo');
const inRollback = (fn: (tx: Tx) => Promise<void>) =>
  expect(
    db.begin(async (tx) => {
      await fn(tx);
      throw undo;
    }),
  ).rejects.toBe(undo);
const as = async (tx: Tx, user: string) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user, role: 'authenticated' })}, true)`;
  await tx.unsafe('set local role authenticated');
};
const lines = async (
  tx: Tx,
  month: string,
  f: {
    ws?: string;
    reason?: string;
    sign?: number;
    day?: number;
    after?: string | null;
    limit?: number;
  } = {},
) =>
  (
    await tx`select public.coach_point_lines(${month}::date, ${f.ws ?? null}, ${f.reason ?? null},
      ${f.sign ?? null}, ${f.day ?? null}, ${f.after ?? null}, ${f.limit ?? 50}) as j`
  )[0]!.j as J;
const every = async (
  tx: Tx,
  month: string,
  f: Parameters<typeof lines>[2] = {},
) => {
  const out: J[] = [];
  let after: string | null = null;
  do {
    const page: J = await lines(tx, month, { ...f, after, limit: 7 });
    out.push(...page.lines);
    after = page.next;
  } while (after);
  return out;
};
const cents = (xs: J[], key = 'points') =>
  xs.reduce((a, x) => a + Math.round(Number(x[key]) * 100), 0);

/** Lines of this month and the one before, earned and taken. */
async function seed(tx: Tx) {
  await tx.unsafe('set local session_replication_role = replica');
  for (const back of [0, 1]) {
    await tx`insert into public.p7_earned_points (workspace_id, staff_user_id, points, effective_month, original_month, trigger_at, rule_version, source_key, source_hash)
      select ${GYM}, ${KARIM}, 0.50, m, m, now() - ${back} * interval '1 month', 'p7-plan-workout-v1', gen_random_uuid(), 'x'
      from (select (date_trunc('month', now() at time zone 'Africa/Cairo') - ${back} * interval '1 month')::date as m) x,
        generate_series(1, 40)`;
    await tx`insert into public.p7_adjustment_entries (workspace_id, staff_user_id, points, effective_month, original_month, source_key, source_hash, reason_code)
      select ${GYM}, ${KARIM}, -0.5, m, m, gen_random_uuid(), 'x', r
      from (select (date_trunc('month', now() at time zone 'Africa/Cairo') - ${back} * interval '1 month')::date as m) x,
        unnest(array['checkin_delay', 'checkin_delay', 'plan_delay', 'manual']) r`;
  }
  await tx.unsafe('set local session_replication_role = origin');
}

describe('a coach’s points, counted by the server', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('every total is the sum of the lines behind it, and every filter gives the lines its total counted', async () => {
    await inRollback(async (tx) => {
      await seed(tx);
      await as(tx, KARIM);
      const [r] = await tx<{ j: J; old: J }[]>`
        select public.coach_points_months(a, b) as j, public.coach_my_points(a, b, null, null, 1) as old
        from (select (date_trunc('month', now()) - interval '1 month')::date as a, date_trunc('month', now())::date as b) x`;
      for (const m of r!.j.months as J[]) {
        const day = `${m.month}-01`;
        const all = await every(tx, day);
        expect(all.length).toBe(m.count);
        expect(cents(all)).toBe(cents([m], 'net'));
        expect(cents([m], 'net')).toBe(
          cents(
            [(r!.old.months as J[]).find((o) => o.month === m.month)!],
            'net',
          ),
        );
        expect(cents([m], 'up') + cents([m], 'down')).toBe(cents([m], 'net'));
        for (const part of [m.gyms, m.reasons] as J[][])
          expect([
            cents(part, 'up'),
            cents(part, 'down'),
            part.reduce((a, p) => a + p.n, 0),
          ]).toEqual([cents([m], 'up'), cents([m], 'down'), m.count]);
        expect([
          cents(m.days, 'net'),
          (m.days as J[]).reduce((a, d) => a + d.n, 0),
        ]).toEqual([cents([m], 'net'), m.count]);
        for (const g of m.gyms as J[])
          expect((await every(tx, day, { ws: g.ws })).length).toBe(g.n);
        for (const why of m.reasons as J[])
          expect((await every(tx, day, { reason: why.key })).length).toBe(
            why.n,
          );
        for (const d of m.days as J[])
          expect(cents(await every(tx, day, { day: d.d }))).toBe(
            cents([d], 'net'),
          );
        expect((await every(tx, day, { sign: 1 })).length).toBe(m.ups);
        expect((await every(tx, day, { sign: -1 })).length).toBe(m.downs);
      }
    });
  });

  it('shows each line as coach_my_points shows it, its cause too', async () => {
    await inRollback(async (tx) => {
      await seed(tx);
      await as(tx, KARIM);
      const [r] = await tx<{ old: J; month: string }[]>`
        select public.coach_my_points(m, m, null, null, 50) as old, m::text as month
        from (select date_trunc('month', now())::date as m) x`;
      const page = await lines(tx, r!.month);
      expect(page.lines).toEqual(r!.old.events);
      expect(page.next).toBe(r!.old.next);
    });
  });

  it('refuses a filter it does not know and answers nothing for one that fits no line', async () => {
    await inRollback(async (tx) => {
      await seed(tx);
      await as(tx, KARIM);
      const month = (
        await tx<
          { m: string }[]
        >`select date_trunc('month', now())::date::text as m`
      )[0]!.m;
      const refused = (f: Parameters<typeof lines>[2]) =>
        tx
          .savepoint((s) => lines(s as unknown as Tx, month, f))
          .then(
            () => null,
            (e: { code: string }) => e.code,
          );
      for (const f of [
        { reason: 'all' },
        { sign: 0 },
        { day: 32 },
        { limit: 51 },
      ])
        expect(await refused(f)).toBe('22023');
      expect(
        (await lines(tx, month, { ws: '00000000-0000-4000-8000-000000000000' }))
          .lines,
      ).toEqual([]);
      expect((await lines(tx, '2026-11-01', { day: 31 })).lines).toEqual([]);
      await as(tx, OWNER);
      expect(await refused({})).toBe('42501');
    });
  });
});
