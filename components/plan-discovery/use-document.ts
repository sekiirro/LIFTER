'use client';

import { useEffect, useState } from 'react';
import {
  buildFoodIndex,
  foodKey,
  foodsFromEntries,
  unitSize,
  type FoodIndex,
} from '../../lib/nutrition-lab/foods';
import type { Macros } from '../../lib/nutrition-lab/types';
import { servings } from '../../lib/plan-discovery/amount';
import type {
  DiscoveryPort,
  PlanDocument,
} from '../../lib/plan-discovery/contract';
import {
  planDays,
  toNumbers,
  type MealWithMark,
} from '../../lib/plan-discovery/facts';
import type { PlanEntry } from '../../lib/plan-discovery/types';
import {
  computeDocumentValues,
  NutritionMacroError,
} from '../../lib/plans/nutrition/macros';
import type {
  NutritionItem,
  NutritionQuantity,
} from '../../lib/plans/nutrition/types';
import type { Locale } from './copy';

export type FoodLine = {
  id: string;
  foodId: string;
  name: string;
  amount: string;
  kcal: number | null;
  note: string | null;
  alternatives: { id: string; name: string; amount: string }[];
  readable: boolean;
};
export type MealLine = {
  id: string;
  meal: MealWithMark;
  name: string;
  kcal: number | null;
  macros: Macros;
  foods: FoodLine[];
};
export type DayLine = {
  index: number;
  name: string | null;
  all: Macros;
  target: number | null;
  meals: MealLine[];
};
export type OpenDocument = PlanDocument & { days: DayLine[]; index: FoodIndex };

const amountText = (
  index: FoodIndex,
  id: string,
  version: number,
  q: NutritionQuantity,
  locale: Locale,
) => {
  const food = index.byKey.get(foodKey(id, version));
  const value = Number(q.value);
  if (q.unit.kind === 'basis')
    return `${Number(value.toFixed(2))} ${locale === 'ar' ? (q.unit.value === 'ml' ? 'مل' : 'جم') : q.unit.value}`;
  const { unitKey } = q.unit;
  return servings(
    value,
    food?.servings.find((s) => s.unitKey === unitKey)?.[locale] ?? unitKey,
    locale,
  );
};

export function openDocument(
  { document, entries, notes }: PlanDocument,
  locale: Locale,
): OpenDocument {
  const index = buildFoodIndex(foodsFromEntries(entries));
  let values: ReturnType<typeof computeDocumentValues> | null = null;
  try {
    values = computeDocumentValues(document, index.snapshots);
  } catch (error) {
    if (!(error instanceof NutritionMacroError)) throw error;
  }
  const nameOf = (id: string, version: number) =>
    index.byKey.get(foodKey(id, version))?.names[locale];
  const line = (item: NutritionItem): FoodLine => {
    const food = index.byKey.get(foodKey(item.foodId, item.foodVersion));
    const size = food ? unitSize(food, item.quantity.unit) : null;
    return {
      id: item.id,
      foodId: item.foodId,
      name:
        nameOf(item.foodId, item.foodVersion) ??
        (locale === 'ar' ? 'أكلة اتشالت' : 'Removed food'),
      amount: amountText(
        index,
        item.foodId,
        item.foodVersion,
        item.quantity,
        locale,
      ),
      kcal:
        food && size !== null
          ? (food.per100.kcal * size * Number(item.quantity.value)) / 100
          : null,
      note: item.note,
      alternatives: item.alternatives.map((a) => ({
        id: a.id,
        name: nameOf(a.foodId, a.foodVersion) ?? '—',
        amount: amountText(index, a.foodId, a.foodVersion, a.quantity, locale),
      })),
      readable: Boolean(food),
    };
  };
  const days = planDays(document).map((day): DayLine => ({
    index: day.index,
    name:
      document.structure === 'single_day'
        ? null
        : (day.type?.name[locale] ?? null),
    all: toNumbers(values?.days[String(day.index)]),
    target: day.type?.targets ? Number(day.type.targets.kcal) : null,
    meals: day.meals.map((meal): MealLine => {
      const macros = toNumbers(values?.meals[meal.id]);
      return {
        id: meal.id,
        meal,
        name: meal.name[locale] || meal.name.ar || meal.name.en,
        kcal: values ? macros.kcal : null,
        macros,
        foods: meal.items.map(line),
      };
    }),
  }));
  return { document, entries, notes, days, index };
}

/** A version never changes, so a plan that was opened once stays open-able at once, whatever happens to the library around it. */
const kept = new Map<string, OpenDocument>();
const MOST = 60;
function keep(id: string, open: OpenDocument) {
  kept.set(id, open);
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
}
/** Opened plans stay at hand, so going back to one is instant. The previous plan stays until the next is ready. */
export function useOpening(
  port: DiscoveryPort,
  entry: PlanEntry | null,
  version: number | null,
  locale: Locale,
) {
  const id =
    entry && version !== null ? `${entry.id}@${version}:${locale}` : null;
  const [, redraw] = useState(0);
  const [lost, setLost] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const known = id ? kept.get(id) : undefined;
  useEffect(() => {
    if (!id || !entry || version === null || known) return;
    let live = true;
    void port.document(entry, version).then((found) => {
      if (found) keep(id, openDocument(found, locale));
      if (!live) return;
      setLost(found ? null : id);
      redraw((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, [id, entry, version, known, port, locale, attempt]);
  return {
    doc: known ?? null,
    /** The amounts did not arrive. What the search already knows is still on screen. */
    lost: lost !== null && lost === id && !known,
    again: () => {
      setLost(null);
      setAttempt((n) => n + 1);
    },
  };
}
export const useOpenDocument = (...of: Parameters<typeof useOpening>) =>
  useOpening(...of).doc;
/** Several at once, for plans compared side by side. */
export function useOpenDocuments(
  port: DiscoveryPort,
  wanted: { entry: PlanEntry; version: number }[],
  locale: Locale,
) {
  const [, redraw] = useState(0);
  const ids = wanted.map((w) => `${w.entry.id}@${w.version}:${locale}`);
  const signature = ids.join('|');
  useEffect(() => {
    let live = true;
    const missing = wanted.filter((_, i) => !kept.has(ids[i]!));
    if (!missing.length) return;
    void Promise.all(
      missing.map(async (w) => {
        const found = await port.document(w.entry, w.version);
        if (found)
          keep(
            `${w.entry.id}@${w.version}:${locale}`,
            openDocument(found, locale),
          );
      }),
    ).then(() => live && redraw((n) => n + 1));
    return () => {
      live = false;
    };
    // The signature stands for the list: same plans, same work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, port, locale]);
  return ids.map((id) => kept.get(id) ?? null);
}
