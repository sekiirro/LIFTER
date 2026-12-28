/*
 * What this coach usually does, read from the plans they already wrote. Nothing is guessed and nothing is filled in for
 * them: the lab only offers it, says where it comes from, and forgets it when told to.
 */
import {
  rirOf,
  warmups,
  working,
  type Id,
  type Item,
  type Program,
  type Range,
  type Technique,
  type Tempo,
} from './types';

export type Usual = {
  sets: number;
  warm: number;
  reps: Range | null;
  seconds: Range | null;
  rir: number | number[] | null;
  rest: number | null;
  /** In how many places the coach wrote exactly this. */ times: number;
  of: number;
};
/** The numbers written most often for each exercise, in the last ten places it was used. On a tie the newest plan wins: give the newest first. */
export const LOOK_BACK = 10;
export function usualOf(programs: readonly Program[]): Map<Id, Usual> {
  const seen = new Map<Id, Map<string, Usual>>(),
    counted = new Map<Id, number>();
  for (const p of programs)
    for (const d of p.days)
      for (const i of d.items) {
        const sets = working(i);
        const nth = counted.get(i.ex) ?? 0;
        if (!sets || nth >= LOOK_BACK) continue;
        counted.set(i.ex, nth + 1);
        const u: Usual = {
          sets,
          warm: warmups(i),
          reps: i.reps,
          seconds: i.seconds,
          rir: rirOf(i),
          rest: i.rest,
          times: 1,
          of: 0,
        };
        const key = JSON.stringify([u.sets, u.reps, u.seconds, u.rir, u.rest]);
        const forms = seen.get(i.ex) ?? new Map<string, Usual>();
        const have = forms.get(key);
        if (have) have.times++;
        else forms.set(key, u);
        seen.set(i.ex, forms);
      }
  const out = new Map<Id, Usual>();
  for (const [ex, forms] of seen) {
    const list = [...forms.values()],
      of = list.reduce((n, u) => n + u.times, 0);
    out.set(ex, { ...list.reduce((a, b) => (b.times > a.times ? b : a)), of });
  }
  return out;
}

/** A name for a set of numbers: "Strength" is 4 sets of 4 to 6, two in reserve, three minutes. */
export type Preset = {
  id: string;
  name: string;
  sets: number | null;
  reps: Range | null;
  seconds?: Range | null;
  rir: number | number[] | null;
  rest: number | null;
  tempo?: Tempo;
  technique?: Technique;
};
export const PRESETS: Record<'ar' | 'en', Preset[]> = {
  ar: [
    {
      id: 'strength',
      name: 'قوة',
      sets: 4,
      reps: { min: 4, max: 6 },
      rir: 2,
      rest: 180,
    },
    {
      id: 'size',
      name: 'تضخيم',
      sets: 3,
      reps: { min: 8, max: 12 },
      rir: 1,
      rest: 120,
    },
    {
      id: 'pump',
      name: 'بامب',
      sets: 3,
      reps: { min: 15, max: 20 },
      rir: 0,
      rest: 60,
    },
  ],
  en: [
    {
      id: 'strength',
      name: 'Strength',
      sets: 4,
      reps: { min: 4, max: 6 },
      rir: 2,
      rest: 180,
    },
    {
      id: 'size',
      name: 'Size',
      sets: 3,
      reps: { min: 8, max: 12 },
      rir: 1,
      rest: 120,
    },
    {
      id: 'pump',
      name: 'Pump',
      sets: 3,
      reps: { min: 15, max: 20 },
      rir: 0,
      rest: 60,
    },
  ],
};
export const presetOf = (i: Item, id: string, name: string): Preset => ({
  id,
  name,
  sets: working(i) || null,
  reps: i.reps,
  seconds: i.seconds,
  rir: rirOf(i),
  rest: i.rest,
  ...(i.tempo ? { tempo: i.tempo } : {}),
  ...(i.technique ? { technique: i.technique } : {}),
});

const letters = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
/** A preset's name standing as a word of its own in what was typed, and where. The longest name wins. */
export function presetIn(
  text: string,
  presets: readonly Preset[],
): { preset: Preset; from: number; to: number } | null {
  const flat = [...text].map((c) => letters(c) || ' ').join('');
  if (flat.length !== text.length) return null;
  let best: { preset: Preset; from: number; to: number } | null = null;
  for (const preset of presets) {
    const name = letters(preset.name);
    if (!name) continue;
    for (
      let at = flat.indexOf(name);
      at >= 0;
      at = flat.indexOf(name, at + 1)
    ) {
      const free = (c: string | undefined) =>
        c === undefined || !/[a-z0-9\u0621-\u064a]/.test(c);
      if (
        free(flat[at - 1]) &&
        free(flat[at + name.length]) &&
        (!best || name.length > best.to - best.from)
      )
        best = { preset, from: at, to: at + name.length };
    }
  }
  return best;
}

/** What the coach thinks of exercises. Said by them, or offered as a question after a pattern was seen; never decided for them. */
export type Taste = {
  liked: Id[];
  hidden: Id[];
  /** How often each one was swapped for another. */ swapped: Record<
    Id,
    number
  >;
  /** Patterns the coach waved away. */ dismissed: Id[];
};
export const NO_TASTE: Taste = {
  liked: [],
  hidden: [],
  swapped: {},
  dismissed: [],
};
export const ASK_AFTER = 3;
/** Worth asking about: swapped away several times, and nothing said about it yet. */
export const askAbout = (t: Taste): Id[] =>
  Object.entries(t.swapped)
    .filter(
      ([id, n]) =>
        n >= ASK_AFTER &&
        !t.hidden.includes(id) &&
        !t.liked.includes(id) &&
        !t.dismissed.includes(id),
    )
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
const without = (list: readonly Id[], id: Id) => list.filter((x) => x !== id);
export const like = (t: Taste, id: Id, on: boolean): Taste => ({
  ...t,
  liked: on ? [...without(t.liked, id), id] : without(t.liked, id),
  hidden: on ? without(t.hidden, id) : t.hidden,
});
export const hide = (t: Taste, id: Id, on: boolean): Taste => ({
  ...t,
  hidden: on ? [...without(t.hidden, id), id] : without(t.hidden, id),
  liked: on ? without(t.liked, id) : t.liked,
});
export const swappedAway = (t: Taste, id: Id): Taste => ({
  ...t,
  swapped: { ...t.swapped, [id]: (t.swapped[id] ?? 0) + 1 },
});
