/* What is known about a program, worked out once from its stored document. Pure. Minutes come from the Exercise Lab's
   clock and a helping muscle counts as the Exercise Lab counts it. Searching reads only this, never a document. */
import { analyse, SETTINGS } from '../../../lib/workout-lab/engine';
import { fromStored } from '../../../lib/workout-lab/stored';
import { CATALOGUE, EXERCISE_BY_ID } from '../../workout-lab/data/library';
import { summarize, type Locale, type Program, type Rec } from './program';
import { fold } from '../../../lib/exercise-catalog/search';

export type Split = 'ul' | 'ppl' | 'full' | 'single';
const SHARED = new Set(CATALOGUE.exercises.map((e) => e.id));
export type Use = {
  ex: string;
  day: number;
  sets: number;
  primary: string;
  helps: readonly string[];
  region: string | null;
  equipment: readonly string[];
  /** Not in the shared library: written by the coach. */ own: boolean;
  /** Folded, both languages. */ names: string;
  counts: boolean;
};
export type Fact = {
  p: Program;
  /** Training days in seven days. */ days: number;
  average: number;
  longest: number;
  longestDay: number;
  sets: number;
  /** A week has this many turns of the program. */ turns: number;
  splits: ReadonlySet<Split>;
  uses: readonly Use[];
  equipment: ReadonlySet<string>;
  title: string;
  text: string;
  /** Per muscle, as the Exercise Lab shows it. */
  muscles: ReadonlyMap<string, { sets: number; direct: number; times: number }>;
  /** Asked sums, kept. */ sums: Map<string, Sum>;
};
export type Sum = { sets: number; direct: number; times: number };

const LOWER = new Set([
  'quads',
  'hamstrings',
  'glutes',
  'adductors',
  'abductors',
  'calves',
]);
const PUSH = new Set(['chest', 'front_delts', 'side_delts', 'triceps']);
const PULL = new Set([
  'lats',
  'upper_back',
  'traps',
  'rear_delts',
  'biceps',
  'forearms',
]);
const GROUP: Record<string, string> = {
  chest: 'chest',
  lats: 'back',
  upper_back: 'back',
  traps: 'back',
  spinal_erectors: 'back',
  front_delts: 'shoulders',
  side_delts: 'shoulders',
  rear_delts: 'shoulders',
  biceps: 'arms',
  triceps: 'arms',
  forearms: 'arms',
  abs: 'abs',
};
type Kind = 'upper' | 'lower' | 'push' | 'pull' | 'full' | 'one' | 'mixed';
/** What a day is, by where its sets go. */
function kindOf(uses: readonly Use[]): Kind {
  let lower = 0,
    push = 0,
    pull = 0;
  const groups = new Map<string, number>();
  for (const u of uses) {
    if (!u.counts) continue;
    if (LOWER.has(u.primary)) lower += u.sets;
    else if (PUSH.has(u.primary)) push += u.sets;
    else if (PULL.has(u.primary)) pull += u.sets;
    const g = GROUP[u.primary] ?? 'legs';
    if (g !== 'abs') groups.set(g, (groups.get(g) ?? 0) + u.sets);
  }
  const all = lower + push + pull;
  if (!all) return 'mixed';
  const part = (n: number) => n / all;
  if (part(lower) >= 0.7) return 'lower';
  if (part(lower) <= 0.2) {
    const top = Math.max(...groups.values()) / all;
    if (part(push) >= 0.75) return top >= 0.9 ? 'one' : 'push';
    if (part(pull) >= 0.75) return top >= 0.9 ? 'one' : 'pull';
    return top >= 0.85 ? 'one' : 'upper';
  }
  return push && pull ? 'full' : 'mixed';
}
const SAYS: [RegExp, Kind][] = [
  [/\b(uper|علوي|ابر)\b|(^|\s)(علوي|ابر)(\s|$)/, 'upper'],
  [/\b(lower|legs?)\b|(^|\s)(سفلي|لور|رجل|ارجل)(\s|$)/, 'lower'],
  [/\bpush\b|(^|\s)(دفع|بوش)(\s|$)/, 'push'],
  [/\bpul\b|(^|\s)(سحب|بول)(\s|$)/, 'pull'],
  [/\bful body\b|(^|\s)فول بودي(\s|$)/, 'full'],
];
function splitsOf(p: Program, uses: readonly Use[]): Set<Split> {
  const train = p.days.flatMap((d, i) => (d.rest ? [] : [i]));
  const found = new Set<Split>();
  const judge = (kinds: readonly (Kind | null)[]) => {
    if (!kinds.length || kinds.some((k) => !k)) return;
    const all = (...of: Kind[]) =>
      kinds.every((k) => of.includes(k!)) && of.every((k) => kinds.includes(k));
    if (all('upper', 'lower')) found.add('ul');
    /* Push, pull and legs stay that with an upper day behind them. */
    if (
      (['push', 'pull', 'lower'] as const).every((k) => kinds.includes(k)) &&
      kinds.every((k) => ['push', 'pull', 'lower', 'upper'].includes(k!))
    )
      found.add('ppl');
    if (all('full')) found.add('full');
    if (kinds.length >= 3 && kinds.filter((k) => k === 'one').length >= 2)
      found.add('single');
  };
  judge(
    train.map((i) =>
      p.days[i]!.exs.length ? kindOf(uses.filter((u) => u.day === i)) : null,
    ),
  );
  /* Or the coach says so in every day's own name. */
  judge(
    train.map((i) => {
      const said = fold(p.days[i]!.title);
      return SAYS.find(([r]) => r.test(said))?.[1] ?? null;
    }),
  );
  return found;
}

