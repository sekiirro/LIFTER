import { describe, expect, it } from 'vitest';
import {
  daySlots,
  entryIdentity,
  entryNames,
  snapshotMapFromEntries,
  unitContextFromEntries,
} from '../../components/plans/nutrition/model';
import { buildFoodIndex } from '../../lib/nutrition-lab/foods';
import * as ops from '../../lib/nutrition-lab/ops';
import { computeTotals } from '../../lib/nutrition-lab/totals';
import { blankNutritionDocument } from '../../lib/plans/nutrition/blank';
import type { NutritionSnapshotEntry } from '../../lib/plans/nutrition/macros';
import { validateNutritionDocument } from '../../lib/plans/nutrition/schema';
import { ALL, F, id, item, meal, plan } from './nx-fixture';

/*
 * What the editors before the Nutrition Lab promised (F18-FR-002, 006, 021, 023), asked of the operations the lab works
 * with. The editors are gone; the promises are not.
 */
const grams = (value: string) => ({
  value,
  unit: { kind: 'basis' as const, value: 'g' as const },
});
const name = (text: string) => ({ ar: text, en: text });
const noFood = new Map() as never;
const twoDays = () => {
  const doc = ops.duplicateDay(
    blankNutritionDocument(id()),
    0,
    name('يوم تمرين'),
    name('يوم'),
    id,
  );
  return doc;
};

describe('notes', () => {
  it('of a meal and of a food are apart, and each can be cleared', () => {
    const food = item(F.chicken, 200, 'من غير جلد');
    const lunch = meal('الغدا', [food]);
    const noted = ops.setMealNote(plan([lunch]), lunch.id, 'كل بالراحة');
    expect(ops.findMeal(noted, lunch.id)!.meal.note).toBe('كل بالراحة');
    expect(ops.findItem(noted, food.id)!.item.note).toBe('من غير جلد');
    const cleared = ops.setItemNote(noted, food.id, '   ');
    expect(ops.findItem(cleared, food.id)!.item.note).toBeNull();
    expect(ops.findMeal(cleared, lunch.id)!.meal.note).toBe('كل بالراحة');
  });
});

describe('alternatives', () => {
  const rice = item(F.rice, 250);
  const lunch = meal('الغدا', [rice]);
  const full = [F.potato, F.oats, F.chicken].reduce(
    (doc, food) => ops.addAlternative(doc, rice.id, food, grams('100'), id),
    plan([lunch]),
  );
  const order = (doc: ops.Doc) =>
    ops.findItem(doc, rice.id)!.item.alternatives.map((alt) => alt.foodId);

  it('stay in the order they were given, and a fourth is refused', () => {
    expect(order(full)).toEqual([F.potato.id, F.oats.id, F.chicken.id]);
    expect(
      order(ops.addAlternative(full, rice.id, F.tuna, grams('100'), id)),
    ).toHaveLength(3);
  });
  it('one can be moved up, and the first has nowhere to go', () => {
    const [first, , last] = ops.findItem(full, rice.id)!.item.alternatives;
    const once = ops.raiseAlternative(full, rice.id, last!.id);
    expect(order(once)).toEqual([F.potato.id, F.chicken.id, F.oats.id]);
    expect(order(ops.raiseAlternative(once, rice.id, last!.id))).toEqual([
      F.chicken.id,
      F.potato.id,
      F.oats.id,
    ]);
    expect(order(ops.raiseAlternative(full, rice.id, first!.id))).toEqual(
      order(full),
    );
    expect(order(full)[0]).toBe(F.potato.id);
  });
  it('one can be taken away', () => {
    const [first] = ops.findItem(full, rice.id)!.item.alternatives;
    expect(order(ops.removeAlternative(full, rice.id, first!.id))).toEqual([
      F.oats.id,
      F.chicken.id,
    ]);
  });
});

