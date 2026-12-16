import { snapshotMapFromEntries } from '../../components/plans/nutrition/model';
import type { Locale } from '../design/preferences';
import {
  computeDocumentValues,
  snapshotMapKey,
  type MacroSet,
  type NutritionSnapshotEntry,
} from '../plans/nutrition/macros';
import type { NutritionDocumentV1 } from '../plans/nutrition/types';

export type PreviewMacros = Record<keyof MacroSet, number | null>;
const empty: PreviewMacros = {
  kcal: null,
  protein: null,
  carbs: null,
  fat: null,
};
function figures(set?: MacroSet): PreviewMacros {
  return set
    ? {
        kcal: Number(set.kcal),
        protein: Number(set.protein),
        carbs: Number(set.carbs),
        fat: Number(set.fat),
      }
    : empty;
}

export function templatePreview(
  document: NutritionDocumentV1,
  foods: NutritionSnapshotEntry[],
  locale: Locale,
) {
  const map = snapshotMapFromEntries(foods);
  let computed: ReturnType<typeof computeDocumentValues> | undefined;
  try {
    computed = computeDocumentValues(document, map);
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'NutritionMacroError')
      throw error;
  }
  const dayGroups =
    document.structure === 'single_day'
      ? [
          {
            dayIndex: 0,
            dayTypeId: document.implicitDayTypeId,
            meals: document.meals ?? [],
          },
        ]
      : [...(document.days ?? [])].sort((a, b) => a.dayIndex - b.dayIndex);
  const days = dayGroups.map(({ dayIndex, dayTypeId, meals }) => ({
    index: dayIndex,
    type: document.dayTypes.find((type) => type.id === dayTypeId),
    totals: figures(computed?.days[dayIndex]),
    meals: meals.map((meal) => ({
      id: meal.id,
      name: meal.name[locale] || meal.name.en || meal.name.ar,
      totals: figures(computed?.meals[meal.id]),
      items: meal.items.map((item) => {
        const reference =
          map[
            snapshotMapKey(item.foodId, item.foodVersion, item.quantity.unit)
          ];
        const identity =
          reference?.kind === 'basis' ? reference : reference?.snapshot;
        const labels =
          reference?.kind === 'serving'
            ? reference.snapshot.serving.labels
            : undefined;
        const unit =
          item.quantity.unit.kind === 'basis'
            ? item.quantity.unit.value
            : labels?.[locale] || labels?.en || labels?.ar || '—';
        return {
          id: item.id,
          name:
            identity?.names[locale] ||
            identity?.names.en ||
            identity?.names.ar ||
            '—',
          quantity: item.quantity.value,
          unit,
          alternatives: item.alternatives.length,
          kcal: figures(computed?.items[item.id]).kcal,
        };
      }),
    })),
  }));
  const actual = figures(computed?.totals);
  const average = Object.fromEntries(
    Object.entries(actual).map(([key, value]) => [
      key,
      value === null || days.length === 0 ? null : value / days.length,
    ]),
  ) as PreviewMacros;
  const calories = days.flatMap((day) =>
    day.totals.kcal === null ? [] : [day.totals.kcal],
  );
  return {
    days,
    average,
    range: calories.length
      ? ([Math.min(...calories), Math.max(...calories)] as const)
      : null,
  };
}

export type NutritionTemplatePreview = ReturnType<typeof templatePreview>;
