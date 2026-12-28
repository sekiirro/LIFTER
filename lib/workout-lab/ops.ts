/* Every change a coach can make, as pure functions. The input is never touched; an impossible change returns it as is. */
import {
  MAX_ALTS,
  REPS_MAX,
  REST_MAX,
  REST_STEP,
  RIR_MAX,
  SECONDS_MAX,
  SETS_MAX,
  WARM_MAX,
  rirOf,
  working,
  warmups,
  type Day,
  type Id,
  type Item,
  type Load,
  type Program,
  type Range,
  type SetRow,
  type Technique,
  type Tempo,
} from './types';
import { omit } from '../omit';

export type NewId = () => Id;
export const newId: NewId = () => crypto.randomUUID();

const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));

export const cleanRange = (r: Range, max = REPS_MAX): Range => {
  const a = clamp(Math.round(r.min), 1, max);
  const b = clamp(Math.round(r.max), 1, max);
  return a <= b ? { min: a, max: b } : { min: b, max: a };
};
/** What a coach types is kept to the second. Pulling and stepping go by quarter minutes. */
export const cleanRest = (n: number) => clamp(Math.round(n), 0, REST_MAX);
export const cleanRir = (n: number) => clamp(Math.round(n), 0, RIR_MAX);

/* ---- finding ---- */
export type Place = { day: Day; dayIndex: number; item: Item; index: number };
export function find(p: Program, id: Id): Place | null {
  for (let d = 0; d < p.days.length; d++) {
    const day = p.days[d]!;
    const index = day.items.findIndex((i) => i.id === id);
    if (index >= 0) return { day, dayIndex: d, item: day.items[index]!, index };
  }
  return null;
}
export const everyItem = (p: Program) => p.days.flatMap((d) => d.items);

/* ---- groups: only neighbours can be one ---- */
function tidyGroups(items: Item[]): Item[] {
  const seen = new Set<Id>();
  let changed = false;
  const out: Item[] = [];
  for (let i = 0; i < items.length;) {
    const g = items[i]!.group;
    let end = i + 1;
    while (g && end < items.length && items[end]!.group === g) end++;
    const alone = g && (end - i < 2 || seen.has(g));
    if (g) seen.add(g);
    for (; i < end; i++) {
      if (!alone) out.push(items[i]!);
      else {
        const { group: _g, ...rest } = items[i]!;
        void _g;
        out.push(rest);
        changed = true;
      }
    }
  }
  return changed ? out : items;
}

const withItems = (
  p: Program,
  change: (items: Item[], day: Day) => Item[],
): Program => {
  let changed = false;
  const days = p.days.map((day) => {
    if (day.kind === 'rest') return day;
    const next = change(day.items, day);
    if (next === day.items) return day;
    changed = true;
    return { ...day, items: tidyGroups(next) };
  });
  return changed ? { ...p, days } : p;
};

const edit = (
  p: Program,
  ids: ReadonlySet<Id>,
  change: (item: Item) => Item,
): Program =>
  withItems(p, (items) => {
    let hit = false;
    const next = items.map((item) => {
      if (!ids.has(item.id)) return item;
      const now = change(item);
      if (now !== item) hit = true;
      return now;
    });
    return hit ? next : items;
  });

/* ---- numbers ---- */
export type Field = 'sets' | 'warm' | 'reps' | 'rir' | 'rest';
export type FieldValue = number | number[] | Range | null;

/** Existing sets keep their id and load; new ones repeat the last one of their kind. */
export function withSets(
  item: Item,
  count: number,
  kind: SetRow['kind'],
  make: NewId = newId,
): Item {
  const want = clamp(
    Math.round(count),
    0,
    kind === 'working' ? SETS_MAX : WARM_MAX,
  );
  const mine = item.sets.filter((s) => s.kind === kind);
  if (mine.length === want) return item;
  const kept = mine.slice(0, want);
  while (kept.length < want) {
    const like = kept.at(-1);
    kept.push({
      id: make(),
      kind,
      load: structuredClone(like?.load ?? { mode: 'bodyweight' }),
    });
  }
  const other = item.sets.filter((s) => s.kind !== kind);
  return {
    ...item,
    sets: kind === 'warmup' ? [...kept, ...other] : [...other, ...kept],
  };
}

