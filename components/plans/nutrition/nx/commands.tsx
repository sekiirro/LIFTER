'use client';

/*
 * Everything the coach can do, once. Menus, tips, the shortcut sheet, quick actions and the keyboard all read
 * this list, so a name or a key can never disagree with itself.
 */
import {
  Ruler,
  ArrowRightLeft,
  Calculator,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Dumbbell,
  Eye,
  FileText,
  Focus,
  History,
  Keyboard,
  Layers,
  LayoutTemplate,
  Plus,
  Redo2,
  Rows3,
  Scale,
  Send,
  SlidersHorizontal,
  Star,
  StickyNote,
  RotateCcw,
  Trash2,
  Undo2,
  UserRound,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import {
  basisAmount,
  foodKey,
  foodsFromEntries,
} from '../../../../lib/nutrition-lab/foods';
import type { NutritionSnapshotEntry } from '../../../../lib/plans/nutrition/macros';
import {
  balanceDay,
  type BalanceItem,
} from '../../../../lib/nutrition-lab/balance';
import {
  bringIn,
  copyMeal,
  days,
  duplicateMeal,
  findItem,
  findMeal,
  insertItems,
  insertMeals,
  mapItems,
  makeMeal,
  nudgeItem,
  practicalAmount,
  removeItems,
  removeMeal,
  scaleItems,
  setTrainingOnly,
  type Doc,
  type Id,
  type ScaleChange,
} from '../../../../lib/nutrition-lab/ops';
import { pressOf } from '../../../../lib/nutrition-lab/shortcuts';
import { keyed, meant } from './keys';
import { morph } from './motion';
import {
  currentDay,
  nameOf,
  newId,
  type CardId,
  type Lab,
  type Proposal,
  type State,
  type Way,
} from './store';
import { showGrams } from '../../../../lib/nutrition-lab/totals';

export type Group = 'food' | 'meal' | 'plan' | 'look';
export type Command = {
  id: string;
  ar: string;
  en: string;
  icon: LucideIcon;
  combo?: string;
  group: Group;
  run: (lab: Lab) => void;
};

const after = (run: () => unknown) =>
  requestAnimationFrame(() => requestAnimationFrame(() => void run()));
const find = <T extends HTMLElement>(selector: string) =>
  document.querySelector<T>(`.nx-root ${selector}`);

/** In the plan itself: the day's list beside it names the same meals, and it comes first in the page. */
const inPlan = (selector: string) =>
  find(`:is(.nx-sheet, .nxp-scroll) ${selector}`);

/** At once when the line is already there, so the first letter typed is never lost. */
/**
 * What a plan picker hands over: one reversible edit. The foods travel with it, so nothing is looked up again.
 */
/** What is said once meals have come in. */
export const cameIn = (lab: Lab, way: Way, meals: number) => ({
  label: 'bring',
  say:
    way === 'add'
      ? lab.t(
          meals === 1 ? 'الوجبة اتزوّدت.' : 'الوجبات اتزوّدت.',
          meals === 1 ? 'The meal was added.' : 'The meals were added.',
        )
      : lab.t('وجبات اليوم اتبدّلت.', 'The day’s meals were replaced.'),
});

/**
 * Takes what the plan picker handed over. Where there is nothing yet it is simply put there. Where the coach already
 * has work, it is shown first and waits for an answer, and until then nothing is changed or saved. Every way in is one
 * step to undo. False when it cannot be taken now.
 */
export function takeIn(
  lab: Lab,
  picked: {
    document: Doc;
    entries: readonly NutritionSnapshotEntry[];
    scope: 'plan' | 'day' | 'meals';
  },
): boolean | Promise<boolean> {
  if (!lab.free()) return false;
  const { document, scope } = picked;
  const state = lab.get();
  const list = days(state.doc);
  const today = list[state.day] ?? list[0]!;
  if (!days(document).some((day) => day.meals.length)) return false;
  lab.learn(foodsFromEntries([...picked.entries]));
  const wait = (proposal: Omit<Proposal, 'changes'>) =>
    new Promise<boolean>((onSettled) => {
      lab.set({ selected: new Set(), swap: null, noteOpen: null });
      lab.propose({
        ...proposal,
        changes: [],
        from: { day: state.day, mealId: state.mealId },
        onSettled,
      });
    });
  const still = { cursor: null, selected: new Set<Id>() };
  if (scope === 'plan') {
    const doc = bringIn(state.doc, document, 'plan', today.index, newId);
    if (list.every((day) => !day.meals.length))
      return lab.edit(() => doc, {
        label: 'bring',
        ...still,
        day: 0,
        say: lab.t('الخطة اتحطت.', 'The plan is in.'),
      });
    return wait({
      kind: 'bring',
      doc,
      day: 0,
      coming: { way: null, docs: null, fresh: new Set() },
      done: {
        label: 'bring',
        say: lab.t('الخطة اتبدّلت.', 'The plan was replaced.'),
      },
    });
  }
  const add = bringIn(state.doc, document, 'meals', today.index, newId);
  const own = new Set(today.meals.map((meal) => meal.id));
  const fresh = (days(add)[state.day]?.meals ?? [])
    .map((meal) => meal.id)
    .filter((id) => !own.has(id));
  if (!own.size)
    return lab.edit(() => add, {
      ...cameIn(lab, 'add', fresh.length),
      ...still,
      mealId: fresh[0],
    });
  const replace = [...own].reduce((doc, id) => removeMeal(doc, id), add);
  return wait({
    kind: 'bring',
    doc: add,
    day: state.day,
    coming: {
      way: 'add',
      docs: { add, replace },
      fresh: new Set(fresh),
    },
    done: cameIn(lab, 'add', fresh.length),
  });
}

/** Brings the first of what is coming into sight in the plan. The day's own card, where the question is, stays put. */
export const showComing = (lab: Lab) =>
  after(() => {
    const { coming } = lab.get().proposal ?? {};
    if (!coming) return;
    const [first] = coming.fresh;
    const meal =
      coming.way === 'add' && first
        ? inPlan(`[data-meal="${first}"]`)
        : inPlan('[data-meal]');
    meal?.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
  });

export const focusAdd = (mealId: Id | null) => {
  const go = () => {
    const field = mealId
      ? find<HTMLInputElement>(`[data-add="${mealId}"]`)
      : null;
    field?.focus();
    field?.scrollIntoView({ block: 'nearest' });
    // Low on the screen the results would open upwards, over the foods already written.
    const area = field?.closest('[data-nx-scroll]');
    const low = field
      ? field.getBoundingClientRect().bottom - (window.innerHeight - 392)
      : 0;
    if (low > 0) area?.scrollBy({ top: low });
    return Boolean(field);
  };
  if (!go()) after(go);
};
export const focusRow = (id: Id | null | undefined) =>
  after(() => {
    const row = id ? find(`[data-row="${id}"]`) : null;
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  });
export const focusAmount = (id: Id) => {
  const go = () => {
    const field = find<HTMLInputElement>(`[data-row="${id}"] .nx-num`);
    field?.focus();
    field?.closest('[data-row]')?.scrollIntoView({ block: 'nearest' });
    return Boolean(field);
  };
  if (!go()) after(go);
};

/** The foods an action is about: the chosen ones, or the one the keyboard is on. */
export const targets = (state: State): Id[] =>
  state.selected.size
    ? [...state.selected]
    : state.cursor
      ? [state.cursor]
      : [];

const need = (lab: Lab, run: (ids: Id[]) => void) => {
  const ids = targets(lab.get());
  if (ids.length) return run(ids);
  lab.notify(lab.t('اختار أكلة الأول.', 'Pick a food first.'));
};

export const foodName = (state: State, itemId: Id) => {
  const item = findItem(state.doc, itemId)?.item;
  const food =
    item && state.index.byKey.get(foodKey(item.foodId, item.foodVersion));
  return food ? nameOf(food.names, state.init.locale) : '';
};

export function deleteFoods(lab: Lab, ids: Id[]) {
  const state = lab.get();
  const first = findItem(state.doc, ids[0]!);
  const rest = first?.meal.items.filter((item) => !ids.includes(item.id)) ?? [];
  const next = rest[Math.min(first?.index ?? 0, rest.length - 1)]?.id ?? null;
  const name = foodName(state, ids[0]!);
  const kept = document.activeElement?.closest('[data-row]') !== null;
  lab.edit((doc) => removeItems(doc, new Set(ids)), {
    label: 'delete',
    cursor: next,
    selected: new Set(),
    say:
      ids.length > 1
        ? lab.t(`اتشالت ${count(ids.length)}.`, `${ids.length} foods removed.`)
        : lab.t(`اتشال «${name}».`, `Removed “${name}”.`),
  });
  if (kept) focusRow(next);
}

/** "للغدا", "لفطار": the way the word is really written. Latin names keep a stretched ل. */
export const toArabic = (name: string) =>
  /^ال/.test(name)
    ? `لل${name.slice(2)}`
    : /^[\u0600-\u06ff]/.test(name)
      ? `ل${name}`
      : `لـ ${name}`;

/** Arabic counts read as people say them: أكلتين، 3 أكلات، 12 أكلة. */
export const count = (n: number) =>
  n === 1 ? 'أكلة' : n === 2 ? 'أكلتين' : n <= 10 ? `${n} أكلات` : `${n} أكلة`;
export const countMeals = (n: number) =>
  n === 1 ? 'وجبة' : n === 2 ? 'وجبتين' : n <= 10 ? `${n} وجبات` : `${n} وجبة`;

export function duplicateFoods(lab: Lab, ids: Id[]) {
  const last = findItem(lab.get().doc, ids.at(-1)!);
  if (!last) return;
  const fresh: Id[] = [];
  lab.edit(
    (doc) => {
      const items = ids.flatMap((id) => {
        const found = findItem(doc, id);
        if (!found) return [];
        const copy = {
          ...found.item,
          id: newId(),
          alternatives: found.item.alternatives.map((alt) => ({
            ...alt,
            id: newId(),
          })),
        };
        fresh.push(copy.id);
        return [copy];
      });
      return insertItems(doc, last.meal.id, items, last.index + 1);
    },
    { label: 'duplicate', selected: new Set() },
  );
  if (fresh[0]) {
    lab.set({ cursor: fresh[0] });
    focusRow(fresh[0]);
  }
}

export function addMeal(lab: Lab, name?: string) {
  const state = lab.get();
  const day = currentDay(state);
  const title =
    name ??
    lab.t(`وجبة ${day.meals.length + 1}`, `Meal ${day.meals.length + 1}`);
  const meal = makeMeal(title, newId);
  lab.edit((doc) => insertMeals(doc, day.index, [meal]), {
    label: 'add-meal',
    mealId: meal.id,
    cursor: null,
  });
  if (name) focusAdd(meal.id);
  else
    after(() =>
      find<HTMLInputElement>(`[data-meal-name="${meal.id}"]`)?.focus(),
    );
}

export function removeMealWithUndo(lab: Lab, id: Id) {
  const found = findMeal(lab.get().doc, id);
  if (!found) return;
  const name = nameOf(found.meal.name, lab.get().init.locale);
  lab.edit((doc) => removeMeal(doc, id), {
    label: 'delete-meal',
    say: lab.t(`اتشالت وجبة «${name}».`, `Removed “${name}”.`),
  });
}

export const copyMealHere = (lab: Lab, id: Id) =>
  lab.edit((doc) => duplicateMeal(doc, id, newId), { label: 'copy-meal' });

export function goToMeal(lab: Lab, id: Id) {
  lab.set({ mealId: id });
  if (lab.get().view === 'day')
    after(() =>
      inPlan(`[data-meal="${id}"]`)?.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      }),
    );
}

