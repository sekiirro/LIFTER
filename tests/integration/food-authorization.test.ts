import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { workoutFixture } from './client-workout-fixture';
import { sql, twoWorkspaceFixture } from './harness';
import { foodsSince } from './nutrition-foods-since-fixture';

/*
 * Who may read a food, asked at every door there is: tables, views, searches, functions. A hidden food is only for the
 * platform owner. A food a team typed in, that nobody checked, is only for that team and the platform owner. Every case
 * runs in a transaction that is rolled back.
 */
const db = sql();
type Tx = postgres.TransactionSql;
let staff: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
/** A real, active client account, as somebody filling in an intake form is. */
let client: string;
beforeAll(async () => {
  staff = await twoWorkspaceFixture();
  const clients = await workoutFixture();
  client = (await clients.makeClient({ activate: true })).authUserId;
  await clients.close();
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

const NAME = 'Zzq authorization probe';
type Probe = { hidden: string; open: string; typed: string };
/** One hidden food, one everybody may see, and one that a coach of the first workspace typed in. */
async function probes(tx: Tx): Promise<Probe> {
  const make = async (userId: string, ws: string | null, name: string) => {
    const [row] = await as(
      tx,
      userId,
      (t) => t<{ r: { food_id: string } }[]>`
        select public.food_library_save(null, null, ${randomUUID()}, ${ws}, ${t.json(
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
        )}, ${t.json({ state: 'ready', group: 'sweet', aliases: ['zzqalias'] } as never)}) r`,
    );
    // Only the old page's operations write an event; each probe gets one, so that door is tested too.
    await tx`insert into public.food_lifecycle_events (food_id, revision, lifecycle_state, actor_user_id)
      values (${row!.r.food_id}, 1, 'active', ${userId}) on conflict do nothing`;
    return row!.r.food_id;
  };
  const judge = (id: string, verdict: string) =>
    as(
      tx,
      staff.po.userId,
      (t) =>
        t`select public.food_library_judge(${id}, ${verdict}, ${randomUUID()})`,
    );
  const hidden = await make(staff.po.userId, null, `${NAME} hidden`);
  await judge(hidden, 'check');
  await judge(hidden, 'hide');
  const open = await make(staff.po.userId, null, `${NAME} open`);
  await judge(open, 'check');
  const typed = await make(
    staff.trainerA.userId,
    staff.wsA.id,
    `${NAME} typed`,
  );
  return { hidden, open, typed };
}

/** Every door a signed-in person has to a food, each asked for one id. True when the food comes out. */
const DOORS: Record<string, (tx: Tx, id: string) => Promise<boolean>> = {
  'table foods': async (t, id) =>
    (await t`select id from public.foods where id = ${id}`).length > 0,
  'table food_versions': async (t, id) =>
    (await t`select payload from public.food_versions where food_id = ${id}`)
      .length > 0,
  'table food_catalogue_details': async (t, id) =>
    (
      await t`select food_id from public.food_catalogue_details where food_id = ${id}`
    ).length > 0,
  'table food_serving_units': async (t, id) =>
    (
      await t`select food_id from public.food_serving_units where food_id = ${id}`
    ).length > 0,
  'table food_lifecycle_events': async (t, id) =>
    (
      await t`select food_id from public.food_lifecycle_events where food_id = ${id}`
    ).length > 0,
  'view catalog_foods_safe': async (t, id) =>
    (await t`select id from public.catalog_foods_safe where id = ${id}`)
      .length > 0,
  'view catalog_food_versions_safe': async (t, id) =>
    (
      await t`select food_id from public.catalog_food_versions_safe where food_id = ${id}`
    ).length > 0,
  'view catalog_food_export_safe': async (t, id) =>
    (
      await t`select food_id from public.catalog_food_export_safe where food_id = ${id}`
    ).length > 0,
  'view catalog_food_serving_units_safe': async (t, id) =>
    (
      await t`select food_id from public.catalog_food_serving_units_safe where food_id = ${id}`
    ).length > 0,
  'function catalog_search': async (t, id) =>
    (
      await t`select result_id from public.catalog_search('food', ${NAME}, '{}'::jsonb, null, null)`
    ).some((row) => row.result_id === id),
  'function catalog_food_duplicate_candidates': async (t, id) => {
    const which = (['hidden', 'open', 'typed'] as const).map(
      (one) => `${NAME} ${one}`,
    );
    for (const name of which)
      for (const [lang, word] of [
        ['en', name],
        ['ar', `${name} ع`],
      ] as const)
        if (
          (
            await t`select food_id from public.catalog_food_duplicate_candidates(${word}, ${lang}, 'g',
              ${name.toLowerCase()}, 'ready', 'not_applicable', 321)`
          ).some((row) => row.food_id === id)
        )
          return true;
    return false;
  },
  'function catalog_resolve_food_selection': async (t, id) =>
    (await t`select public.catalog_resolve_food_selection(${id}) r`)[0]!.r !==
    null,
  'function nutrition_lab_catalogue': async (t, id) =>
    (
      (await t`select public.nutrition_lab_catalogue(null) r`)[0]!.r as {
        foods: { id: string }[];
      }
    ).foods.some((food) => food.id === id),
  'function nutrition_foods_since': async (t, id) =>
    (await foodsSince(t))!.some((food) => food.id === id),
  'function food_library_record': async (t, id) =>
    t
      .savepoint((s) => s`select public.food_library_record(${id})`)
      .then(
        () => true,
        () => false,
      ),
  'function search_client_intake_suggestions': async (t, id) =>
    (
      (
        await t`select public.search_client_intake_suggestions('foods', ${NAME}, 25) r`
      )[0]!.r as { id: string }[]
    ).some((food) => food.id === id),
};
async function doorsOpen(tx: Tx, userId: string, id: string) {
  const open: string[] = [];
  for (const [name, ask] of Object.entries(DOORS)) {
    // A door that refuses is a closed door; the transaction around it goes on.
    const out = await tx
      .savepoint((inner) => as(inner as Tx, userId, (t) => ask(t, id)))
      .catch((error: { code?: string }) => {
        if (error.code === '42501') return false;
        throw error;
      });
    if (out) open.push(name);
  }
  return open;
}

const everyDoor = Object.keys(DOORS);

describe('who may read a food', () => {
  it.each([
    ['a coach', () => staff.trainerA.userId],
    ['a workspace owner', () => staff.woA.userId],
    ['a coach of another workspace', () => staff.trainerB.userId],
    ['a sales person', () => staff.salesA.userId],
    ['a client', () => client],
  ])('a hidden food comes out of no door for %s', (_who, id) =>
    rolledBack(async (tx) => {
      const { hidden } = await probes(tx);
      expect(await doorsOpen(tx, id(), hidden)).toEqual([]);
    }),
  );
  it.each([
    ['a coach of another workspace', () => staff.trainerB.userId],
    ['a client', () => client],
  ])('an unchecked food of one team comes out of no door for %s', (_who, id) =>
    rolledBack(async (tx) => {
      const { typed } = await probes(tx);
      expect(await doorsOpen(tx, id(), typed)).toEqual([]);
    }),
  );
  it('the platform owner still sees all three, and a hidden food is not offered in a plan', () =>
    rolledBack(async (tx) => {
      const { hidden, typed, open } = await probes(tx);
      expect(await doorsOpen(tx, staff.po.userId, open)).toEqual(everyDoor);
      expect(await doorsOpen(tx, staff.po.userId, typed)).toEqual(
        expect.arrayContaining([
          'view catalog_food_versions_safe',
          'function food_library_record',
        ]),
      );
      const seen = await doorsOpen(tx, staff.po.userId, hidden);
      expect(seen).toContain('function food_library_record');
      expect(seen).not.toContain('function nutrition_lab_catalogue');
      expect(seen).not.toContain('function nutrition_foods_since');
    }));
  it('a checked food stays open to every coach, and a team keeps what it typed', () =>
    rolledBack(async (tx) => {
      const { open, typed } = await probes(tx);
      for (const who of [staff.trainerA, staff.woA, staff.trainerB])
        expect(await doorsOpen(tx, who.userId, open)).toEqual(everyDoor);
      // A food nobody has checked has no catalogue details yet, so there is nothing behind that one door.
      const withoutDetails = everyDoor.filter(
        (door) => door !== 'table food_catalogue_details',
      );
      for (const who of [staff.trainerA, staff.woA])
        expect(await doorsOpen(tx, who.userId, typed)).toEqual(withoutDetails);
    }));
  it('nobody changes a food through the safe views', () =>
    rolledBack(async (tx) => {
      const { open, typed } = await probes(tx);
      for (const who of [staff.trainerA, staff.woA, staff.po])
        for (const id of [open, typed])
          for (const [view, write] of [
            [
              'catalog_foods_safe',
              (t: Tx) =>
                t`update public.catalog_foods_safe set lifecycle_state = 'removed' where id = ${id}`,
            ],
            [
              'catalog_food_versions_safe',
              (t: Tx) =>
                t`delete from public.catalog_food_versions_safe where food_id = ${id}`,
            ],
            [
              'catalog_food_serving_units_safe',
              (t: Tx) =>
                t`update public.catalog_food_serving_units_safe set basis_qty = 1 where food_id = ${id}`,
            ],
          ] as const) {
            const code = await tx
              .savepoint((s) => as(s as Tx, who.userId, (t) => write(t)))
              .then(
                () => 'written',
                (error: { code?: string }) => error.code,
              );
            // Refused, or a view that cannot be written at all.
            expect(['42501', '55000'], view).toContain(code);
          }
    }));
  it('nobody without an account gets anything', () =>
    rolledBack(async (tx) => {
      const { open } = await probes(tx);
      await tx`select set_config('request.jwt.claims', '', true)`;
      await tx`select set_config('role', 'anon', true)`;
      for (const table of [
        'foods',
        'food_versions',
        'food_catalogue_details',
        'food_serving_units',
        'food_lifecycle_events',
        'catalog_foods_safe',
        'catalog_food_versions_safe',
        'catalog_food_export_safe',
        'catalog_food_serving_units_safe',
      ])
        expect(
          await tx
            .savepoint((s) => s`select 1 from public.${s(table)} limit 1`)
            .then(
              (r) => r.length,
              () => 0,
            ),
          table,
        ).toBe(0);
      await tx`select set_config('role', 'postgres', true)`;
      expect(open).toBeTruthy();
    }));
});
