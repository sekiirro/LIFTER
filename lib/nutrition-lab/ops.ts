/**
 * Every change the lab can make to a plan, as pure functions over the immutable document.
 * One user action is one call, so one undo step reverses it, for one food or for thirty.
 */
import type {
  NutritionDay,
  NutritionDocumentV1,
  NutritionItem,
  NutritionMeal,
  NutritionQuantity,
} from '../plans/nutrition/types';
import { basisAmount, type FoodIndex, foodKey, unitSize } from './foods';
import { toQuantityString } from './text';
import type { LabFood } from './types';

export type Id = string;
export type NewId = () => Id;
export type Doc = NutritionDocumentV1;
/** Optional mark on a meal: it belongs to training days only. Absent means every day. */
export type LabMeal = NutritionMeal & { trainingOnly?: true };

export type DayView = {
  index: number;
  name: { ar: string; en: string } | null;
  typeId: string;
  trainingDay: boolean;
  targets: Doc['dayTypes'][number]['targets'];
  note: string | null;
  meals: LabMeal[];
};

export function days(doc: Doc): DayView[] {
  const type = (id: string | undefined) =>
    doc.dayTypes.find((entry) => entry.id === id);
  if (doc.structure === 'single_day') {
    const t = type(doc.implicitDayTypeId);
    return [
      {
        index: 0,
        name: null,
        typeId: t?.id ?? '',
        trainingDay: t?.trainingDay ?? false,
        targets: t?.targets ?? null,
        note: doc.notes,
        meals: (doc.meals ?? []) as LabMeal[],
      },
    ];
  }
  return [...(doc.days ?? [])]
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((day) => {
      const t = type(day.dayTypeId);
      return {
        index: day.dayIndex,
        name: t?.name ?? null,
        typeId: day.dayTypeId,
        trainingDay: t?.trainingDay ?? false,
        targets: t?.targets ?? null,
        note: day.note ?? null,
        meals: day.meals as LabMeal[],
      };
    });
}

export function mapMeals(
  doc: Doc,
  update: (meals: LabMeal[], dayIndex: number) => LabMeal[],
): Doc {
  if (doc.structure === 'single_day') {
    const before = (doc.meals ?? []) as LabMeal[];
    const after = update(before, 0);
    return after === before ? doc : { ...doc, meals: after };
  }
  let changed = false;
  const next = (doc.days ?? []).map((day) => {
    const after = update(day.meals as LabMeal[], day.dayIndex);
    if (after === day.meals) return day;
    changed = true;
    return { ...day, meals: after };
  });
  return changed ? { ...doc, days: next } : doc;
}

const mapMeal = (
  doc: Doc,
  mealId: Id,
  update: (meal: LabMeal) => LabMeal,
): Doc =>
  mapMeals(doc, (meals) =>
    meals.some((meal) => meal.id === mealId)
      ? meals.map((meal) => (meal.id === mealId ? update(meal) : meal))
      : meals,
  );

export function mapItems(
  doc: Doc,
  ids: ReadonlySet<Id>,
  update: (item: NutritionItem) => NutritionItem,
): Doc {
  return mapMeals(doc, (meals) => {
    let touched = false;
    const next = meals.map((meal) => {
      if (!meal.items.some((item) => ids.has(item.id))) return meal;
      touched = true;
      return {
        ...meal,
        items: meal.items.map((item) =>
          ids.has(item.id) ? update(item) : item,
        ),
      };
    });
    return touched ? next : meals;
  });
}

export function findItem(doc: Doc, id: Id) {
  for (const day of days(doc))
    for (const meal of day.meals) {
      const index = meal.items.findIndex((item) => item.id === id);
      if (index >= 0) return { day, meal, index, item: meal.items[index]! };
    }
  return null;
}
export function findMeal(doc: Doc, id: Id) {
  for (const day of days(doc)) {
    const index = day.meals.findIndex((meal) => meal.id === id);
    if (index >= 0) return { day, index, meal: day.meals[index]! };
  }
  return null;
}

/* ---- Foods ---------------------------------------------------------------------------------- */

export const makeItem = (
  food: Pick<LabFood, 'id' | 'version'>,
  quantity: NutritionQuantity,
  newId: NewId,
): NutritionItem => ({
  id: newId(),
  foodId: food.id,
  foodVersion: food.version,
  quantity,
  note: null,
  alternatives: [],
});

export const insertItems = (
  doc: Doc,
  mealId: Id,
  items: readonly NutritionItem[],
  at?: number,
): Doc =>
  mapMeal(doc, mealId, (meal) => {
    const next = [...meal.items];
    next.splice(at ?? next.length, 0, ...items);
    return { ...meal, items: next };
  });