export function readField(item: Item, field: Field): FieldValue {
  if (field === 'sets') return working(item);
  if (field === 'warm') return warmups(item);
  if (field === 'reps') return item.seconds ?? item.reps;
  return field === 'rir' ? rirOf(item) : item.rest;
}

/** One number for one or many exercises. Timed exercises take "reps" as seconds. */
export function setField(
  p: Program,
  ids: ReadonlySet<Id>,
  field: Field,
  value: FieldValue,
  make: NewId = newId,
): Program {
  return edit(p, ids, (item) => {
    if (field === 'sets' || field === 'warm')
      return typeof value === 'number'
        ? withSets(item, value, field === 'sets' ? 'working' : 'warmup', make)
        : item;
    if (field === 'rir') {
      if (Array.isArray(value)) {
        const list = value.slice(0, SETS_MAX).map(cleanRir);
        const rir = !list.length
          ? null
          : list.every((r) => r === list[0])
            ? list[0]!
            : list;
        return JSON.stringify(rir) === JSON.stringify(item.rir)
          ? item
          : { ...item, rir };
      }
      if (value !== null && typeof value !== 'number') return item;
      const n = value === null ? null : cleanRir(value);
      return item.rir === n ? item : { ...item, rir: n };
    }
    if (Array.isArray(value)) return item;
    if (field === 'reps') {
      if (value === null)
        return item.reps || item.seconds
          ? { ...item, reps: null, seconds: null }
          : item;
      const range =
        typeof value === 'number' ? { min: value, max: value } : value;
      const clean = cleanRange(range, item.seconds ? SECONDS_MAX : REPS_MAX);
      const was = item.seconds ?? item.reps;
      const sets = item.sets.some((s) => s.reps)
        ? item.sets.map((s) => omit(s, 'reps'))
        : item.sets;
      if (
        was &&
        was.min === clean.min &&
        was.max === clean.max &&
        sets === item.sets
      )
        return item;
      return item.seconds
        ? { ...item, sets, seconds: clean }
        : { ...item, sets, reps: clean };
    }
    const n =
      value === null
        ? null
        : typeof value === 'number'
          ? cleanRest(value)
          : undefined;
    if (n === undefined) return item;
    return item.rest === n ? item : { ...item, rest: n };
  });
}

/** Moves each chosen number by the same step, so different values stay different. */
export function nudgeField(
  p: Program,
  ids: ReadonlySet<Id>,
  field: Field,
  by: number,
  make: NewId = newId,
): Program {
  let out = p;
  for (const id of ids) {
    const item = find(out, id)?.item;
    if (!item) continue;
    const v = readField(item, field);
    const step = field === 'reps' && item.seconds ? 5 : 1;
    const next: FieldValue =
      v === null
        ? field === 'rest'
          ? 60
          : field === 'reps'
            ? { min: 8, max: 12 }
            : 0
        : Array.isArray(v)
          ? v.map((r) => r + by)
          : typeof v === 'number'
            ? field === 'rest'
              ? (by > 0
                  ? Math.floor(v / REST_STEP) + by
                  : Math.ceil(v / REST_STEP) + by) * REST_STEP
              : v + by * step
            : v.min + by * step < 1
              ? v
              : { min: v.min + by * step, max: v.max + by * step };
    out = setField(out, new Set([id]), field, next, make);
  }
  return out;
}

export const setNote = (p: Program, id: Id, note: string) =>
  edit(p, new Set([id]), (i) => (i.note === note ? i : { ...i, note }));
export const setTempo = (
  p: Program,
  ids: ReadonlySet<Id>,
  tempo: Tempo | null,
) =>
  edit(p, ids, (i) => {
    const rest = omit(i, 'tempo');
    return tempo ? { ...rest, tempo } : rest;
  });
