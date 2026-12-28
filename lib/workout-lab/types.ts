/*
 * The program as the Exercise Lab edits it. Superset of the stored document (schema v1): the fields marked v2 have no
 * place to be saved yet and are listed by `toStored` as left out. No React, no network: every rule here is testable.
 */
export type Id = string;
/** min === max is a single value. */
export type Range = { min: number; max: number };
export type Load =
  | { mode: 'bodyweight' }
  | { mode: 'added_weight' | 'assisted'; value: string; unit: 'kg' | 'lb' };

export type SetRow = {
  id: Id;
  kind: 'warmup' | 'working';
  load: Load;
  /** v2: this set differs from the exercise's own numbers. */
  reps?: Range;
};

export type Technique = { kind: 'drop' | 'rest_pause'; times: number };
/** v2. Seconds down, pause, up, pause. */
export type Tempo = [number, number, number, number];

export type Item = {
  id: Id;
  /** Exercise identity in the library. */
  ex: Id;
  reps: Range | null;
  /** v2: held or walked for time instead of repeated. */
  seconds: Range | null;
  /** One value is for every set. More are one for each set, in order (v2); sets past the end keep the last one. */
  rir: number | number[] | null;
  rest: number | null;
  note: string;
  alts: Id[];
  sets: SetRow[];
  tempo?: Tempo;
  technique?: Technique;
  /** v2: what the coach said about sides. Absent: as the library has it. */
  perSide?: boolean;
  /** v2: neighbours that share this are done one after the other. */
  group?: Id;
};

export type Day = {
  id: Id;
  kind: 'session' | 'rest';
  title: string;
  note: string;
  items: Item[];
};

export type Program = { days: Day[]; note: string };

export const MAX_ALTS = 3;
export const REST_STEP = 15;
export const REST_MAX = 600;
export const RIR_MAX = 5;
export const REPS_MAX = 100;
export const SETS_MAX = 12;
export const WARM_MAX = 6;
export const SECONDS_MAX = 600;

export const working = (item: Item) =>
  item.sets.reduce((n, s) => n + (s.kind === 'working' ? 1 : 0), 0);
export const warmups = (item: Item) => item.sets.length - working(item);
/** Reps in reserve of the n-th working set. */
export const rirAt = (item: Item, n: number): number | null =>
  Array.isArray(item.rir)
    ? (item.rir[Math.min(n, item.rir.length - 1)] ?? null)
    : item.rir;
/** What is really asked of the sets that exist: one number when they all agree. */
export function rirOf(item: Item): number | number[] | null {
  if (!Array.isArray(item.rir)) return item.rir;
  const n = working(item);
  const list = n
    ? Array.from({ length: n }, (_, i) => rirAt(item, i)!)
    : item.rir;
  return list.every((r) => r === list[0]) ? (list[0] ?? null) : list;
}
