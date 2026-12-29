import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql, twoWorkspaceFixture } from './harness';

/*
 * The food library's own surface: a coach's food, the platform owner's check, a correction, hiding, and an import that
 * leaves all of that alone. Every case runs in a transaction that is rolled back.
 */
const db = sql();
type Tx = postgres.TransactionSql;
let staff: Awaited<ReturnType<typeof twoWorkspaceFixture>>;

beforeAll(async () => {
  staff = await twoWorkspaceFixture();
});
afterAll(async () => db.end());

const BACK = new Error('rolled back on purpose');
async function rolledBack(body: (tx: Tx) => Promise<void>) {
  await db
    .begin(async (tx) => {
      await body(tx);
      throw BACK;
    })
    .catch((error: unknown) => {
      if (error !== BACK) throw error;
    });
}
async function as<T>(
  tx: Tx,
  userId: string,
  body: (tx: Tx) => Promise<T>,
): Promise<T> {
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: 'authenticated' })}, true)`;
  await tx`select set_config('role', 'authenticated', true)`;
  try {
    return await body(tx);
  } finally {
    await tx`select set_config('role', 'postgres', true)`.catch(
      () => undefined,
    );
  }
}
/** Runs what must be refused without ending the transaction around it. */
async function refused(tx: Tx, run: (tx: Tx) => Promise<unknown>) {
  const error = await tx
    .savepoint((inner) => run(inner))
    .then(
      () => null,
      (reason: { code: string; message: string }) => reason,
    );
  expect(error, 'should have been refused').not.toBeNull();
  return error!;
}

type Entry = {
  id: string;
  version: number;
  trust: string;
  state: string;
  per100: { kcal: number };
  servings: { unitKey: string }[];
};
type Saved = { food_id: string; version: number; food: Entry };
const request = (
  name: string,
  kcal = 400,
  over: Record<string, unknown> = {},
) => ({
  name_ar: name,
  basis: 'g',
  product_identity_norm: name,
  preparation_identity_norm: 'ready',
  weighing_state: 'not_applicable',
  kcal,
  protein_g: 10,
  carbohydrate_g: 50,
  fat_g: 18,
  fiber_g: null,
  servings: [{ unit_key: 'slice', label_ar: 'حتة', basis_qty: 60 }],
  ...over,
});
const facts = { state: 'ready', group: 'sweet', aliases: ['كيكة'] };

const save = async (
  tx: Tx,
  o: {
    id?: string;
    version?: number;
    ws?: string | null;
    key?: string;
    request: object;
    facts?: object;
  },
) => {
  const [row] = await tx<
    { r: Saved }[]
  >`select public.food_library_save(${o.id ?? null}, ${o.version ?? null},
    ${o.key ?? randomUUID()}, ${o.ws ?? null}, ${tx.json(o.request as never)}, ${tx.json((o.facts ?? facts) as never)}) r`;
  return row!.r;
};
const judge = async (tx: Tx, id: string, verdict: string) =>
  (
    await tx<
      { r: { food: Entry } }[]
    >`select public.food_library_judge(${id}, ${verdict}, ${randomUUID()}) r`
  )[0]!.r;
type Desk = {
  team: { food: Entry; mine: boolean; by: string | null }[];
  mine: string[];
  ours: string[];
  elsewhere: string[];
};
const deskOf = async (tx: Tx, workspaceId: string) =>
  (
    await tx<{ r: Desk }[]>`select public.food_library_desk(${workspaceId}) r`
  )[0]!.r;
const desk = async (tx: Tx) =>
  (
    await tx<
      {
        r: {
          hidden: Entry[];
          team: {
            food: Entry;
            by: string | null;
            workspace: string | null;
            mine: boolean;
          }[];
          mine: string[];
        };
      }[]
    >`
      select public.food_library_desk() r`
  )[0]!.r;
const offered = async (tx: Tx) =>
  (
    await tx<
      { r: { foods: Entry[] } }[]
    >`select public.nutrition_lab_catalogue(null) r`
  )[0]!.r.foods;
const entry = (
  slug: string,
  kcal: number,
  over: Record<string, unknown> = {},
) => ({
  id: slug,
  names: { ar: `أكلة ${slug}`, en: slug },
  state: 'ready',
  basis: 'g',
  per100: { kcal, protein: 8, carbs: 40, fat: 6, fiber: null },
  servings: [{ unitKey: 'loaf', ar: 'رغيف', en: 'loaf', quantity: 90 }],
  ...over,
});
const importFood = async (tx: Tx, food: object) =>
  (
    await tx<
      {
        r: { action: string; why?: string; food_id: string; version: number };
      }[]
    >`
      select app_private.nutrition_lab_import_food(${tx.json(food as never)}, ${staff.po.userId}) r`
  )[0]!.r;

describe('one person, two gyms', () => {
  it('keeps the unchecked foods of one gym off the page of the other', async () => {
    await rolledBack(async (tx) => {
      const { woA, trainerA, wsA, wsB, po } = staff;
      await tx`insert into public.workspace_memberships (workspace_id, user_id, granted_by) values (${wsB.id}, ${woA.userId}, ${po.userId})`;
      const [a, b] = await as(tx, woA.userId, async (t) => [
        await save(t, { ws: wsA.id, request: request('طبق الجيم الأول') }),
        await save(t, { ws: wsB.id, request: request('طبق الجيم التاني') }),
      ]);
      const inA = await as(tx, woA.userId, (t) => deskOf(t, wsA.id));
      expect(inA.team.map((x) => x.food.id)).toContain(a!.food_id);
      expect(inA.team.map((x) => x.food.id)).not.toContain(b!.food_id);
      expect(inA.ours).toEqual(expect.arrayContaining([a!.food_id]));
      expect(inA.mine).not.toContain(b!.food_id);
      expect(inA.elsewhere).toContain(b!.food_id);
      const inB = await as(tx, woA.userId, (t) => deskOf(t, wsB.id));
      expect(inB.elsewhere).toContain(a!.food_id);
      expect(inB.ours).toEqual([b!.food_id]);
      // A coach of the first gym sees the owner's food as the gym's, not as their own, and cannot open the other gym.
      const coach = await as(tx, trainerA.userId, (t) => deskOf(t, wsA.id));
      expect(coach.ours).toContain(a!.food_id);
      expect(coach.mine).not.toContain(a!.food_id);
      expect(coach.team.every((x) => x.by === null)).toBe(true);
      expect(
        await as(tx, trainerA.userId, (t) =>
          refused(t, (inner) => deskOf(inner, wsB.id)),
        ),
      ).toMatchObject({ code: '42501' });
      // Checked, it belongs to everybody, and the gym still finds what it added.
      await as(tx, po.userId, (t) => judge(t, a!.food_id, 'check'));
      const after = await as(tx, woA.userId, (t) => deskOf(t, wsA.id));
      expect(after.team.map((x) => x.food.id)).not.toContain(a!.food_id);
      expect(after.ours).toContain(a!.food_id);
    });
  });
});

describe('who works in which gym', () => {
  it('a coach of two gyms sees both without an open gym, each food with its gym, and one at a time with it', async () => {
    await rolledBack(async (tx) => {
      const { woA, trainerA, trainerB, wsA, wsB, po } = staff;
      const a = await as(tx, woA.userId, (t) =>
        save(t, { ws: wsA.id, request: request('أكلة من الأول') }),
      );
      const b = await as(tx, trainerB.userId, (t) =>
        save(t, { ws: wsB.id, request: request('أكلة من التاني') }),
      );
      const seen = async () => {
        const all = await as(tx, trainerA.userId, desk);
        return all.team
          .filter((x) => [a.food_id, b.food_id].includes(x.food.id))
          .map((x) => [x.food.id, x.workspace, x.by]);
      };
      const [nameA, nameB] = await Promise.all(
        [wsA, wsB].map(
          async (w) =>
            (
              await tx<
                { name: string }[]
              >`select name from public.workspaces where id = ${w.id}`
            )[0]!.name,
        ),
      );
      // One of two gyms: nothing of the other, by name or by number.
      expect(await seen()).toEqual([[a.food_id, nameA, null]]);
      await tx`insert into public.workspace_memberships (workspace_id, user_id, granted_by) values (${wsB.id}, ${trainerA.userId}, ${po.userId})`;
      expect(new Set((await seen()).map(String))).toEqual(
        new Set([
          [a.food_id, nameA, null].map((x) => x ?? '').join(),
          [b.food_id, nameB, null].map((x) => x ?? '').join(),
        ]),
      );
      const inB = await as(tx, trainerA.userId, (t) => deskOf(t, wsB.id));
      expect(inB.ours).toContain(b.food_id);
      expect(inB.ours).not.toContain(a.food_id);
      expect(inB.elsewhere).toContain(a.food_id);
      // What they typed there stays behind when their access to that gym is taken away.
      const own = await as(tx, trainerA.userId, (t) =>
        save(t, { ws: wsB.id, request: request('كتبها وبعدين مشي') }),
      );
      await tx`select set_config('request.jwt.claims', '', true)`;
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${po.userId} where workspace_id = ${wsB.id} and user_id = ${trainerA.userId}`;
      expect(await seen()).toEqual([[a.food_id, nameA, null]]);
      const left = await as(tx, trainerA.userId, desk);
      expect(left.team.map((x) => x.food.id)).not.toContain(own.food_id);
      expect(left.mine).not.toContain(own.food_id);
      expect(
        (await as(tx, trainerA.userId, (t) => deskOf(t, wsA.id))).elsewhere,
      ).toContain(own.food_id);
      expect(
        await as(tx, trainerA.userId, (t) =>
          refused(t, (inner) => deskOf(inner, wsB.id)),
        ),
      ).toMatchObject({ code: '42501' });
    });
  });
});