export function stepMeal(lab: Lab, by: 1 | -1) {
  const state = lab.get();
  const meals = currentDay(state).meals;
  const at = meals.findIndex((meal) => meal.id === state.mealId);
  const next = meals[at + by];
  if (next) goToMeal(lab, next.id);
}

/** Suggested amounts for the open foods of the day. Shown first, applied only when accepted. */
export function suggestBalance(lab: Lab, locked: ReadonlySet<Id> = new Set()) {
  const state = lab.get();
  const day = currentDay(state);
  const target = day.targets;
  if (!target) {
    lab.notify(
      lab.t('حدد هدف لليوم الأول.', 'Set a target for the day first.'),
    );
    return;
  }
  const items: BalanceItem[] = [];
  const meals = state.rest
    ? day.meals.filter((meal) => !meal.trainingOnly)
    : day.meals;
  for (const meal of meals)
    for (const item of meal.items) {
      const food = state.index.byKey.get(
        foodKey(item.foodId, item.foodVersion),
      );
      const amount = food ? basisAmount(food, item.quantity) : null;
      if (food && amount)
        items.push({ id: item.id, food, amount, locked: locked.has(item.id) });
    }
  if (!items.length) return;
  const wish = (value: string) => (Number(value) > 0 ? Number(value) : null);
  const result = balanceDay(items, {
    kcal: wish(target.kcal),
    protein: wish(target.protein),
    carbs: wish(target.carbs),
    fat: wish(target.fat),
  });
  const changes: ScaleChange[] = [];
  const base = state.history.present;
  const doc = mapItems(base, new Set(items.map((item) => item.id)), (item) => {
    const source = items.find((entry) => entry.id === item.id)!;
    const ratio = result.amounts[item.id]! / source.amount;
    if (Math.abs(ratio - 1) < 1e-6) return item;
    const to = practicalAmount(
      source.food,
      item.quantity,
      Number(item.quantity.value) * ratio,
    );
    if (to === item.quantity.value) return item;
    changes.push({ id: item.id, from: item.quantity.value, to });
    return { ...item, quantity: { ...item.quantity, value: to } };
  });
  if (!changes.length) {
    lab.notify(
      result.reached
        ? lab.t('اليوم مظبوط على الهدف.', 'The day already meets its target.')
        : lab.t(
            'الأكل الموجود مش هيوصل للهدف بتغيير الكميات بس. زوّد أكلة أو بدّل واحدة.',
            'Changing amounts alone cannot reach the target. Add or swap a food.',
          ),
    );
    return;
  }
  const names = {
    kcal: ['سعرات', 'calories'],
    protein: ['بروتين', 'protein'],
    carbs: ['كارب', 'carbs'],
    fat: ['دهون', 'fat'],
  } as const;
  const worst = (['protein', 'carbs', 'fat'] as const)
    .filter((key) => Math.abs(result.gap[key] ?? 0) > 5)
    .sort((a, b) => Math.abs(result.gap[b]!) - Math.abs(result.gap[a]!))[0];
  lab.propose({
    kind: 'balance',
    doc,
    changes,
    detail:
      !result.reached && worst
        ? result.gap[worst]! > 0
          ? lab.t(
              `لسه ناقص ${showGrams(result.gap[worst]!)} جم ${names[worst][0]}`,
              `Still ${showGrams(result.gap[worst]!)} g ${names[worst][1]} short`,
            )
          : lab.t(
              `زيادة ${showGrams(-result.gap[worst]!)} جم ${names[worst][0]}`,
              `${showGrams(-result.gap[worst]!)} g ${names[worst][1]} over`,
            )
        : undefined,
  });
}

