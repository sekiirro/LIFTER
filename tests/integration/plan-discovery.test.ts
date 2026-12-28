import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type postgres from 'postgres';
import {
  entriesFrom,
  type LibraryRows,
} from '../../lib/plan-discovery/library-rows';
import { sql, twoWorkspaceFixture } from './harness';

const db = sql();
type Tx = postgres.TransactionSql;
let f: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
let foodId: string;
beforeAll(async () => {
  f = await twoWorkspaceFixture();
  foodId = randomUUID();
});
afterAll(() => db.end());

const UNDO = 'undo everything this test did';
/** Runs as the owner of the tables, then takes it all back. */
const trial = (body: (tx: Tx) => Promise<void>) =>
  db
    .begin(async (tx) => {
      await body(tx);
      throw new Error(UNDO);
    })
    .catch((error: Error) => {
      if (error.message !== UNDO) throw error;
    });
async function as<T>(
  tx: Tx,
  who: string | null,
  body: (sp: Tx) => Promise<T>,
): Promise<T> {
  return tx.savepoint(async (sp) => {
    await sp`select set_config('role', ${who ? 'authenticated' : 'anon'}, true), set_config('request.jwt.claims', ${JSON.stringify(who ? { sub: who, role: 'authenticated' } : { role: 'anon' })}, true)`;
    const result = await body(sp as unknown as Tx);
    await sp`reset role`;
    return result;
  }) as Promise<T>;
}
const refused = (work: Promise<unknown>, code: string) =>
  expect(work).rejects.toMatchObject({ code });
const oats = async (tx: Tx) => {
  await tx`set local session_replication_role = replica`;
  await tx`insert into public.foods(id, created_by, current_version) values (${foodId}, ${f.po.userId}, 1)`;
  await tx`insert into public.food_versions(food_id, version, payload, created_by, name_ar, name_en, basis, product_identity_norm, preparation_identity_norm, weighing_state, kcal, protein_g, carbohydrate_g, fat_g)
    values (${foodId}, 1, '{}', ${f.po.userId}, 'شوفان', 'Oats', 'g', ${foodId}, 'ready', 'cooked', 400, 13, 68, 7)`;
  await tx`set local session_replication_role = origin`;
};
const plan = (grams: string) => ({
  schemaVersion: 1,
  structure: 'single_day',
  implicitDayTypeId: 'd',
  title: { ar: 'سر', en: 'secret title' },
  notes: 'secret note',
  dayTypes: [
    {
      id: 'd',
      name: { ar: 'كل يوم', en: 'Every day' },
      trainingDay: false,
      targets: null,
    },
  ],
  meals: [
    {
      id: 'm1',
      name: { ar: 'الفطار', en: 'Breakfast' },
      note: 'secret meal',
      recipeUrl: null,
      items: [
        {
          id: 'i1',
          foodId,
          foodVersion: 1,
          quantity: { value: grams, unit: { kind: 'basis', value: 'g' } },
          note: null,
          alternatives: [],
        },
      ],
    },
    {
      id: 'm2',
      name: { ar: 'العشا', en: 'Dinner' },
      note: null,
      recipeUrl: null,
      items: [],
    },
  ],
});
const create = async (tx: Tx, who = f.trainerA.userId, grams = '200') =>
  (
    (
      await as(
        tx,
        who,
        (sp) =>
          sp`select public.create_nutrition_workspace_template(${f.wsA.id}, 'شوفان الصبح', ${sp.json(plan(grams))}, 1, ${randomUUID()}) as r`,
      )
    )[0]!.r as { template_id: string }
  ).template_id;
const library = async (
  tx: Tx,
  who: string | null,
  known: string | null = null,
  ws = f.wsA.id,
) =>
  (
    await as(
      tx,
      who,
      (sp) =>
        sp`select public.nutrition_plan_library(${ws}, 'template', ${known}) as r`,
    )
  )[0]!.r as LibraryRows;
const details = (
  tx: Tx,
  who: string,
  id: string,
  revision: number,
  name = 'اسم',
  goal: string | null = 'cut',
  tags: string[] = [],
) =>
  as(
    tx,
    who,
    (sp) =>
      sp`select public.set_nutrition_template_details(${f.wsA.id}, ${id}, ${revision}, ${name}, ${goal}, ${tags}) as r`,
  );

