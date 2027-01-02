import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { changeMainFood } from '../../lib/nutrition-lab/main-food';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';
import {
  asUser,
  grams,
  inRolledBackTx,
  ITEM,
  itemsOf,
  optionId,
  OTHER,
  setupMainChange,
  TWIN,
  type Foods,
  type MainChange,
} from './food-main-change-fixture';
import { admin, anonClient } from './harness';

// T02-F: preparing a new main food for a client's request. Publishing is in the -publish file.

let x: MainChange;
beforeAll(async () => {
  x = await setupMainChange();
});
afterAll(async () => x?.db.end());

type Name = keyof Foods;
const nameOf = (foodId: string) =>
  (Object.keys(x.foods) as Name[]).find((key) => x.foods[key] === foodId)!;

describe('the rotation', () => {
  it.each<[string, Name[], Name, Name[]]>([
    ['no option', [], 'N', ['M']],
    ['one option', ['A'], 'N', ['M', 'A']],
    ['two options', ['A', 'B'], 'N', ['M', 'A', 'B']],
    ['the first option picked', ['A', 'B', 'C'], 'A', ['M', 'B', 'C']],
    ['the middle option picked', ['A', 'B', 'C'], 'B', ['M', 'A', 'C']],
    ['the last option picked', ['A', 'B', 'C'], 'C', ['M', 'A', 'B']],
    ['the old food already an option', ['A', 'M'], 'N', ['M', 'A']],
  ])('%s', async (_, before, food, after) => {
    const opened = await x.open(
      x.doc(
        x.item(
          ITEM,
          before.map((name) => x.foods[name]),
        ),
      ),
    );
    const answer = await x.prepare(opened.requestId, { food: x.foods[food] });
    expect(answer).toMatchObject({ status: 'prepared', draft_version: 2 });
    const item = await x.itemIn(opened.planId);
    expect(item).toMatchObject({
      id: ITEM,
      foodId: x.foods[food],
      quantity: grams('120'),
      note: null,
    });
    expect(item.alternatives.map((alt) => nameOf(alt.foodId))).toEqual(after);
    // The old food: its own amount, an id no option ever had.
    const first = item.alternatives[0]!;
    expect(first.quantity).toEqual(grams('150'));
    expect(before.map((_, n) => optionId(ITEM, n))).not.toContain(first.id);
    // Kept options are the same objects; the picked one's id is gone.
    for (const alt of item.alternatives.slice(1)) {
      const at = before.indexOf(nameOf(alt.foodId));
      expect(alt).toEqual({
        id: optionId(ITEM, at),
        foodId: alt.foodId,
        foodVersion: 1,
        quantity: grams(String(100 + at)),
      });
    }
    if (before.includes(food))
      expect(item.alternatives.map((alt) => alt.id)).not.toContain(
        optionId(ITEM, before.indexOf(food)),
      );
  });

  it('keeps the note, or leaves the old food out, when asked', async () => {
    const opened = await x.open(
      x.doc(x.item(ITEM, [x.foods.A, x.foods.N, x.foods.C])),
    );
    await x.prepare(opened.requestId, { keepOld: false, keepNote: true });
    const item = await x.itemIn(opened.planId);
    expect(item.note).toBe('grill it');
    expect(item.alternatives.map((alt) => alt.id)).toEqual([
      optionId(ITEM, 0),
      optionId(ITEM, 2),
    ]);
  });

  it('takes the old food out completely, also where it was already an option', async () => {
    const opened = await x.open(x.doc(x.item(ITEM, [x.foods.A, x.foods.M])));
    await x.prepare(opened.requestId, { keepOld: false });
    const item = await x.itemIn(opened.planId);
    expect(item.alternatives.map((alt) => alt.id)).toEqual([optionId(ITEM, 0)]);
  });

  it('records what was prepared', async () => {
    const opened = await x.open();
    await x.prepare(opened.requestId);
    expect(await x.request(opened.requestId)).toMatchObject({
      status: 'open',
      prepared_kind: 'main',
      prepared_alternative_id: null,
      prepared_by: x.f.trainerA.userId,
    });
    expect(await x.changeRow(opened.requestId)).toMatchObject({
      item_id: ITEM,
      food_id: x.foods.N,
      food_version: 1,
      quantity: grams('120'),
      outgoing: null,
      kept_old: true,
      after_item: await x.itemIn(opened.planId),
    });
  });
});