export function suggestScale(lab: Lab, ids: Id[], factor: number) {
  const state = lab.get();
  const { doc, changes } = scaleItems(
    state.history.present,
    new Set(ids),
    factor,
    state.index,
  );
  const real = changes.filter((change) => change.from !== change.to);
  lab.propose(
    factor === 1 || !real.length ? null : { kind: 'scale', doc, changes: real },
  );
}

export const dayFoods = (state: State): Id[] =>
  currentDay(state).meals.flatMap((meal) => meal.items.map((item) => item.id));

export function toggleFocus(lab: Lab) {
  morph(() => {
    const focus = !lab.get().focus;
    document.documentElement.toggleAttribute('data-nx-focus', focus);
    lab.set({ focus, open: null });
  });
}
/** Opens a tool in its column. While that column is folded it opens for the tool, and asking again puts it away. */
const away = (lab: Lab) => lab.get().shape.plan || lab.get().lent;
export function toggleCard(lab: Lab, id: CardId) {
  const { open } = lab.get();
  lab.remember({ tool: id, open: away(lab) && open !== id ? id : null });
}
export function showCard(lab: Lab, id: CardId) {
  lab.remember({ tool: id, open: away(lab) ? id : null });
}

export function openSwap(lab: Lab, id: Id, mode: 'replace' | 'add') {
  const state = lab.get();
  const same = state.swap?.itemId === id && state.swap.mode === mode;
  lab.set({ swap: same ? null : { itemId: id, mode }, cursor: id });
  if (!same)
    after(() => {
      const panel = find('[data-swap]');
      // The panel is still unfolding: bring all of it into view once it has its size.
      window.setTimeout(
        () =>
          find('[data-swap]')?.scrollIntoView({
            block: 'nearest',
            behavior: 'smooth',
          }),
        260,
      );
      panel?.querySelector<HTMLElement>('[data-first]')?.focus({
        preventScroll: true,
      });
    });
}