describe('days', () => {
  it('no meal is left out because of the kind of day', () => {
    const doc = plan([meal('الفطار', []), meal('الغدا', [])]);
    const resting: ops.Doc = {
      ...doc,
      dayTypes: doc.dayTypes.map((type) => ({ ...type, trainingDay: false })),
    };
    expect(ops.days(resting)[0]!.meals).toHaveLength(2);
    expect(daySlots(resting)[0]!.meals).toHaveLength(2);
  });
  it('named, noted, moved and removed, the plan stays one the database takes', () => {
    let doc = ops.renameDay(twoDays(), 0, 'Rest', id);
    doc = ops.setDayNote(doc, 1, 'Eat early');
    doc = ops.moveDay(doc, 1, 0);
    expect(validateNutritionDocument(doc, noFood)).toEqual(doc);
    expect(ops.days(doc).map((day) => day.note ?? null)).toEqual([
      'Eat early',
      null,
    ]);
    expect(doc.days!.map((day) => day.dayIndex)).toEqual([0, 1]);
    doc = ops.removeDay(doc, 0);
    expect(doc.dayTypes).toHaveLength(1);
    expect(ops.removeDay(doc, 0)).toBe(doc);
  });
  it('a fifteenth day is not made, and one is not accepted either', () => {
    let doc = twoDays();
    for (let i = 0; i < 20; i++)
      doc = ops.duplicateDay(doc, 0, name(`D${i}`), name('A'), id);
    expect(ops.days(doc)).toHaveLength(ops.MAX_DAYS);
    const more = {
      ...doc,
      days: [...doc.days!, { ...doc.days![0]!, dayIndex: ops.MAX_DAYS }],
    };
    expect(() => validateNutritionDocument(more, noFood)).toThrow(/1-14/);
    const gap = twoDays();
    const days = gap.days!.map((day, i) => (i ? { ...day, dayIndex: 5 } : day));
    expect(() => validateNutritionDocument({ ...gap, days }, noFood)).toThrow(
      /dayIndex/,
    );
  });
});

it('a food that cannot be read is named as missing, never counted as nothing', () => {
  const gone = item(F.tuna, 100);
  const doc = plan([meal('الغدا', [item(F.rice, 100), gone])]);
  const totals = computeTotals(
    doc,
    buildFoodIndex(ALL.filter((food) => food.id !== F.tuna.id)),
  );
  expect([...totals.missing]).toEqual([gone.id]);
  expect(Math.round(totals.days[0]!.all.kcal)).toBe(130);
});

it('what the server is told about units covers grams and servings of one version', () => {
  const base = {
    productIdentity: 'bread',
    preparationIdentity: 'baked',
    weighingState: 'cooked' as const,
  };
  const entries = [
    {
      kind: 'basis',
      foodId: 'rice',
      version: 1,
      names: { en: 'Rice' },
      basis: 'g',
      ...base,
      per100: { kcal: '130', protein: '2', carbs: '28', fat: '0', fiber: null },
    },
    {
      kind: 'serving',
      unitKey: 'slice',
      snapshot: {
        foodId: 'bread',
        version: 2,
        names: { ar: 'عيش', en: 'Bread' },
        basis: 'g',
        ...base,
        kcal: '80',
        protein: '3',
        carbs: '14',
        fat: '1',
        fiber: null,
        serving: {
          servingId: 'slice-1',
          labels: { en: 'Slice' },
          basisQuantity: '30',
        },
      },
    },
  ] as unknown as NutritionSnapshotEntry[];
  expect(unitContextFromEntries(entries)).toEqual({
    'rice@1': { basis: 'g', servingUnitKeys: [] },
    'bread@2': { basis: 'g', servingUnitKeys: ['slice'] },
  });
  expect(Object.keys(snapshotMapFromEntries(entries))).toHaveLength(2);
  expect(entryIdentity(entries[1]!)).toEqual({ foodId: 'bread', version: 2 });
  expect(entryNames(entries[1]!)).toEqual({ ar: 'عيش', en: 'Bread' });
});
