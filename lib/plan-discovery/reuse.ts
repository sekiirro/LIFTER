/**
 * Takes a plan apart for someone else. The result is always an independent copy: new ids, no private
 * notes, no targets written for another person. The source is never touched.
 */
import type {
  NutritionDocumentV1,
  NutritionItem,
} from '../plans/nutrition/types';
import { words } from '../nutrition-lab/text';
import { planDays, type MealWithMark } from './facts';

export type PrivateNote = {
  /** Stable within the source. */
  id: string;
  where: 'plan' | 'day' | 'meal' | 'food';
  /** Meal or food the note belongs to. */
  subject: string;
  text: string;
};

/** Every free-text note in the plan. None of them travels to another client. */
export function privateNotes(
  document: NutritionDocumentV1,
  foodName: (item: NutritionItem) => string,
  locale: 'ar' | 'en',
): PrivateNote[] {
  const out: PrivateNote[] = [];
  const add = (
    id: string,
    where: PrivateNote['where'],
    subject: string,
    text: string | null | undefined,
  ) => {
    if (text?.trim()) out.push({ id, where, subject, text: text.trim() });
  };
  add('plan', 'plan', '', document.notes);
  for (const day of document.days ?? [])
    add(`day:${day.dayIndex}`, 'day', String(day.dayIndex + 1), day.note);
  for (const day of planDays(document))
    for (const meal of day.meals) {
      const name = meal.name[locale] || meal.name.ar || meal.name.en;
      add(`meal:${meal.id}`, 'meal', name, meal.note);
      for (const item of meal.items)
        add(`food:${item.id}`, 'food', foodName(item), item.note);
    }
  return out;
}

/**
 * A client's plan as another client's coach may see it: food, amounts and meals. What was written about this person, their
 * plan's title and their targets stay on the server. The coach is told how many notes stayed behind, not what they say.
 */
export function withoutPrivate(document: NutritionDocumentV1): {
  document: NutritionDocumentV1;
  notes: number;
} {
  return {
    notes: privateNotes(document, () => '', 'ar').length,
    // Only known fields are written out again, so nothing else in a saved plan can reach a browser either.
    document: copyForReuse(document, {
      scope: { kind: 'plan' },
      fromClient: true,
      newId: (id) => id,
    }),
  };
}

export type ReuseScope =
  | { kind: 'plan' }
  | { kind: 'day'; index: number }
  | { kind: 'meals'; mealIds: readonly string[] };
export type ReuseOptions = {
  scope: ReuseScope;
  /** True when the plan belonged to a client. Templates were cleaned when they were saved. */
  fromClient: boolean;
  /** Name of the client it belonged to: it must not survive inside a meal name. */
  clientName?: string | null;
  newId?: (old: string) => string;
};

/**
 * Whether a name speaks of this person. "وجبة لمنى" names Mona too. The same rule is in the database, for copies made
 * there (nutrition_for_other_client).
 */
export function namesPerson(clientName: string | null | undefined) {
  const person = clientName
    ? words(clientName).filter((w) => w.length >= 3)
    : [];
  return (name: { ar?: string | null; en?: string | null }) =>
    words(`${name.ar ?? ''} ${name.en ?? ''}`).some((word) =>
      person.some(
        (own) =>
          word.endsWith(own) &&
          /^(و|ف)?(ال|لل|ل|ب|ك)?$/.test(word.slice(0, -own.length)),
      ),
    );
}

export function copyForReuse(
  document: NutritionDocumentV1,
  options: ReuseOptions,
): NutritionDocumentV1 {
  const { scope, fromClient, clientName } = options;
  const newId = options.newId ?? (() => crypto.randomUUID());
  const note = (text: string | null | undefined) =>
    fromClient ? null : (text ?? null);
  const named = namesPerson(clientName);
  const isAboutPerson = (name: { ar: string; en: string }) =>
    fromClient && named(name);
  const mealName = (meal: MealWithMark, index: number) =>
    isAboutPerson(meal.name)
      ? { ar: `وجبة ${index + 1}`, en: `Meal ${index + 1}` }
      : { ...meal.name };
  const copyMeal = (meal: MealWithMark, index: number): MealWithMark => ({
    id: newId(meal.id),
    name: mealName(meal, index),
    note: note(meal.note),
    recipeUrl: meal.recipeUrl,
    ...(meal.trainingOnly ? { trainingOnly: true as const } : {}),
    items: meal.items.map((item) => ({
      id: newId(item.id),
      foodId: item.foodId,
      foodVersion: item.foodVersion,
      quantity: { value: item.quantity.value, unit: { ...item.quantity.unit } },
      note: note(item.note),
      alternatives: item.alternatives.map((alternative) => ({
        id: newId(alternative.id),
        foodId: alternative.foodId,
        foodVersion: alternative.foodVersion,
        quantity: {
          value: alternative.quantity.value,
          unit: { ...alternative.quantity.unit },
        },
      })),
    })),
  });
  const typeIds = new Map(
    document.dayTypes.map((type) => [type.id, newId(type.id)]),
  );
  const dayTypes = document.dayTypes.map((type, index) => ({
    id: typeIds.get(type.id)!,
    name: isAboutPerson(type.name)
      ? { ar: `يوم ${index + 1}`, en: `Day ${index + 1}` }
      : { ...type.name },
    trainingDay: type.trainingDay,
    // A target is written for one body. Whoever gets the food keeps their own, also when it comes from a template
    // (owner decision, 2026-12-25). The database does the same for the copies it makes (nutrition_without_targets).
    targets: null,
  }));
  const shell = {
    schemaVersion: 1 as const,
    title: fromClient ? null : document.title && { ...document.title },
    notes: note(document.notes),
  };
  const all = planDays(document);
  if (scope.kind === 'plan' && document.structure !== 'single_day')
    return {
      ...shell,
      structure: document.structure,
      dayTypes,
      days: (document.days ?? []).map((day) => ({
        dayIndex: day.dayIndex,
        dayTypeId: typeIds.get(day.dayTypeId)!,
        meals: (day.meals as MealWithMark[]).map(copyMeal),
        ...(day.note !== undefined ? { note: note(day.note) } : {}),
      })),
    };
  const wanted = scope.kind === 'meals' ? new Set(scope.mealIds) : null;
  const meals =
    scope.kind === 'day'
      ? (all.find((day) => day.index === scope.index)?.meals ?? [])
      : all
          .flatMap((day) => day.meals)
          .filter((meal) => !wanted || wanted.has(meal.id));
  const source =
    scope.kind === 'day'
      ? all.find((day) => day.index === scope.index)?.type
      : all[0]?.type;
  const type =
    dayTypes.find((t) => t.id === typeIds.get(source?.id ?? '')) ??
    dayTypes[0]!;
  return {
    ...shell,
    structure: 'single_day',
    dayTypes: [type],
    implicitDayTypeId: type.id,
    meals: meals.map(copyMeal),
  };
}
