import type {
  Answer,
  Ask,
  Facets,
  LibrarySummary,
  Plans,
  ShelfStep,
  Words,
} from './contract';
import { countMatches, matching, search, waysOut } from './match';
import { nextWords } from './suggest';
import type { Condition, Goal, PlanEntry } from './types';

export const SHELF = { from: 1200, to: 4000, step: 100 } as const;
function shelf(
  entries: readonly PlanEntry[],
  conditions: readonly Condition[],
  options: Ask['options'],
): ShelfStep[] {
  const rest = conditions.filter(
    (c) => c.kind !== 'target' && !(c.kind === 'number' && c.field === 'kcal'),
  );
  const counts = new Map<number, number>();
  for (const m of matching(entries, rest, options)) {
    if (m.version.unreadable) continue;
    const at = Math.min(
      SHELF.to,
      Math.max(
        SHELF.from,
        Math.round(m.version.average.kcal / SHELF.step) * SHELF.step,
      ),
    );
    counts.set(at, (counts.get(at) ?? 0) + 1);
  }
  const out: ShelfStep[] = [];
  for (let value = SHELF.from; value <= SHELF.to; value += SHELF.step)
    out.push({ value, count: counts.get(value) ?? 0 });
  return out;
}

const GOALS: Goal[] = ['cut', 'maintain', 'bulk', 'recomp'];
export const MEAL_CHOICES = [3, 4, 5, 6] as const;
/** More than any screen shows, so that two libraries can be added up without losing one. */
const FOODS = 90;
const foodCounts = new WeakMap<
  readonly PlanEntry[],
  Map<string, Facets['foods']>
>();
function foodsIn(
  entries: readonly PlanEntry[],
  pool: readonly PlanEntry[],
  lang: 'ar' | 'en',
): Facets['foods'] {
  let known = foodCounts.get(entries);
  if (!known) foodCounts.set(entries, (known = new Map()));
  let list = known.get(lang);
  if (!list) {
    const seen = new Map<string, number>();
    for (const entry of pool)
      for (const word of new Set(
        entry.versions[0]!.foods.filter((f) => !f.onlyAlternative).map((f) =>
          lang === 'ar' ? f.short.ar : f.short.en.toLowerCase(),
        ),
      ))
        seen.set(word, (seen.get(word) ?? 0) + 1);
    list = bestSplit(
      [...seen].map(([food, n]) => ({ food, n })),
      pool.length,
    ).slice(0, FOODS);
    known.set(lang, list);
  }
  return list;
}
/** Foods that split a library best first: not the ones nearly every plan has, not the ones only one has. */
export const bestSplit = (foods: Facets['foods'], pool: number) =>
  [...foods].sort(
    (a, b) => Math.abs(a.n / pool - 0.45) - Math.abs(b.n / pool - 0.45),
  );
function facetsOf(
  entries: readonly PlanEntry[],
  { conditions, options, lang }: Ask,
): Facets {
  const pool = entries.filter((e) => !e.archived);
  const left = (next: Condition, same: (c: Condition) => boolean) =>
    countMatches(pool, [...conditions.filter((c) => !same(c)), next], {
      target: options.target,
    });
  return {
    pool: pool.length,
    goals: Object.fromEntries(
      GOALS.map((goal) => [
        goal,
        left({ kind: 'goal', goal }, (c) => c.kind === 'goal'),
      ]),
    ) as Facets['goals'],
    meals: Object.fromEntries(
      MEAL_CHOICES.map((value) => [
        value,
        left(
          { kind: 'number', field: 'meals', op: 'exact', value },
          (c) => c.kind === 'number' && c.field === 'meals',
        ),
      ]),
    ),
    foods: foodsIn(entries, pool, lang),
  };
}
/** The calories in question: what was written, or the client's target. */
export function wantedKcal(
  conditions: readonly Condition[],
  target: Ask['options']['target'],
): number | null {
  for (const c of conditions)
    if (c.kind === 'number' && c.field === 'kcal')
      return c.op === 'between' && c.max ? (c.value + c.max) / 2 : c.value;
  return target?.kcal ?? null;
}
export const farFrom = (entry: PlanEntry, kcal: number) =>
  Math.abs(entry.versions[0]!.days[0]!.all.kcal - kcal);
function nearestTo(
  entries: readonly PlanEntry[],
  kcal: number | null,
): PlanEntry | null {
  if (kcal === null) return null;
  let best: PlanEntry | null = null;
  for (const entry of entries)
    if (
      !entry.archived &&
      !entry.versions[0]!.unreadable &&
      entry.versions[0]!.days.length &&
      (!best || farFrom(entry, kcal) < farFrom(best, kcal))
    )
      best = entry;
  return best;
}
const MONTH = 30 * 86_400_000;
export function summaryOf(
  entries: readonly PlanEntry[],
  now: number,
): LibrarySummary {
  const open = entries.filter((e) => !e.archived);
  return {
    total: open.length,
    month: open.filter((e) => e.usedAt && now - Date.parse(e.usedAt) < MONTH)
      .length,
    noGoal: open.filter((e) => !e.goal).length,
    archived: entries.length - open.length,
  };
}

/** The plans. Cheap enough for every letter. */
export function plansFrom(
  entries: readonly PlanEntry[],
  { conditions, options }: Ask,
): Plans {
  const result = search(entries, conditions, options);
  return {
    result,
    counts: {
      matches: result.matches.length,
      wider: result.wider.length,
      noGoal: result.noGoal.length,
      someDays: result.someDays.length,
      byName: result.byName.length,
    },
    total: entries.filter((e) => e.archived === (options.archived ?? false))
      .length,
  };
}
/** What could be asked next. Every word is counted, so this waits for a pause in the typing. */
export function wordsFrom(
  entries: readonly PlanEntry[],
  ask: Ask,
  found: Plans,
): Words {
  const { conditions, options, lang } = ask;
  const none = !Object.values(found.counts).some(Boolean);
  return {
    words: nextWords(entries, conditions, options, lang),
    ways:
      none && conditions.length > 1
        ? waysOut(entries, conditions, options)
        : [],
    shelf: shelf(entries, conditions, options),
    facets: facetsOf(entries, ask),
    nearest:
      none && conditions.length
        ? nearestTo(entries, wantedKcal(conditions, options.target))
        : null,
  };
}
export function answerFrom(entries: readonly PlanEntry[], ask: Ask): Answer {
  const plans = plansFrom(entries, ask);
  return { ...plans, ...wordsFrom(entries, ask, plans) };
}

export const PAGE = 80;
/** The part of an answer that travels: whole counts, the first plans of each group. */
export function pageOf(answer: Answer, limit = PAGE): Answer {
  const { matches, wider, noGoal, someDays, byName } = answer.result;
  const cut = <T>(list: T[]) =>
    list.length > limit ? list.slice(0, limit) : list;
  return {
    ...answer,
    result: {
      matches: cut(matches),
      wider: cut(wider),
      noGoal: cut(noGoal),
      someDays: cut(someDays),
      byName: cut(byName),
    },
  };
}
