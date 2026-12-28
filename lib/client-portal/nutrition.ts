import type { NutritionExportProjection } from '../plans/nutrition/export';
import {
  computeAlternativeValues,
  computeDayVariantTotals,
  displayCalories,
  displayMacroGrams,
  snapshotMapKey,
  type MacroSet,
  type NutritionSnapshotEntry,
} from '../plans/nutrition/macros';
import type {
  NutritionMeal,
  NutritionQuantity,
} from '../plans/nutrition/types';
import type { FoodReplacementRequest } from '../progress-coaching/food-replacement/validation';

/**
 * P7-4 — pure client view of one published nutrition revision. All numbers
 * come from the revision's own snapshot through the F18 canonical functions
 * (computed_values, computeAlternativeValues, displayCalories/MacroGrams);
 * the client's current selections are already folded into `selectedValues`.
 */

export type Bilingual = { ar: string; en: string };

export type MacroDisplay = {
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
};

export type FoodOption = {
  /** null = the coach's default food for the item. */
  alternativeId: string | null;
  name: Bilingual;
  quantity: string;
  unit: Bilingual;
  macros: MacroDisplay | null;
};

export type ItemView = {
  id: string;
  note: string | null;
  options: FoodOption[];
  /** Index into options of what the client eats now (0 = coach default). */
  selected: number;
  request: FoodReplacementRequest | null;
};

export type MealView = {
  id: string;
  name: Bilingual;
  note: string | null;
  recipeUrl: string | null;
  trainingOnly: boolean;
  macros: MacroDisplay | null;
  items: ItemView[];
};

export type DayView = {
  key: string;
  dayIndex: number;
  dayType: {
    name: Bilingual;
    trainingDay: boolean;
    targets: MacroDisplay | null;
  } | null;
  note: string | null;
  macros: MacroDisplay | null;
  restMacros: MacroDisplay | null;
  meals: MealView[];
};

export type NutritionView = {
  planVersionId: string;
  structure: 'single_day' | 'seven_day' | 'cycle';
  title: Bilingual | null;
  notes: string | null;
  days: DayView[];
};

function display(set: MacroSet | undefined): MacroDisplay | null {
  if (!set) return null;
  try {
    return {
      kcal: displayCalories(set.kcal),
      protein: displayMacroGrams(set.protein),
      carbs: displayMacroGrams(set.carbs),
      fat: displayMacroGrams(set.fat),
    };
  } catch {
    return null;
  }
}

function bilingual(names: { ar?: string; en?: string }): Bilingual {
  const ar = names.ar ?? names.en ?? '';
  const en = names.en ?? names.ar ?? '';
  return { ar, en };
}

function entryFor(
  map: NutritionExportProjection['content']['snapshotMap'],
  foodId: string,
  foodVersion: number,
  quantity: NutritionQuantity,
): NutritionSnapshotEntry | undefined {
  return map[snapshotMapKey(foodId, foodVersion, quantity.unit)];
}

function unitLabel(
  entry: NutritionSnapshotEntry | undefined,
  quantity: NutritionQuantity,
): Bilingual {
  if (!entry || entry.kind === 'basis') {
    const v = quantity.unit.kind === 'basis' ? quantity.unit.value : 'g';
    return v === 'ml' ? { ar: 'مل', en: 'ml' } : { ar: 'جم', en: 'g' };
  }
  const l = entry.snapshot.serving.labels;
  return bilingual({ ar: l.ar ?? entry.unitKey, en: l.en ?? entry.unitKey });
}

function foodName(entry: NutritionSnapshotEntry | undefined): Bilingual {
  if (!entry) return { ar: '', en: '' };
  return bilingual(entry.kind === 'basis' ? entry.names : entry.snapshot.names);
}

/** Latest request per item for this plan (newest first input order). */
function latestRequests(requests: FoodReplacementRequest[], planId: string) {
  const out = new Map<string, FoodReplacementRequest>();
  for (const r of requests) {
    if (r.planId !== planId) continue;
    const prev = out.get(r.itemId);
    if (!prev || r.createdAt > prev.createdAt) out.set(r.itemId, r);
  }
  return out;
}

export function nutritionView(
  projection: NutritionExportProjection,
  requests: FoodReplacementRequest[] = [],
): NutritionView {
  const { document, computedValues, snapshotMap } = projection.content;
  const values = projection.selectedValues ?? computedValues;
  let altValues: Record<string, Record<string, MacroSet>> = {};
  try {
    altValues = computeAlternativeValues(document, snapshotMap);
  } catch {
    altValues = {};
  }
  const reqs = latestRequests(requests, projection.plan.id);
  const dayTypes = new Map(document.dayTypes.map((d) => [d.id, d]));

  const mealView = (meal: NutritionMeal): MealView => ({
    id: meal.id,
    name: bilingual(meal.name),
    note: meal.note,
    recipeUrl: meal.recipeUrl,
    trainingOnly: meal.trainingOnly === true,
    macros: display(values.meals?.[meal.id]),
    items: meal.items.map((item) => {
      const base = entryFor(
        snapshotMap,
        item.foodId,
        item.foodVersion,
        item.quantity,
      );
      const options: FoodOption[] = [
        {
          alternativeId: null,
          name: foodName(base),
          quantity: item.quantity.value,
          unit: unitLabel(base, item.quantity),
          macros: display(computedValues.items?.[item.id]),
        },
        ...item.alternatives.map((alt) => {
          const e = entryFor(
            snapshotMap,
            alt.foodId,
            alt.foodVersion,
            alt.quantity,
          );
          return {
            alternativeId: alt.id,
            name: foodName(e),
            quantity: alt.quantity.value,
            unit: unitLabel(e, alt.quantity),
            macros: display(altValues[item.id]?.[alt.id]),
          };
        }),
      ];
      const chosen = projection.selectedAlternativeIds[item.id];
      const selected = chosen
        ? Math.max(
            0,
            options.findIndex((o) => o.alternativeId === chosen),
          )
        : 0;
      return {
        id: item.id,
        note: item.note,
        options,
        selected,
        request: reqs.get(item.id) ?? null,
      };
    }),
  });

  const dayTypeView = (id: string | undefined) => {
    const d = id ? dayTypes.get(id) : undefined;
    if (!d) return null;
    return {
      name: bilingual(d.name),
      trainingDay: d.trainingDay,
      targets: d.targets ? display(d.targets) : null,
    };
  };

  const restDisplay = (meals: NutritionMeal[]): MacroDisplay | null => {
    const variants = computeDayVariantTotals(meals, values.meals ?? {});
    return variants.hasTrainingOnly ? display(variants.rest) : null;
  };

  const days: DayView[] =
    document.structure === 'single_day'
      ? [
          {
            key: '0',
            dayIndex: 0,
            dayType: dayTypeView(document.implicitDayTypeId),
            note: null,
            macros: display(values.days?.['0']),
            restMacros: restDisplay(document.meals ?? []),
            meals: (document.meals ?? []).map(mealView),
          },
        ]
      : (document.days ?? [])
          .slice()
          .sort((a, b) => a.dayIndex - b.dayIndex)
          .map((day) => ({
            key: String(day.dayIndex),
            dayIndex: day.dayIndex,
            dayType: dayTypeView(day.dayTypeId),
            note: day.note ?? null,
            macros: display(values.days?.[String(day.dayIndex)]),
            restMacros: restDisplay(day.meals ?? []),
            meals: (day.meals ?? []).map(mealView),
          }));

  return {
    planVersionId: projection.revision.id,
    structure: document.structure,
    title: document.title ? bilingual(document.title) : null,
    notes: document.notes,
    days,
  };
}
