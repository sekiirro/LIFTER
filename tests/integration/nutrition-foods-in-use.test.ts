import { randomUUID } from 'node:crypto';
import type postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  clientNotesFixture,
  type ClientNotesFixture,
} from './client-notes-fixture';

/* 20270311001000: the foods of a plan, for whoever may open that plan, also when a food was hidden later or typed by another
   team. A list of ids opens nothing. Every case is rolled back. */
type Tx = postgres.TransactionSql;
let fixture: ClientNotesFixture;
let f: ClientNotesFixture['context'];
let client: { clientId: string; userId: string };
beforeAll(async () => {
  fixture = await clientNotesFixture();
  f = fixture.context;
  const [row] =
    await fixture.db`select auth_user_id from public.clients where id=${fixture.clientId}`;
  client = {
    clientId: fixture.clientId,
    userId: row!.auth_user_id as string,
  };
});
afterAll(async () => fixture?.close());

const BACK = 'foods_in_use_rollback';
const once = (body: (tx: Tx) => Promise<void>) =>
  expect(
    fixture.db.begin(async (tx) => {
      await body(tx);
      throw new Error(BACK);
    }),
  ).rejects.toThrow(BACK);
const as = async (tx: Tx, id: string) => {
  await tx`select set_config('role', 'authenticated', true)`;
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: id, role: 'authenticated' })}, true)`;
};
const alone = (tx: Tx) => tx`select set_config('role', 'postgres', true)`;

/** A food in the catalogue: checked, or hidden from every coach. */
async function food(tx: Tx, trust: 'verified' | 'hidden') {
  const id = randomUUID();
  await tx`insert into public.foods (id, created_by, current_version) values (${id}, ${f.po.userId}, 1)`;
  await tx`insert into public.food_versions (food_id, version, payload, created_by, name_ar, name_en, basis,
      product_identity_norm, preparation_identity_norm, weighing_state, kcal, protein_g, carbohydrate_g, fat_g, fiber_g)
    values (${id}, 1, '{}'::jsonb, ${f.po.userId}, ${`أكل ${id}`}, ${`Food ${id}`}, 'g', ${`probe:${id}`}, 'ready',
      'not_applicable', 200, 10, 20, 8, null)`;
  await tx`insert into public.food_serving_units (food_id, food_version, basis, unit_key, label_ar, label_en, basis_qty)
    values (${id}, 1, 'g', 'slice', 'شريحة', '1 slice', 30)`;
  await tx`insert into public.food_catalogue_details (food_id, slug, state, trust)
    values (${id}, ${`probe-${id}`}, 'ready', ${trust})`;
  return id;
}
const plan = (id: string, alternative?: string) => ({
  schemaVersion: 1,
  structure: 'single_day',
  title: { ar: 'خطة', en: 'Plan' },
  notes: null,
  implicitDayTypeId: 'every',
  dayTypes: [
    {
      id: 'every',
      name: { ar: 'كل يوم', en: 'Every day' },
      trainingDay: false,
      targets: null,
    },
  ],
  meals: [
    {
      id: randomUUID(),
      name: { ar: 'فطار', en: 'Breakfast' },
      note: null,
      recipeUrl: null,
      items: [
        {
          id: randomUUID(),
          foodId: id,
          foodVersion: 1,
          quantity: { value: '100', unit: { kind: 'basis', value: 'g' } },
          note: null,
          alternatives: alternative
            ? [
                {
                  id: randomUUID(),
                  foodId: alternative,
                  foodVersion: 1,
                  quantity: {
                    value: '2',
                    unit: { kind: 'serving', unitKey: 'slice' },
                  },
                },
              ]
            : [],
        },
      ],
    },
  ],
});
const draft = async (tx: Tx, content: object) =>
  (
    await tx`select public.create_plan_draft(${f.wsA.id}, ${client.clientId}, 'nutrition',
      ${tx.json(content as postgres.JSONValue)}, ${randomUUID()}) as id`
  )[0]!.id as string;
const ask = async (tx: Tx, ids: string[], version = 1) =>
  tx`select * from public.nutrition_foods_in_use(${tx.json(ids.map((id) => ({ id, version })))})`;
const refused = (tx: Tx, code: string, run: (tx: Tx) => Promise<unknown>) =>
  expect(
    tx.savepoint((point) => run(point as unknown as Tx)),
  ).rejects.toMatchObject({ code });

describe('the foods of a plan', () => {
  it('come with what is needed to name and count them, also when hidden, replacements too', () =>
    once(async (tx) => {
      const main = await food(tx, 'hidden');
      const instead = await food(tx, 'hidden');
      await as(tx, f.trainerA.userId);
      await draft(tx, plan(main, instead));
      const rows = await ask(tx, [main, instead]);
      expect(rows.map((row) => row.food_id).sort()).toEqual(
        [main, instead].sort(),
      );
      expect(rows[0]).toMatchObject({
        version: 1,
        basis: 'g',
        kcal: '200.0',
        servings: [
          {
            unit_key: 'slice',
            label_ar: 'شريحة',
            label_en: '1 slice',
            basis_qty: 30,
          },
        ],
      });
    }));
  it('what a hidden food contains comes with it, and nothing is made up for one nobody checked', () =>
    once(async (tx) => {
      const checked = await food(tx, 'hidden');
      const bare = await food(tx, 'hidden');
      await tx`update public.food_catalogue_details set contains_flags = ${tx.json({ egg: 'yes', milk: 'no' })},
        diet_flags = ${tx.json({ vegan: false })} where food_id = ${checked}`;
      await as(tx, f.trainerA.userId);
      await draft(tx, plan(checked, bare));
      const rows = await ask(tx, [checked, bare]);
      const of = (id: string) => rows.find((row) => row.food_id === id);
      expect(of(checked)).toMatchObject({
        contains_flags: { egg: 'yes', milk: 'no' },
        diet_flags: { vegan: false },
      });
      expect(of(bare)).toMatchObject({
        contains_flags: null,
        diet_flags: null,
      });
    }));
  it('ids alone open nothing: not without a plan, not in another version', () =>
    once(async (tx) => {
      const [used, unused] = [
        await food(tx, 'hidden'),
        await food(tx, 'hidden'),
      ];
      await as(tx, f.trainerA.userId);
      await draft(tx, plan(used));
      expect(await ask(tx, [unused])).toHaveLength(0);
      expect(await ask(tx, [used], 2)).toHaveLength(0);
      expect(await ask(tx, [used, unused])).toHaveLength(1);
    }));
  it('a coach of another workspace gets nothing from this plan', () =>
    once(async (tx) => {
      const id = await food(tx, 'hidden');
      await as(tx, f.trainerA.userId);
      await draft(tx, plan(id));
      await alone(tx);
      await as(tx, f.trainerB.userId);
      expect(await ask(tx, [id])).toHaveLength(0);
    }));
  it('a client, a sales person and somebody signed out are refused', () =>
    once(async (tx) => {
      const id = await food(tx, 'hidden');
      await as(tx, f.trainerA.userId);
      await draft(tx, plan(id));
      for (const who of [client.userId, f.salesA.userId]) {
        await alone(tx);
        await as(tx, who);
        await refused(tx, '42501', (t) => ask(t, [id]));
      }
      await alone(tx);
      await tx`select set_config('role', 'anon', true)`;
      await refused(tx, '42501', (t) => ask(t, [id]));
    }));
  it('a draft that holds a hidden food can be saved again and keeps it', () =>
    once(async (tx) => {
      const id = await food(tx, 'hidden');
      const content = plan(id);
      await as(tx, f.trainerA.userId);
      const planId = await draft(tx, content);
      await tx`select public.save_plan_draft(${planId}, 1, ${tx.json({
        ...content,
        notes: 'changed',
      } as postgres.JSONValue)}, ${randomUUID()})`;
      expect(await ask(tx, [id])).toHaveLength(1);
    }));
  it('anything but a short list of ids and versions is refused', () =>
    once(async (tx) => {
      await as(tx, f.trainerA.userId);
      const id = randomUUID();
      for (const bad of [
        {},
        [id],
        [{ id }],
        [{ id: 'x', version: 1 }],
        [{ id, version: 0 }],
        [{ id, version: '1; drop table foods' }],
        Array.from({ length: 201 }, () => ({ id, version: 1 })),
      ])
        await refused(
          tx,
          '22023',
          (t) =>
            t`select * from public.nutrition_foods_in_use(${t.json(bad as postgres.JSONValue)})`,
        );
    }));
});
