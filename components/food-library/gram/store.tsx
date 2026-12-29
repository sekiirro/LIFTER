'use client';

import {
  createContext,
  useCallback,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { MatchBy } from '../../../lib/nutrition-lab/equivalents';
import {
  buildSearchIndex,
  type SearchIndex,
  indexing,
} from '../../../lib/nutrition-lab/search';
import { suggestFoods } from '../../../lib/nutrition-lab/equivalents';
import { inTurns } from '../../../lib/nutrition-lab/turns';
import type { NutritionQuantity } from '../../../lib/plans/nutrition/types';
import {
  answerOf,
  besideOf,
  countFilters,
  findFoods,
  NO_FILTERS,
  passes,
  portionOf,
  readAsk,
  twoWayFamilies,
  type Answer,
  type Ask,
  type Filters,
  type LibraryFood,
  type Measure,
  type Portion,
  type Row,
} from '../../../lib/food-library/ask';
import type { LibraryDesk } from '../../../lib/food-library/record';

export type Locale = 'ar' | 'en';
export type Shelf = 'all' | 'estimated' | 'team' | 'hidden' | 'mine' | 'ours';
export type Setup = {
  locale: Locale;
  role: 'platform_owner' | 'workspace_owner' | 'trainer';
  workspaceId: string | null;
  /** Who is signed in: the kept list of foods belongs to them alone. */
  user: string;
  /** Keeps what one person looked at apart from the next one on this device. */
  person: string;
};
export type Beside = {
  by: MatchBy;
  ids: string[];
};
export type State = {
  setup: Setup;
  status: 'loading' | 'ready' | 'failed';
  foods: LibraryFood[];
  byId: ReadonlyMap<string, LibraryFood>;
  index: SearchIndex;
  twoWay: ReadonlySet<string>;
  /** The queues of the platform owner could not be read. The list still works. */
  deskFailed: boolean;
  /** As typed. */
  text: string;
  measure: Measure;
  filters: Filters;
  shelf: Shelf;
  open: string | null;
  /** Amounts chosen by hand, by food. They last while the page is open. */
  chosen: Readonly<Record<string, NutritionQuantity>>;
  beside: Beside | null;
  mode: 'read' | 'edit' | 'new';
  /** The name being written for a new food: the list shows what is already there. */
  draftName: string;
  /** The food a new one starts from, when it is written as "like this one, but". */
  from: string | null;
  recent: string[];
};

const EMPTY: Omit<State, 'setup'> = {
  status: 'loading',
  foods: [],
  byId: new Map(),
  index: [],
  twoWay: new Set(),
  deskFailed: false,
  text: '',
  measure: { kind: 'usual' },
  filters: NO_FILTERS,
  shelf: 'all',
  open: null,
  chosen: {},
  beside: null,
  mode: 'read',
  draftName: '',
  from: null,
  recent: [],
};

export const MOST_BESIDE = 4;

/** Foods as the page shows them: the catalogue, the owner's hidden ones, and who a team's food came from. */
export function gather(
  catalogue: LibraryFood[],
  desk: LibraryDesk | null,
  /** On one gym's page: foods nobody checked are shown only once it is known whose they are. */
  gym = false,
): LibraryFood[] {
  const team = new Map((desk?.team ?? []).map((row) => [row.food.id, row]));
  const mine = new Set(desk?.mine ?? []);
  const ours = new Set(desk?.ours ?? []);
  const elsewhere = new Set(desk?.elsewhere ?? []);
  const seen = new Set<string>();
  const out: LibraryFood[] = [];
  for (const food of catalogue) {
    seen.add(food.id);
    if (elsewhere.has(food.id) || (gym && !desk && food.slug === null))
      continue;
    const row = team.get(food.id);
    out.push({
      ...(row ? { ...food, ...row.food } : food),
      ...(row
        ? {
            team: {
              at: row.at,
              mine: row.mine,
              by: row.by,
              workspace: row.workspace,
            },
          }
        : {}),
      ...(row?.mine || mine.has(food.id) ? { mine: true as const } : {}),
      ...(ours.has(food.id) ? { ours: true as const } : {}),
    });
  }
  for (const row of desk?.team ?? [])
    if (!seen.has(row.food.id))
      out.push({
        ...row.food,
        team: {
          at: row.at,
          mine: row.mine,
          by: row.by,
          workspace: row.workspace,
        },
        ...(row.mine ? { mine: true as const } : {}),
        ...(ours.has(row.food.id) ? { ours: true as const } : {}),
      });
  for (const food of desk?.hidden ?? []) out.push({ ...food, hidden: true });
  return out;
}

const offered = (food: LibraryFood) => !food.hidden;

export class LibraryStore {
  private state: State;
  private listeners = new Set<() => void>();
  constructor(setup: Setup, first: Partial<State> = {}) {
    this.state = { ...EMPTY, ...first, setup };
  }
  get = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  set = (patch: Partial<State> | ((state: State) => Partial<State>)) => {
    const next = typeof patch === 'function' ? patch(this.state) : patch;
    this.state = { ...this.state, ...next };
    this.listeners.forEach((fn) => fn());
  };

  fill(foods: LibraryFood[], deskFailed = false) {
    this.filling++;
    this.show(foods, buildSearchIndex(foods.filter(offered)), deskFailed);
  }
  private filling = 0;
  /** The same for a whole list: made ready in short turns, so nobody waits beside it. False when a newer one came. */
  async fillInTurns(foods: LibraryFood[], deskFailed = false) {
    const mine = ++this.filling;
    const wanted = () => mine === this.filling;
    const index = await inTurns(indexing(foods.filter(offered)), wanted);
    if (!index || !wanted()) return false;
    this.show(foods, index, deskFailed);
    return true;
  }
  private show(foods: LibraryFood[], index: SearchIndex, deskFailed: boolean) {
    this.set((s) => ({
      status: 'ready',
      foods,
      byId: new Map(foods.map((food) => [food.id, food])),
      index,
      twoWay: twoWayFamilies(foods.filter(offered)),
      deskFailed,
      open: s.open && foods.some((food) => food.id === s.open) ? s.open : null,
      beside:
        s.beside &&
        s.beside.ids.every((id) => foods.some((food) => food.id === id))
          ? s.beside
          : null,
    }));
  }
  /** One food changed: the page goes on with the new one without reading the whole list again. */
  put(food: LibraryFood) {
    const { foods, deskFailed } = this.state;
    const at = foods.findIndex((one) => one.id === food.id);
    this.fill(
      at < 0
        ? [food, ...foods]
        : foods.map((one, i) => (i === at ? food : one)),
      deskFailed,
    );
  }
  take(id: string) {
    this.fill(
      this.state.foods.filter((food) => food.id !== id),
      this.state.deskFailed,
    );
  }
}

const Context = createContext<LibraryStore | null>(null);
export const StoreProvider = ({
  store,
  children,
}: {
  store: LibraryStore;
  children: ReactNode;
}) => <Context value={store}>{children}</Context>;
export function useStore() {
  const store = useContext(Context);
  if (!store) throw new Error('The food library is not here');
  return store;
}
/** `pick` must return something that is the same while nothing changed. */
export function useFl<T>(pick: (state: State) => T): T {
  const store = useStore();
  const read = useCallback(() => pick(store.get()), [pick, store]);
  return useSyncExternalStore(store.subscribe, read, read);
}
export const useT = () => {
  const locale = useFl(localeOf);
  return useCallback(
    (ar: string, en: string) => (locale === 'ar' ? ar : en),
    [locale],
  );
};
const localeOf = (s: State) => s.setup.locale;
export const useLocale = () => useFl(localeOf);
export type T = (ar: string, en: string) => string;

/* ---- Read from the state, remembered by what they depend on ------------------------------------ */

function remember<A extends unknown[], R>(
  fn: (...args: A) => R,
): (...args: A) => R {
  let last: A | null = null;
  let value: R;
  return (...args) => {
    if (!last || args.some((arg, i) => !Object.is(arg, last![i]))) {
      value = fn(...args);
      last = args;
    }
    return value!;
  };
}

const askNow = remember((text: string, index: SearchIndex): Ask =>
  readAsk(text, index),
);
export const askOf = (s: State) => askNow(s.text, s.index);

export const isOwner = (s: State) => s.setup.role === 'platform_owner';
/** Something in it can be matched. Water and black coffee equal nothing. */
export const canSwap = ({ per100 }: LibraryFood) =>
  per100.kcal > 0 || per100.protein > 0 || per100.carbs > 0 || per100.fat > 0;
export const canEdit = (s: State, food: LibraryFood) =>
  isOwner(s) || food.mine === true;

const onShelf = (food: LibraryFood, shelf: Shelf) =>
  shelf === 'hidden'
    ? food.hidden === true
    : !food.hidden &&
      (shelf === 'estimated'
        ? food.trust === 'estimated' && !food.team
        : shelf === 'team'
          ? Boolean(food.team)
          : shelf === 'mine'
            ? food.mine === true
            : shelf === 'ours'
              ? food.ours === true
              : true);
export const shelfCounts = remember((foods: LibraryFood[]) => {
  const count = (shelf: Shelf) =>
    foods.filter((food) => onShelf(food, shelf)).length;
  return {
    all: count('all'),
    estimated: count('estimated'),
    team: count('team'),
    hidden: count('hidden'),
    mine: count('mine'),
    ours: count('ours'),
  };
});
const shelfIndex = remember((foods: LibraryFood[], shelf: Shelf) =>
  buildSearchIndex(foods.filter((food) => onShelf(food, shelf))),
);

export type Line =
  | { kind: 'chapter'; key: string; group: string | null; count: number }
  | { kind: 'food'; key: string; row: Row };

/** The kinds of food in the order a day is put together: what coaches weigh most comes first. */
export const GROUPS = [
  'poultry',
  'red-meat',
  'fish',
  'seafood',
  'egg',
  'rice-grain',
  'pasta',
  'bread',
  'starchy-veg',
  'cereal',
  'legume',
  'milk',
  'yogurt',
  'cheese',
  'vegetable',
  'fruit',
  'nut-seed',
  'oil-fat',
  'dried-fruit',
  'protein-supplement',
  'dish',
  'processed-meat',
  'sauce',
  'beverage',
  'snack',
  'sweet',
] as const;

const linesNow = remember(
  (
    foods: LibraryFood[],
    index: SearchIndex,
    query: string,
    filters: Filters,
    shelf: Shelf,
    recent: string[],
    swap: { first: LibraryFood; basis: number; by: MatchBy } | null,
    skip: string | null,
  ): Line[] => {
    const line = (row: Row, mark = ''): Line => ({
      kind: 'food',
      key: mark + row.food.id,
      row,
    });
    if (query.trim()) {
      const rows = findFoods(
        shelf === 'all' ? index : shelfIndex(foods, shelf),
        query,
        filters,
      );
      return rows.filter((row) => row.food.id !== skip).map((row) => line(row));
    }
    if (swap && shelf === 'all') {
      // The Lab's own suggestions: the same job on the plate, weighed the same way, in amounts people eat.
      const offered = foods.filter(
        (food) => !food.hidden && passes(food, filters),
      );
      const found = suggestFoods(swap.first, swap.basis, offered, swap.by, {
        take: 40,
      });
      return found.map(({ food }) => line({ food: food as LibraryFood }));
    }
    const shown = foods.filter(
      (food) =>
        onShelf(food, shelf) && passes(food, filters) && food.id !== skip,
    );
    if (shelf === 'team')
      return shown
        .sort((a, b) => (b.team!.at < a.team!.at ? -1 : 1))
        .map((food) => line({ food }));
    const out: Line[] = [];
    if (shelf === 'all' && !countFilters(filters)) {
      const known = new Map(shown.map((food) => [food.id, food]));
      const last = recent
        .map((id) => known.get(id))
        .filter((food) => food !== undefined)
        .slice(0, 5);
      // One or two would only repeat the rows right under them.
      if (last.length > 2) {
        out.push({
          kind: 'chapter',
          key: 'recent',
          group: 'recent',
          count: last.length,
        });
        last.forEach((food) => out.push(line({ food }, 'recent:')));
      }
    }
    const kinds = new Map<string | null, LibraryFood[]>();
    for (const food of shown) {
      // Rare foods answer to their name; browsing shows them after the usual ones.
      const list = kinds.get(food.group);
      if (list) list.push(food);
      else kinds.set(food.group, [food]);
    }
    for (const group of [...GROUPS, null]) {
      const list = kinds.get(group);
      if (!list) continue;
      list.sort(
        (a, b) =>
          Number(a.exact) - Number(b.exact) ||
          b.weight - a.weight ||
          a.names.ar.localeCompare(b.names.ar),
      );
      const seen = new Map<string, Row>();
      const rows: Row[] = [];
      for (const food of list) {
        const first = food.line ? seen.get(food.line) : undefined;
        if (first) first.more = (first.more ?? 0) + 1;
        else {
          const row: Row = { food };
          if (food.line) seen.set(food.line, row);
          rows.push(row);
        }
      }
      out.push({
        kind: 'chapter',
        key: `g:${group}`,
        group,
        count: list.length,
      });
      rows.forEach((row) => out.push(line(row)));
    }
    return out;
  },
);

const swapNow = remember(
  (first: LibraryFood | undefined, basis: number | null, by: MatchBy | null) =>
    first && basis && by ? { first, basis, by } : null,
);
/** What is looked for. One letter is not a word yet: the list stays as it is until there are two. */
export const wordsOf = (ask: Ask) =>
  [...ask.query.trim()].length > 1 ? ask.query : '';

/** What the list shows, for words that may be a moment behind the field. */
export function linesOf(s: State, text: string): Line[] {
  if (s.mode === 'new')
    return linesNow(
      s.foods,
      s.index,
      s.draftName,
      NO_FILTERS,
      'all',
      [],
      null,
      null,
    );
  const ask = askNow(text, s.index);
  const first = s.beside ? s.byId.get(s.beside.ids[0]!) : undefined;
  const swap = swapNow(
    first,
    first ? portionNow(s, first).basis : null,
    s.beside?.by ?? null,
  );
  return linesNow(
    s.foods,
    s.index,
    wordsOf(ask),
    s.filters,
    s.shelf,
    s.recent,
    swap,
    first?.id ?? null,
  );
}

/** What a row says for this food: the amount asked for, or how much gives the same as the first one. */
export function rowAnswer(s: State, food: LibraryFood, ask: Ask): Answer {
  if (s.mode === 'new') return answerOf(food, NOTHING, { kind: 'hundred' });
  if (s.beside) {
    const first = s.byId.get(s.beside.ids[0]!);
    if (first) {
      const found = besideOf(
        first,
        portionNow(s, first).basis,
        food,
        s.beside.by,
      );
      return 'why' in found
        ? { ok: false, why: found.why === 'far' ? 'far' : 'none' }
        : { ok: true, quantity: found.quantity, basis: found.basis };
    }
  }
  return answerOf(food, ask, s.measure);
}
const NOTHING = { amount: null, unit: null, reach: null };

/** The amount a food is opened at: chosen by hand, else what its row says, else its usual serving. */
export function portionNow(s: State, food: LibraryFood): Portion {
  const chosen = s.chosen[food.id];
  const own = chosen && portionOf(food, chosen);
  if (own) return own;
  const answer = answerOf(food, askOf(s), s.measure);
  if (answer.ok) return answer;
  const usual = answerOf(food, NOTHING, { kind: 'usual' });
  return usual.ok
    ? usual
    : {
        quantity: { value: '100', unit: { kind: 'basis', value: food.basis } },
        basis: 100,
      };
}
