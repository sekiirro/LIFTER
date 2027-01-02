import 'server-only';
/** One item of a nutrition document in the words of its own snapshot: the food, its amount, its meal and its options. */
import {
  snapshotMapKey,
  type NutritionSnapshotMap,
} from '../plans/nutrition/macros';
import type {
  NutritionDocumentV1,
  NutritionQuantity,
} from '../plans/nutrition/types';

export type FoodLabel = { ar: string; en: string };

export type RequestContext = {
  dayLabel: FoodLabel | null;
  dayIndex: number | null;
  mealName: FoodLabel;
  food: FoodLabel;
  quantity: FoodLabel;
  alternatives: Array<{ food: FoodLabel; quantity: FoodLabel }>;
};

function labelOf(names: { ar?: string; en?: string } | undefined): FoodLabel {
  const ar = names?.ar ?? names?.en ?? '—';
  const en = names?.en ?? names?.ar ?? '—';
  return { ar, en };
}

function quantityText(
  quantity: NutritionQuantity,
  map: NutritionSnapshotMap,
  foodId: string,
  version: number,
): FoodLabel {
  if (quantity.unit.kind === 'basis') {
    const g =
      quantity.unit.value === 'ml'
        ? { en: 'ml', ar: 'مل' }
        : { en: 'g', ar: 'جم' };
    return { en: `${quantity.value} ${g.en}`, ar: `${quantity.value} ${g.ar}` };
  }
  const entry = map[snapshotMapKey(foodId, version, quantity.unit)];
  const labels =
    entry && entry.kind === 'serving' ? entry.snapshot.serving.labels : null;
  const key = quantity.unit.unitKey;
  return {
    en: `${quantity.value} × ${labels?.en ?? labels?.ar ?? key}`,
    ar: `${quantity.value} × ${labels?.ar ?? labels?.en ?? key}`,
  };
}

function foodName(
  map: NutritionSnapshotMap,
  foodId: string,
  version: number,
  quantity: NutritionQuantity,
): FoodLabel {
  const entry = map[snapshotMapKey(foodId, version, quantity.unit)];
  const names = entry
    ? entry.kind === 'basis'
      ? entry.names
      : entry.snapshot.names
    : undefined;
  return labelOf(names as { ar?: string; en?: string } | undefined);
}

/** Finds one item in a nutrition document and describes it with its snapshot names. */
export function describeItem(
  document: NutritionDocumentV1,
  map: NutritionSnapshotMap,
  itemId: string,
): RequestContext | null {
  const days =
    document.structure === 'single_day'
      ? [
          {
            dayIndex: null as number | null,
            dayTypeId: document.implicitDayTypeId ?? '',
            meals: document.meals ?? [],
          },
        ]
      : (document.days ?? []).map((day) => ({
          dayIndex: day.dayIndex as number | null,
          dayTypeId: day.dayTypeId,
          meals: day.meals,
        }));
  for (const day of days)
    for (const meal of day.meals)
      for (const item of meal.items)
        if (item.id === itemId) {
          const dayType = document.dayTypes.find(
            (type) => type.id === day.dayTypeId,
          );
          return {
            dayLabel: dayType
              ? { ar: dayType.name.ar, en: dayType.name.en }
              : null,
            dayIndex: day.dayIndex,
            mealName: { ar: meal.name.ar, en: meal.name.en },
            food: foodName(map, item.foodId, item.foodVersion, item.quantity),
            quantity: quantityText(
              item.quantity,
              map,
              item.foodId,
              item.foodVersion,
            ),
            alternatives: item.alternatives.map((alt) => ({
              food: foodName(map, alt.foodId, alt.foodVersion, alt.quantity),
              quantity: quantityText(
                alt.quantity,
                map,
                alt.foodId,
                alt.foodVersion,
              ),
            })),
          };
        }
  return null;
}
