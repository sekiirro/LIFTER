/**
 * Adapts LIFTER's real `NutritionExportProjection` (published revision) into
 * the template-independent `NutritionBookData` contract.
 *
 * Fixes all previously audited defects from `pdf-export-audit.md`:
 * - Uses 1-based day numbers (never 0-based `dayIndex`)
 * - Removes doubled "Meal totals Totals" labels
 * - Never sums multi-day calories into a misleading daily headline
 * - Preserves `dayType.targets` (`Target · Planned`)
 * - Keeps alternatives separate from primary meal/day totals
 * - Honors client-selected alternatives while preserving coach original note
 */
import {
  computeDayVariantTotals,
  divExact100,
  mulExact,
  parseExactDecimal,
  roundHalfUpExact,
  serializeExactDecimal,
  snapshotMapKey,
  type MacroSet,
  type NutritionSnapshotEntry,
} from '../plans/nutrition/macros';
import type { NutritionExportProjection } from '../plans/nutrition/export';
import type { NutritionQuantity } from '../plans/nutrition/types';
import { fmtPad2 } from './localization';
import { servingUnit } from './units';
import { sanitizeDocumentUrl } from './validation';
import type {
  CoachNoteEntry,
  LocalizedText,
  MacroTargets,
  NutritionAlternativeItem,
  NutritionBookData,
  NutritionDayTypeData,
  NutritionFoodRow,
  NutritionMealData,
  NutritionWeekSlot,
} from './types';

