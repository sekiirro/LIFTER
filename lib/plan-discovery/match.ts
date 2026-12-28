/**
 * Which plans answer the query, in which group, and why. The database version of these rules is
 * prepared in supabase/proposals; both are held together by the same test table.
 *
 * Near means near: a plain number accepts what Nutrition Lab already calls "on target".
 * Limits are promises: "أقل من 1800" is kept on every day of the plan.
 */
import { onTarget } from '../nutrition-lab/balance';
import type { Macros } from '../nutrition-lab/types';
import { normalizeName, stemWord, words } from '../nutrition-lab/text';
import type {
  Condition,
  Goal,
  Match,
  NumberCondition,
  NumberField,
  NumberMatch,
  PlanEntry,
  SearchResult,
  Trait,
  VersionFacts,
  Which,
} from './types';

export type Target = Partial<Macros> & { kcal: number };
export type SearchOptions = {
  target?: Target | null;
  sort?: 'closest' | 'recent' | 'used' | 'name' | 'kcal';
  archived?: boolean;
};

/** Grams either side that still count as the same protein, carbs or fat. */
const NEAR_GRAMS = 10;
const WIDE_GRAMS = 20;
/** Grams per 1,000 kcal. Shown to the coach on the word itself, never applied silently. */
export const TRAIT_RULE = { highProtein: 75, lowCarb: 65 } as const;

const bands = new Map<number, number>();
export const nearBand = (field: NumberField, value: number): number => {
  if (field !== 'kcal') return NEAR_GRAMS;
  // Nothing a person eats. Counting up to it would hold the page.
  if (value > 20_000) return Math.round(value * 0.03);
  const known = bands.get(value);
  if (known !== undefined) return known;
  // Read the edge off Nutrition Lab's own rule, so the two can never disagree.
  let band = 25;
  while (onTarget('kcal', value + band + 1, value)) band += 1;
  if (bands.size > 500) bands.clear();
  bands.set(value, band);
  return band;
};
export const wideBand = (field: NumberField, value: number): number =>
  field === 'kcal' ? Math.max(100, Math.round(value * 0.06)) : WIDE_GRAMS;

const isMacro = (field: NumberField): field is keyof Macros =>
  field !== 'meals' && field !== 'days';

/** One way to look at the plan: the whole of it, one day, or a day without its training meals. */
type View = Macros & { meals: number | null; which: Which };
const viewCache = new WeakMap<VersionFacts, { all: View[]; daily: View[] }>();

/** The headline view first. For one day that is the day; for several it is their mean. */
export function views(v: VersionFacts): { all: View[]; daily: View[] } {
  let known = viewCache.get(v);
  if (known) return known;
  const many = v.days.length > 1;
  const daily: View[] = [];
  for (const day of v.days) {
    daily.push({
      ...day.all,
      meals: day.meals,
      which: many
        ? { kind: 'one-day', index: day.index }
        : { kind: day.rest ? 'training' : 'day' },
    });
    if (day.rest)
      daily.push({
        ...day.rest,
        which: many ? { kind: 'one-day', index: day.index } : { kind: 'rest' },
      });
  }
  for (const view of daily)
    for (const k of ['kcal', 'protein', 'carbs', 'fat'] as const)
      view[k] = Math.round(view[k]);
  const same = v.days.every((d) => d.meals === v.days[0]?.meals);
  const mean: View = {
    kcal: Math.round(v.average.kcal),
    protein: Math.round(v.average.protein),
    carbs: Math.round(v.average.carbs),
    fat: Math.round(v.average.fat),
    meals: same ? (v.days[0]?.meals ?? null) : null,
    which: { kind: 'average' },
  };
  known = { all: many ? [mean, ...daily] : daily, daily };
  viewCache.set(v, known);
  return known;
}