let copied: { text: string; ids: Id[] } | null = null;
export const internalCopy = (text: string) =>
  copied?.text === text.trim() ? copied : null;
export function copyFoods(lab: Lab, ids: Id[]) {
  const state = lab.get();
  const text = ids
    .map((id) => {
      const item = findItem(state.doc, id)?.item;
      const food =
        item && state.index.byKey.get(foodKey(item.foodId, item.foodVersion));
      if (!item || !food) return '';
      const unit =
        item.quantity.unit.kind === 'basis'
          ? lab.t(food.basis === 'g' ? 'جم' : 'مل', food.basis)
          : nameOf(
              food.servings.find(
                (serving) =>
                  item.quantity.unit.kind === 'serving' &&
                  serving.unitKey === item.quantity.unit.unitKey,
              ),
              state.init.locale,
            );
      return `${item.quantity.value} ${unit} ${nameOf(food.names, state.init.locale)}`;
    })
    .filter(Boolean)
    .join('\n');
  copied = { text, ids };
  void navigator.clipboard?.writeText(text).catch(() => undefined);
  lab.notify(
    lab.t(`اتنسخت ${count(ids.length)}.`, `${ids.length} foods copied.`),
  );
}
export function pasteFoods(lab: Lab, ids: Id[], doc: Doc = lab.get().doc) {
  const mealId = lab.get().mealId;
  if (!mealId) return;
  const items = ids.flatMap((id) => {
    const item = findItem(doc, id)?.item;
    return item
      ? [
          {
            ...item,
            id: newId(),
            alternatives: item.alternatives.map((alt) => ({
              ...alt,
              id: newId(),
            })),
          },
        ]
      : [];
  });
  if (!items.length) return;
  lab.edit((current) => insertItems(current, mealId, items), {
    label: 'paste',
    cursor: items[0]!.id,
  });
  focusRow(items[0]!.id);
}
export { copyMeal };

