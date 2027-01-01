import { describe, expect, it } from 'vitest';
import { changeMainFood } from '../../lib/nutrition-lab/main-food';
import {
  mapMainFoodResult,
  otherChanges,
  parseMainFoodInput,
  rowPrepared,
} from '../../lib/progress-coaching/food-replacement/main-food';
import { parseRequestRow } from '../../lib/progress-coaching/food-replacement/validation';
import type {
  NutritionDocumentV1,
  NutritionItem,
} from '../../lib/plans/nutrition/types';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [M, A, B, C, N] = [id(1), id(2), id(3), id(4), id(5)] as const;
const ITEM = id(10);
const NEW_ID = id(99);
const grams = (value: string) => ({
  value,
  unit: { kind: 'basis' as const, value: 'g' as const },
});
const option = (n: number, foodId: string) => ({
  id: id(20 + n),
  foodId,
  foodVersion: 1,
  quantity: grams(String(100 + n)),
});
const item = (
  foods: string[],
  over: Partial<NutritionItem> = {},
): NutritionItem => ({
  id: ITEM,
  foodId: M,
  foodVersion: 1,
  quantity: grams('150'),
  note: 'grill it',
  alternatives: foods.map((food, n) => option(n, food)),
  ...over,
});
const doc = (...items: NutritionItem[]): NutritionDocumentV1 => ({
  schemaVersion: 1,
  structure: 'single_day',
  implicitDayTypeId: 'dt',
  dayTypes: [
    {
      id: 'dt',
      name: { ar: 'يوم', en: 'Day' },
      trainingDay: true,
      targets: null,
    },
  ],
  meals: [
    {
      id: 'meal',
      name: { ar: 'وجبة', en: 'Meal' },
      note: null,
      recipeUrl: null,
      items,
    },
  ],
  title: null,
  notes: null,
});

function change(
  options: string[],
  food = N,
  opts: { keepOld?: boolean; keepNote?: boolean } = {},
) {
  const result = changeMainFood(
    doc(item(options)),
    ITEM,
    { id: food, version: 2 },
    grams('90'),
    { keepOld: true, keepNote: false, newId: () => NEW_ID, ...opts },
  );
  if (!('doc' in result)) return result;
  const after = result.doc.meals![0]!.items[0]!;
  return {
    after,
    foods: after.alternatives.map((alt) => alt.foodId),
    outgoing: result.outgoing?.id ?? null,
  };
}

describe('changeMainFood', () => {
  it.each([
    ['no options', [], [M], null],
    ['one option', [A], [M, A], null],
    ['two options', [A, B], [M, A, B], null],
    ['three options, the last leaves', [A, B, C], [M, A, B], id(22)],
    ['the first is promoted', [N, B, C], [M, B, C], null],
    ['the middle is promoted', [A, N, C], [M, A, C], null],
    ['the last is promoted', [A, B, N], [M, A, B], null],
    ['the old food already among the options', [A, M], [M, A], null],
  ])('%s', (_, before, after, outgoing) => {
    expect(change(before)).toMatchObject({ foods: after, outgoing });
  });

  it('keeps the item id and the kept options, and gives the old food a new id', () => {
    const result = change([A, N, C]);
    if (!('after' in result)) throw new Error('expected a change');
    expect(result.after).toMatchObject({
      id: ITEM,
      foodId: N,
      foodVersion: 2,
      quantity: grams('90'),
    });
    expect(result.after.alternatives).toEqual([
      { id: NEW_ID, foodId: M, foodVersion: 1, quantity: grams('150') },
      option(0, A),
      option(2, C),
    ]);
  });

  it('drops the note unless asked to keep it', () => {
    expect(change([A])).toMatchObject({ after: { note: null } });
    expect(change([A], N, { keepNote: true })).toMatchObject({
      after: { note: 'grill it' },
    });
  });

  it('can leave the old food out', () => {
    expect(change([A, N, C], N, { keepOld: false })).toMatchObject({
      foods: [A, C],
      outgoing: null,
    });
  });

  it('takes the old food out completely, also where it was already an option', () => {
    expect(change([A, M], N, { keepOld: false })).toMatchObject({
      foods: [A],
      outgoing: null,
    });
  });

  it('writes nothing for the same food, a missing item or an item far over the cap', () => {
    expect(change([A], M)).toEqual({ same: true });
    expect(change([A, B, C, id(6)])).toEqual({ invalid: true });
    expect(
      changeMainFood(doc(item([])), id(11), { id: N, version: 1 }, grams('1'), {
        keepOld: true,
        keepNote: false,
        newId: () => NEW_ID,
      }),
    ).toEqual({ missing: true });
  });
});