export const setQuantity = (
  doc: Doc,
  itemId: Id,
  quantity: NutritionQuantity,
): Doc => mapItems(doc, new Set([itemId]), (item) => ({ ...item, quantity }));

export const removeItems = (doc: Doc, ids: ReadonlySet<Id>): Doc =>
  mapMeals(doc, (meals) =>
    meals.some((meal) => meal.items.some((item) => ids.has(item.id)))
      ? meals.map((meal) =>
          meal.items.some((item) => ids.has(item.id))
            ? {
                ...meal,
                items: meal.items.filter((item) => !ids.has(item.id)),
              }
            : meal,
        )
      : meals,
  );

/**
 * Moves foods together, keeping their order, amounts, notes and alternatives. `at` is the place in
 * the target meal as it looks now, before anything leaves it.
 */
export function moveItems(
  doc: Doc,
  ids: ReadonlySet<Id>,
  mealId: Id,
  at?: number,
): Doc {
  const target = findMeal(doc, mealId);
  if (!target) return doc;
  const moving: NutritionItem[] = [];
  for (const day of days(doc))
    for (const meal of day.meals)
      for (const item of meal.items) if (ids.has(item.id)) moving.push(item);
  if (!moving.length) return doc;
  const place = Math.min(
    at ?? target.meal.items.length,
    target.meal.items.length,
  );
  const before = target.meal.items
    .slice(0, place)
    .filter((item) => !ids.has(item.id)).length;
  const next = insertItems(removeItems(doc, ids), mealId, moving, before);
  const now = findMeal(next, mealId)!.meal.items;
  const same =
    now.length === target.meal.items.length &&
    now.every((item, i) => item.id === target.meal.items[i]!.id);
  return same ? doc : next;
}

/** Up or down by one place; past the edge it goes to the neighbouring meal. */
export function nudgeItem(doc: Doc, itemId: Id, by: -1 | 1): Doc {
  const found = findItem(doc, itemId);
  if (!found) return doc;
  const { day, meal, index } = found;
  const next = index + by;
  if (next >= 0 && next < meal.items.length)
    return moveItems(
      doc,
      new Set([itemId]),
      meal.id,
      by === 1 ? index + 2 : index - 1,
    );
  const neighbour =
    day.meals[day.meals.findIndex((m) => m.id === meal.id) + by];
  if (!neighbour) return doc;
  return moveItems(
    doc,
    new Set([itemId]),
    neighbour.id,
    by === 1 ? 0 : neighbour.items.length,
  );
}

export type ReplaceChoice = { keepNote: boolean };
/**
 * A replaced food is a new food in the same place. Its old alternatives never survive: they were
 * chosen for something else. The note is kept only when the coach says so.
 */
export const replaceItem = (
  doc: Doc,
  itemId: Id,
  food: Pick<LabFood, 'id' | 'version'>,
  quantity: NutritionQuantity,
  choice: ReplaceChoice,
): Doc =>
  mapItems(doc, new Set([itemId]), (item) => ({
    ...item,
    foodId: food.id,
    foodVersion: food.version,
    quantity,
    note: choice.keepNote ? item.note : null,
    alternatives: [],
  }));

export const setItemNote = (doc: Doc, itemId: Id, note: string): Doc =>
  mapItems(doc, new Set([itemId]), (item) => ({
    ...item,
    note: note.trim() ? note : null,
  }));

export const MAX_ALTERNATIVES = 3;
export const addAlternative = (
  doc: Doc,
  itemId: Id,
  food: Pick<LabFood, 'id' | 'version'>,
  quantity: NutritionQuantity,
  newId: NewId,
): Doc =>
  mapItems(doc, new Set([itemId]), (item) =>
    item.alternatives.length >= MAX_ALTERNATIVES ||
    item.foodId === food.id ||
    item.alternatives.some((alt) => alt.foodId === food.id)
      ? item
      : {
          ...item,
          alternatives: [
            ...item.alternatives,
            {
              id: newId(),
              foodId: food.id,
              foodVersion: food.version,
              quantity,
            },
          ],
        },
  );
export const removeAlternative = (doc: Doc, itemId: Id, altId: Id): Doc =>
  mapItems(doc, new Set([itemId]), (item) => ({
    ...item,
    alternatives: item.alternatives.filter((alt) => alt.id !== altId),
  }));
