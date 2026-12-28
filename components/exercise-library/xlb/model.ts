/** Pure rules of the page: how a movement is written, how numbers are read and said, what a change is. */
import type {
  Catalogue,
  Equipment,
  Exercise,
  Locale,
  Muscle,
  Prescription,
  Range,
} from '../../../lib/exercise-catalog/types';
import type { Answer } from './port';
import { EQUIPMENT } from '../../../lib/exercise-catalog/types';
import { EQUIPMENT_NAMES } from '../../../lib/exercise-catalog/vocabulary';

/** Down the front of the body, up its back: one walk, so neighbours on the page are neighbours on the body. */
export const WALK: readonly Muscle[] = [
  'chest',
  'front_delts',
  'side_delts',
  'biceps',
  'forearms',
  'abs',
  'adductors',
  'quads',
  'calves',
  'hamstrings',
  'glutes',
  'abductors',
  'spinal_erectors',
  'lats',
  'upper_back',
  'traps',
  'rear_delts',
  'triceps',
];

/** Exercises of one movement that stand together. */
export type Run = { movement: string; muscle: Muscle | null; list: Exercise[] };
export type Section = { muscle: Muscle; runs: Run[]; count: number };

const tool = (e: Exercise) =>
  e.equipment[0] ? EQUIPMENT.indexOf(e.equipment[0]) : EQUIPMENT.length;
/** Same equipment together; the plain one before the ones with more to say. */
const beside = (a: Exercise, b: Exercise) =>
  tool(a) - tool(b) ||
  a.traits.length - b.traits.length ||
  a.en.localeCompare(b.en);

/** The order of the catalogue's own list of movements: the big lifts first, stretches last. */
export function runsOf(
  list: readonly Exercise[],
  muscle: Muscle | null,
  order: Catalogue['movements'],
): Run[] {
  const at = new Map(Object.keys(order).map((m, i) => [m, i]));
  const by = new Map<string, Exercise[]>();
  for (const e of list) by.set(e.movement, [...(by.get(e.movement) ?? []), e]);
  const place = (m: string) => (m === 'stretch' ? 1e6 : (at.get(m) ?? 1e5));
  return [...by]
    .map(([movement, own]) => ({ movement, muscle, list: own.sort(beside) }))
    .sort(
      (a, b) =>
        place(a.movement) - place(b.movement) ||
        a.movement.localeCompare(b.movement),
    );
}

/** The whole library: muscles in walking order, each with its exercises. */
export function sections(
  list: readonly Exercise[],
  order: Catalogue['movements'],
): Section[] {
  const by = new Map<Muscle, Exercise[]>();
  for (const e of list)
    if (e.primary) by.set(e.primary, [...(by.get(e.primary) ?? []), e]);
  return WALK.flatMap((muscle) => {
    const own = by.get(muscle);
    return own
      ? [{ muscle, runs: runsOf(own, muscle, order), count: own.length }]
      : [];
  });
}

/** What makes an exercise different, each word under the question it answers. */
export const AXES = [
  'angle',
  'body',
  'path',
  'grip',
  'side',
  'station',
] as const;
export type Axis = (typeof AXES)[number];
export function factsOf(
  traits: readonly string[],
  names: Catalogue['traits'],
  locale: Locale,
): { axis: Axis; text: string }[] {
  return AXES.flatMap((axis) => {
    const own = traits
      .filter((x) => names[x]?.axis === axis)
      .map((x) => names[x]![locale]);
    return own.length
      ? [{ axis, text: own.join(locale === 'ar' ? '، ' : ', ') }]
      : [];
  });
}

export const nameOf = (e: Exercise, locale: Locale) =>
  locale === 'ar' ? (e.ar ?? e.en) : e.en;
export const otherName = (e: Exercise, locale: Locale) =>
  locale === 'ar' ? e.en : e.ar;