export const COMMANDS: Command[] = [
  {
    ...keyed('add'),
    icon: Plus,
    run: (lab) => focusAdd(lab.get().mealId),
  },
  {
    ...keyed('swap'),
    icon: ArrowRightLeft,
    run: (lab) => need(lab, (ids) => openSwap(lab, ids[0]!, 'replace')),
  },
  {
    ...keyed('alternative'),
    icon: Layers,
    run: (lab) => need(lab, (ids) => openSwap(lab, ids[0]!, 'add')),
  },
  {
    ...keyed('unit'),
    icon: Ruler,
    run: (lab) => {
      const unit = find<HTMLButtonElement>(
        `[data-row="${lab.get().cursor}"] button.nx-unit`,
      );
      unit?.focus();
      unit?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
      );
    },
  },
  {
    ...keyed('note'),
    icon: StickyNote,
    run: (lab) => {
      const state = lab.get();
      lab.set({ noteOpen: state.cursor ?? state.mealId ?? 'day' });
    },
  },
  {
    ...keyed('duplicate'),
    icon: CopyPlus,
    run: (lab) => need(lab, (ids) => duplicateFoods(lab, ids)),
  },
  {
    id: 'copy',
    ar: 'انسخ',
    en: 'Copy',
    icon: Copy,
    combo: 'mod+c',
    group: 'food',
    run: (lab) => need(lab, (ids) => copyFoods(lab, ids)),
  },
  {
    ...keyed('scale'),
    icon: SlidersHorizontal,
    run: (lab) => {
      const state = lab.get();
      const meal = currentDay(state).meals.find(
        (entry) => entry.id === state.mealId,
      );
      if (state.selected.size < 2)
        lab.set({
          selected: new Set(meal?.items.map((item) => item.id) ?? []),
          cursor: null,
        });
      after(() => find('[data-scale]')?.focus());
    },
  },
  {
    ...keyed('scale-day'),
    icon: SlidersHorizontal,
    run: (lab) => {
      lab.set({ selected: new Set(dayFoods(lab.get())), cursor: null });
      after(() => find('[data-scale]')?.focus());
    },
  },
  {
    id: 'favourite',
    ar: 'ضيفها للمفضلة',
    en: 'Add to favourites',
    icon: Star,
    group: 'food',
    run: (lab) =>
      need(lab, (ids) => {
        const state = lab.get();
        const food = findItem(state.doc, ids[0]!)?.item.foodId;
        if (!food) return;
        const on = state.settings.favourites.includes(food);
        lab.changeSettings((settings) => ({
          ...settings,
          favourites: on
            ? settings.favourites.filter((id) => id !== food)
            : [food, ...settings.favourites.filter((id) => id !== food)].slice(
                0,
                200,
              ),
        }));
        lab.notify(
          on
            ? lab.t('اتشالت من المفضلة.', 'Removed from favourites.')
            : lab.t(
                'بقت في المفضلة، وهتطلع الأول في البحث.',
                'Added to favourites. It now comes first in search.',
              ),
        );
      }),
  },
  {
    id: 'delete',
    ar: 'شيلها',
    en: 'Remove',
    icon: Trash2,
    combo: 'del',
    group: 'food',
    run: (lab) => need(lab, (ids) => deleteFoods(lab, ids)),
  },
  {
    ...keyed('new-meal'),
    icon: UtensilsCrossed,
    run: (lab) => addMeal(lab),
  },
  {
    ...keyed('training'),
    icon: Dumbbell,
    run: (lab) => {
      const state = lab.get();
      const found = state.mealId ? findMeal(state.doc, state.mealId) : null;
      if (!found) return;
      const on = !found.meal.trainingOnly;
      const name = nameOf(found.meal.name, state.init.locale);
      lab.edit((doc) => setTrainingOnly(doc, found.meal.id, on), {
        label: 'training',
        say: on
          ? lab.t(
              `«${name}» بقت لأيام التمرين بس.`,
              `“${name}” is now for training days only.`,
            )
          : lab.t(
              `«${name}» بقت لكل الأيام.`,
              `“${name}” is now for every day.`,
            ),
      });
    },
  },
  {
    ...keyed('bring'),
    icon: LayoutTemplate,
    run: (lab) => lab.set({ dialog: { kind: 'picker', to: 'add' } }),
  },
  {
    id: 'borrow',
    ar: 'وجباتك الأخيرة',
    en: 'Your recent meals',
    icon: History,
    group: 'meal',
    run: (lab) => lab.set({ dialog: { kind: 'borrow' } }),
  },
  {
    id: 'paste',
    ar: 'الزق وجبة مكتوبة',
    en: 'Paste a written meal',
    icon: ClipboardPaste,
    combo: 'mod+v',
    group: 'meal',
    run: (lab) =>
      lab.set({
        dialog: { kind: 'paste', text: '', mealId: lab.get().mealId },
      }),
  },
  {
    ...keyed('balance'),
    icon: Scale,
    run: (lab) => {
      if (!lab.get().template) return suggestBalance(lab, lab.get().selected);
      /* A template has no target to balance to. It is made bigger or smaller instead. */
      lab.setCalc({ tab: 'goal' });
      showCard(lab, 'calc');
      after(() => find<HTMLElement>('[data-size-value] input')?.focus());
    },
  },
  {
    id: 'undo',
    ar: 'رجّع',
    en: 'Undo',
    icon: Undo2,
    combo: 'mod+z',
    group: 'plan',
    run: (lab) => lab.undo(),
  },
  {
    id: 'redo',
    ar: 'عيدها',
    en: 'Redo',
    icon: Redo2,
    combo: 'mod+shift+z',
    group: 'plan',
    run: (lab) => lab.redo(),
  },
  {
    ...keyed('publish'),
    icon: Send,
    run: (lab) =>
      lab.get().template
        ? void lab.saveTemplate()
        : lab.set({ dialog: { kind: 'publish' } }),
  },
  {
    ...keyed('plans'),
    icon: History,
    run: (lab) => toggleCard(lab, 'plans'),
  },
  {
    ...keyed('client'),
    icon: UserRound,
    run: (lab) => toggleCard(lab, 'client'),
  },
  {
    ...keyed('calculator'),
    icon: Calculator,
    run: (lab) => toggleCard(lab, 'calc'),
  },
  {
    ...keyed('view'),
    icon: Eye,
    run: (lab) => {
      const { view, cursor } = lab.get();
      lab.remember({ view: view === 'day' ? 'meal' : 'day' });
      if (cursor) focusRow(cursor);
    },
  },
  {
    ...keyed('density'),
    icon: Rows3,
    run: (lab) =>
      lab.remember({
        density: lab.get().density === 'compact' ? 'detailed' : 'compact',
      }),
  },
  {
    ...keyed('focus'),
    icon: Focus,
    run: toggleFocus,
  },
  {
    ...keyed('template'),
    icon: FileText,
    run: (lab) => lab.set({ dialog: { kind: 'template' } }),
  },
  {
    id: 'discard',
    ar: 'ارمي المسودة',
    en: 'Discard draft',
    icon: Trash2,
    group: 'plan',
    run: (lab) => {
      const { plans, planId, template } = lab.get();
      if (template) return lab.set({ dialog: { kind: 'archive' } });
      const plan = plans.find((entry) => entry.id === planId);
      if (plan) lab.set({ dialog: { kind: 'discard', plan } });
    },
  },
  {
    id: 'revert',
    ar: 'ارجع للنسخة اللي عند العميل',
    en: 'Back to the client’s version',
    icon: RotateCcw,
    group: 'plan',
    run: (lab) => void lab.backToPublished(),
  },
  {
    ...keyed('shortcuts'),
    icon: Keyboard,
    run: (lab) => lab.set({ dialog: { kind: 'shortcuts' } }),
  },
];
/* These touch the plan, or lead somewhere that does. While a suggestion waits they ask for its answer first. */
const EDITS = new Set([
  'add',
  'swap',
  'alternative',
  'unit',
  'note',
  'duplicate',
  'scale',
  'scale-day',
  'delete',
  'new-meal',
  'training',
  'bring',
  'borrow',
  'paste',
  'balance',
  'publish',
  'template',
  'discard',
  'revert',
]);
/** The way out of a draft: a plan the client never got is discarded, one they have goes back to what they have. A template
    that was changed goes back to its last save, and one that was not can be put in the archive. */
