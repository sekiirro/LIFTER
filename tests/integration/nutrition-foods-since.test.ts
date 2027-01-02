import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { have, listOf } from '../../lib/nutrition-lab/food-parts';
import type { LabFood } from '../../lib/nutrition-lab/types';
import { sql, twoWorkspaceFixture } from './harness';
import { askSince, partsSince } from './nutrition-foods-since-fixture';

/*
 * The foods a device does not have yet. The list must be the one that the whole read gives, for each person, whatever
 * changed in between. Every case runs in a transaction that is rolled back.
 */
const db = sql();
type Tx = postgres.TransactionSql;
let staff: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
beforeAll(async () => {
  staff = await twoWorkspaceFixture();
});
afterAll(async () => db.end());

const BACK = new Error('rolled back on purpose');
const rolledBack = (body: (tx: Tx) => Promise<void>) =>
  db
    .begin(async (tx) => {
      await body(tx);
      throw BACK;
    })
    .catch((error: unknown) => {
      if (error !== BACK) throw error;
    });
async function as<T>(tx: Tx, userId: string, body: () => Promise<T>) {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: 'authenticated' })}, true)`;
  await tx`select set_config('role', 'authenticated', true)`;
  try {
    return await body();
  } finally {
    await tx`select set_config('role', 'postgres', true)`.catch(
      () => undefined,
    );
  }
}
const whole = async (tx: Tx) => {
  const [row] = await tx<{ r: { foods: LabFood[] } }[]>`
    select public.nutrition_lab_catalogue(null) r`;
  return row!.r.foods;
};
const typed = (tx: Tx, userId: string, workspaceId: string, name: string) =>
  as(tx, userId, async () => {
    const [row] = await tx<{ r: { food_id: string } }[]>`
      select public.food_library_save(null, null, ${randomUUID()}, ${workspaceId}, ${tx.json(
        {
          name_ar: `${name} ع`,
          name_en: name,
          basis: 'g',
          product_identity_norm: name.toLowerCase(),
          preparation_identity_norm: 'ready',
          weighing_state: 'not_applicable',
          kcal: 321,
          protein_g: 10,
          carbohydrate_g: 40,
          fat_g: 13,
          fiber_g: null,
          servings: [{ unit_key: 'slice', label_ar: 'حتة', basis_qty: 60 }],
        } as never,
      )}, ${tx.json({ state: 'ready', group: 'sweet', aliases: ['zzqsince'] } as never)}) r`;
    return row!.r.food_id;
  });

describe('the foods a device does not have', () => {
  it('together are the whole list, in its order, for each person', () =>
    rolledBack(async (tx) => {
      const mine = await typed(
        tx,
        staff.trainerA.userId,
        staff.wsA.id,
        'Zzq A',
      );
      const theirs = await typed(
        tx,
        staff.trainerB.userId,
        staff.wsB.id,
        'Zzq B',
      );
      for (const [who, sees, not] of [
        [staff.trainerA, [mine], [theirs]],
        [staff.woA, [mine], [theirs]],
        [staff.trainerB, [theirs], [mine]],
        [staff.po, [], []],
      ] as const)
        await as(tx, who.userId, async () => {
          const list = listOf((await partsSince(tx)).kept)!;
          expect(list).toEqual(await whole(tx));
          const ids = list.map((food) => food.id);
          for (const id of sees) expect(ids).toContain(id);
          for (const id of not) expect(ids).not.toContain(id);
        });
    }));

  it('are none when nothing changed, and one part when one food did', () =>
    rolledBack(async (tx) => {
      const id = await typed(tx, staff.trainerA.userId, staff.wsA.id, 'Zzq A');
      // Works for both teams, so leaving one keeps them a coach.
      await tx`insert into public.workspace_memberships (workspace_id, user_id, granted_by)
        values (${staff.wsB.id}, ${staff.woA.userId}, ${staff.po.userId})`;
      const ask = <T>(body: () => Promise<T>) => as(tx, staff.woA.userId, body);
      const { kept } = await ask(() => partsSince(tx));
      expect(await ask(() => askSince(tx, have(kept)))).toEqual({
        v: 1,
        size: kept.parts.length,
        more: false,
        parts: [],
      });
      const sees = async (there: boolean) => {
        const next = await ask(() => partsSince(tx, kept));
        expect(next.sent).toHaveLength(1);
        const list = listOf(next.kept)!;
        expect(list).toEqual(await ask(() => whole(tx)));
        expect(list.some((food) => food.id === id)).toBe(there);
      };
      await tx`savepoint before`;
      await tx`update public.foods set lifecycle_state = 'removed', lifecycle_revision = lifecycle_revision + 1 where id = ${id}`;
      await sees(false);
      await tx`rollback to savepoint before`;
      // Left the team: its foods are no longer shared with them, and the answer does not say what went.
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: staff.po.userId })}, true)`;
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${staff.po.userId}
        where workspace_id = ${staff.wsA.id} and user_id = ${staff.woA.userId}`;
      await sees(false);
    }));

  it('are everything when the device says something else than was agreed', () =>
    rolledBack(async (tx) => {
      await as(tx, staff.trainerA.userId, async () => {
        const first = await askSince(tx, null);
        expect(first.parts.length).toBeGreaterThan(0);
        for (const asked of [
          [],
          'x',
          {},
          { v: 2, parts: ['a'] },
          { v: 1, parts: 'a' },
          { v: 1, parts: ['a', 'b', 'c'], order: 'x' },
          { v: 1, parts: Array(8).fill({ deep: [1] }), order: 7 },
        ]) {
          const answer = await askSince(tx, asked as never);
          expect(answer.parts[0]).toEqual(first.parts[0]);
          expect(answer.order).toBe(first.order);
        }
      });
    }));

  it('are nobody’s without an account, and not the service’s', () =>
    rolledBack(async (tx) => {
      for (const role of ['anon', 'service_role']) {
        const code = await tx
          .savepoint(async (s) => {
            await s`select set_config('role', ${role}, true)`;
            await s`select public.nutrition_foods_since(null)`;
          })
          .then(
            () => 'read',
            (error: { code?: string }) => error.code,
          );
        expect(code, role).toBe('42501');
      }
    }));
});