/** An Arabic name in the library's own word order: movement, equipment, what differs. Offered, never written by itself. */
export function arabicName(
  movement: string,
  equipment: Equipment | null,
  traits: readonly string[],
  names: Catalogue,
): string | null {
  const m = names.movements[movement]?.ar;
  if (!m) return null;
  return [
    m,
    equipment && equipment !== 'other' ? EQUIPMENT_NAMES[equipment].ar : null,
    ...factsOf(traits, names.traits, 'ar').map((f) =>
      f.text.replace(/، /g, ' '),
    ),
  ]
    .filter(Boolean)
    .join(' ');
}

/* ---------------------------------------------------------------- numbers */
export type NumberField = 'sets' | 'reps' | 'rir' | 'rest';
export const NUMBER_FIELDS: readonly NumberField[] = [
  'sets',
  'reps',
  'rir',
  'rest',
];
export type Problem =
  'sets' | 'reps' | 'order' | 'seconds' | 'rir' | 'rest' | 'time' | 'step';
export type Parsed =
  { ok: true; value: Partial<Prescription> } | { ok: false; problem: Problem };

const western = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[–—−]/g, '-')
    .replace(/[،,]/g, ' ')
    .trim()
    .toLowerCase();
const range = (r: Range) =>
  r.min === r.max ? `${r.min}` : `${r.min}–${r.max}`;

/** Reads what a coach types. An empty field means "not known", never zero. */
export function parseNumber(field: NumberField, raw: string): Parsed {
  const text = western(raw);
  const bad = (problem: Problem): Parsed => ({ ok: false, problem });
  if (field === 'sets') {
    if (!text) return { ok: true, value: { sets: null } };
    return /^\d{1,2}$/.test(text) && +text >= 1 && +text <= 20
      ? { ok: true, value: { sets: +text } }
      : bad('sets');
  }
  if (field === 'reps') {
    if (!text) return { ok: true, value: { reps: null, seconds: null } };
    const m =
      /^(\d{1,3})(?:\s*(?:-|to|لـ?|الي|إلى)\s*(\d{1,3}))?\s*(s|sec|secs|seconds|ث|ثانيه|ثانية|ثواني)?$/.exec(
        text,
      );
    if (!m) return bad('reps');
    const min = +m[1]!;
    const max = m[2] === undefined ? min : +m[2];
    if (min > max) return bad('order');
    if (m[3])
      return min >= 1 && max <= 600
        ? { ok: true, value: { seconds: { min, max }, reps: null } }
        : bad('seconds');
    return min >= 1 && max <= 100
      ? { ok: true, value: { reps: { min, max }, seconds: null } }
      : bad('reps');
  }
  if (field === 'rir') {
    if (!text) return { ok: true, value: { rir: [] } };
    const list = text.split(/[\s/·-]+/).filter(Boolean);
    return list.length <= 20 && list.every((x) => /^[0-5]$/.test(x))
      ? { ok: true, value: { rir: list.map(Number) } }
      : bad('rir');
  }
  if (!text) return { ok: true, value: { rest: null } };
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  const minutes =
    /^(\d{1,2}(?:\.\d)?)\s*(m|min|mins|minutes|د|دقيقه|دقيقة|دقايق)$/.exec(
      text,
    );
  const seconds = /^(\d{1,3})\s*(s|sec|secs|seconds|ث|ثانيه|ثانية)?$/.exec(
    text,
  );
  const value = clock
    ? +clock[1]! * 60 + +clock[2]!
    : minutes
      ? Math.round(+minutes[1]! * 60)
      : seconds
        ? +seconds[1]!
        : null;
  if (value === null) return bad('time');
  if (value > 600) return bad('rest');
  return value % 15 ? bad('step') : { ok: true, value: { rest: value } };
}

