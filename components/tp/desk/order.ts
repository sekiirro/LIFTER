/** Changing the main food of one place in the plan: what the client will see, before anything is saved.
 *  The server works out the same from the draft itself (CONTRACT.md, 1); nothing here is trusted by it. */
import type { NutritionQuantity } from '../../../lib/plans/nutrition/types';
import type { LabFood } from '../../../lib/nutrition-lab/types';

export type Slot = { id: string; food: LabFood; q: NutritionQuantity };
export type Place = { main: Slot; options: Slot[] };
export const MOST = 3;
export type Next = Place & {
  /** What no longer has room. It has to be named before anything is saved. */
  out: Slot | null;
};

export function changeMain(
  now: Place,
  food: LabFood,
  q: NutritionQuantity,
  keepOld: boolean,
): Next | 'same' {
  if (food.id === now.main.food.id) return 'same';
  const rest = now.options.filter(
      (o) => o.food.id !== food.id && o.food.id !== now.main.food.id,
    ),
    all = keepOld ? [now.main, ...rest] : rest;
  return {
    /* The place keeps its id: it is the same place in the plan. */
    main: { id: now.main.id, food, q },
    options: all.slice(0, MOST),
    out: all[MOST] ?? null,
  };
}
