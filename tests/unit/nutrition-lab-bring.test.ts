import { describe, expect, it } from 'vitest';
import {
  bring,
  hasFood,
  targetsOf,
} from '../../components/plans/nutrition/nx/bring';
import { daySlots } from '../../components/plans/nutrition/model';
import { blankNutritionDocument } from '../../lib/plans/nutrition/blank';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';
import { sampleLibrary } from '../fixtures/plan-discovery/samples';

const templates = sampleLibrary('templates', 'full');
const all = templates.entries.map((e) =>
  templates.document(e.id, e.versions[0]!.version)!,
);
const single = all.find((d) => d.structure === 'single_day')!;
const cycle = all.find((d) => d.structure === 'cycle')!;
const TARGETS = { kcal: '1850', protein: '145', carbs: '200', fat: '52' };
const draft = (): NutritionDocumentV1 => {
  const blank = blankNutritionDocument('own-day');
  return {
    ...blank,
    title: { ar: 'خطة منى', en: 'Mona' },
    notes: 'own note',
    dayTypes: blank.dayTypes.map((type) => ({ ...type, targets: TARGETS })),
  };
};
const mealIds = (d: NutritionDocumentV1) =>
  daySlots(d).flatMap((day) => day.meals.map((meal) => meal.id));

describe('putting a picked plan into the open draft', () => {
  it('gives an empty draft the whole plan, and keeps the client’s name, note and targets', () => {
    for (const document of [single, cycle]) {
      const next = bring(draft(), { document, scope: 'plan' }, 0);
      expect(next.structure).toBe(document.structure);
      expect(mealIds(next)).toEqual(mealIds(document));
      expect(next.title).toEqual({ ar: 'خطة منى', en: 'Mona' });
      expect(next.notes).toBe('own note');
      for (const type of next.dayTypes) expect(type.targets).toEqual(TARGETS);
    }
  });
  it('never takes a target from a template', () => {
    const none = {
      ...draft(),
      dayTypes: draft().dayTypes.map((type) => ({ ...type, targets: null })),
    };
    for (const document of [single, cycle]) {
      const aimed = {
        ...document,
        dayTypes: document.dayTypes.map((type) => ({
          ...type,
          targets: { ...TARGETS, kcal: '3100' },
        })),
      };
      for (const type of bring(none, { document: aimed, scope: 'plan' }, 0)
        .dayTypes)
        expect(type.targets).toBeNull();
    }
  });
  it('adds meals after the ones already there, on the open day only', () => {
    const target = bring(draft(), { document: cycle, scope: 'plan' }, 0);
    const day = daySlots(target)[1]!.dayIndex;
    const next = bring(target, { document: single, scope: 'meals' }, day);
    for (const slot of daySlots(next)) {
      const before = daySlots(target).find(
        (d) => d.dayIndex === slot.dayIndex,
      )!;
      expect(slot.meals.map((m) => m.id)).toEqual([
        ...before.meals.map((m) => m.id),
        ...(slot.dayIndex === day ? mealIds(single) : []),
      ]);
    }
    expect(next.dayTypes).toEqual(target.dayTypes);
  });
  it('never replaces food that is already in the draft, whatever was asked', () => {
    const full = bring(draft(), { document: single, scope: 'plan' }, 0);
    expect(hasFood(full)).toBe(true);
    const next = bring(full, { document: cycle, scope: 'plan' }, 0);
    expect(mealIds(next).slice(0, mealIds(full).length)).toEqual(mealIds(full));
    expect(next.structure).toBe(full.structure);
  });
  it('reads a target only when it is one', () => {
    expect(targetsOf({ ...draft().dayTypes[0]! })?.kcal).toBe(1850);
    expect(targetsOf(null)).toBeNull();
    const none = { ...draft().dayTypes[0]!, targets: null };
    expect(targetsOf(none)).toBeNull();
    const zero = { ...none, targets: { ...TARGETS, kcal: '0' } };
    expect(targetsOf(zero)).toBeNull();
  });
});