function toNum(decimal: string | number | null | undefined): number {
  const n = typeof decimal === 'number' ? decimal : Number(decimal);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function macroSetToTargets(set: MacroSet | null | undefined): MacroTargets {
  if (!set) return { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  return {
    kcal: toNum(set.kcal),
    protein: toNum(set.protein),
    carbs: toNum(set.carbs),
    fat: toNum(set.fat),
  };
}

function entryNames(entry: NutritionSnapshotEntry | undefined): LocalizedText {
  if (!entry) return { en: 'Food item', ar: 'صنف غذائي' };
  const names = entry.kind === 'basis' ? entry.names : entry.snapshot.names;
  return {
    en: names.en || names.ar || 'Food item',
    ar: names.ar || names.en || 'صنف غذائي',
  };
}

function unitLabels(
  { unit, value }: NutritionQuantity,
  entry: NutritionSnapshotEntry | undefined,
): LocalizedText {
  if (unit.kind === 'basis') {
    return unit.value === 'ml' ? { en: 'ml', ar: 'مل' } : { en: 'g', ar: 'غ' };
  }
  if (entry && entry.kind === 'serving') {
    const labels = entry.snapshot.serving.labels;
    return servingUnit(
      {
        en: labels.en || labels.ar || unit.unitKey,
        ar: labels.ar || labels.en || unit.unitKey,
      },
      value,
    );
  }
  return { en: unit.unitKey, ar: unit.unitKey };
}

/** Exact BigInt macro calculation for alternatives using LIFTER's canonical algorithm. */
function computeAlternativeMacros(
  entry: NutritionSnapshotEntry | undefined,
  quantity: NutritionQuantity,
): MacroTargets {
  if (!entry) return { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  try {
    const qty = parseExactDecimal(quantity.value);
    const basisQty =
      quantity.unit.kind === 'serving' && entry.kind === 'serving'
        ? mulExact(qty, parseExactDecimal(entry.snapshot.serving.basisQuantity))
        : qty;
    const per100 =
      entry.kind === 'basis'
        ? entry.per100
        : {
            kcal: entry.snapshot.kcal,
            protein: entry.snapshot.protein,
            carbs: entry.snapshot.carbs,
            fat: entry.snapshot.fat,
          };
    const calc = (field: 'kcal' | 'protein' | 'carbs' | 'fat') =>
      Number(
        serializeExactDecimal(
          roundHalfUpExact(
            divExact100(mulExact(parseExactDecimal(per100[field]), basisQty)),
            0,
          ),
        ),
      );
    return {
      kcal: calc('kcal'),
      protein: calc('protein'),
      carbs: calc('carbs'),
      fat: calc('fat'),
    };
  } catch {
    return { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  }
}

function formatIssuedDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function adaptNutritionProjection(
  projection: NutritionExportProjection,
  metadata?: {
    clientName?: string | null;
    coachName?: string | null;
    /**
     * Days of one type whose meals differ stay apart. Without it only the first day of every type is printed, which is
     * how the first edition was made.
     */
    everyDay?: boolean;
  },
): NutritionBookData {
  const { document, snapshotMap } = projection.content;
  const activeValues =
    projection.selectedValues ?? projection.content.computedValues;

  const lookup = (
    foodId: string,
    foodVersion: number,
    unit: NutritionQuantity['unit'],
  ) => snapshotMap[snapshotMapKey(foodId, foodVersion, unit)];

  const rawDays =
    document.structure === 'single_day'
      ? [
          {
            dayIndex: 0,
            dayTypeId:
              document.implicitDayTypeId ??
              document.dayTypes[0]?.id ??
              'default',
            meals: document.meals ?? [],
            note: null,
          },
        ]
      : [...(document.days ?? [])].sort((a, b) => a.dayIndex - b.dayIndex);

  /* Not marked as a training day is not yet a rest day: only where the same plan has training days does it say so. */
  const trains = document.dayTypes.some((t) => t.trainingDay);
  const kindOf = (
    dt: (typeof document.dayTypes)[number] | undefined,
  ): 'training' | 'rest' | 'custom' =>
    !dt || document.structure === 'single_day'
      ? 'custom'
      : dt.trainingDay
        ? 'training'
        : metadata?.everyDay && !trains
          ? 'custom'
          : 'rest';
  const weekSchedule: NutritionWeekSlot[] = rawDays.map((day) => {
    const dt = document.dayTypes.find((t) => t.id === day.dayTypeId);
    const kind = kindOf(dt);
    return {
      dayNumber: day.dayIndex + 1, // Always 1-based!
      dayTypeId: day.dayTypeId,
      kind,
      label:
        document.structure === 'single_day'
          ? { en: 'Every day', ar: 'كل يوم' }
          : (dt?.name ?? {
              en: `Day ${day.dayIndex + 1}`,
              ar: `يوم ${day.dayIndex + 1}`,
            }),
    };
  });

  // Group scheduled days by dayTypeId so Nutrition overview matches the Opus book model.
  const grouped = new Map<
    string,
    { dayNumbers: number[]; representativeDay: (typeof rawDays)[number] }
  >();
  /* The same food, amounts, replacements, client's choices and notes are one page; anything else is another. */
  const contentOf = (day: (typeof rawDays)[number]) =>
    JSON.stringify([
      day.dayTypeId,
      day.note ?? null,
      day.meals.map((m) => [
        m.name,
        m.note,
        m.recipeUrl,
        m.trainingOnly === true,
        m.items.map((i) => [
          i.foodId,
          i.foodVersion,
          i.quantity,
          i.note,
          i.alternatives.map((a) => [a.foodId, a.foodVersion, a.quantity]),
          i.alternatives.findIndex(
            (a) => a.id === projection.selectedAlternativeIds?.[i.id],
          ),
        ]),
      ]),
    ]);
  const keyOf = (day: (typeof rawDays)[number]) =>
    metadata?.everyDay ? contentOf(day) : day.dayTypeId;
  for (const day of rawDays) {
    const existing = grouped.get(keyOf(day));
    if (existing) {
      existing.dayNumbers.push(day.dayIndex + 1);
    } else {
      grouped.set(keyOf(day), {
        dayNumbers: [day.dayIndex + 1],
        representativeDay: day,
      });
    }
  }

  const dayTypes: NutritionDayTypeData[] = [];
  const met = new Map<string, number>();
  for (const { dayNumbers, representativeDay } of grouped.values()) {
    const { dayTypeId } = representativeDay;
    const nth = (met.get(dayTypeId) ?? 0) + 1;
    met.set(dayTypeId, nth);
    const dt = document.dayTypes.find((t) => t.id === dayTypeId);
    const meals: NutritionMealData[] = representativeDay.meals.map((meal) => {
      const mealTotals = macroSetToTargets(activeValues.meals?.[meal.id]);
      const items: NutritionFoodRow[] = meal.items.map((item) => {
        const selectedAltId = projection.selectedAlternativeIds?.[item.id];
        const selectedAlt = selectedAltId
          ? item.alternatives.find((a) => a.id === selectedAltId)
          : undefined;
        const primary = selectedAlt ?? item;
        const primaryEntry = lookup(
          primary.foodId,
          primary.foodVersion,
          primary.quantity.unit,
        );
        const primaryMacros = macroSetToTargets(
          activeValues.items?.[item.id] ??
            projection.content.computedValues.items?.[item.id],
        );

        let originalNote: string | null = null;
        let original: NutritionFoodRow['original'] = null;
        if (selectedAlt) {
          const origEntry = lookup(
            item.foodId,
            item.foodVersion,
            item.quantity.unit,
          );
          const origName = entryNames(origEntry).en;
          original = {
            name: entryNames(origEntry),
            quantityValue: item.quantity.value,
            unit: unitLabels(item.quantity, origEntry),
          };
          originalNote = `${origName} ${item.quantity.value} ${unitLabels(item.quantity, origEntry).en}`;
        }

        const alternatives: NutritionAlternativeItem[] = item.alternatives
          .filter((alt) => alt.id !== selectedAlt?.id)
          .map((alt) => {
            const altEntry = lookup(
              alt.foodId,
              alt.foodVersion,
              alt.quantity.unit,
            );
            const altMacros = computeAlternativeMacros(altEntry, alt.quantity);
            return {
              id: alt.id,
              name: entryNames(altEntry),
              quantityValue: alt.quantity.value,
              unit: unitLabels(alt.quantity, altEntry),
              macros: altMacros,
            };
          });

        return {
          id: item.id,
          name: entryNames(primaryEntry),
          quantityValue: primary.quantity.value,
          unit: unitLabels(primary.quantity, primaryEntry),
          prepNote: item.note ? { en: item.note, ar: item.note } : null,
          originalNote,
          original,
          macros: primaryMacros,
          alternatives,
        };
      });

      return {
        id: meal.id,
        /* The first edition has no place for this, so it stands with the name there. */
        name:
          meal.trainingOnly === true && !metadata?.everyDay
            ? {
                en: `${meal.name.en} (Training days only)`,
                ar: `${meal.name.ar} (لأيام التمرين بس)`,
              }
            : meal.name,
        note: meal.note,
        recipeUrl: sanitizeDocumentUrl(meal.recipeUrl),
        ...(meal.trainingOnly === true ? { trainingOnly: true } : {}),
        totals: mealTotals,
        items,
      };
    });

    const dayTotals = macroSetToTargets(
      activeValues.days?.[representativeDay.dayIndex] ??
        projection.content.computedValues.days?.[representativeDay.dayIndex],
    );

    const variants = computeDayVariantTotals(
      representativeDay.meals,
      activeValues.meals ?? {},
    );

    const targets: MacroTargets | null = dt?.targets
      ? {
          kcal: toNum(dt.targets.kcal),
          protein: toNum(dt.targets.protein),
          carbs: toNum(dt.targets.carbs),
          fat: toNum(dt.targets.fat),
        }
      : null;

    dayTypes.push({
      id: nth === 1 ? dayTypeId : `${dayTypeId}-${nth}`,
      kind: kindOf(dt),
      name:
        document.structure === 'single_day'
          ? { en: 'Every day', ar: 'كل يوم' }
          : (dt?.name ?? { en: 'Daily Plan', ar: 'الخطة اليومية' }),
      dayNumbers,
      planned: dayTotals,
      ...(metadata?.everyDay && variants.hasTrainingOnly
        ? { restPlanned: macroSetToTargets(variants.rest) }
        : {}),
      targets,
      meals,
      note: representativeDay.note ?? null,
    });
  }

  const coachNotes: CoachNoteEntry[] = [];
  if (document.notes && document.notes.trim().length > 0) {
    coachNotes.push({
      title: { en: 'Coach notes', ar: 'ملاحظات المدرب' },
      body: { en: document.notes.trim(), ar: document.notes.trim() },
    });
  }

  const title: LocalizedText = {
    en:
      document.title?.en ||
      projection.plan.title ||
      'Personalized Nutrition Program',
    ar:
      document.title?.ar ||
      document.title?.en ||
      projection.plan.title ||
      'خطة التغذية الشخصية',
  };

  return {
    kind: 'nutrition',
    structure: document.structure,
    title,
    clientName: metadata?.clientName ?? null,
    coachName: metadata?.coachName ?? null,
    revisionLabel: fmtPad2(projection.revision.revisionNumber),
    issuedDate: formatIssuedDate(projection.revision.publishedAt),
    isSample: false,
    dayTypes,
    weekSchedule,
    coachNotes,
    rawNotes: document.notes,
  };
}