export const setTechnique = (
  p: Program,
  ids: ReadonlySet<Id>,
  technique: Technique | null,
) =>
  edit(p, ids, (i) => {
    const rest = omit(i, 'technique');
    return technique ? { ...rest, technique } : rest;
  });
export const setLoad = (p: Program, itemId: Id, setId: Id | null, load: Load) =>
  edit(p, new Set([itemId]), (i) => ({
    ...i,
    sets: i.sets.map((s) =>
      (setId === null ? s.kind === 'working' : s.id === setId)
        ? { ...s, load }
        : s,
    ),
  }));
export const setSetReps = (
  p: Program,
  itemId: Id,
  setId: Id,
  reps: Range | null,
) =>
  edit(p, new Set([itemId]), (i) => ({
    ...i,
    sets: i.sets.map((s) => {
      if (s.id !== setId) return s;
      const rest = omit(s, 'reps');
      return reps
        ? {
            ...rest,
            reps: cleanRange(reps, i.seconds ? SECONDS_MAX : REPS_MAX),
          }
        : rest;
    }),
  }));

/* ---- exercises ---- */
export function addItems(
  p: Program,
  dayId: Id,
  items: Item[],
  at?: number,
): Program {
  if (!items.length) return p;
  return withItems(p, (list, day) => {
    if (day.id !== dayId) return list;
    const i = at === undefined ? list.length : clamp(at, 0, list.length);
    return [...list.slice(0, i), ...items, ...list.slice(i)];
  });
}

export const removeItems = (p: Program, ids: ReadonlySet<Id>): Program =>
  withItems(p, (items) =>
    items.some((i) => ids.has(i.id))
      ? items.filter((i) => !ids.has(i.id))
      : items,
  );

export function copyItem(item: Item, make: NewId = newId): Item {
  const { group: _g, ...rest } = structuredClone(item);
  void _g;
  return {
    ...rest,
    id: make(),
    sets: rest.sets.map((s) => ({ ...s, id: make() })),
  };
}

/** The copies land right after the last chosen exercise of their day, in order. */
export function duplicateItems(
  p: Program,
  ids: ReadonlySet<Id>,
  make: NewId = newId,
): { program: Program; ids: Id[] } {
  const made: Id[] = [];
  const program = withItems(p, (items) => {
    const last = items.findLastIndex((i) => ids.has(i.id));
    if (last < 0) return items;
    const copies = items
      .filter((i) => ids.has(i.id))
      .map((i) => copyItem(i, make));
    made.push(...copies.map((c) => c.id));
    return [...items.slice(0, last + 1), ...copies, ...items.slice(last + 1)];
  });
  return { program, ids: made };
}

/** `at` counts positions before anything is lifted. A rest day never takes an exercise: nothing changes. */
export function moveItems(
  p: Program,
  ids: ReadonlySet<Id>,
  dayId: Id,
  at?: number,
): Program {
  const target = p.days.find((d) => d.id === dayId);
  if (!target || target.kind === 'rest') return p;
  const moving = everyItem(p).filter((i) => ids.has(i.id));
  if (!moving.length) return p;
  const place =
    at === undefined ? target.items.length : clamp(at, 0, target.items.length);
  const before = target.items.slice(0, place).filter((i) => !ids.has(i.id));
  const after = target.items.slice(place).filter((i) => !ids.has(i.id));
  const landed = [...before, ...moving, ...after];
  const same =
    landed.length === target.items.length &&
    landed.every((i, n) => i === target.items[n]);
  if (same) return p;
  return {
    ...p,
    days: p.days.map((d) =>
      d.id === dayId
        ? { ...d, items: tidyGroups(landed) }
        : d.items.some((i) => ids.has(i.id))
          ? { ...d, items: tidyGroups(d.items.filter((i) => !ids.has(i.id))) }
          : d,
    ),
  };
}

