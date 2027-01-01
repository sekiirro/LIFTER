import type { TransactionSql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from './harness';
import { ownerGym } from './owner-gym-fixture';

/** The check-in queue and one item's state (20270331011100): the whole gym, with mine equal to every other number. */
const db = sql();
const GYM = '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14';
const KARIM = '575f6dac-3a6c-432b-9b98-4090711a6f41';
const OMAR = 'd5d79724-9a68-4c82-8efe-603f8694a811';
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
const as = async (tx: Tx, user: string | null) => {
  await tx.unsafe('reset role');
  await tx`select set_config('request.jwt.claims', ${user ? JSON.stringify({ sub: user, role: 'authenticated' }) : ''}, true)`;
  await tx.unsafe(`set local role ${user ? 'authenticated' : 'anon'}`);
};
const call = async (tx: Tx, text: string, args: unknown[] = []) =>
  (await tx.unsafe(`select ${text} as v`, args as never))[0]!.v as J;
const today = (tx: Tx, people = 60, marks = 120, gym = GYM) =>
  call(tx, 'public.coach_today($1::uuid,$2::int,$3::int,null)', [
    gym,
    people,
    marks,
  ]);
const sum = (x: J) =>
  Object.values(x).reduce((a: number, n) => a + Number(n), 0);

describe('the coach’s check-in queue', () => {
  beforeAll(ownerGym);
  afterAll(() => db.end());

  it('queues the whole gym, with mine equal to every other number', async () => {
    await inRollback(async (tx) => {
      await as(tx, KARIM);
      const t = await today(tx);
      const queue = async (scope: string, focus: string | null = null) =>
        call(
          tx,
          'public.coach_checkin_queue($1::uuid,$2,null,null,null,30,$3::uuid)',
          [GYM, scope, focus],
        );
      const mine = await queue('mine');
      const gym = await queue('gym');
      expect(mine.total).toBe(t.totals.kind.checkin);
      const bands = (x: J) => sum(x) - x.disputed;
      expect(bands(mine.totals.mine)).toBe(mine.total);
      expect(bands(mine.totals.gym)).toBe(gym.total);
      expect(gym.total).toBeGreaterThanOrEqual(mine.total);
      expect(JSON.stringify(gym)).not.toContain(OMAR);
      const one = mine.rows[0];
      expect((await queue('gym', one.ref)).focus.state).toBe('open');
      await call(
        tx,
        'public.confirm_trainer_checkin_followup($1::uuid,$2::uuid)',
        [GYM, one.ref],
      );
      const state = await call(
        tx,
        `public.coach_item_state($1::uuid,'checkin',$2::uuid)`,
        [GYM, one.ref],
      );
      expect(state).toMatchObject({ state: 'done_by_me', client: one.client });
    });
  });
});