describe('a fourth option', () => {
  const full = () =>
    x.open(x.doc(x.item(ITEM, [x.foods.A, x.foods.B, x.foods.C])));

  it('writes nothing until the one that leaves is named', async () => {
    const opened = await full();
    const before = await x.untouched(opened);
    for (const outgoing of [null, optionId(ITEM, 0)]) {
      const answer = await x.prepare(opened.requestId, { outgoing });
      expect(answer).toMatchObject({
        status: 'confirm_outgoing',
        outgoing: { id: optionId(ITEM, 2), foodId: x.foods.C },
      });
      expect(await x.untouched(opened)).toEqual(before);
    }
    const answer = await x.prepare(opened.requestId, {
      outgoing: optionId(ITEM, 2),
    });
    expect(answer).toMatchObject({
      status: 'prepared',
      outgoing: { id: optionId(ITEM, 2) },
    });
    expect((await x.itemIn(opened.planId)).alternatives).toHaveLength(3);
  });

  it('does not touch an item that would lose more than one', async () => {
    const opened = await x.open(
      x.doc(x.item(ITEM, [x.foods.A, x.foods.B, x.foods.C, x.foods.X])),
    );
    const before = await x.untouched(opened);
    expect((await x.prepare(opened.requestId)).status).toBe('invalid');
    expect(await x.untouched(opened)).toEqual(before);
  });
});

describe('refusals write nothing', () => {
  it('same food, unknown food, wrong unit, stale versions, bad input', async () => {
    const opened = await x.open();
    const before = await x.untouched(opened);
    const cases: [Parameters<MainChange['prepare']>[1], string][] = [
      [{ food: x.foods.M }, 'same_food'],
      [{ food: x.foods.M, quantity: grams('999') }, 'same_food'],
      [{ food: randomUUID() }, 'invalid_food'],
      [
        { quantity: { value: '1', unit: { kind: 'basis', value: 'ml' } } },
        'invalid_food',
      ],
      [
        { quantity: { value: '1', unit: { kind: 'serving', unitKey: 'cup' } } },
        'invalid_food',
      ],
      [{ draft: 9 }, 'stale_version'],
      [{ published: 9 }, 'stale_version'],
      [{ quantity: { ...grams('1'), extra: true } }, 'invalid'],
      [{ quantity: { value: 1, unit: grams('1').unit } }, 'invalid'],
    ];
    for (const [options, status] of cases) {
      expect((await x.prepare(opened.requestId, options)).status).toBe(status);
      expect(await x.untouched(opened)).toEqual(before);
    }
  });

  it('an item no longer in the draft', async () => {
    const opened = await x.open();
    await x.save(opened.planId, x.doc(x.item(OTHER, [])));
    const before = await x.untouched(opened);
    expect((await x.prepare(opened.requestId, { draft: 2 })).status).toBe(
      'target_missing',
    );
    expect(await x.untouched(opened)).toEqual(before);
  });
});

describe('only the requested item changes', () => {
  it('leaves the same food in other meals and days, and unrelated edits, as they are', async () => {
    const meal = (id: string, items: ReturnType<MainChange['item']>[]) => ({
      id,
      name: { ar: id, en: id },
      note: null,
      recipeUrl: null,
      items,
    });
    const cycle: NutritionDocumentV1 = {
      ...x.doc(),
      structure: 'cycle',
      implicitDayTypeId: undefined,
      meals: undefined,
      days: [
        {
          dayIndex: 0,
          dayTypeId: 'dt-1',
          meals: [
            meal('m1', [x.item(ITEM, [x.foods.A])]),
            meal('m2', [x.item(OTHER, [x.foods.A])]),
          ],
        },
        {
          dayIndex: 1,
          dayTypeId: 'dt-1',
          meals: [meal('m3', [x.item(TWIN, [x.foods.A])])],
        },
      ],
    };
    const opened = await x.open(cycle);
    const edited = (await x.draft(opened.planId)).content;
    itemsOf(edited).find((i) => i.id === OTHER)!.quantity = grams('77');
    edited.notes = 'drink water';
    await x.save(opened.planId, edited);
    const before = (await x.draft(opened.planId)).content;

    await x.prepare(opened.requestId, { draft: 2 });
    const after = (await x.draft(opened.planId)).content;
    const restored = structuredClone(after);
    const target = restored.days![0]!.meals[0]!.items;
    target[0] = itemsOf(before).find((i) => i.id === ITEM)!;
    expect(restored).toEqual(before);
    expect(itemsOf(after).find((i) => i.id === ITEM)!.foodId).toBe(x.foods.N);
  });
});