/** The same value, as text the field can read back. */
export function writeNumber(field: NumberField, p: Prescription): string {
  if (field === 'sets') return p.sets === null ? '' : String(p.sets);
  if (field === 'reps')
    return p.seconds ? `${range(p.seconds)} s` : p.reps ? range(p.reps) : '';
  if (field === 'rir')
    return p.rir.length
      ? new Set(p.rir).size === 1 &&
        (p.sets === null || p.rir.length === 1 || p.rir.length === p.sets)
        ? String(p.rir[0])
        : p.rir.join(' / ')
      : '';
  return p.rest === null ? '' : `${p.rest} s`;
}
export const known = (field: NumberField, p: Prescription) =>
  writeNumber(field, p) !== '';

/** Applies a typed value. Three values of RIR say there are three sets, unless a set count was already given. */
export function withNumber(
  p: Prescription,
  value: Partial<Prescription>,
): Prescription {
  const next = { ...p, ...value };
  if (value.rir && value.rir.length > 1 && p.sets === null)
    next.sets = value.rir.length;
  return next;
}
/** Per-set RIR that does not match the set count: said, never repaired silently. */
export const uneven = (p: Prescription) =>
  p.sets !== null && p.rir.length > 1 && p.rir.length !== p.sets;

/** Numbers inside Arabic keep their own direction. Without this, 7–9 is drawn as 9–7. */
export const inText = (s: string, locale: Locale) =>
  locale === 'ar' && s ? `\u2066${s}\u2069` : s;

/** One line a coach can paste into a message: "2 × 8–12, RIR 1 / 0, 90 s rest". Unknown parts are left out. */
export const sayPrescription = (p: Prescription, locale: Locale) =>
  sayParts(p, locale).join(locale === 'ar' ? '، ' : ', ');
/** The same, piece by piece, for a line that may only break between them. */
export function sayParts(p: Prescription, locale: Locale): string[] {
  const work = writeNumber('reps', p);
  const parts: string[] = [];
  if (p.sets !== null && work)
    parts.push(inText(`${p.sets} × ${work}`, locale));
  else if (p.sets !== null)
    parts.push(
      locale === 'ar'
        ? p.sets === 1
          ? 'مجموعة واحدة'
          : p.sets === 2
            ? 'مجموعتين'
            : `${p.sets} ${p.sets > 10 ? 'مجموعة' : 'مجموعات'}`
        : p.sets === 1
          ? '1 set'
          : `${p.sets} sets`,
    );
  else if (work)
    parts.push(
      p.seconds
        ? inText(work, locale)
        : locale === 'ar'
          ? `${inText(work, locale)} عدة`
          : `${work} reps`,
    );
  if (p.rir.length) parts.push(inText(`RIR ${writeNumber('rir', p)}`, locale));
  if (p.rest !== null)
    parts.push(locale === 'ar' ? `راحة ${p.rest} ثانية` : `${p.rest} s rest`);
  return parts;
}

/* ---------------------------------------------------------------- changes */
export type Change = Partial<
  Omit<Exercise, 'defaults' | 'key' | 'id' | 'version'>
> & { defaults?: Partial<Prescription> };

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export const applied = (e: Exercise, c: Change | undefined): Exercise =>
  c ? { ...e, ...c, defaults: { ...e.defaults, ...c.defaults } } : e;

/** Keeps only what differs from the saved record, so typing a value back makes the change disappear. */
export function trimmed(e: Exercise, c: Change): Change | null {
  const out: Change = {};
  for (const [k, v] of Object.entries(c))
    if (k !== 'defaults' && !same(v, e[k as keyof Exercise]))
      (out as Record<string, unknown>)[k] = v;
  const d = Object.fromEntries(
    Object.entries(c.defaults ?? {}).filter(
      ([k, v]) => !same(v, e.defaults[k as keyof Prescription]),
    ),
  );
  if (Object.keys(d).length) out.defaults = d as Partial<Prescription>;
  return Object.keys(out).length ? out : null;
}
/**
 * The same over a shared record, where the video is a choice and not a value: no video of its own means the shared one is
 * seen, and a link that was given stays the workspace's own even when it is the shared one today.
 */
