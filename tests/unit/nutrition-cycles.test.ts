import { describe, expect, it } from 'vitest';
import {
  addCycle,
  removeCycle,
  renameCycle,
  reorderCycles,
  reorderItems,
  replaceItemFood,
  setCycleNote,
  toCycleDocument,
} from '../../components/plans/nutrition/model';
import { blankNutritionDocument } from '../../lib/plans/nutrition/blank';
import { validateNutritionDocument } from '../../lib/plans/nutrition/schema';

const ids = () => crypto.randomUUID();
const context = new Map() as never;

describe('nutrition cycles', () => {
  it('converts a single day plan into a valid one-cycle plan', () => {
    const doc = toCycleDocument(blankNutritionDocument(ids()));
    expect(doc.structure).toBe('cycle');
    expect(doc.days).toHaveLength(1);
    expect(validateNutritionDocument(doc, context)).toEqual(doc);
  });

  it('adds, renames, notes, reorders and removes cycles', () => {
    let doc = addCycle(blankNutritionDocument(ids()), 'يوم تمرين', ids);
    doc = renameCycle(doc, 0, 'Rest', ids);
    doc = setCycleNote(doc, 1, 'Eat early');
    doc = reorderCycles(doc, 1, 0);
    expect(validateNutritionDocument(doc, context)).toEqual(doc);
    expect(doc.days![0]!.note).toBe('Eat early');
    expect(doc.days!.map((day) => day.dayIndex)).toEqual([0, 1]);
    doc = removeCycle(doc, 0);
    expect(doc.days).toHaveLength(1);
    expect(doc.dayTypes).toHaveLength(1);
    expect(removeCycle(doc, 0)).toBe(doc);
  });

  it('rejects gaps, more than 14 cycles and notes outside cycles', () => {
    let doc = toCycleDocument(blankNutritionDocument(ids()));
    for (let i = 0; i < 14; i++) doc = addCycle(doc, `C${i}`, ids);
    expect(() => validateNutritionDocument(doc, context)).toThrow(/1-14/);
    const two = addCycle(blankNutritionDocument(ids()), 'B', ids);
    two.days![1]!.dayIndex = 5;
    expect(() => validateNutritionDocument(two, context)).toThrow(/dayIndex/);
  });
});

describe('nutrition food items', () => {
  const item = (id: string) => ({
    id,
    foodId: `food-${id}`,
    foodVersion: 1,
    quantity: {
      value: '100',
      unit: { kind: 'basis' as const, value: 'g' as const },
    },
    note: `note-${id}`,
    alternatives: [],
  });
  const base = () => {
    const doc = blankNutritionDocument(ids());
    doc.meals = [
      {
        id: 'm1',
        name: { ar: 'وجبة', en: 'Meal' },
        note: null,
        recipeUrl: null,
        items: [item('a'), item('b'), item('c')],
      },
    ];
    return doc;
  };

  it('reorders inside the meal and ignores out-of-range targets', () => {
    const doc = base();
    expect(
      reorderItems(doc, 'm1', 'c', 0).meals![0]!.items.map((i) => i.id),
    ).toEqual(['c', 'a', 'b']);
    expect(
      reorderItems(doc, 'm1', 'a', 3).meals![0]!.items.map((i) => i.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('replaces the food but keeps position, id and note', () => {
    const next = replaceItemFood(base(), 'b', {
      foodId: 'other',
      foodVersion: 2,
      quantity: { value: '2', unit: { kind: 'serving', unitKey: 'egg' } },
    });
    expect(next.meals![0]!.items[1]).toMatchObject({
      id: 'b',
      foodId: 'other',
      foodVersion: 2,
      note: 'note-b',
    });
  });
});