describe('input and outcomes', () => {
  const input = {
    requestId: id(30),
    foodId: N,
    foodVersion: 1,
    quantity: grams('90'),
    keepOld: true,
    keepNote: false,
    expectedOutgoing: null,
    again: false,
    expectedDraftVersion: 1,
    expectedPublishedVersion: 1,
    operationKey: id(31),
  };

  it('accepts the whole input and nothing else', () => {
    expect(parseMainFoodInput(input)).toEqual(input);
    for (const bad of [
      { ...input, workspaceId: id(1) },
      { ...input, keepOld: 'yes' },
      { ...input, expectedOutgoing: 'x' },
      { ...input, expectedDraftVersion: 0 },
      { ...input, quantity: { ...grams('90'), extra: 1 } },
      { ...input, quantity: grams('0') },
    ])
      expect(parseMainFoodInput(bad)).toBeNull();
  });

  it('maps database answers to a closed set', () => {
    expect(
      mapMainFoodResult({
        data: { status: 'confirm_outgoing', outgoing: option(2, C) },
        error: null,
      }),
    ).toEqual({ status: 'confirm_outgoing', outgoing: option(2, C) });
    expect(mapMainFoodResult({ data: null, error: { code: '42501' } })).toEqual(
      { status: 'denied' },
    );
    expect(
      mapMainFoodResult({ data: { status: 'surprise' }, error: null }),
    ).toEqual({ status: 'unavailable' });
  });
});

describe('request rows', () => {
  const row = {
    id: id(30),
    client_id: id(32),
    plan_id: id(33),
    plan_version_id: id(34),
    item_id: ITEM,
    request_text: 'x',
    status: 'open',
    prepared_alternative_id: null,
    created_at: '2026-12-31T10:00:00Z',
    resolved_at: null,
  };

  it('counts both ways as a prepared draft', () => {
    expect(parseRequestRow(row)).toMatchObject({
      draftPrepared: false,
      preparedKind: null,
    });
    expect(parseRequestRow({ ...row, prepared_kind: 'main' })).toMatchObject({
      draftPrepared: true,
      preparedKind: 'main',
    });
    expect(
      parseRequestRow({ ...row, prepared_alternative_id: id(20) }),
    ).toMatchObject({ draftPrepared: true, preparedKind: 'alternative' });
  });

  it('says whether the draft still carries what was prepared', () => {
    const draft = doc(item([A]));
    expect(rowPrepared(row, draft, undefined)).toBeNull();
    const main = { ...row, prepared_kind: 'main' };
    expect(rowPrepared(main, draft, item([A]))).toEqual({
      kind: 'main',
      intact: true,
    });
    expect(rowPrepared(main, draft, item([B]))).toEqual({
      kind: 'main',
      intact: false,
    });
    expect(
      rowPrepared({ ...row, prepared_alternative_id: id(20) }, draft, null),
    ).toEqual({ kind: 'alternative', intact: true });
    expect(
      rowPrepared({ ...row, prepared_alternative_id: id(29) }, draft, null),
    ).toEqual({ kind: 'alternative', intact: false });
  });
});

describe('otherChanges', () => {
  const second = item([], { id: id(11), foodId: B });

  it('leaves the requested item out', () => {
    expect(
      otherChanges(
        doc(item([A]), second),
        doc(item([B], { foodId: N }), second),
        ITEM,
      ),
    ).toEqual([]);
  });

  it('counts the rest by meal and for the plan', () => {
    const published = doc(item([A]), second);
    const draft = {
      ...doc(item([A]), { ...second, quantity: grams('10') }),
      notes: 'drink water',
    };
    expect(otherChanges(published, draft, ITEM)).toEqual([
      { dayIndex: null, mealId: null, mealName: null, count: 1 },
      {
        dayIndex: 0,
        mealId: 'meal',
        mealName: { ar: 'وجبة', en: 'Meal' },
        count: 1,
      },
    ]);
  });
});