/** One place earlier. The client reads the alternatives in this order. */
export const raiseAlternative = (doc: Doc, itemId: Id, altId: Id): Doc =>
  mapItems(doc, new Set([itemId]), (item) => {
    const at = item.alternatives.findIndex((alt) => alt.id === altId);
    if (at < 1) return item;
    const alternatives = [...item.alternatives];
    alternatives.splice(at - 1, 2, alternatives[at]!, alternatives[at - 1]!);
    return { ...item, alternatives };
  });
export const setAlternativeQuantity = (
  doc: Doc,
  itemId: Id,
  altId: Id,
  quantity: NutritionQuantity,
): Doc =>
  mapItems(doc, new Set([itemId]), (item) => ({
    ...item,
    alternatives: item.alternatives.map((alt) =>
      alt.id === altId ? { ...alt, quantity } : alt,
    ),
  }));

/** Rounds to what a person can weigh or count, never to nothing. */
export function practicalAmount(
  food: LabFood | undefined,
  quantity: NutritionQuantity,
  value: number,
): string {
  if (quantity.unit.kind === 'serving')
    return toQuantityString(Math.max(0.5, Math.round(value * 2) / 2));
  const step = Math.min(food?.practical?.step ?? 5, 10);
  const by = value < step * 2 ? 1 : step;
  return toQuantityString(Math.max(1, Math.round(value / by) * by));
}

export type ScaleChange = { id: Id; from: string; to: string };
/** Scales the chosen foods. Alternatives keep their relation to the food they stand in for. */
export function scaleItems(
  doc: Doc,
  ids: ReadonlySet<Id>,
  factor: number,
  index: FoodIndex,
): { doc: Doc; changes: ScaleChange[] } {
  const changes: ScaleChange[] = [];
  const next = mapItems(doc, ids, (item) => {
    const food = index.byKey.get(foodKey(item.foodId, item.foodVersion));
    const to = practicalAmount(
      food,
      item.quantity,
      Number(item.quantity.value) * factor,
    );
    changes.push({ id: item.id, from: item.quantity.value, to });
    return {
      ...item,
      quantity: { ...item.quantity, value: to },
      alternatives: item.alternatives.map((alt) => ({
        ...alt,
        quantity: {
          ...alt.quantity,
          value: practicalAmount(
            index.byKey.get(foodKey(alt.foodId, alt.foodVersion)),
            alt.quantity,
            Number(alt.quantity.value) * factor,
          ),
        },
      })),
    };
  });
  return { doc: next, changes };
}

/** Switching the unit keeps the same real amount as closely as the new unit allows. */
export function convertUnit(
  food: LabFood,
  quantity: NutritionQuantity,
  unit: NutritionQuantity['unit'],
): NutritionQuantity {
  const amount = basisAmount(food, quantity);
  const size = unitSize(food, unit);
  if (amount === null || !size) return quantity;
  const value = amount / size;
  return {
    unit,
    value: toQuantityString(
      unit.kind === 'serving'
        ? Math.max(0.25, Math.round(value * 4) / 4)
        : Math.max(1, Math.round(value)),
    ),
  };
}

/* ---- Meals ---------------------------------------------------------------------------------- */

export const makeMeal = (name: string, newId: NewId): LabMeal => ({
  id: newId(),
  name: { ar: name, en: name },
  note: null,
  recipeUrl: null,
  items: [],
});

export const insertMeals = (
  doc: Doc,
  dayIndex: number,
  meals: readonly LabMeal[],
  at?: number,
): Doc =>
  mapMeals(doc, (current, index) => {
    if (index !== dayIndex) return current;
    const next = [...current];
    next.splice(at ?? next.length, 0, ...meals);
    return next;
  });

export const renameMeal = (doc: Doc, id: Id, name: string): Doc =>
  name.trim()
    ? mapMeal(doc, id, (meal) => ({
        ...meal,
        name: { ar: name.trim(), en: name.trim() },
      }))
    : doc;
export const setMealNote = (doc: Doc, id: Id, note: string): Doc =>
  mapMeal(doc, id, (meal) => ({ ...meal, note: note.trim() ? note : null }));
export const removeMeal = (doc: Doc, id: Id): Doc =>
  mapMeals(doc, (meals) =>
    meals.some((meal) => meal.id === id)
      ? meals.filter((meal) => meal.id !== id)
      : meals,
  );

export const setTrainingOnly = (doc: Doc, id: Id, only: boolean): Doc =>
  mapMeal(doc, id, (meal) => {
    const next = { ...meal };
    delete next.trainingOnly;
    return only ? { ...next, trainingOnly: true } : next;
  });

