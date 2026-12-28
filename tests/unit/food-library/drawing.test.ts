import { describe, expect, it } from 'vitest';
import {
  DRAWINGS,
  drawingOf,
  energyParts,
  energyPercents,
  givesOf,
  KIND_DRAWING,
  methodOf,
} from '../../../lib/food-library/drawing';
import type { FoodGroup } from '../../../lib/nutrition-lab/types';

const food = (group: FoodGroup | null, en: string, ar = '', slug = '') => ({
  group,
  names: { ar, en },
  slug,
});
const per = (kcal: number, protein: number, carbs: number, fat: number) => ({
  kcal,
  protein,
  carbs,
  fat,
});

describe('which drawing stands for a food', () => {
  it('tells apart foods of one kind by their names, in either language', () => {
    expect(drawingOf(food('poultry', 'Grilled chicken breast'))).toBe('breast');
    expect(drawingOf(food('poultry', 'New', 'أوراك فراخ'))).toBe('leg');
    expect(drawingOf(food('poultry', 'Roast chicken with skin'))).toBe('roast');
    expect(drawingOf(food('fish', 'Tuna in water, drained'))).toBe('tin');
    expect(drawingOf(food('fish', 'Grilled fresh tuna'))).toBe('fillet');
    expect(drawingOf(food('fish', 'A.M.R sardines in vegetable oil'))).toBe(
      'tin',
    );
    expect(drawingOf(food('fruit', 'Tamarind pulp', 'تمر هندي خام'))).toBe(
      'pea-pod',
    );
    expect(drawingOf(food('fruit', 'Watermelon'))).toBe('watermelon');
    expect(drawingOf(food('sweet', 'Sweet couscous', 'كسكسي بالسكر'))).toBe(
      'bowl',
    );
  });
  it('falls back to the kind, and to a plain plate when nobody chose a kind', () => {
    expect(drawingOf(food('yogurt', 'Something new'))).toBe('cup');
    expect(drawingOf(food(null, 'Grilled chicken breast'))).toBe('plate');
  });
  it('has a place in the picture for every drawing', () => {
    expect(new Set(DRAWINGS).size).toBe(DRAWINGS.length);
    // The picture is twelve across and eleven down, as `picture.ts` says.
    expect(Math.ceil(DRAWINGS.length / 12)).toBe(11);
    for (const id of Object.values(KIND_DRAWING))
      expect(DRAWINGS).toContain(id);
  });
});

describe('the colour of a drawing', () => {
  it('is what most of the calories come from, like the bar beside it', () => {
    expect(givesOf(per(151, 30.5, 0, 3.2))).toEqual(['protein']);
    // More grams of protein than fat, and still two thirds of an egg is fat.
    expect(givesOf(per(155, 12.6, 1.1, 10.6))).toEqual(['fat']);
    expect(givesOf(per(130, 2.4, 28.6, 0.2))).toEqual(['carbs']);
  });
  it('is two when no single one gives half, always in the same order', () => {
    expect(givesOf(per(61, 3.2, 4.8, 3.3))).toEqual(['carbs', 'fat']);
  });
  it('is none when there is hardly anything in it', () => {
    expect(givesOf(per(15, 0.7, 3.6, 0.1))).toEqual([]);
    expect(givesOf(per(0, 0, 0, 0))).toEqual([]);
    expect(givesOf(per(300, 0, 0, 0))).toEqual([]);
  });
});

describe('where the calories come from', () => {
  it('counts four, four and nine for a gram', () => {
    const parts = energyParts({ protein: 9, carbs: 9, fat: 4 })!;
    expect(parts.protein).toBeCloseTo(1 / 3);
    expect(parts.fat).toBeCloseTo(1 / 3);
    expect(energyParts({ protein: 0, carbs: 0, fat: 0 })).toBeNull();
  });
  it('is said in per cents that make a hundred', () => {
    for (const [p, c, f] of [
      [30, 66, 25],
      [0.9, 3.9, 0.2],
      [1, 1, 1],
      [46, 0, 4.8],
    ] as const) {
      const said = energyPercents(
        energyParts({ protein: p, carbs: c, fat: f })!,
      );
      expect(said.protein + said.carbs + said.fat).toBe(100);
    }
    expect(
      energyPercents(energyParts({ protein: 0, carbs: 0, fat: 100 })!),
    ).toEqual({ protein: 0, carbs: 0, fat: 100 });
  });
});

describe('how it was prepared', () => {
  it('reads the recorded state first, then the name', () => {
    const one = (state: 'raw' | 'dry' | 'cooked' | 'drained', en: string) =>
      methodOf({ state, names: { ar: '', en } });
    expect(one('raw', 'Chicken breast for grilling, raw')).toBe('raw');
    expect(one('dry', 'Boiled? no, dry pasta')).toBe('dry');
    expect(one('cooked', 'Grilled tilapia')).toBe('grill');
    expect(one('cooked', 'Oven-roasted chicken breast')).toBe('oven');
    expect(one('cooked', 'Fried chicken breast, no breading')).toBe('fry');
    expect(one('cooked', 'Boiled potato')).toBe('boil');
    expect(one('cooked', 'Egyptian okra stew')).toBe('stew');
    expect(one('drained', 'Canned mackerel')).toBe('tin');
  });
});
