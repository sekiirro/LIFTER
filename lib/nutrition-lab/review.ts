/** What the client will notice between two versions of a plan. Pure. */
import type {
  NutritionItem,
  NutritionQuantity,
} from '../plans/nutrition/types';
import { days, type Doc, type LabMeal } from './ops';
import { same } from './same';

export type Change =
  | {
      kind: 'added' | 'removed';
      what: 'food';
      meal: LabMeal;
      item: NutritionItem;
    }
  | {
      kind: 'amount';
      meal: LabMeal;
      item: NutritionItem;
      from: NutritionQuantity;
      to: NutritionQuantity;
    }
  | {
      kind: 'replaced';
      meal: LabMeal;
      item: NutritionItem;
      before: NutritionItem;
    }
  | { kind: 'moved'; meal: LabMeal; from: LabMeal; item: NutritionItem }
  | { kind: 'note' | 'alternatives'; meal: LabMeal; item: NutritionItem }
  | { kind: 'meal-added' | 'meal-removed' | 'meal-note'; meal: LabMeal }
  | { kind: 'meal-renamed'; meal: LabMeal; from: LabMeal }
  | { kind: 'training-only'; meal: LabMeal; on: boolean }
  | { kind: 'targets' | 'plan-note' | 'order' | 'days' | 'title' };

export function compareDocs(before: Doc, after: Doc): Change[] {
  const out: Change[] = [];
  const [a, b] = [days(before), days(after)];
  if (a.length !== b.length) out.push({ kind: 'days' });
  const place = (list: ReturnType<typeof days>) => {
    const meals = new Map<string, LabMeal>();
    const items = new Map<string, { item: NutritionItem; meal: LabMeal }>();
    for (const day of list)
      for (const meal of day.meals) {
        meals.set(meal.id, meal);
        for (const item of meal.items) items.set(item.id, { item, meal });
      }
    return { meals, items };
  };
  const [old, now] = [place(a), place(b)];
  for (const [id, meal] of now.meals) {
    const was = old.meals.get(id);
    if (!was) {
      out.push({ kind: 'meal-added', meal });
      continue;
    }
    if (!same(was.name, meal.name))
      out.push({ kind: 'meal-renamed', meal, from: was });
    if (!same(was.note, meal.note)) out.push({ kind: 'meal-note', meal });
    if (Boolean(was.trainingOnly) !== Boolean(meal.trainingOnly))
      out.push({ kind: 'training-only', meal, on: Boolean(meal.trainingOnly) });
  }
  for (const [id, meal] of old.meals)
    if (!now.meals.has(id)) out.push({ kind: 'meal-removed', meal });
  let reordered = false;
  for (const [id, { item, meal }] of now.items) {
    const was = old.items.get(id);
    if (!was) {
      if (old.meals.has(meal.id))
        out.push({ kind: 'added', what: 'food', meal, item });
      continue;
    }
    if (was.meal.id !== meal.id)
      out.push({ kind: 'moved', meal, from: was.meal, item });
    if (was.item.foodId !== item.foodId)
      out.push({ kind: 'replaced', meal, item, before: was.item });
    else if (!same(was.item.quantity, item.quantity))
      out.push({
        kind: 'amount',
        meal,
        item,
        from: was.item.quantity,
        to: item.quantity,
      });
    if (!same(was.item.note, item.note)) out.push({ kind: 'note', meal, item });
    if (
      was.item.foodId === item.foodId &&
      !same(was.item.alternatives, item.alternatives)
    )
      out.push({ kind: 'alternatives', meal, item });
  }
  for (const [id, { item, meal }] of old.items)
    if (!now.items.has(id) && now.meals.has(meal.id))
      out.push({
        kind: 'removed',
        what: 'food',
        meal: now.meals.get(meal.id)!,
        item,
      });
  const order = (list: ReturnType<typeof days>, other: typeof old) =>
    list.map((day) =>
      day.meals
        .filter((meal) => other.meals.has(meal.id))
        .map((meal) => [
          meal.id,
          meal.items
            .filter((item) => other.items.get(item.id)?.meal.id === meal.id)
            .map((item) => item.id),
        ]),
    );
  if (!same(order(a, now), order(b, old))) reordered = true;
  if (reordered) out.push({ kind: 'order' });
  if (
    !same(
      a.map((d) => d.targets),
      b.map((d) => d.targets),
    )
  )
    out.push({ kind: 'targets' });
  if (
    !same(before.notes, after.notes) ||
    !same(
      a.map((d) => d.note),
      b.map((d) => d.note),
    )
  )
    out.push({ kind: 'plan-note' });
  if (!same(before.title, after.title)) out.push({ kind: 'title' });
  return out;
}