describe('replay and two coaches', () => {
  it('answers a repeat with the stored result and refuses the key for something else', async () => {
    const opened = await x.open();
    const key = randomUUID();
    const first = await x.prepare(opened.requestId, { key });
    const state = await x.untouched(opened);
    const again = await x.prepare(opened.requestId, { key });
    expect(again).toEqual({ ...first, replay: true });
    expect(await x.prepare(opened.requestId, { key, food: x.foods.X })).toEqual(
      { status: 'key_conflict' },
    );
    expect(await x.untouched(opened)).toEqual(state);
  });

  it('refuses a key already used to save the draft', async () => {
    const opened = await x.open();
    const key = randomUUID();
    const saved = await x.coach.rpc('save_plan_draft', {
      p_plan_id: opened.planId,
      p_expected_draft_version: 1,
      p_content: (await x.draft(opened.planId)).content,
      p_operation_key: key,
    });
    expect(saved.error).toBeNull();
    expect((await x.prepare(opened.requestId, { key, draft: 2 })).status).toBe(
      'key_conflict',
    );
    expect(await x.changeRow(opened.requestId)).toBeUndefined();
  });

  it('lets one of two coaches win', async () => {
    const opened = await x.open();
    const answers = await Promise.all([
      x.prepare(opened.requestId),
      x.prepare(opened.requestId, { food: x.foods.X }, x.f.woA.client),
    ]);
    const statuses = answers.map((a) => a.status);
    expect(statuses.filter((s) => s === 'prepared')).toHaveLength(1);
    expect(['already_prepared', 'stale_version']).toContain(
      statuses.find((s) => s !== 'prepared'),
    );
    expect((await x.draft(opened.planId)).version).toBe(2);
  });
});

describe('choosing again', () => {
  it('starts from the item as it was, so the first pick never becomes an option', async () => {
    const opened = await x.open();
    await x.prepare(opened.requestId);
    expect((await x.prepare(opened.requestId, { draft: 2 })).status).toBe(
      'already_prepared',
    );
    const answer = await x.prepare(opened.requestId, {
      food: x.foods.X,
      again: true,
      draft: 2,
    });
    expect(answer).toMatchObject({ status: 'prepared', draft_version: 3 });
    const item = await x.itemIn(opened.planId);
    expect(item.foodId).toBe(x.foods.X);
    expect(item.alternatives.map((alt) => alt.foodId)).toEqual([
      x.foods.M,
      x.foods.A,
    ]);
    const row = await x.changeRow(opened.requestId);
    expect(row!.food_id).toBe(x.foods.X);
    expect((row!.before_item as { foodId: string }).foodId).toBe(x.foods.M);
  });

  it('refuses when the item was edited since', async () => {
    const opened = await x.open();
    await x.prepare(opened.requestId);
    const edited = (await x.draft(opened.planId)).content;
    itemsOf(edited)[0]!.quantity = grams('130');
    await x.save(opened.planId, edited);
    const before = await x.untouched(opened);
    expect(
      (await x.prepare(opened.requestId, { again: true, draft: 3 })).status,
    ).toBe('changed_since');
    expect(await x.untouched(opened)).toEqual(before);
  });

  it('does not redo a request prepared the old way, and the old way refuses the new', async () => {
    const approve = (requestId: string, draft: number) =>
      x.coach.rpc('approve_food_replacement_request', {
        p_request_id: requestId,
        p_food_id: x.foods.X,
        p_food_version: 1,
        p_quantity: grams('100'),
        p_replace_alternative_id: null,
        p_expected_draft_version: draft,
        p_operation_key: randomUUID(),
      });
    const old = await x.open();
    expect((await approve(old.requestId, 1)).data).toMatchObject({
      status: 'prepared',
    });
    expect(
      (await x.prepare(old.requestId, { again: true, draft: 2 })).status,
    ).toBe('already_prepared');
    const main = await x.open();
    await x.prepare(main.requestId);
    expect((await approve(main.requestId, 2)).data).toEqual({
      status: 'already_prepared',
    });
  });
});

