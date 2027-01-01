/** A portion as words and grams, by the lab's own arithmetic. */
import {
  basisAmount,
  defaultQuantity,
  macrosAt,
} from '../../../lib/nutrition-lab/foods';
import {
  mainCriterion,
  matchFood,
  type MatchBy,
} from '../../../lib/nutrition-lab/equivalents';
import type { LabFood } from '../../../lib/nutrition-lab/types';
import type { NutritionQuantity } from '../../../lib/plans/nutrition/types';
import type { Slot } from './order';
import type { Bi } from './say';

/** null: the catalogue has no value, so nothing is worked out from it. */
export type Portion = {
  name: Bi;
  amount: Bi;
  kcal: number | null;
  p: number | null;
  c: number | null;
  f: number | null;
  /** Before rounding: a day is added up from these, as the lab does. */
  exact: number | null;
};
export const amountOf = (food: LabFood, q: NutritionQuantity): Bi => {
  const unit = q.unit;
  if (unit.kind === 'basis')
    return unit.value === 'ml'
      ? { ar: `${q.value} مل`, en: `${q.value} ml` }
      : { ar: `${q.value} جم`, en: `${q.value} g` };
  const serving = food.servings.find((s) => s.unitKey === unit.unitKey);
  return {
    ar: `${q.value} ${serving?.ar ?? ''}`,
    en: `${q.value} ${serving?.en ?? ''}`,
  };
};
export function portionOf(
  { food, q }: Pick<Slot, 'food' | 'q'>,
  noValues?: boolean,
): Portion {
  const size = basisAmount(food, q),
    m = noValues || size === null ? null : macrosAt(food, size),
    whole = (x: number | undefined) => (x === undefined ? null : Math.round(x));
  return {
    name: food.names,
    amount: amountOf(food, q),
    kcal: whole(m?.kcal),
    p: whole(m?.protein),
    c: whole(m?.carbs),
    f: whole(m?.fat),
    exact: m?.kcal ?? null,
  };
}
/** How much of another food does the same job, by what the first one mostly gives. */
export function sameJobAs(
  old: Slot,
  food: LabFood,
  noValues?: boolean,
): { q: NutritionQuantity; by: MatchBy | null } {
  const size = basisAmount(old.food, old.q);
  if (!noValues && size !== null) {
    const by = mainCriterion(old.food),
      hit = matchFood(old.food, size, food, by, { allowStateChange: true }),
      usual = food.practical;
    /* A sum that nobody would put on a plate is not offered as an answer. */
    if (
      hit.quantity &&
      hit.amount !== null &&
      (!usual || (hit.amount >= usual.min && hit.amount <= usual.max))
    )
      return { q: hit.quantity, by };
  }
  const usual = defaultQuantity(food);
  return { q: { value: String(usual.value), unit: usual.unit }, by: null };
}