const isLimit = (c: NumberCondition) => c.op !== 'about' && c.op !== 'exact';
const near = (c: NumberCondition) =>
  c.op === 'exact'
    ? 0
    : (c.within ??
      (c.loose ? wideBand(c.field, c.value) : nearBand(c.field, c.value)));
const wide = (c: NumberCondition) =>
  c.op === 'exact' || c.within !== undefined
    ? near(c)
    : wideBand(c.field, c.value);

type NumbersVerdict = {
  verdict: 'near' | 'wide' | 'no';
  numbers: NumberMatch[];
};
/** All the numbers must be true of the same view: 1,800 kcal on one day and 150 g on another is not a match. */
function judgeNumbers(
  conditions: NumberCondition[],
  v: VersionFacts,
): NumbersVerdict {
  let best: (NumbersVerdict & { rank: number }) | null = null;
  const mealChoices = conditions
    .filter((c) => c.field === 'meals')
    .map((c) => c.value);
  for (const [i, view] of views(v).all.entries()) {
    let worst = 0;
    const numbers: NumberMatch[] = [];
    for (const c of conditions) {
      const value = c.field === 'days' ? v.days.length : view[c.field];
      // "3 وجبات 4 وجبات" means either.
      const asked =
        c.field === 'meals' && value !== null && mealChoices.includes(value)
          ? value
          : c.value;
      const diff = value === null ? Infinity : value - asked;
      worst = Math.max(
        worst,
        Math.abs(diff) <= near(c) ? 0 : Math.abs(diff) <= wide(c) ? 1 : 2,
      );
      numbers.push({
        field: c.field,
        value: value ?? 0,
        diff: value === null ? 0 : diff,
        which: c.field === 'days' ? { kind: 'day' } : view.which,
      });
    }
    const rank = worst * 100 + i;
    if (!best || rank < best.rank)
      best = {
        rank,
        numbers,
        verdict: worst === 0 ? 'near' : worst === 1 ? 'wide' : 'no',
      };
  }
  return best ?? { verdict: 'no', numbers: [] };
}

function keeps(c: NumberCondition, value: number): boolean {
  switch (c.op) {
    case 'lt':
      return value < c.value;
    case 'lte':
      return value <= c.value;
    case 'gt':
      return value > c.value;
    case 'gte':
      return value >= c.value;
    default:
      return value >= c.value && value <= (c.max ?? c.value);
  }
}
/** A limit is judged on days, never on their mean: a mean hides the day that breaks it. */
function judgeLimit(
  c: NumberCondition,
  v: VersionFacts,
): { verdict: 'kept' | 'some-days' | 'no'; first: NumberMatch } {
  const daily =
    c.field === 'days'
      ? [{ value: v.days.length, which: { kind: 'day' } as Which }]
      : views(v).daily.map((view) => ({
          value: view[c.field as 'kcal'] ?? 0,
          which: view.which,
        }));
  const bad = daily.find((d) => !keeps(c, d.value));
  const headline =
    c.field === 'days'
      ? daily[0]!
      : {
          value: views(v).all[0]![c.field as 'kcal'] ?? daily[0]!.value,
          which: views(v).all[0]!.which,
        };
  if (!bad)
    return {
      verdict: 'kept',
      first: {
        field: c.field,
        value: headline.value,
        diff: 0,
        which: headline.which,
      },
    };
  return {
    verdict: daily.some((d) => keeps(c, d.value)) ? 'some-days' : 'no',
    first: { field: c.field, value: bad.value, diff: 0, which: bad.which },
  };
}

export function hasTrait(
  entry: PlanEntry,
  v: VersionFacts,
  trait: Trait,
): boolean {
  switch (trait) {
    case 'high-protein':
      return (
        v.unreadable === 0 &&
        v.average.kcal > 0 &&
        (v.average.protein * 1000) / v.average.kcal >= TRAIT_RULE.highProtein
      );
    case 'low-carb':
      return (
        v.unreadable === 0 &&
        v.average.kcal > 0 &&
        (v.average.carbs * 1000) / v.average.kcal <= TRAIT_RULE.lowCarb
      );
    case 'training-meals':
      return v.days.some((d) => d.rest !== null);
    case 'alternatives':
      return v.alternatives;
    case 'favourite':
      return entry.favourite;
  }
}