describe('access', () => {
  it('is closed to the other gym, Sales, the client and nobody', async () => {
    const opened = await x.open();
    const before = await x.untouched(opened);
    for (const actor of [
      x.f.trainerB.client,
      x.f.salesA.client,
      x.client.client,
      anonClient(),
    ]) {
      const result = await actor.rpc(
        'prepare_main_food_change',
        x.args(opened.requestId),
      );
      expect(result.error?.code).toBe('42501');
      /* Refused before anything is looked at: not even how old the draft is may be learned. */
      const guess = await actor.rpc(
        'prepare_main_food_change',
        x.args(opened.requestId, { draft: 999, published: 999 }),
      );
      expect(guess.error?.code).toBe('42501');
    }
    const unknown = await x.coach.rpc(
      'prepare_main_food_change',
      x.args(randomUUID()),
    );
    expect(unknown.error?.code).toBe('42501');
    expect(await x.untouched(opened)).toEqual(before);
  });

  it('is closed to a coach who left', async () => {
    const opened = await x.open();
    await inRolledBackTx(x, async (tx) => {
      await tx`update public.workspace_memberships set revoked_at = now(), revoked_by = ${x.f.woA.userId}
        where workspace_id = ${x.f.wsA.id} and user_id = ${x.f.trainerA.userId} and revoked_at is null`;
      await expect(
        asUser(tx, x.f.trainerA.userId, async (sp) => {
          await sp`select public.prepare_main_food_change(${opened.requestId}, ${x.foods.N}, 1,
            ${sp.json(grams('1'))}, true, false, null, false, 1, 1, ${randomUUID()})`;
        }),
      ).rejects.toMatchObject({ code: '42501' });
    });
  });

  it('takes no direct write on the new table, from anyone', async () => {
    const opened = await x.open();
    await x.prepare(opened.requestId);
    const row = await x.changeRow(opened.requestId);
    for (const actor of [x.client.client, x.coach, x.f.woA.client, admin()]) {
      const table = () => actor.from('food_request_main_changes');
      expect((await table().insert({ ...row })).error).not.toBeNull();
      expect(
        (
          await table()
            .update({ kept_old: false })
            .eq('request_id', row!.request_id)
        ).error,
      ).not.toBeNull();
      expect(
        (await table().delete().eq('request_id', row!.request_id)).error,
      ).not.toBeNull();
    }
    await expect(
      x.db`update public.food_request_main_changes set kept_old = false where request_id = ${opened.requestId}`,
    ).rejects.toMatchObject({ code: '23514' });
    expect(await x.changeRow(opened.requestId)).toEqual(row);
  });

  it('tells the client nothing about the new food before publishing', async () => {
    const secret = await x.seed('Lentils');
    const opened = await x.open();
    await x.prepare(opened.requestId, { food: secret });
    const client = x.client.client;
    const table = await client.from('food_request_main_changes').select('*');
    expect(table.data ?? []).toEqual([]);
    const reads = [
      await client
        .from('food_replacement_requests')
        .select('*')
        .eq('id', opened.requestId),
      await client.rpc('client_plan_projection'),
      await client.rpc('read_client_notices', {}),
      await client.rpc('client_progress_timeline', {
        p_workspace_id: x.f.wsA.id,
        p_client_id: x.clientId,
      }),
    ];
    for (const read of reads) {
      expect(read.error).toBeNull();
      expect(JSON.stringify(read.data)).not.toContain(secret);
    }
    const cancel = await client.rpc('cancel_food_replacement_request', {
      p_request_id: opened.requestId,
    });
    expect(cancel.data).toEqual({ status: 'already_prepared' });
    const other = await x.f.trainerB.client
      .from('food_request_main_changes')
      .select('request_id');
    expect(other.data).toEqual([]);
  });
});

describe('the database and changeMainFood agree', () => {
  it.each<[Name[], Name, boolean, boolean]>([
    [[], 'N', true, false],
    [['A'], 'N', true, true],
    [['A', 'B'], 'B', true, false],
    [['A', 'B', 'C'], 'N', true, false],
    [['A', 'B', 'C'], 'A', false, true],
    [['M', 'A'], 'N', true, false],
    [['M', 'A'], 'N', false, false],
    [['A', 'B', 'C', 'X'], 'X', true, false],
  ])('options %j, pick %s', async (before, food, keepOld, keepNote) => {
    const source = x.doc(
      x.item(
        ITEM,
        before.map((name) => x.foods[name]),
      ),
    );
    const opened = await x.open(source);
    const mine = changeMainFood(
      source,
      ITEM,
      { id: x.foods[food], version: 1 },
      grams('120'),
      { keepOld, keepNote, newId: () => 'new' },
    );
    if (!('doc' in mine)) throw new Error('expected a change');
    const answer = await x.prepare(opened.requestId, {
      food: x.foods[food],
      keepOld,
      keepNote,
      outgoing: mine.outgoing?.id ?? null,
    });
    expect(answer.status).toBe('prepared');
    expect(answer.outgoing ?? null).toEqual(mine.outgoing);
    const theirs = await x.itemIn(opened.planId);
    const known = before.map((_, n) => optionId(ITEM, n));
    for (const alt of theirs.alternatives)
      if (!known.includes(alt.id)) alt.id = 'new';
    expect(theirs).toEqual(itemsOf(mine.doc)[0]);
  });
});
