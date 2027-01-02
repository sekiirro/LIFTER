/**
 * A new main food for one item, the old one kept as the first option. The database applies the same
 * rule in prepare_main_food_change; a test runs the same cases through both.
 */
import type {
  NutritionAlternative,
  NutritionQuantity,
} from '../plans/nutrition/types';
import {
  type Doc,
  findItem,
  type Id,
  mapItems,
  MAX_ALTERNATIVES,
  type NewId,
} from './ops';
import type { LabFood } from './types';

export type MainFoodOptions = {
  keepOld: boolean;
  keepNote: boolean;
  newId: NewId;
};

export type MainFoodChange =
  | { doc: Doc; outgoing: NutritionAlternative | null }
  | { same: true }
  | { missing: true }
  /** The item is so far over the cap that more than one option would fall out. */
  | { invalid: true };

const sameFood = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function changeMainFood(
  doc: Doc,
  itemId: Id,
  food: Pick<LabFood, 'id' | 'version'>,
  quantity: NutritionQuantity,
  { keepOld, keepNote, newId }: MainFoodOptions,
): MainFoodChange {
  const item = findItem(doc, itemId)?.item;
  if (!item) return { missing: true };
  if (sameFood(item.foodId, food.id)) return { same: true };
  // The old food stands once, first, or goes completely: never a second time among the options.
  const kept = item.alternatives.filter(
    (alt) =>
      !sameFood(alt.foodId, food.id) && !sameFood(alt.foodId, item.foodId),
  );
  const options = keepOld
    ? [
        {
          id: newId(),
          foodId: item.foodId,
          foodVersion: item.foodVersion,
          quantity: item.quantity,
        },
        ...kept,
      ]
    : kept;
  if (options.length > MAX_ALTERNATIVES + 1) return { invalid: true };
  return {
    outgoing: options[MAX_ALTERNATIVES] ?? null,
    doc: mapItems(doc, new Set([itemId]), (current) => ({
      ...current,
      foodId: food.id,
      foodVersion: food.version,
      quantity,
      // The note belongs to the food that leaves. No key is added to an item without one.
      ...(!keepNote && 'note' in current ? { note: null } : {}),
      alternatives: options.slice(0, MAX_ALTERNATIVES),
    })),
  };
}