export const wayOut = (state: State): 'discard' | 'revert' | null =>
  !state.planId
    ? null
    : state.template
      ? state.save === 'saved'
        ? 'discard'
        : 'revert'
      : !state.revisions.length
        ? 'discard'
        : 'revert';
const BY_ID = new Map(
  COMMANDS.map((entry) => [
    entry.id,
    EDITS.has(entry.id)
      ? {
          ...entry,
          run: (lab: Lab) => {
            if (lab.free()) entry.run(lab);
          },
        }
      : entry,
  ]),
);
export const command = (id: string) => BY_ID.get(id)!;
/** Actions a coach may pin to every food row. */
export const PINNABLE = [
  'swap',
  'alternative',
  'note',
  'duplicate',
  'favourite',
  'delete',
];

const typing = (node: Element | null) =>
  node instanceof HTMLElement &&
  (node.isContentEditable || node.matches('input, textarea, select'));

function rowOrder(): HTMLElement[] {
  return [
    ...document.querySelectorAll<HTMLElement>('.nx-root .nx-sheet [data-row]'),
  ];
}

/** The app shell owns "g then a letter" for going to other pages: that letter is not ours. */
let goAt = 0;

/** One listener for the whole lab. Never acts while someone types, in either language. */
export function onKey(event: KeyboardEvent, lab: Lab) {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.key === 'Process'
  )
    return;
  if (
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    event.key.length === 1 &&
    event.code !== 'Space' &&
    (event.repeat ||
      document.querySelector('[data-platform-shell][data-single-keys="off"]'))
  )
    return;
  const node = event.target as Element | null;
  if (
    node?.closest?.(
      'dialog, [role="dialog"], [role="menu"], [role="alertdialog"]',
    )
  )
    return;
  const state = lab.get();
  if (state.dialog) return;
  const mod = event.ctrlKey || event.metaKey;
  const inField = typing(node);
  const row = node?.closest?.<HTMLElement>('[data-row]') ?? null;
  const rowId = row?.dataset.row ?? null;
  const act = (run: () => void) => {
    event.preventDefault();
    run();
  };
  const go = (id: string) => act(() => command(id).run(lab));
  const press = pressOf(event);
  const hit = press ? meant(state.settings).get(press) : undefined;

  if (mod && !event.altKey) {
    if (event.code === 'KeyZ' || event.code === 'KeyY') {
      const native =
        node instanceof HTMLTextAreaElement ||
        (node instanceof HTMLInputElement &&
          !node.classList.contains('nx-num') &&
          node.value !== '');
      if (native) return;
      return go(event.shiftKey || event.code === 'KeyY' ? 'redo' : 'undo');
    }
    /* A template is saved by hand, so the key every program saves with has to work, also from inside a field. */
    if (state.template && event.code === 'KeyS' && !event.shiftKey)
      return go('publish');
    if (hit && (!inField || row || hit.id === 'publish')) {
      if (rowId && !state.selected.size && hit.group === 'food')
        lab.set({ cursor: rowId });
      return go(hit.id);
    }
    if (inField) return;
    if (event.code === 'KeyA' && node?.closest?.('.nx-root'))
      return act(() => lab.set({ selected: new Set(dayFoods(state)) }));
    if (event.code === 'KeyC' && !window.getSelection()?.toString()) {
      if (targets(state).length) return go('copy');
    }
    return;
  }
  if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
    const by = event.key === 'ArrowDown' ? 1 : -1;
    const id = rowId ?? state.cursor;
    if (id)
      return act(() => {
        lab.edit((doc) => nudgeItem(doc, id, by), {
          label: 'move',
          key: `nudge:${id}`,
          cursor: id,
        });
        const meal = findItem(lab.get().doc, id)?.meal;
        if (meal && meal.id !== lab.get().mealId) lab.set({ mealId: meal.id });
        if (inField) focusAmount(id);
        else focusRow(id);
      });
    return act(() => stepMeal(lab, by));
  }
  if (event.altKey) {
    if (hit && !inField) go(hit.id);
    return;
  }
  if (event.key === 'Escape') {
    if (state.proposal) return act(() => lab.propose(null));
    if (state.swap) {
      const back = state.swap.itemId;
      return act(() => {
        lab.set({ swap: null });
        focusRow(back);
      });
    }
    if (inField) return;
    if (state.selected.size) return act(() => lab.set({ selected: new Set() }));
    if (state.open && state.lent) return act(() => lab.set({ open: null }));
    if (state.cursor)
      return act(() => {
        lab.set({ cursor: null });
        (document.activeElement as HTMLElement | null)?.blur();
      });
    if (state.focus) return act(() => toggleFocus(lab));
    return;
  }
  if (inField) return;
  if (event.code === 'KeyG') {
    goAt = Date.now();
    return;
  }
  // As long as the shell shows where G may go (the Deck: 1600 ms), the next letter is the shell's.
  if (Date.now() - goAt < 1600) {
    goAt = 0;
    return;
  }
  if (event.key === 'Enter' && state.proposal && !node?.closest?.('button'))
    return act(() => lab.acceptProposal());

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (node && node !== document.body && !row) return;
    const rows = rowOrder();
    if (!rows.length) return;
    const at = rows.findIndex((entry) => entry.dataset.row === state.cursor);
    const by = event.key === 'ArrowDown' ? 1 : -1;
    const next = rows[at < 0 ? (by > 0 ? 0 : rows.length - 1) : at + by];
    if (!next) return event.preventDefault();
    return act(() => {
      const id = next.dataset.row!;
      const patch: Partial<State> = { cursor: id };
      if (event.shiftKey) {
        const chosen = new Set(state.selected);
        if (state.cursor) chosen.add(state.cursor);
        if (chosen.has(id) && state.cursor) chosen.delete(state.cursor);
        chosen.add(id);
        patch.selected = chosen;
      }
      const meal = findItem(state.doc, id)?.meal.id;
      if (meal) patch.mealId = meal;
      lab.set(patch);
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest' });
    });
  }
  if (row && node === row && rowId) {
    if (event.key === 'Enter') return act(() => focusAmount(rowId));
    if (event.key === ' ')
      return act(() => {
        const chosen = new Set(state.selected);
        if (!chosen.delete(rowId)) chosen.add(rowId);
        lab.set({ selected: chosen });
      });
    if (/^[0-9\u0660-\u0669]$/.test(event.key)) {
      // Typing a number on a food is typing its amount.
      const field = row.querySelector<HTMLInputElement>('.nx-num');
      field?.focus();
      return;
    }
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    if (targets(state).length) return go('delete');
    return;
  }
  if (/^Digit[1-9]$/.test(event.code) && !event.shiftKey) {
    if (!state.settings.singleKeys) return;
    const meal = currentDay(state).meals[Number(event.code.slice(5)) - 1];
    if (meal) return act(() => goToMeal(lab, meal.id));
    return;
  }
  if (hit) return go(hit.id);
}