/** One step up or down inside the day; a chosen block moves together. */
export function stepItems(
  p: Program,
  ids: ReadonlySet<Id>,
  by: -1 | 1,
): Program {
  return withItems(p, (items) => {
    const picks = items.flatMap((i, n) => (ids.has(i.id) ? [n] : []));
    if (!picks.length) return items;
    const edge = by < 0 ? picks[0]! + by : picks.at(-1)! + by;
    if (edge < 0 || edge >= items.length) return items;
    const next = [...items];
    for (const n of by < 0 ? picks : picks.toReversed()) {
      const held = next[n + by]!;
      if (ids.has(held.id)) continue;
      next[n + by] = next[n]!;
      next[n] = held;
    }
    return next;
  });
}

/** The numbers, note and other alternatives stay. The old exercise is not kept as an alternative by itself. */
/** The numbers stay. Only when the new exercise is counted in the other unit does that one number give way to its own. */
export const replaceExercise = (
  p: Program,
  ids: ReadonlySet<Id>,
  ex: Id,
  own?: { seconds: Range | null } | { reps: Range | null },
): Program =>
  edit(p, ids, (i) => {
    if (i.ex === ex) return i;
    const next: Item = { ...i, ex, alts: i.alts.filter((a) => a !== ex) };
    if (own && 'seconds' in own && !next.seconds)
      return {
        ...next,
        seconds: own.seconds,
        reps: null,
        sets: plainSets(next),
      };
    if (own && 'reps' in own && next.seconds)
      return { ...next, seconds: null, reps: own.reps, sets: plainSets(next) };
    return next;
  });
const plainSets = (i: Item) =>
  i.sets.some((s) => s.reps) ? i.sets.map((s) => omit(s, 'reps')) : i.sets;
/** The same numbers, counted in seconds or in reps. */
export const setTimed = (
  p: Program,
  ids: ReadonlySet<Id>,
  on: boolean,
): Program =>
  edit(p, ids, (i) => {
    const now = i.seconds ?? i.reps;
    if (Boolean(i.seconds) === on || !now) return i;
    return on
      ? { ...i, seconds: now, reps: null }
      : { ...i, seconds: null, reps: cleanRange(now) };
  });
export const setSides = (
  p: Program,
  ids: ReadonlySet<Id>,
  on: boolean | null,
): Program =>
  edit(p, ids, (i) => {
    const rest = omit(i, 'perSide');
    return on === null ? rest : { ...rest, perSide: on };
  });

export const addAlternative = (p: Program, id: Id, ex: Id): Program =>
  edit(p, new Set([id]), (i) =>
    i.ex === ex || i.alts.includes(ex) || i.alts.length >= MAX_ALTS
      ? i
      : { ...i, alts: [...i.alts, ex] },
  );
export const removeAlternative = (p: Program, id: Id, ex: Id): Program =>
  edit(p, new Set([id]), (i) =>
    i.alts.includes(ex) ? { ...i, alts: i.alts.filter((a) => a !== ex) } : i,
  );
/** The alternative takes the place and the old exercise becomes the alternative. */
export const swapWithAlternative = (p: Program, id: Id, ex: Id): Program =>
  edit(p, new Set([id]), (i) =>
    i.alts.includes(ex)
      ? { ...i, ex, alts: i.alts.map((a) => (a === ex ? i.ex : a)) }
      : i,
  );

export function groupItems(
  p: Program,
  ids: ReadonlySet<Id>,
  make: NewId = newId,
): Program {
  return withItems(p, (items) => {
    const picks = items.filter((i) => ids.has(i.id));
    if (picks.length < 2) return items;
    const group = make();
    const first = items.findIndex((i) => ids.has(i.id));
    const rest = items.filter((i) => !ids.has(i.id));
    return [
      ...rest.slice(0, first),
      ...picks.map((i) => ({ ...i, group })),
      ...rest.slice(first),
    ];
  });
}
export const ungroup = (p: Program, ids: ReadonlySet<Id>): Program =>
  withItems(p, (items) => {
    const groups = new Set(
      items.flatMap((i) => (ids.has(i.id) && i.group ? [i.group] : [])),
    );
    return groups.size
      ? items.map((i) => {
          if (!i.group || !groups.has(i.group)) return i;
          return omit(i, 'group');
        })
      : items;
  });

