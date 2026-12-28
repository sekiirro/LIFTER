/** Puts what was picked from a template or from another plan into the open draft. Nothing in the draft is removed. */
import type { PickedPlan } from '../../../../lib/plan-discovery/contract';
import type { Macros } from '../../../../lib/nutrition-lab/types';
import type {
  NutritionDayType,
  NutritionDocumentV1,
} from '../../../../lib/plans/nutrition/types';
import { addMeal, daySlots } from '../model';

export const hasFood = (document: NutritionDocumentV1) =>
  daySlots(document).some((day) => day.meals.length > 0);

/** A target written in a plan, as numbers. A target with no calories in it is no target. */
export function targetsOf(day: NutritionDayType | null | undefined) {
  if (!day?.targets) return null;
  const { kcal, protein, carbs, fat } = day.targets;
  const read: Macros = {
    kcal: Number(kcal),
    protein: Number(protein),
    carbs: Number(carbs),
    fat: Number(fat),
  };
  return Object.values(read).every(Number.isFinite) && read.kcal > 0
    ? read
    : null;
}

/** A whole plan takes the place of an empty draft; meals are added after the open day's own. */
export function bring(
  draft: NutritionDocumentV1,
  picked: Pick<PickedPlan, 'document' | 'scope'>,
  dayIndex: number,
): NutritionDocumentV1 {
  const { document } = picked;
  if (picked.scope !== 'plan' || hasFood(draft))
    return daySlots(document)
      .flatMap((day) => day.meals)
      .reduce((next, meal) => addMeal(next, dayIndex, meal), draft);
  // What belongs to this client stays: the plan's name, its notes and every target already set.
  const own = daySlots(draft);
  const days = daySlots(document);
  return {
    ...document,
    title: draft.title ?? document.title,
    notes: draft.notes ?? document.notes,
    dayTypes: document.dayTypes.map((type) => {
      const at = days.findIndex((day) => day.dayType?.id === type.id);
      return {
        ...type,
        targets: (own[at] ?? own[0])?.dayType?.targets ?? null,
      };
    }),
  };
}
