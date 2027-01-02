/* What the list knows about a program, worked out from the stored document alone. Pure. Nothing here is estimated by
   this page: minutes come from the Exercise Lab's own clock. */
import { analyse, clockOf } from '../../../lib/workout-lab/engine';
import { fromStored } from '../../../lib/workout-lab/stored';
import type { Item } from '../../../lib/workout-lab/types';
import type { WorkoutDocumentV1 } from '../../../lib/workout-planner/document';
import { EXERCISES, EXERCISE_BY_ID } from '../../workout-lab/data/library';
import { MUSCLE, rangeText, rirText } from '../../workout-lab/words';

/**
 * Saved by the reader, where nobody is named. It is no name and no word: names are trimmed, and a search has nothing in it to
 * find, so "you" in a sentence asks for nothing.
 */
export const YOU = '\n';
export type Locale = 'ar' | 'en';
export type Rec = {
  id: string;
  version: number;
  title: string;
  savedAt: string;
  /** Who saved this version (`created_by`), or YOU. null: the name could not be read, or is not told to this reader. */
  by: string | null;
  document: WorkoutDocumentV1;
};
export type Ex = {
  key: string;
  ex: string;
  name: string;
  names: string[];
  muscle: string;
  sets: number;
  reps: string;
  rir: string;
  rest: number | null;
  warm: number;
  /** The coach's own words, and what may be done instead. */
  note: string;
  alts: string[];
  /** Left the library. Assigning is refused until it is replaced. */ gone: boolean;
};
export type Day = {
  title: string;
  rest: boolean;
  muscles: string[];
  sets: number;
  minutes: number;
  exs: Ex[];
};
export type Program = Omit<Rec, 'document'> & {
  note: string;
  days: Day[];
  training: number;
  sets: number;
  /** A usual session: the mean of the days that have exercises. */
  minutes: number;
  /** Training days nobody has written yet. They block publishing. */
  empty: number[];
  muscles: { code: string; sets: number }[];
};

/** What can still be chosen. An exercise that left the library keeps its name and its muscles, and is marked. */
let from: typeof EXERCISES | null = null,
  here = new Set<string>();
const inLibrary = (id: string) => {
  if (from !== EXERCISES) {
    from = EXERCISES;
    here = new Set(EXERCISES.map((e) => e.id));
  }
  return here.has(id);
};
const nameOf = (id: string, stored: string, l: Locale) => {
  const e = EXERCISE_BY_ID.get(id);
  return e ? e[l] : stored;
};
export function summarize(rec: Rec, l: Locale): Program {
  const names = new Map(
    rec.document.days.flatMap((d) =>
      d.items.map((i) => [i.id, String((i as { name?: unknown }).name ?? '')]),
    ),
  );
  const program = fromStored(rec.document, {
    nameOf: (id) => EXERCISE_BY_ID.get(id)?.en ?? '',
    sidesOf: (id) => EXERCISE_BY_ID.get(id)?.perSide ?? false,
  });
  const days = program.days.map((d): Day => {
    const own = new Map<string, number>();
    const exs = d.items.map((i: Item): Ex => {
      const e = EXERCISE_BY_ID.get(i.ex);
      const sets = i.sets.filter((s) => s.kind === 'working').length;
      const muscle = e?.primary ?? 'unknown';
      if (e?.counts) {
        own.set(muscle, (own.get(muscle) ?? 0) + sets);
      }
      const stored = names.get(i.id) ?? '';
      return {
        key: i.id,
        ex: i.ex,
        name: nameOf(i.ex, stored, l),
        names: e ? [e.en, e.ar] : [stored],
        muscle,
        sets,
        reps: i.seconds ? `${rangeText(i.seconds)}s` : rangeText(i.reps),
        rir: rirText(i.rir),
        rest: i.rest,
        warm: i.sets.length - sets,
        note: i.note.trim(),
        alts: i.alts.flatMap((a) => EXERCISE_BY_ID.get(a)?.[l] ?? []),
        gone: !inLibrary(i.ex),
      };
    });
    return {
      title: d.title.trim(),
      rest: d.kind === 'rest',
      muscles: [...own].sort((a, b) => b[1] - a[1]).map(([m]) => m),
      sets: exs.reduce((n, x) => n + x.sets, 0),
      minutes: exs.length
        ? Math.round(clockOf(d, EXERCISE_BY_ID).total[1] / 60)
        : 0,
      exs,
    };
  });
  const full = days.filter((d) => d.exs.length);
  return {
    id: rec.id,
    version: rec.version,
    title: rec.title,
    savedAt: rec.savedAt,
    by: rec.by,
    note: String(rec.document.notes ?? '').trim(),
    days,
    training: days.filter((d) => !d.rest).length,
    sets: days.reduce((n, d) => n + d.sets, 0),
    minutes: full.length
      ? Math.round(full.reduce((n, d) => n + d.minutes, 0) / full.length)
      : 0,
    empty: days.flatMap((d, i) => (!d.rest && !d.exs.length ? [i] : [])),
    /* The same count the editor shows: a muscle that helps gets half a set. */
    muscles: [...analyse(program, EXERCISE_BY_ID).muscles.values()]
      .map((m) => ({ code: m.muscle, sets: Math.round(m.value * 2) / 2 }))
      .filter((m) => m.sets > 0 && MUSCLE[m.code]?.en)
      .sort((a, b) => b.sets - a.sets),
  };
}