/** Moves a meal inside its day or to another day. `at` is the place before it leaves. */
export function moveMeal(doc: Doc, id: Id, dayIndex: number, at: number): Doc {
  const found = findMeal(doc, id);
  if (!found) return doc;
  const same = found.day.index === dayIndex;
  if (same && (at === found.index || at === found.index + 1)) return doc;
  const place = same && at > found.index ? at - 1 : at;
  return insertMeals(removeMeal(doc, id), dayIndex, [found.meal], place);
}

export function copyMeal(meal: LabMeal, newId: NewId): LabMeal {
  return {
    ...meal,
    id: newId(),
    items: meal.items.map((item) => ({
      ...item,
      id: newId(),
      alternatives: item.alternatives.map((alt) => ({ ...alt, id: newId() })),
    })),
  };
}
export function duplicateMeal(doc: Doc, id: Id, newId: NewId): Doc {
  const found = findMeal(doc, id);
  return found
    ? insertMeals(
        doc,
        found.day.index,
        [copyMeal(found.meal, newId)],
        found.index + 1,
      )
    : doc;
}

/* ---- Days and the plan ---------------------------------------------------------------------- */

/** The same plan as named days. Only called when a second day is really added. */
export function toCycle(doc: Doc): Doc {
  if (doc.structure === 'cycle') return doc;
  const base = { ...doc, structure: 'cycle' as const };
  delete base.implicitDayTypeId;
  delete base.meals;
  if (doc.structure === 'seven_day') return base;
  const day: NutritionDay = {
    dayIndex: 0,
    dayTypeId: doc.implicitDayTypeId!,
    meals: doc.meals ?? [],
  };
  return { ...base, days: [day] };
}

export const MAX_DAYS = 14;
export function duplicateDay(
  doc: Doc,
  dayIndex: number,
  name: { ar: string; en: string },
  firstName: { ar: string; en: string },
  newId: NewId,
): Doc {
  if (days(doc).length >= MAX_DAYS) return doc;
  const wasSingle = doc.structure === 'single_day';
  const cycle = toCycle(doc);
  const list = [...(cycle.days ?? [])].sort((a, b) => a.dayIndex - b.dayIndex);
  const at = list.findIndex((day) => day.dayIndex === dayIndex);
  const source = list[at];
  if (!source) return doc;
  const type = cycle.dayTypes.find((entry) => entry.id === source.dayTypeId)!;
  const typeId = newId();
  const copy: NutritionDay = {
    ...source,
    dayTypeId: typeId,
    meals: source.meals.map((meal) => copyMeal(meal as LabMeal, newId)),
  };
  list.splice(at + 1, 0, copy);
  return {
    ...cycle,
    dayTypes: [
      ...cycle.dayTypes.map((entry) =>
        wasSingle && entry.id === type.id
          ? { ...entry, name: firstName }
          : entry,
      ),
      { ...type, id: typeId, name },
    ],
    days: list.map((day, index) => ({ ...day, dayIndex: index })),
  };
}

export function removeDay(doc: Doc, dayIndex: number): Doc {
  if (doc.structure === 'single_day' || (doc.days?.length ?? 0) <= 1)
    return doc;
  const cycle = toCycle(doc);
  const list = [...(cycle.days ?? [])]
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .filter((day) => day.dayIndex !== dayIndex)
    .map((day, index) => ({ ...day, dayIndex: index }));
  const used = new Set(list.map((day) => day.dayTypeId));
  return {
    ...cycle,
    days: list,
    dayTypes: cycle.dayTypes.filter((type) => used.has(type.id)),
  };
}

/** Puts a day in another place. Its name, target, note and meals go with it. */
export function moveDay(doc: Doc, from: number, to: number): Doc {
  if (doc.structure === 'single_day') return doc;
  const list = [...(doc.days ?? [])].sort((a, b) => a.dayIndex - b.dayIndex);
  const at = list.findIndex((day) => day.dayIndex === from);
  const goal = Math.min(list.length - 1, Math.max(0, to));
  if (at < 0 || at === goal) return doc;
  const [day] = list.splice(at, 1);
  list.splice(goal, 0, day!);
  return {
    ...toCycle(doc),
    days: list.map((entry, index) => ({ ...entry, dayIndex: index })),
  };
}

/** Takes the meals out of a day and leaves its name, target and note. */
export function clearDay(doc: Doc, dayIndex: number): Doc {
  if (doc.structure === 'single_day')
    return doc.meals?.length ? { ...doc, meals: [] } : doc;
  if (!doc.days?.some((day) => day.dayIndex === dayIndex && day.meals.length))
    return doc;
  return {
    ...doc,
    days: doc.days.map((day) =>
      day.dayIndex === dayIndex ? { ...day, meals: [] } : day,
    ),
  };
}

