/** Totals for the screen. The canonical engine does the arithmetic; this only shapes its result. */
import {
  computeDocumentValues,
  displayCalories,
  displayMacroGrams,
  type MacroSet,
} from '../plans/nutrition/macros';
import { foodKey, type FoodIndex } from './foods';
import { days, mapMeals, type Doc } from './ops';
import type { Macros } from './types';

export type DayTotals = {
  exact: MacroSet;
  all: Macros;
  /** Without the meals marked for training days. null when no meal is marked. */
  rest: Macros | null;
};
export type Totals = {
  items: Record<string, MacroSet>;
  meals: Record<string, MacroSet>;
  days: Record<number, DayTotals>;
  /** Foods whose exact version cannot be read. Shown, never counted as zero silently. */
  missing: ReadonlySet<string>;
};

export const toMacros = (set: MacroSet | undefined): Macros => ({
  kcal: Number(set?.kcal ?? 0),
  protein: Number(set?.protein ?? 0),
  carbs: Number(set?.carbs ?? 0),
  fat: Number(set?.fat ?? 0),
});

export function computeTotals(doc: Doc, index: FoodIndex): Totals {
  const missing = new Set<string>();
  const usable = mapMeals(doc, (meals) => {
    let cut = false;
    const next = meals.map((meal) => {
      const items = meal.items.filter((item) => {
        const food = index.byKey.get(foodKey(item.foodId, item.foodVersion));
        const unit = item.quantity.unit;
        const ok =
          food !== undefined &&
          (unit.kind === 'basis'
            ? unit.value === food.basis
            : food.servings.some((s) => s.unitKey === unit.unitKey));
        if (!ok) missing.add(item.id);
        return ok;
      });
      if (items.length === meal.items.length) return meal;
      cut = true;
      return { ...meal, items };
    });
    return cut ? next : meals;
  });
  const values = computeDocumentValues(usable, index.snapshots);
  const out: Record<number, DayTotals> = {};
  for (const day of days(usable)) {
    const exact = values.days[String(day.index)] ?? {
      kcal: '0',
      protein: '0',
      carbs: '0',
      fat: '0',
    };
    const all = toMacros(exact);
    let rest: Macros | null = null;
    if (day.meals.some((meal) => meal.trainingOnly)) {
      rest = { ...all };
      for (const meal of day.meals) {
        if (!meal.trainingOnly) continue;
        const m = toMacros(values.meals[meal.id]);
        rest.kcal -= m.kcal;
        rest.protein -= m.protein;
        rest.carbs -= m.carbs;
        rest.fat -= m.fat;
      }
    }
    out[day.index] = { exact, all, rest };
  }
  return { items: values.items, meals: values.meals, days: out, missing };
}

const group = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const plain = (value: number) =>
  Math.max(0, value)
    .toFixed(6)
    .replace(/\.?0+$/, '') || '0';
/** 2,107 */
export const showKcal = (value: string | number) =>
  group.format(
    Number(displayCalories(typeof value === 'string' ? value : plain(value))),
  );
/** 8.5 below ten grams, 33 above, as the product already shows macros. */
export const showGrams = (value: string | number) =>
  group.format(
    Number(displayMacroGrams(typeof value === 'string' ? value : plain(value))),
  );
/** The shown difference is always the difference between the two shown totals. */
export const shownKcalDifference = (a: number, b: number) =>
  Number(displayCalories(plain(a))) - Number(displayCalories(plain(b)));