/* ---- two programs beside each other ---- */
export type Delta =
  | { kind: 'same' }
  | { kind: 'sets'; by: number }
  | { kind: 'numbers' }
  | { kind: 'exercises'; n: number }
  | { kind: 'moved'; from: number; n: number }
  | { kind: 'rest' }
  | { kind: 'train' };
const print = (x: Ex) =>
  [x.ex, x.sets, x.warm, x.reps, x.rir, x.rest, x.note, x.alts.join()].join(
    '|',
  );
export function compareDay(was: Day | undefined, now: Day | undefined): Delta {
  const a = was && !was.rest ? was : null,
    b = now && !now.rest ? now : null;
  if (!a && !b) return { kind: 'same' };
  if (!b) return { kind: 'rest' };
  if (!a) return { kind: 'train' };
  if (a.exs.map(print).join() === b.exs.map(print).join())
    return { kind: 'same' };
  const left = a.exs.map((x) => x.ex);
  let added = 0;
  for (const x of b.exs) {
    const at = left.indexOf(x.ex);
    if (at < 0) added++;
    else left.splice(at, 1);
  }
  const n = Math.max(added, left.length);
  if (n) return { kind: 'exercises', n };
  return a.sets === b.sets
    ? { kind: 'numbers' }
    : { kind: 'sets', by: b.sets - a.sets };
}
const prints = (d: Day) => d.exs.map(print).join();
const overlap = (a: Day, b: Day) => {
  const have = new Set(a.exs.map((x) => x.ex));
  return (
    b.exs.filter((x) => have.has(x.ex)).length /
    Math.max(a.exs.length, b.exs.length, 1)
  );
};
/** How a program differs from another, day by day. null: they are not variants of one program. */
export function variantOf(base: Program, other: Program): Delta[] | null {
  if (base.id === other.id || base.training !== other.training) return null;
  const mine = base.days.filter((d) => d.exs.length),
    theirs = other.days.filter((d) => d.exs.length);
  if (!mine.length || !theirs.length) return null;
  const alike = theirs.filter((b) =>
    mine.some((a) => overlap(a, b) >= 0.5),
  ).length;
  if (alike < Math.max(1, base.training / 2)) return null;
  const n = Math.max(base.days.length, other.days.length);
  return Array.from({ length: n }, (_, i): Delta => {
    const a = base.days[i],
      b = other.days[i];
    const d = compareDay(a, b);
    if (!b?.exs.length || d.kind === 'same') return d;
    /* The same session on another day is a move, not a different session. */
    if (a?.exs.length && overlap(a, b) >= 0.5) return d;
    let from = -1,
      most = 0.5;
    base.days.forEach((x, k) => {
      if (!x.exs.length) return;
      const o = prints(x) === prints(b) ? 2 : overlap(x, b);
      if (o >= most) [from, most] = [k, o + 1e-9];
    });
    if (from < 0) return d;
    const there = compareDay(base.days[from], b);
    return {
      kind: 'moved',
      from,
      n: there.kind === 'exercises' ? there.n : there.kind === 'same' ? 0 : -1,
    };
  });
}
/** A session of a variant beside the session it came from: what each exercise stands in for, and what is left out. */
export function compareSession(
  was: Day | undefined,
  now: Day,
): {
  to: Map<string, 'same' | { was: Ex } | { instead: Ex | null }>;
  out: Ex[];
} {
  const out = (was?.exs ?? []).filter(
    (x) => !now.exs.some((y) => y.ex === x.ex),
  );
  const to = new Map<string, 'same' | { was: Ex } | { instead: Ex | null }>();
  for (const x of now.exs) {
    const there = was?.exs.find((e) => e.ex === x.ex);
    if (there) {
      to.set(x.key, print(there) === print(x) ? 'same' : { was: there });
      continue;
    }
    /* A swap is for the same muscle; the one nearest in the order is meant. */
    const at = was?.exs.length ? now.exs.indexOf(x) : -1;
    const like = out
      .filter((o) => o.muscle === x.muscle || was!.exs.indexOf(o) === at)
      .sort(
        (a, b) =>
          Math.abs(was!.exs.indexOf(a) - at) -
          Math.abs(was!.exs.indexOf(b) - at),
      )[0];
    if (like) out.splice(out.indexOf(like), 1);
    to.set(x.key, { instead: like ?? null });
  }
  return { to, out };
}