describe('food library', () => {
  it('a coach adds a food, sees it as unchecked, and cannot decide about it', () =>
    rolledBack(async (tx) => {
      const made = await as(tx, staff.trainerA.userId, (t) =>
        save(t, { ws: staff.wsA.id, request: request('كيك اختبار') }),
      );
      expect(made.version).toBe(1);
      expect(made.food).toMatchObject({
        state: 'ready',
        per100: { kcal: 400 },
      });
      const mine = await as(tx, staff.trainerA.userId, desk);
      expect(mine.hidden).toEqual([]);
      expect(
        mine.team.find((row) => row.food.id === made.food_id),
        // Without an open gym it says which of their own gyms it is from, and never who else typed what.
      ).toMatchObject({ mine: true, by: null, workspace: 'Fixture a' });
      for (const verdict of ['check', 'hide', 'show'])
        expect(
          await refused(tx, (t) =>
            as(t, staff.trainerA.userId, (u) =>
              judge(u, made.food_id, verdict),
            ),
          ),
        ).toMatchObject({ code: '42501' });
    }));

  it('one operation key is one food, and the same name weighed the same way is refused with the food it repeats', () =>
    rolledBack(async (tx) => {
      const key = randomUUID();
      const one = await as(tx, staff.trainerA.userId, (t) =>
        save(t, { ws: staff.wsA.id, key, request: request('بسبوسة اختبار') }),
      );
      const again = await as(tx, staff.trainerA.userId, (t) =>
        save(t, { ws: staff.wsA.id, key, request: request('بسبوسة اختبار') }),
      );
      expect(again.food_id).toBe(one.food_id);
      const twin = await refused(tx, (t) =>
        as(t, staff.trainerA.userId, (u) =>
          save(u, { ws: staff.wsA.id, request: request('بسبوسة اختبار') }),
        ),
      );
      expect(twin).toMatchObject({
        code: '23505',
        message: 'catalog_food_duplicate',
      });
    }));

  it('a state that disagrees with how the food was weighed is refused', () =>
    rolledBack(async (tx) => {
      expect(
        await refused(tx, (t) =>
          as(t, staff.trainerA.userId, (u) =>
            save(u, {
              ws: staff.wsA.id,
              request: request('كفتة اختبار'),
              facts: { state: 'raw' },
            }),
          ),
        ),
      ).toMatchObject({ code: '22023' });
    }));

  it('another team, sales and a coach of somebody else’s food cannot write', () =>
    rolledBack(async (tx) => {
      const made = await as(tx, staff.trainerA.userId, (t) =>
        save(t, { ws: staff.wsA.id, request: request('كنافة اختبار') }),
      );
      const edit = {
        id: made.food_id,
        version: 1,
        request: request('كنافة اختبار', 420),
      };
      for (const [who, ws] of [
        [staff.trainerB, staff.wsB.id],
        [staff.salesA, staff.wsA.id],
        [staff.woA, staff.wsA.id],
      ] as const)
        expect(
          await refused(tx, (t) =>
            as(t, who.userId, (u) => save(u, { ...edit, ws })),
          ),
        ).toMatchObject({ code: '42501' });
      expect(
        await refused(tx, (t) => as(t, staff.salesA.userId, desk)),
      ).toMatchObject({ code: '42501' });
      const next = await as(tx, staff.trainerA.userId, (t) =>
        save(t, { ...edit, ws: staff.wsA.id }),
      );
      expect(next).toMatchObject({
        version: 2,
        food: { per100: { kcal: 420 } },
      });
      expect(next.food.servings.map((one) => one.unitKey)).toContain('slice');
      expect(
        await refused(tx, (t) =>
          as(t, staff.trainerA.userId, (u) =>
            save(u, { ...edit, ws: staff.wsA.id }),
          ),
        ),
      ).toMatchObject({ code: '40001' });
    }));

  it('a name another team already typed, or one that is hidden, can be saved, and nobody learns about the other', () =>
    rolledBack(async (tx) => {
      const theirs = await as(tx, staff.trainerB.userId, (t) =>
        save(t, { ws: staff.wsB.id, request: request('كنافة اختبار') }),
      );
      const key = randomUUID();
      const ours = await as(tx, staff.trainerA.userId, (t) =>
        save(t, { ws: staff.wsA.id, key, request: request('كنافة اختبار') }),
      );
      expect(ours.food_id).not.toBe(theirs.food_id);
      const again = await as(tx, staff.trainerA.userId, (t) =>
        save(t, { ws: staff.wsA.id, key, request: request('كنافة اختبار') }),
      );
      expect(again.food_id).toBe(ours.food_id);

      const made = await as(tx, staff.po.userId, (t) =>
        save(t, { ws: null, request: request('قطايف اختبار') }),
      );
      await as(tx, staff.po.userId, (t) => judge(t, made.food_id, 'hide'));
      const mine = await as(tx, staff.trainerA.userId, (t) =>
        save(t, { ws: staff.wsA.id, request: request('قطايف اختبار') }),
      );
      expect(mine.food_id).not.toBe(made.food_id);
      // Their own second one is still the same food, and so is any the platform owner can see.
      for (const [who, ws] of [
        [staff.trainerA, staff.wsA.id],
        [staff.po, null],
      ] as const)
        expect(
          await refused(tx, (t) =>
            as(t, who.userId, (u) =>
              save(u, { ws, request: request('قطايف اختبار') }),
            ),
          ),
        ).toMatchObject({ message: 'catalog_food_duplicate' });
    }));

  it('a hidden food leaves the coaches’ list, stays closed to them, and comes back', () =>
    rolledBack(async (tx) => {
      const made = await importFood(tx, entry('it-hidden-bread', 254));
      const inList = async (userId: string) =>
        (await as(tx, userId, offered)).some(
          (food) => food.id === made.food_id,
        );
      expect(await inList(staff.trainerA.userId)).toBe(true);
      await as(tx, staff.po.userId, (t) => judge(t, made.food_id, 'hide'));
      expect(await inList(staff.trainerA.userId)).toBe(false);
      expect(await inList(staff.po.userId)).toBe(false);
      expect(
        (await as(tx, staff.po.userId, desk)).hidden.map((food) => food.id),
      ).toContain(made.food_id);
      expect((await as(tx, staff.trainerA.userId, desk)).hidden).toEqual([]);
      expect(
        await refused(tx, (t) =>
          as(
            t,
            staff.trainerA.userId,
            (u) => u`select public.food_library_record(${made.food_id})`,
          ),
        ),
      ).toMatchObject({ code: '42501' });
      const back = await as(tx, staff.po.userId, (t) =>
        judge(t, made.food_id, 'show'),
      );
      expect(back.food.trust).toBe('verified');
      expect(await inList(staff.trainerA.userId)).toBe(true);
    }));

  it('an import never overwrites a corrected food and never brings a removed one back', () =>
    rolledBack(async (tx) => {
      const fixed = await importFood(tx, entry('it-corrected', 254));
      const gone = await importFood(tx, entry('it-removed', 300));
      const plain = await importFood(tx, entry('it-untouched', 200));
      await as(tx, staff.po.userId, (t) =>
        save(t, {
          id: fixed.food_id,
          version: fixed.version,
          request: request('عيش متصلح', 261, {
            servings: [{ unit_key: 'loaf', label_ar: 'رغيف', basis_qty: 95 }],
          }),
          facts: { state: 'ready', group: 'bread', aliases: [] },
        }),
      );
      await tx`update public.foods set lifecycle_state = 'removed' where id = ${gone.food_id}`;

      expect(await importFood(tx, entry('it-corrected', 240))).toMatchObject({
        action: 'kept',
        why: 'corrected',
      });
      expect(await importFood(tx, entry('it-removed', 310))).toMatchObject({
        action: 'kept',
        why: 'removed',
      });
      expect(await importFood(tx, entry('it-untouched', 210))).toMatchObject({
        action: 'versioned',
        version: plain.version + 1,
      });

      const rows =
        await tx`select f.id, f.lifecycle_state, v.kcal::float8 kcal from public.foods f
        join public.food_versions v on v.food_id = f.id and v.version = f.current_version where f.id in (${fixed.food_id}, ${gone.food_id})`;
      expect(rows.find((row) => row.id === fixed.food_id)).toMatchObject({
        kcal: 261,
        lifecycle_state: 'active',
      });
      expect(rows.find((row) => row.id === gone.food_id)).toMatchObject({
        kcal: 300,
        lifecycle_state: 'removed',
      });
    }));

  it('details a team wrote cannot be read around the functions', () =>
    rolledBack(async (tx) => {
      expect(
        await refused(tx, (t) =>
          as(
            t,
            staff.trainerA.userId,
            (u) => u`select * from public.food_team_details`,
          ),
        ),
      ).toMatchObject({ code: '42501' });
    }));
});