export function factOf(rec: Rec, l: Locale): Fact {
  const p = summarize(rec, l);
  const program = fromStored(rec.document, {
    nameOf: (id) => EXERCISE_BY_ID.get(id)?.en ?? '',
    sidesOf: (id) => EXERCISE_BY_ID.get(id)?.perSide ?? false,
  });
  const a = analyse(program, EXERCISE_BY_ID);
  const uses = p.days.flatMap((d, day) =>
    d.exs.map((x): Use => {
      const e = EXERCISE_BY_ID.get(x.ex);
      return {
        ex: x.ex,
        day,
        sets: x.sets,
        primary: e?.primary ?? '',
        helps: e?.secondary ?? [],
        region: e?.region ?? null,
        equipment: e?.equipment ?? [],
        own: !SHARED.has(x.ex),
        names: x.names.map(fold).join(' | '),
        counts: e?.counts ?? false,
      };
    }),
  );
  const full = p.days.flatMap((d, i) =>
    d.exs.length ? [{ m: d.minutes, i }] : [],
  );
  const longest = full.reduce((a, b) => (b.m > a.m ? b : a), { m: 0, i: -1 });
  const turns = p.days.length ? Math.min(1, 7 / Math.max(7, p.days.length)) : 0;
  return {
    p,
    days: Math.round(p.training * turns),
    average: p.minutes,
    longest: longest.m,
    longestDay: longest.i,
    sets: Math.round(p.sets * turns),
    turns,
    splits: splitsOf(p, uses),
    uses,
    equipment: new Set(uses.flatMap((u) => u.equipment)),
    title: fold(p.title),
    text: fold([p.title, p.note, ...p.days.map((d) => d.title)].join(' ')),
    muscles: new Map(
      [...a.muscles.values()].map((m) => [
        m.muscle,
        { sets: m.value, direct: m.direct, times: m.directTimesAWeek },
      ]),
    ),
    sums: new Map(),
  };
}

/** Weekly sets for one muscle or for several taken together. A set that trains two of them is one set. */
export function sumOf(f: Fact, codes: readonly string[]): Sum {
  const key = codes.join();
  const have = f.sums.get(key);
  if (have) return have;
  let direct = 0,
    help = 0;
  const on = new Set<number>();
  for (const u of f.uses) {
    if (!u.counts) continue;
    if (codes.includes(u.primary) || (u.region && codes.includes(u.region))) {
      direct += u.sets;
      if (u.sets) on.add(u.day);
    } else if (u.helps.some((m) => codes.includes(m))) help += u.sets;
  }
  const s = {
    sets: (direct + help * SETTINGS.indirect) * f.turns,
    direct: direct * f.turns,
    times: Math.round(on.size * f.turns * 10) / 10,
  };
  f.sums.set(key, s);
  return s;
}
/** The same for one day, for the body of that day. */
export function dayMuscles(f: Fact, day: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const u of f.uses) {
    if (u.day !== day || !u.counts) continue;
    out.set(u.primary, (out.get(u.primary) ?? 0) + u.sets);
    for (const m of u.helps)
      out.set(m, (out.get(m) ?? 0) + u.sets * SETTINGS.indirect);
  }
  return out;
}
const kept = new WeakMap<object, Partial<Record<Locale, Fact>>>();
/** A version never changes, so what was worked out for it stays. */
export function factsOf(recs: readonly Rec[], l: Locale): Fact[] {
  return recs.map((r) => {
    let by = kept.get(r);
    if (!by) kept.set(r, (by = {}));
    return (by[l] ??= factOf(r, l));
  });
}