const foodWords = new WeakMap<VersionFacts['foods'][number], string[]>();
function wordsOf(food: VersionFacts['foods'][number]): string[] {
  let known = foodWords.get(food);
  if (!known)
    foodWords.set(
      food,
      (known = [food.ar, food.en, ...(food.words ?? [])].flatMap(words)),
    );
  return known;
}
/** The same few words are asked of every plan: split them once. */
function once<T>(split: (text: string) => T) {
  const kept = new Map<string, T>();
  return (text: string) => {
    let known = kept.get(text);
    if (known === undefined) {
      if (kept.size > 500) kept.clear();
      kept.set(text, (known = split(text)));
    }
    return known;
  };
}
const wantedOf = once((food) => food.split(' ').map(stemWord));
const wordsIn = once(words);
const plainName = once(normalizeName);
const nameWords = new WeakMap<PlanEntry, string[]>();
/** "بيض" is eggs and "بيضاء" is a white cheese: only the endings that keep a food the same food may differ. */
const SAME = ['', 'ه', 'ات', 's', 'es'];
const sameWord = (a: string, b: string) =>
  SAME.some((end) => a === b + end || b === a + end);
const isFood = (food: VersionFacts['foods'][number], wanted: string[]) => {
  const has = wordsOf(food);
  return wanted.every((w) => has.some((h) => sameWord(h, w)));
};
/** Plans share their foods, so each food is compared with a word once, not once for every plan that has it. */
const foodAnswers = new Map<
  string,
  WeakMap<VersionFacts['foods'][number], boolean>
>();
function foodTest(word: string) {
  let known = foodAnswers.get(word);
  if (!known) {
    if (foodAnswers.size > 500) foodAnswers.clear();
    foodAnswers.set(word, (known = new WeakMap()));
  }
  const wanted = wantedOf(word);
  return (food: VersionFacts['foods'][number]) => {
    let is = known.get(food);
    if (is === undefined) known.set(food, (is = isFood(food, wanted)));
    return is;
  };
}
/** A word still being typed may find a food by its beginning. */
const startsFood = (food: VersionFacts['foods'][number], w: string) =>
  wordsOf(food).some((h) => h === w || (w.length >= 3 && h.startsWith(w)));

function hasText(entry: PlanEntry, v: VersionFacts, text: string): boolean {
  const wanted = wordsIn(text);
  if (!wanted.length) return true;
  let haystack = nameWords.get(entry)!;
  if (!haystack)
    nameWords.set(
      entry,
      (haystack = words(
        [entry.name, entry.client?.name ?? '', ...entry.tags].join(' '),
      )),
    );
  return wanted.every(
    (w) =>
      haystack.some(
        (h) => h.startsWith(w) || (w.length >= 4 && h.includes(w)),
      ) || v.foods.some((f) => !f.onlyAlternative && startsFood(f, w)),
  );
}

export const inTarget = (value: Macros, target: Target) =>
  Math.abs(value.kcal - target.kcal) <= nearBand('kcal', target.kcal) &&
  (target.protein === undefined ||
    Math.abs(value.protein - target.protein) <= NEAR_GRAMS);

type Judged = { match: Match; group: keyof SearchResult } | null;