export function renameDay(
  doc: Doc,
  dayIndex: number,
  name: string,
  newId: NewId,
): Doc {
  if (doc.structure === 'single_day' || !name.trim()) return doc;
  return withOwnType(doc, dayIndex, newId, (type) => ({
    ...type,
    name: { ar: name.trim(), en: name.trim() },
  }));
}

/** A day type shared by several days is copied first, so one day never changes another. */
function withOwnType(
  doc: Doc,
  dayIndex: number,
  newId: NewId,
  update: (type: Doc['dayTypes'][number]) => Doc['dayTypes'][number],
): Doc {
  if (doc.structure === 'single_day')
    return {
      ...doc,
      dayTypes: doc.dayTypes.map((type) =>
        type.id === doc.implicitDayTypeId ? update(type) : type,
      ),
    };
  const list = doc.days ?? [];
  const day = list.find((entry) => entry.dayIndex === dayIndex);
  const type = doc.dayTypes.find((entry) => entry.id === day?.dayTypeId);
  if (!day || !type) return doc;
  const shared = list.some(
    (entry) => entry !== day && entry.dayTypeId === type.id,
  );
  if (!shared)
    return {
      ...doc,
      dayTypes: doc.dayTypes.map((entry) =>
        entry === type ? update(entry) : entry,
      ),
    };
  const own = { ...update(type), id: newId() };
  return {
    ...doc,
    dayTypes: [...doc.dayTypes, own],
    days: list.map((entry) =>
      entry === day ? { ...entry, dayTypeId: own.id } : entry,
    ),
  };
}

export type Targets = NonNullable<Doc['dayTypes'][number]['targets']>;
export const setTargets = (
  doc: Doc,
  dayIndex: number,
  targets: Targets | null,
  newId: NewId,
): Doc => withOwnType(doc, dayIndex, newId, (type) => ({ ...type, targets }));

export function setDayNote(doc: Doc, dayIndex: number, note: string): Doc {
  if (doc.structure === 'single_day')
    return { ...doc, notes: note.trim() ? note : null };
  if (doc.structure === 'seven_day') return doc; // the saved shape has no day note here
  return {
    ...doc,
    days: (doc.days ?? []).map((day) => {
      if (day.dayIndex !== dayIndex) return day;
      const next = { ...day };
      delete next.note;
      return note.trim() ? { ...next, note } : next;
    }),
  };
}
export const setPlanNote = (doc: Doc, note: string): Doc => ({
  ...doc,
  notes: note.trim() ? note : null,
});
export const setTitle = (doc: Doc, title: string): Doc => ({
  ...doc,
  title: title.trim() ? { ar: title.trim(), en: title.trim() } : null,
});

/**
 * Brings meals in from another plan or a template. Everything arriving gets new ids, so the same source can be
 * used twice. What belongs to this client stays: the title, the note on the plan and their own targets. A target is
 * worked out for one body, so none ever comes in with a plan, not even from a template.
 */
export function bringIn(
  doc: Doc,
  source: Doc,
  scope: 'plan' | 'day' | 'meals',
  dayIndex: number,
  newId: NewId,
): Doc {
  const copies = (meals: readonly LabMeal[]) =>
    meals.map((meal) => copyMeal(meal, newId));
  if (scope === 'meals')
    return insertMeals(
      doc,
      dayIndex,
      copies(days(source).flatMap((day) => day.meals)),
    );
  if (scope === 'day') {
    const meals = copies(days(source)[0]?.meals ?? []);
    return mapMeals(doc, (current, index) =>
      index === dayIndex ? meals : current,
    );
  }
  const own = days(doc);
  const fresh = new Map(source.dayTypes.map((type) => [type.id, newId()]));
  let next: Doc = {
    ...source,
    title: doc.title ?? source.title,
    notes: doc.notes ?? source.notes,
    dayTypes: source.dayTypes.map((type) => ({
      ...type,
      id: fresh.get(type.id)!,
      targets: null,
    })),
    ...(source.implicitDayTypeId
      ? { implicitDayTypeId: fresh.get(source.implicitDayTypeId)! }
      : {}),
    ...(source.days
      ? {
          days: source.days.map((day) => ({
            ...day,
            dayTypeId: fresh.get(day.dayTypeId) ?? day.dayTypeId,
          })),
        }
      : {}),
  };
  next = mapMeals(next, (meals) => copies(meals));
  for (const day of days(next)) {
    const kept = (own[day.index] ?? own[0])?.targets;
    if (kept) next = setTargets(next, day.index, kept, newId);
  }
  return next;
}
