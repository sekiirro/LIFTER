import type {
  NutritionSnapshotEntry,
  NutritionSnapshotMap,
} from '../../../lib/plans/nutrition/macros';
import { snapshotMapKey } from '../../../lib/plans/nutrition/macros';
import {
  nutritionUnitContextKey,
  type NutritionDayType,
  type NutritionDocumentV1,
  type NutritionMeal,
  type NutritionQuantityUnit,
  type NutritionUnitContext,
} from '../../../lib/plans/nutrition/schema';

/**
 * What the server, the request bar and the plan picker read from a nutrition document. Every macro value and every validity
 * decision belongs to `lib/plans/nutrition`; the lab's own operations are in `lib/nutrition-lab/ops.ts`.
 */

export type DaySlot = {
  dayIndex: number;
  dayType: NutritionDayType | null;
  meals: NutritionMeal[];
};

/** Exact food version identity of either snapshot entry kind. */
export function entryIdentity(entry: NutritionSnapshotEntry): {
  foodId: string;
  version: number;
} {
  return entry.kind === 'basis'
    ? { foodId: entry.foodId, version: entry.version }
    : { foodId: entry.snapshot.foodId, version: entry.snapshot.version };
}

/** Build the snapshot map keyed exactly as `computeDocumentValues` looks up. */
export function snapshotMapFromEntries(
  entries: readonly NutritionSnapshotEntry[],
): NutritionSnapshotMap {
  const map: NutritionSnapshotMap = Object.create(null);
  for (const entry of entries) {
    const unit: NutritionQuantityUnit =
      entry.kind === 'basis'
        ? { kind: 'basis', value: entry.basis }
        : { kind: 'serving', unitKey: entry.unitKey };
    const { foodId, version } = entryIdentity(entry);
    map[snapshotMapKey(foodId, version, unit)] = entry;
  }
  return map;
}

/** Declared basis and serving units per exact food version (schema context). */
export function unitContextFromEntries(
  entries: readonly NutritionSnapshotEntry[],
): NutritionUnitContext {
  const context: NutritionUnitContext = {};
  for (const entry of entries) {
    const { foodId, version } = entryIdentity(entry);
    const key = nutritionUnitContextKey(foodId, version);
    const current = context[key];
    const basis = entry.kind === 'basis' ? entry.basis : entry.snapshot.basis;
    const servingUnitKeys = current ? [...current.servingUnitKeys] : [];
    if (entry.kind === 'serving' && !servingUnitKeys.includes(entry.unitKey)) {
      servingUnitKeys.push(entry.unitKey);
    }
    context[key] = { basis, servingUnitKeys };
  }
  return context;
}

/** Bilingual names of one snapshot entry, whichever kind it is. */
export function entryNames(entry: NutritionSnapshotEntry): {
  ar?: string;
  en?: string;
} {
  return entry.kind === 'basis' ? entry.names : entry.snapshot.names;
}

/** Catalog serving labels of one snapshot entry (null for basis entries). */
export function entryServingLabels(
  entry: NutritionSnapshotEntry,
): { ar?: string; en?: string } | null {
  return entry.kind === 'serving' ? entry.snapshot.serving.labels : null;
}

/** Every day slot in the document, in day order; never filtered by day type. */
export function daySlots(document: NutritionDocumentV1): DaySlot[] {
  const dayTypeOf = (id: string | undefined) =>
    document.dayTypes.find((type) => type.id === id) ?? null;
  if (document.structure === 'single_day') {
    return [
      {
        dayIndex: 0,
        dayType: dayTypeOf(document.implicitDayTypeId),
        meals: document.meals ?? [],
      },
    ];
  }
  return (document.days ?? [])
    .slice()
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((day) => ({
      dayIndex: day.dayIndex,
      dayType: dayTypeOf(day.dayTypeId),
      meals: day.meals,
    }));
}

/** Insert one meal into the named day. */
export function addMeal(
  document: NutritionDocumentV1,
  dayIndex: number,
  meal: NutritionMeal,
): NutritionDocumentV1 {
  if (document.structure === 'single_day') {
    return { ...document, meals: [...(document.meals ?? []), meal] };
  }
  return {
    ...document,
    days: (document.days ?? []).map((day) =>
      day.dayIndex === dayIndex ? { ...day, meals: [...day.meals, meal] } : day,
    ),
  };
}