export function trimmedOver(
  e: Exercise,
  c: Change,
  ownVideo: string | null,
): Change | null {
  const { video, ...rest } = c;
  const out = trimmed(e, rest);
  return video === undefined || video === ownVideo ? out : { ...out, video };
}
export const sizeOf = (c: Change) => {
  const d = Object.keys(c.defaults ?? {});
  // Reps and seconds are one field on screen.
  return (
    Object.keys(c).filter((k) => k !== 'defaults').length +
    new Set(d.map((k) => (k === 'seconds' ? 'reps' : k))).size
  );
};

/* ----------------------------------------------------------------- videos */
/** The hosts the product plays. The link's shape is checked, not whether the video is public. */
export function videoOf(raw: string):
  | {
      ok: true;
      url: string;
      host: 'youtube' | 'drive';
      id: string;
      /** Where it plays inside the page. */ embed: string;
    }
  | { ok: false } {
  try {
    const u = new URL(raw.trim());
    // A phone copies this one; the rest of the product knows the other.
    if (u.hostname === 'm.youtube.com') u.hostname = 'www.youtube.com';
    if (u.protocol !== 'https:') return { ok: false };
    const h = u.hostname.replace(/^(www|m)\./, '');
    const id =
      h === 'youtu.be'
        ? u.pathname.slice(1).split('/')[0]
        : h === 'youtube.com'
          ? (u.searchParams.get('v') ??
            /^\/(?:shorts|embed|live)\/([\w-]+)/.exec(u.pathname)?.[1])
          : null;
    if (id && /^[\w-]{11}$/.test(id))
      return {
        ok: true,
        url: u.href,
        host: 'youtube',
        id,
        embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`,
      };
    const file =
      h === 'drive.google.com'
        ? (/^\/file\/d\/([\w-]+)/.exec(u.pathname)?.[1] ??
          u.searchParams.get('id'))
        : null;
    return file
      ? {
          ok: true,
          url: u.href,
          host: 'drive',
          id: file,
          embed: `https://drive.google.com/file/d/${file}/preview`,
        }
      : { ok: false };
  } catch {
    return { ok: false };
  }
}

/** Whose video is seen. On the shared shelf `own` asks whether any workspace has one of its own. */
export const VIDEO_KINDS = ['own', 'shared', 'none'] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number];

/* ---------------------------------------------------------------- answers */
/** A record is published only when nothing about it is unknown any more. What nobody said is asked next, never guessed. */
function asking(e: Exercise, list: readonly Exercise[]): Exercise {
  const ask: Exercise['ask'] = [...e.ask];
  if (!e.equipment.length && !ask.some((q) => q.code === 'equipment'))
    ask.push({
      code: 'equipment',
      en: 'Which equipment?',
      ar: 'بأي أداة؟',
      options: [
        ...new Set(
          list
            .filter((x) => x.movement === e.movement)
            .flatMap((x) => x.equipment),
        ),
      ].slice(0, 4),
    });
  if (
    !e.primary &&
    !ask.some((q) => q.code === 'muscle' || q.code === 'muscle_missing')
  )
    ask.push({
      code: 'muscle',
      en: 'Which muscle leads?',
      ar: 'أنهي عضلة الأساس؟',
    });
  return { ...e, ask };
}

/** What one answer does to a private record. The next question of the same record stays open. */
export function settled(
  e: Exercise,
  a: Answer,
  list: readonly Exercise[],
): Exercise {
  const next = { ...e, ask: e.ask.slice(1) };
  switch (a.kind) {
    case 'equipment':
      return asking({ ...next, equipment: [a.equipment] }, list);
    case 'muscle':
      return asking(
        { ...next, primary: a.primary, secondary: a.secondary },
        list,
      );
    case 'setup':
      return asking({ ...next, notes: a.note }, list);
    case 'different':
      return asking(next, list);
    case 'same':
      return { ...e, state: 'archived', ask: [] };
    case 'wait':
      return e;
  }
}
