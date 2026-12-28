/** Between the database's records and the page's. Pure: no server, no browser, unit-tested. */
import { createIndex } from '../exercise-catalog/search';
import {
  EQUIPMENT,
  MUSCLES,
  REGIONS,
  type Catalogue,
  type Equipment,
  type Exercise,
  type Muscle,
  type Prescription,
  type Question,
  type Range,
  type Region,
} from '../exercise-catalog/types';
import type { Change } from '../../components/exercise-library/xlb/model';
import type { Own } from '../../components/exercise-library/xlb/port';

type Json = Record<string, unknown>;
export type ShelfRow = {
  id: string;
  version: number;
  revision: number;
  state: 'active' | 'archived';
  payload: Json;
  alternatives: string[];
  workspace?: string;
  questions?: Question[];
  draft?: true;
};
export type OwnRow = {
  id: string;
  version: number;
  payload: Json;
  alternatives: string[] | null;
};
export type Shelf = {
  exercises: ShelfRow[];
  drafts?: ShelfRow[];
  own?: OwnRow[];
  movements: { code: string; en: string; ar: string }[];
  videos?: Record<string, number>;
};
/** What saving needs to know about a record and the page never shows. */
export type Meta = {
  revision: number;
  /** The version of the workspace's own values, 0 when it has none. */ own: number;
  draft: boolean;
};
export type Loaded = {
  /** Names this one reading, so a page that is drawn again from it knows it is not new. */
  read?: string;
  catalogue: Catalogue;
  own: Record<string, Own>;
  /** How many workspaces have their own video of an exercise. Only on the shared shelf. */
  videos?: Record<string, number>;
  meta: Record<string, Meta>;
};

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
const whole = (v: unknown) =>
  typeof v === 'number' && Number.isInteger(v) ? v : null;
const list = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
/** An older record can hold one number instead of a range. */
const range = (v: unknown): Range | null => {
  if (whole(v) !== null) return { min: v as number, max: v as number };
  const r = v as { min?: unknown; max?: unknown } | null;
  return r &&
    typeof r === 'object' &&
    whole(r.min) !== null &&
    whole(r.max) !== null
    ? { min: r.min as number, max: r.max as number }
    : null;
};
const rirOf = (p: Json): number[] =>
  Array.isArray(p.default_rir_by_set)
    ? p.default_rir_by_set.filter((x): x is number => whole(x) !== null)
    : whole(p.default_rir) !== null
      ? [p.default_rir as number]
      : [];

export type Words = Pick<Catalogue, 'movements' | 'traits'>;
/**
 * A record written by an older screen has no movement. Its name usually says one; when it does not, the exercise stands
 * alone under its own name. Neither is stored: only the grouping on the page.
 */
export function movementOf(
  row: ShelfRow,
  words: Words,
  reader: (name: string) => string | null,
): { code: string; own?: { en: string; ar: string } } {
  const told = text(row.payload.movement);
  if (told && words.movements[told]) return { code: told };
  const en = text(row.payload.name_en) ?? text(row.payload.name_ar) ?? '';
  const read = reader(en);
  return read
    ? { code: read }
    : { code: `x-${row.id}`, own: { en, ar: text(row.payload.name_ar) ?? en } };
}

function exerciseOf(row: ShelfRow, movement: string): Exercise {
  const p = row.payload;
  return {
    key: row.id,
    id: row.id,
    version: row.version,
    en: text(p.name_en) ?? text(p.name_ar) ?? '',
    ar: text(p.name_ar),
    aliases: list(p.aliases),
    movement,
    primary: MUSCLES.includes(p.primary_muscle_code as Muscle)
      ? (p.primary_muscle_code as Muscle)
      : null,
    secondary: list(p.secondary_muscle_codes).filter((m): m is Muscle =>
      MUSCLES.includes(m as Muscle),
    ),
    region: REGIONS.includes(p.region as Region) ? (p.region as Region) : null,
    equipment: list(p.equipment_codes).map((q) =>
      EQUIPMENT.includes(q as Equipment) ? (q as Equipment) : 'other',
    ),
    traits: list(p.traits),
    perSide: p.per_side === true,
    kind: p.kind === 'stretch' || p.kind === 'hold' ? p.kind : 'strength',
    defaults: {
      sets: whole(p.default_sets),
      reps: range(p.default_reps),
      seconds: range(p.default_seconds),
      rir: rirOf(p),
      rest: whole(p.default_rest_time),
    },
    alternatives: row.alternatives,
    notes: text(p.notes),
    video: text(p.video_url),
    state: row.state,
    ask: row.state === 'active' || row.draft ? (row.questions ?? []) : [],
    workspace: row.workspace ?? null,
  };
}

