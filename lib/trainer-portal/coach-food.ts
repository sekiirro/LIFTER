import 'server-only';
/** The gym's food requests and one request on a press (20270331021000). Words and values as the planner makes them. */
import {
  computeAlternativeValues,
  computeDocumentValues,
  displayCalories,
  displayMacroGrams,
  type MacroSet,
  type NutritionSnapshotMap,
} from '../plans/nutrition/macros';
import type {
  NutritionDocumentV1,
  NutritionItem,
} from '../plans/nutrition/types';
import { raw, text, type Raw } from './coach-today';
import { ask } from './coach-today.server';
import { describeItem, type FoodLabel } from './plan-item-words';

export type Food = {
  food: FoodLabel;
  amount: FoodLabel;
  values: { kcal: string; protein: string; carbs: string; fat: string };
};
export type ItemFoods = Food & { options: Array<Food & { id: string }> };
/** The day of the meal; null when the plan has one kind of day. */
type Day = FoodLabel | null;

const shownValues = (v: MacroSet) => ({
  kcal: displayCalories(v.kcal),
  protein: displayMacroGrams(v.protein),
  carbs: displayMacroGrams(v.carbs),
  fat: displayMacroGrams(v.fat),
});

/** One item with its options, or null when its foods cannot be read. */
export function itemFoods(item: unknown, map: unknown): ItemFoods | null {
  if (!item || typeof item !== 'object' || !map) return null;
  const one = {
    alternatives: [],
    ...(item as Partial<NutritionItem>),
  } as NutritionItem;
  const doc = {
    structure: 'single_day',
    implicitDayTypeId: '',
    dayTypes: [],
    meals: [{ id: 'meal', name: { ar: '', en: '' }, items: [one] }],
  } as unknown as NutritionDocumentV1;
  const snapshots = map as NutritionSnapshotMap;
  try {
    const words = describeItem(doc, snapshots, one.id);
    if (!words) return null;
    const own = computeDocumentValues(doc, snapshots).items[one.id]!;
    const others = computeAlternativeValues(doc, snapshots)[one.id];
    return {
      food: words.food,
      amount: words.quantity,
      values: shownValues(own),
      options: one.alternatives.map((alt, i) => ({
        id: alt.id,
        food: words.alternatives[i]!.food,
        amount: words.alternatives[i]!.quantity,
        values: shownValues(others![alt.id]!),
      })),
    };
  } catch {
    return null;
  }
}

const names = (v: unknown): FoodLabel => {
  const n = raw(v) ?? {};
  return { ar: text(n.ar) ? n.ar : '—', en: text(n.en) ? n.en : '—' };
};
const published = (v: unknown) => {
  const p = raw(v);
  if (!p) return null;
  const foods = itemFoods(p.item, p.map);
  return foods
    ? { meal: names(p.meal), day: p.day ? names(p.day) : null, ...foods }
    : null;
};

export function foodQueueFrom(x: Raw) {
  const { rows, ...rest } = x;
  return {
    ...rest,
    rows: (Array.isArray(rows) ? rows : []).map((row) => {
      const { asked, ...r } = raw(row) ?? {};
      const was = published(asked);
      return {
        ...r,
        meal: was?.meal ?? null,
        day: was?.day ?? null,
        food: was?.food ?? null,
        amount: was?.amount ?? null,
        options_count: was ? was.options.length : null,
      };
    }),
  };
}

export type Draft =
  | null
  | 'changed'
  | 'unreadable'
  | ({ kind: 'alternative'; option: string; day: Day } & ItemFoods)
  | ({
      kind: 'main';
      old_kept: boolean;
      outgoing: Food | null;
      day: Day;
    } & ItemFoods);

export function draftFrom(v: unknown): Draft {
  if (v === null || v === undefined) return null;
  if (v === 'changed' || v === 'unreadable') return v;
  const d = raw(v);
  if (!d) return 'unreadable';
  const foods = itemFoods(d.item, d.map);
  if (!foods) return 'unreadable';
  if (d.kind !== 'main')
    return {
      kind: 'alternative',
      option: String(d.alternative),
      day: d.day ? names(d.day) : null,
      ...foods,
    };
  let outgoing: Food | null = null;
  if (d.outgoing) {
    const left = itemFoods({ ...raw(d.outgoing), alternatives: [] }, d.map);
    if (!left) return 'unreadable';
    outgoing = { food: left.food, amount: left.amount, values: left.values };
  }
  return {
    kind: 'main',
    old_kept: d.old_kept === true,
    outgoing,
    day: d.day ? names(d.day) : null,
    ...foods,
  };
}

export function foodRequestFrom(x: Raw) {
  /* A request that is not there answers with its state alone. */
  if (!('asked_at' in x)) return x;
  const { asked, now, draft, ...rest } = x;
  return {
    ...rest,
    asked: published(asked),
    now: published(now) ?? 'gone',
    draft: draftFrom(draft),
  };
}

export const readCoachFood = (
  ws: string,
  q: {
    scope: string;
    search: string | null;
    after: string | null;
    focus: string | null;
    limit: number;
  },
) =>
  ask(
    'coach_food_queue',
    {
      p_workspace_id: ws,
      p_scope: q.scope,
      p_search: q.search,
      p_after: q.after,
      p_limit: q.limit,
      p_focus: q.focus,
    },
    (data) => {
      const x = raw(data);
      return x ? foodQueueFrom(x) : null;
    },
  );

export const readCoachFoodRequest = (ws: string, request: string) =>
  ask(
    'coach_food_request',
    { p_workspace_id: ws, p_request: request },
    (data) => {
      const x = raw(data);
      return x ? foodRequestFrom(x) : null;
    },
  );
