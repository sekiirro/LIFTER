/**
 * The facts of one immutable plan version. A version never changes and every food it uses points to an
 * exact food version, so this is worked out once, when the version is saved, and never goes stale.
 */
import {
  computeDocumentValues,
  NutritionMacroError,
  type NutritionSnapshotEntry,
  type NutritionSnapshotMap,
} from '../plans/nutrition/macros';
import type {
  NutritionDocumentV1,
  NutritionMeal,
} from '../plans/nutrition/types';
import type { Macros } from '../nutrition-lab/types';
import { shortName } from './short';
import { slotOf } from './slots';
import type { DayFacts, FoodFact, VersionFacts } from './types';

export type MealWithMark = NutritionMeal & { trainingOnly?: true };

export function planDays(document: NutritionDocumentV1) {
  const typeOf = (id: string | undefined) =>
    document.dayTypes.find((type) => type.id === id) ?? null;
  return document.structure === 'single_day'
    ? [
        {
          index: 0,
          type: typeOf(document.implicitDayTypeId),
          meals: (document.meals ?? []) as MealWithMark[],
        },
      ]
    : [...(document.days ?? [])]
        .sort((a, b) => a.dayIndex - b.dayIndex)
        .map((day) => ({
          index: day.dayIndex,
          type: typeOf(day.dayTypeId),
          meals: day.meals as MealWithMark[],
        }));
}

const zero = (): Macros => ({ kcal: 0, protein: 0, carbs: 0, fat: 0 });
const KEYS = ['kcal', 'protein', 'carbs', 'fat'] as const;
const plus = (a: Macros, b: Macros, sign = 1): Macros => {
  const out = zero();
  for (const k of KEYS) out[k] = a[k] + sign * b[k];
  return out;
};
export const toNumbers = (
  set: Record<keyof Macros, string> | undefined,
): Macros => ({
  kcal: Number(set?.kcal ?? 0),
  protein: Number(set?.protein ?? 0),
  carbs: Number(set?.carbs ?? 0),
  fat: Number(set?.fat ?? 0),
});

export type FoodName = {
  ar: string;
  en: string;
  short?: { ar: string; en: string };
  words?: string[];
};

export function versionFacts(
  document: NutritionDocumentV1,
  snapshots: NutritionSnapshotMap,
  names: (foodId: string, version: number) => FoodName | undefined,
  meta: { version: number; at: string },
): VersionFacts {
  const days = planDays(document);
  let unreadable = 0;
  const foods = new Map<string, FoodFact>();
  let alternatives = false;
  for (const day of days)
    for (const meal of day.meals)
      for (const item of meal.items) {
        const add = (id: string, version: number, onlyAlternative: boolean) => {
          const name = names(id, version);
          if (!name) {
            if (!onlyAlternative) unreadable += 1;
            return;
          }
          const known = foods.get(id);
          if (known) known.onlyAlternative &&= onlyAlternative;
          else
            foods.set(id, {
              id,
              ...name,
              short: name.short ?? shortName(name),
              onlyAlternative,
            });
        };
        add(item.foodId, item.foodVersion, false);
        for (const alternative of item.alternatives) {
          alternatives = true;
          add(alternative.foodId, alternative.foodVersion, true);
        }
      }
  let facts: DayFacts[];
  try {
    if (unreadable) throw new NutritionMacroError('unreadable food');
    const values = computeDocumentValues(document, snapshots);
    facts = days.map((day) => {
      const all = toNumbers(values.days[String(day.index)]);
      const marked = day.meals.filter((meal) => meal.trainingOnly);
      const rest = marked.length
        ? {
            ...marked.reduce(
              (sum, meal) => plus(sum, toNumbers(values.meals[meal.id]), -1),
              all,
            ),
            meals: day.meals.length - marked.length,
          }
        : null;
      const plates = day.meals.map((meal, i) => ({
        id: meal.id,
        name: meal.name,
        slot: slotOf(meal, i, day.meals.length),
        all: toNumbers(values.meals[meal.id]),
        foods: [...new Set(meal.items.map((item) => item.foodId))],
        ...(meal.trainingOnly ? { trainingOnly: true as const } : {}),
      }));
      return {
        index: day.index,
        name: day.type?.name ?? null,
        all,
        meals: day.meals.length,
        rest,
        plates,
      };
    });
  } catch (error) {
    if (!(error instanceof NutritionMacroError)) throw error;
    unreadable = Math.max(1, unreadable);
    facts = days.map((day) => ({
      index: day.index,
      name: day.type?.name ?? null,
      all: zero(),
      meals: day.meals.length,
      rest: null,
    }));
  }
  const sum = facts.reduce((total, day) => plus(total, day.all), zero());
  const average = zero();
  for (const k of KEYS) average[k] = facts.length ? sum[k] / facts.length : 0;
  return {
    ...meta,
    days: facts,
    average,
    foods: [...foods.values()],
    alternatives,
    unreadable,
  };
}
export type { NutritionSnapshotEntry };