/* ---- days ---- */
export const blankDay = (
  kind: Day['kind'],
  title = '',
  make: NewId = newId,
): Day => ({ id: make(), kind, title, note: '', items: [] });
/** One training day and not a letter in it: the page to write on was opened, nothing was written. */
export const untouched = ({ days, note }: Program): boolean =>
  days.length === 1 &&
  days[0]!.kind === 'session' &&
  !days[0]!.items.length &&
  !days[0]!.title.trim() &&
  !days[0]!.note.trim() &&
  !note.trim();
/** What is worth keeping. A named day, a noted one, a rest day or a second day is the coach's own and stays as it is. */
export const settled = (p: Program): Program =>
  untouched(p) ? { ...p, days: [] } : p;
export function copyDay(day: Day, make: NewId = newId, title = day.title): Day {
  const groups = new Map<Id, Id>();
  return {
    ...day,
    id: make(),
    title,
    items: day.items.map((i) => {
      const copy = copyItem(i, make);
      if (!i.group) return copy;
      if (!groups.has(i.group)) groups.set(i.group, make());
      return { ...copy, group: groups.get(i.group)! };
    }),
  };
}
export const addDay = (p: Program, day: Day, at = p.days.length): Program => ({
  ...p,
  days: [...p.days.slice(0, at), day, ...p.days.slice(at)],
});
export const removeDay = (p: Program, id: Id): Program =>
  p.days.some((d) => d.id === id)
    ? { ...p, days: p.days.filter((d) => d.id !== id) }
    : p;
export function moveDay(p: Program, id: Id, to: number): Program {
  const from = p.days.findIndex((d) => d.id === id);
  const at = clamp(to, 0, p.days.length - 1);
  if (from < 0 || from === at) return p;
  const days = [...p.days];
  days.splice(at, 0, days.splice(from, 1)[0]!);
  return { ...p, days };
}
export const patchDay = (
  p: Program,
  id: Id,
  patch: Partial<Pick<Day, 'title' | 'note' | 'items'>>,
): Program => ({
  ...p,
  days: p.days.map((d) => (d.id === id ? { ...d, ...patch } : d)),
});
/** Turning a full day into rest empties it: the caller asks or offers undo. */
export const setDayKind = (p: Program, id: Id, kind: Day['kind']): Program => ({
  ...p,
  days: p.days.map((d) =>
    d.id === id && d.kind !== kind ? { ...d, kind, items: [] } : d,
  ),
});

/* ---- pulling a muscle ---- */
export type PullPlan = { itemId: Id; from: number; to: number }[];
/**
 * Which exercises take the sets when a muscle is pulled on one day. Only exercises already there whose main muscle it
 * is. Up: the one with the fewest sets first. Down: the one with the most, never below one. Same input, same answer.
 */
export function planPull(
  day: Day,
  isMain: (item: Item) => boolean,
  delta: number,
  cap = SETS_MAX,
): PullPlan {
  const rows = day.items.filter(isMain).map((item) => ({
    itemId: item.id,
    from: working(item),
    to: working(item),
  }));
  if (!rows.length) return [];
  for (let n = Math.abs(delta); n > 0; n--) {
    const pick = rows.reduce<(typeof rows)[number] | null>((best, r) => {
      if (delta > 0 ? r.to >= cap : r.to <= 1) return best;
      if (!best) return r;
      return delta > 0
        ? r.to < best.to
          ? r
          : best
        : r.to >= best.to
          ? r
          : best;
    }, null);
    if (!pick) break;
    pick.to += Math.sign(delta);
  }
  return rows.filter((r) => r.to !== r.from);
}
export const applyPull = (
  p: Program,
  plan: PullPlan,
  make: NewId = newId,
): Program =>
  plan.reduce(
    (acc, r) => setField(acc, new Set([r.itemId]), 'sets', r.to, make),
    p,
  );