function judge(
  entry: PlanEntry,
  v: VersionFacts,
  conditions: readonly Condition[],
  options: SearchOptions,
): Judged {
  const match: Match = {
    entry,
    version: v,
    numbers: [],
    excludedInAlternatives: [],
  };
  let isWide = false;
  let some = false;
  let noGoal = false;
  let missed = false;
  const goals = conditions
    .filter((c) => c.kind === 'goal')
    .map((c) => (c as { goal: Goal | null }).goal);
  if (goals.length && !goals.includes(entry.goal)) {
    if (entry.goal !== null) return null;
    noGoal = true;
  }
  const numbers = conditions.filter(
    (c): c is NumberCondition => c.kind === 'number',
  );
  // A plan with an unreadable food has unknown totals. Unknown never satisfies a number.
  if (v.unreadable > 0 && numbers.some((c) => isMacro(c.field))) return null;
  for (const c of numbers.filter(isLimit)) {
    const { verdict, first } = judgeLimit(c, v);
    if (verdict === 'no') return null;
    if (verdict === 'some-days') {
      some = true;
      match.brokenBy ??= {
        field: c.field,
        value: first.value,
        which: first.which,
      };
    }
    match.numbers.push(first);
  }
  const plain = numbers.filter((c) => !isLimit(c));
  if (plain.length) {
    const result = judgeNumbers(plain, v);
    if (result.verdict === 'no') missed = true;
    else if (result.verdict === 'wide') isWide = true;
    match.numbers.unshift(...result.numbers);
  }
  for (const c of conditions) {
    switch (c.kind) {
      case 'trait':
        if (!hasTrait(entry, v, c.trait)) return null;
        break;
      case 'tag':
        if (!entry.tags.some((tag) => plainName(tag) === plainName(c.tag)))
          return null;
        break;
      case 'food': {
        const found = v.foods.filter(foodTest(c.food));
        if (c.exclude) {
          if (found.some((f) => !f.onlyAlternative)) return null;
          if (found.length) match.excludedInAlternatives.push(c.food);
        } else if (!found.some((f) => !f.onlyAlternative)) return null;
        break;
      }
      case 'target': {
        const target = options.target;
        const view = views(v).all[0];
        if (!target || !view || v.unreadable > 0) return null;
        const kcal = view.kcal - target.kcal;
        if (Math.abs(kcal) > wideBand('kcal', target.kcal)) return null;
        if (!inTarget(view, target)) isWide = true;
        match.numbers.push({
          field: 'kcal',
          value: view.kcal,
          diff: kcal,
          which: view.which,
        });
        if (target.protein !== undefined)
          match.numbers.push({
            field: 'protein',
            value: view.protein,
            diff: view.protein - target.protein,
            which: view.which,
          });
        break;
      }
      case 'text':
        if (!hasText(entry, v, c.text)) return null;
        break;
      default:
        break;
    }
  }
  if (missed) {
    // The coach named it "تنشيف 1800" and the food has drifted since. It must not disappear.
    const kcal = plain.filter((c) => c.field === 'kcal');
    if (kcal.length !== 1 || plain.length !== 1 || noGoal || some) return null;
    const named = new RegExp(`(^|\\D)${kcal[0]!.value}(\\D|$)`).test(
      entry.name.replace(/(\d)[,٬](?=\d{3})/g, '$1'),
    );
    return named ? { match, group: 'byName' } : null;
  }
  return {
    match,
    group: some ? 'someDays' : noGoal ? 'noGoal' : isWide ? 'wider' : 'matches',
  };
}

const RANK: Record<keyof SearchResult, number> = {
  matches: 0,
  wider: 1,
  noGoal: 2,
  someDays: 3,
  byName: 4,
};

/** Dates as they are stored sort like words, newest first. */
const latest = (a: string, b: string) => (a === b ? 0 : a < b ? 1 : -1);
/** When it was last used. One that was just made has not been used yet, and is still what the coach is looking for. */
const touched = (entry: PlanEntry) =>
  entry.usedAt ?? entry.versions[0]?.at ?? '';