/** What a workspace says of its own. A field it does not mention follows the shared record. */
export function ownOf(row: OwnRow): Own {
  const p = row.payload;
  const blank = list(p.blank_fields);
  const has = (k: string) => p[k] !== undefined && p[k] !== null;
  const own: Own = {};
  const d: Partial<Prescription> = {};
  if (has('name_en'))
    Object.assign(own, { en: p.name_en, ar: text(p.name_ar) });
  if (has('notes') || blank.includes('notes')) own.notes = text(p.notes);
  // A video is never blank on purpose: without one of its own, a workspace sees the shared one.
  if (text(p.video_url)) own.video = text(p.video_url);
  if (row.alternatives) own.alternatives = row.alternatives;
  if (has('default_sets') || blank.includes('default_sets'))
    d.sets = whole(p.default_sets);
  if (
    has('default_reps') ||
    has('default_seconds') ||
    blank.includes('default_reps')
  )
    Object.assign(d, {
      reps: range(p.default_reps),
      seconds: range(p.default_seconds),
    });
  if (
    has('default_rir') ||
    has('default_rir_by_set') ||
    blank.includes('default_rir')
  )
    d.rir = rirOf(p);
  if (has('default_rest_time') || blank.includes('default_rest_time'))
    d.rest = whole(p.default_rest_time);
  if (Object.keys(d).length) own.defaults = d;
  return own;
}

/** The whole answer of the database, as the page reads it. */
export function shelfOf(shelf: Shelf, words: Words): Loaded {
  const movements = {
    ...words.movements,
    ...Object.fromEntries(
      shelf.movements.map((m) => [m.code, { en: m.en, ar: m.ar }]),
    ),
  };
  const known: Words = { movements, traits: words.traits };
  const read = createIndex({ exercises: [], ...known });
  const meta: Loaded['meta'] = {};
  const own: Loaded['own'] = {};
  const mine = new Map((shelf.own ?? []).map((o) => [o.id, o]));
  const alone: Catalogue['movements'] = {};
  const exercises = [...shelf.exercises, ...(shelf.drafts ?? [])].map((row) => {
    const m = movementOf(row, known, (name) => read.describe(name).movement);
    if (m.own) alone[m.code] = m.own;
    const o = mine.get(row.id);
    meta[row.id] = {
      revision: row.revision,
      own: o?.version ?? 0,
      draft: !!row.draft,
    };
    if (o) {
      const values = ownOf(o);
      if (Object.keys(values).length) own[row.id] = values;
    }
    return exerciseOf(row, m.code);
  });
  return {
    catalogue: {
      exercises,
      movements: { ...movements, ...alone },
      traits: words.traits,
    },
    own,
    ...(shelf.videos ? { videos: shelf.videos } : {}),
    meta,
  };
}

const reps = (p: Prescription) => ({
  default_reps: p.reps,
  default_seconds: p.seconds,
});
/** One value for every set is written the way older screens read it. */
const rir = (p: Prescription) => ({
  default_rir:
    p.rir.length && p.rir.every((x) => x === p.rir[0]) ? p.rir[0]! : null,
  default_rir_by_set: p.rir.length > 1 ? p.rir : null,
});

/** Only what was changed, in the database's words. `now` is the record with the change on it, as the person sees it. */
export function patchOf(change: Change, now: Exercise, over: boolean): Json {
  const d = change.defaults ?? {};
  return {
    // Over a shared record both names travel together: they are one field there.
    ...('en' in change || (over && 'ar' in change) ? { name_en: now.en } : {}),
    ...('ar' in change || (over && 'en' in change) ? { name_ar: now.ar } : {}),
    ...('aliases' in change ? { aliases: now.aliases } : {}),
    ...('primary' in change ? { primary_muscle_code: now.primary } : {}),
    ...('secondary' in change ? { secondary_muscle_codes: now.secondary } : {}),
    ...('equipment' in change ? { equipment_codes: now.equipment } : {}),
    ...('notes' in change ? { notes: now.notes } : {}),
    ...('video' in change ? { video_url: now.video } : {}),
    ...('alternatives' in change ? { alternatives: now.alternatives } : {}),
    ...('sets' in d ? { default_sets: now.defaults.sets } : {}),
    ...('reps' in d || 'seconds' in d ? reps(now.defaults) : {}),
    ...('rir' in d ? rir(now.defaults) : {}),
    ...('rest' in d ? { default_rest_time: now.defaults.rest } : {}),
  };
}
/** A whole record, for a new exercise and for a private one. */
export function requestOf(e: Exercise): Json {
  return {
    name_en: e.en,
    name_ar: e.ar,
    primary_muscle_code: e.primary,
    secondary_muscle_codes: e.secondary,
    equipment_codes: e.equipment,
    notes: e.notes,
    video_url: e.video,
    aliases: e.aliases,
    movement: e.movement.startsWith('x-') ? null : e.movement,
    traits: e.traits,
    region: e.region,
    per_side: e.perSide,
    kind: e.kind,
    default_sets: e.defaults.sets,
    ...reps(e.defaults),
    ...rir(e.defaults),
    default_rest_time: e.defaults.rest,
  };
}