describe('searching saved nutrition plans', () => {
  it('knows a plan the moment it is saved: totals, meals and foods, and nothing that was written about a person', () =>
    trial(async (tx) => {
      await oats(tx);
      const id = await create(tx);
      const rows = await library(tx, f.trainerA.userId);
      const entry = entriesFrom(rows, 'templates').find((e) => e.id === id)!;
      expect(entry.versions[0]!.average).toEqual({
        kcal: 800,
        protein: 26,
        carbs: 136,
        fat: 14,
      });
      expect(
        entry.versions[0]!.days[0]!.plates!.map((p) => [
          p.slot,
          p.all.kcal,
          p.foods,
        ]),
      ).toEqual([
        ['breakfast', 800, [foodId]],
        ['dinner', 0, []],
      ]);
      expect(entry.versions[0]!.foods.map((x) => x.ar)).toEqual(['شوفان']);
      expect(JSON.stringify(rows)).not.toContain('secret');
    }));
  it('sends an unchanged library as a stamp only, and checks the person every time', () =>
    trial(async (tx) => {
      await oats(tx);
      const id = await create(tx);
      const { stamp } = await library(tx, f.trainerA.userId);
      expect(await library(tx, f.trainerA.userId, stamp)).toEqual({ stamp });
      await as(
        tx,
        f.trainerA.userId,
        (sp) =>
          sp`select public.set_nutrition_template_favourite(${f.wsA.id}, ${id}, true)`,
      );
      expect((await library(tx, f.trainerA.userId, stamp)).plans).toBeDefined();
      for (const who of [f.trainerB.userId, null])
        await refused(library(tx, who, stamp), '42501');
    }));
  it('keeps the facts of one workspace away from another, and lets nobody write them', () =>
    trial(async (tx) => {
      await oats(tx);
      await create(tx);
      const count = (who: string) =>
        as(
          tx,
          who,
          (sp) =>
            sp`select count(*)::int as n from public.nutrition_plan_facts where workspace_id = ${f.wsA.id}`,
        );
      expect((await count(f.trainerA.userId))[0]!.n).toBeGreaterThan(0);
      expect((await count(f.trainerB.userId))[0]!.n).toBe(0);
      await refused(
        as(
          tx,
          f.trainerA.userId,
          (sp) => sp`delete from public.nutrition_plan_facts`,
        ),
        '42501',
      );
    }));
  it('never stops a coach from saving a plan it cannot read', () =>
    trial(async (tx) => {
      const id = await create(tx);
      const [row] =
        await tx`select unreadable from public.nutrition_plan_facts where plan_id = ${id}`;
      expect(row!.unreadable).toBeGreaterThan(0);
    }));
});

describe('what a coach says about a template', () => {
  it('renames without a new version, and tells the second of two coaches instead of overwriting', () =>
    trial(async (tx) => {
      const id = await create(tx);
      expect(
        (
          await details(tx, f.trainerA.userId, id, 0, ' اسم جديد ', 'bulk', [
            'سريع',
            ' سريع ',
            '',
          ])
        )[0]!.r,
      ).toBe(1);
      const [row] =
        await tx`select t.display_name, t.current_version, d.goal, d.tags from public.nutrition_workspace_templates t join public.nutrition_template_details d on d.template_id = t.id where t.id = ${id}`;
      expect(row).toEqual({
        display_name: 'اسم جديد',
        current_version: 1,
        goal: 'bulk',
        tags: ['سريع'],
      });
      await refused(details(tx, f.trainerA.userId, id, 0), '40001');
      await refused(
        details(tx, f.trainerA.userId, id, 1, 'اسم', 'shred'),
        '22023',
      );
      await refused(details(tx, f.trainerA.userId, id, 1, '  '), '22023');
      await refused(details(tx, f.trainerB.userId, id, 1), '42501');
    }));
  it('archives and brings back exactly what was there', () =>
    trial(async (tx) => {
      const id = await create(tx);
      const status = async () =>
        (
          await tx`select status, current_version, retired_at is null as open from public.nutrition_workspace_templates where id = ${id}`
        )[0];
      const restore = (who: string) =>
        as(
          tx,
          who,
          (sp) =>
            sp`select public.restore_nutrition_workspace_template(${f.wsA.id}, ${id})`,
        );
      await as(
        tx,
        f.trainerA.userId,
        (sp) =>
          sp`select public.retire_nutrition_workspace_template(${f.wsA.id}, ${id}, 1, ${randomUUID()})`,
      );
      await refused(details(tx, f.trainerA.userId, id, 0), '55000');
      await refused(restore(f.trainerB.userId), '42501');
      await restore(f.trainerA.userId);
      expect(await status()).toEqual({
        status: 'active',
        current_version: 1,
        open: true,
      });
    }));
  it('keeps favourites personal and counts one press as one use', () =>
    trial(async (tx) => {
      const id = await create(tx);
      await as(
        tx,
        f.trainerA.userId,
        (sp) =>
          sp`select public.set_nutrition_template_favourite(${f.wsA.id}, ${id}, true)`,
      );
      const mine = async (who: string) =>
        (await library(tx, who)).plans.find((p) => p.id === id)!;
      expect((await mine(f.trainerA.userId)).favourite).toBe(true);
      expect((await mine(f.po.userId)).favourite).toBe(false);
      const key = randomUUID();
      const use = (who: string) =>
        as(
          tx,
          who,
          (sp) =>
            sp`select public.record_nutrition_template_use(${f.wsA.id}, ${id}, ${key})`,
        );
      await use(f.trainerA.userId);
      await use(f.trainerA.userId);
      expect((await mine(f.trainerA.userId)).uses).toBe(1);
      await refused(use(f.trainerB.userId), '42501');
    }));
});