/** One for all: asking a language for its order again for every pair of names is most of the work of sorting. */
const { compare } = new Intl.Collator('ar');
/** Calories first, then protein, then what the coach used last. Nothing hidden to explain. */
function order(
  a: Match,
  b: Match,
  sort: NonNullable<SearchOptions['sort']>,
): number {
  const recent = () =>
    latest(touched(a.entry), touched(b.entry)) ||
    compare(a.entry.name, b.entry.name);
  if (sort === 'name') return compare(a.entry.name, b.entry.name);
  if (sort === 'kcal')
    return a.version.average.kcal - b.version.average.kcal || recent();
  if (sort === 'used') return b.entry.uses - a.entry.uses || recent();
  if (sort === 'recent') return recent();
  // A plan that is near as a whole comes before one where only its rest day is.
  const partOnly = (m: Match) =>
    Number(
      m.numbers.some(
        (n) => n.which.kind === 'rest' || n.which.kind === 'one-day',
      ),
    );
  if (partOnly(a) !== partOnly(b)) return partOnly(a) - partOnly(b);
  for (const field of ['kcal', 'protein', 'carbs', 'fat'] as const) {
    const [x, y] = [a, b].map((m) => m.numbers.find((n) => n.field === field));
    if (!x || !y) continue;
    const gap = Math.abs(x.diff) - Math.abs(y.diff);
    if (gap) return gap;
  }
  return Number(b.entry.favourite) - Number(a.entry.favourite) || recent();
}

function answer(
  entry: PlanEntry,
  conditions: readonly Condition[],
  options: SearchOptions,
): Judged {
  if (entry.archived !== (options.archived ?? false)) return null;
  let best: Judged = null;
  // Every version is a candidate: "إصدار 2 كان 1,800" is often what the coach remembers.
  for (const version of entry.versions) {
    const judged = judge(entry, version, conditions, options);
    if (judged && (!best || RANK[judged.group] < RANK[best.group]))
      best = judged;
    if (best?.group === 'matches') break;
  }
  return best;
}

export function search(
  entries: readonly PlanEntry[],
  conditions: readonly Condition[],
  options: SearchOptions = {},
): SearchResult {
  const result: SearchResult = {
    matches: [],
    wider: [],
    noGoal: [],
    someDays: [],
    byName: [],
  };
  for (const entry of entries) {
    const found = answer(entry, conditions, options);
    if (found) result[found.group].push(found.match);
  }
  const sort = options.sort ?? 'closest';
  for (const group of Object.values(result))
    group.sort((a, b) => order(a, b, sort));
  return result;
}
/** The full matches in no order, for counting what is in them. */
export function matching(
  entries: readonly PlanEntry[],
  conditions: readonly Condition[],
  options: SearchOptions = {},
): Match[] {
  return entries.flatMap((entry) => {
    const found = answer(entry, conditions, options);
    return found?.group === 'matches' ? [found.match] : [];
  });
}
/** Only the number of full matches: no sorting, so it can run for every suggested word. */
export function countMatches(
  entries: readonly PlanEntry[],
  conditions: readonly Condition[],
  options: SearchOptions = {},
): number {
  let n = 0;
  for (const entry of entries)
    if (answer(entry, conditions, options)?.group === 'matches') n += 1;
  return n;
}

/** What to let go of to find anything: one word if that is enough, otherwise the fewest that are. */
export type Way = { drop: number[]; count: number };
export function waysOut(
  entries: readonly PlanEntry[],
  conditions: readonly Condition[],
  options: SearchOptions = {},
): Way[] {
  const n = Math.min(conditions.length, 7);
  for (let size = 1; size < n; size++) {
    const found: Way[] = [];
    for (let mask = 1; mask < 1 << n; mask++) {
      const drop = Array.from({ length: n }, (_, i) => i).filter(
        (i) => mask & (1 << i),
      );
      if (drop.length !== size) continue;
      const count = countMatches(
        entries,
        conditions.filter((_, i) => !drop.includes(i)),
        options,
      );
      if (count) found.push({ drop, count });
    }
    if (found.length)
      return found.sort((a, b) => b.count - a.count).slice(0, 4);
  }
  return [];
}
