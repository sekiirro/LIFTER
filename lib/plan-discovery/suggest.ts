/**
 * The words that could come next, each with the number of plans it would leave. Choosing one writes it,
 * so a tap and typing are the same thing and the interface teaches itself.
 */
import { key } from './lexicon';
import {
  countMatches,
  matching,
  views,
  wideBand,
  type SearchOptions,
} from './match';
import type { Condition, Goal, PlanEntry, Trait } from './types';

export type SuggestionKind =
  'goal' | 'kcal' | 'meals' | 'food' | 'without' | 'kind';
export type Suggestion = {
  id: string;
  kind: SuggestionKind;
  condition: Condition;
  /** Plans left after adding it. */
  count: number;
};

const GOALS: (Goal | null)[] = ['cut', 'maintain', 'bulk', 'recomp', null];
const TRAITS: Trait[] = [
  'high-protein',
  'low-carb',
  'training-meals',
  'alternatives',
  'favourite',
];
/** Things clients most often cannot or will not eat. Offered only when some plans have them. */
const OFTEN_AVOIDED = {
  ar: ['لبن', 'بيض', 'سمك', 'تونة', 'فول', 'مكسرات', 'لحمة'],
  en: ['milk', 'egg', 'fish', 'tuna', 'foul', 'nuts', 'beef'],
};

const has = (
  conditions: readonly Condition[],
  test: (c: Condition) => boolean,
) => conditions.some(test);

export function nextWords(
  entries: readonly PlanEntry[],
  conditions: readonly Condition[],
  options: SearchOptions = {},
  lang: 'ar' | 'en' = 'ar',
  limit: Partial<Record<SuggestionKind, number>> = {},
): Suggestion[] {
  const base = matching(entries, conditions, options);
  const pool = base.map((m) => m.entry);
  if (!pool.length) return [];
  const out: Suggestion[] = [];
  const count = (condition: Condition) =>
    countMatches(pool, [...conditions, condition], options);
  const offer = (
    kind: SuggestionKind,
    id: string,
    condition: Condition,
    known?: number,
  ) => {
    const n = known ?? count(condition);
    // A word that changes nothing teaches nothing.
    if (n > 0 && (n < base.length || (kind === 'goal' && !conditions.length)))
      out.push({ id, kind, condition, count: n });
  };

  if (!has(conditions, (c) => c.kind === 'goal'))
    for (const goal of GOALS)
      offer('goal', `goal:${goal}`, { kind: 'goal', goal });

  if (
    !has(
      conditions,
      (c) => c.kind === 'target' || (c.kind === 'number' && c.field === 'kcal'),
    )
  ) {
    const spots: { value: number; n: number }[] = [];
    for (let value = 1200; value <= 4200; value += 100) {
      const n = pool.filter((e) =>
        e.versions.some(
          (v) => !v.unreadable && Math.abs(views(v).all[0]!.kcal - value) <= 45,
        ),
      ).length;
      if (n) spots.push({ value, n });
    }
    spots.sort((a, b) => b.n - a.n || a.value - b.value);
    const picked: number[] = [];
    for (const spot of spots)
      if (
        picked.length < (limit.kcal ?? 4) &&
        picked.every(
          (p) => Math.abs(p - spot.value) >= wideBand('kcal', p) * 1.5,
        )
      )
        picked.push(spot.value);
    for (const value of picked.sort((a, b) => a - b))
      offer('kcal', `kcal:${value}`, {
        kind: 'number',
        field: 'kcal',
        op: 'about',
        value,
      });
  }

  if (!has(conditions, (c) => c.kind === 'number' && c.field === 'meals')) {
    const counts = new Set(
      pool.flatMap((e) => e.versions[0]!.days.map((d) => d.meals)),
    );
    for (const value of [...counts].sort((a, b) => a - b))
      offer('meals', `meals:${value}`, {
        kind: 'number',
        field: 'meals',
        op: 'exact',
        value,
      });
  }

  const foods = new Map<string, { word: string; n: number }>();
  for (const entry of pool) {
    const seen = new Set<string>();
    for (const food of entry.versions[0]!.foods) {
      const word = lang === 'ar' ? food.short.ar : food.short.en.toLowerCase();
      if (food.onlyAlternative || seen.has(word)) continue;
      seen.add(word);
      const known = foods.get(word);
      if (known) known.n += 1;
      else foods.set(word, { word, n: 1 });
    }
  }
  const mentioned = (word: string) =>
    has(
      conditions,
      (c) => c.kind === 'food' && key(c.food).startsWith(key(word)),
    );
  // Foods that split the list best, not the ones nearly every plan has.
  [...foods.values()]
    .filter((f) => !mentioned(f.word) && f.n < pool.length)
    .sort(
      (a, b) =>
        Math.abs(a.n / pool.length - 0.4) - Math.abs(b.n / pool.length - 0.4),
    )
    .slice(0, limit.food ?? 4)
    .forEach((f) =>
      offer('food', `food:${f.word}`, {
        kind: 'food',
        food: f.word,
        exclude: false,
      }),
    );
  let avoided = 0;
  for (const word of OFTEN_AVOIDED[lang]) {
    if (avoided >= (limit.without ?? 2) || mentioned(word)) continue;
    const before = out.length;
    offer('without', `without:${word}`, {
      kind: 'food',
      food: word,
      exclude: true,
    });
    if (out.length > before) avoided += 1;
  }

  for (const trait of TRAITS)
    if (!has(conditions, (c) => c.kind === 'trait' && c.trait === trait))
      offer('kind', `trait:${trait}`, { kind: 'trait', trait });
  const tags = new Map<string, number>();
  for (const entry of pool)
    for (const tag of entry.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
  for (const [tag] of [...tags].sort((a, b) => b[1] - a[1]))
    if (!has(conditions, (c) => c.kind === 'tag' && c.tag === tag))
      offer('kind', `tag:${tag}`, { kind: 'tag', tag });
  return out;
}
