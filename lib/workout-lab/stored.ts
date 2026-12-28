/* To and from the stored document (schema v1). What v1 has no field for is said in the note and read back from it
   (spoken.ts), so nothing is lost on the way out or in. */
import {
  parseWorkoutDocumentV1,
  type WorkoutDocumentV1,
  type WorkoutExerciseReference,
} from '../workout-planner/document';
import { hear, linesOf } from './spoken';
import {
  REST_STEP,
  rirOf,
  type Id,
  type Item,
  type Load,
  type Program,
  type Range,
} from './types';

export type Extra =
  | 'tempo'
  | 'technique'
  | 'superset'
  | 'seconds'
  | 'set_numbers'
  | 'side'
  | 'rest_grid';
export type Stored = {
  ref: WorkoutExerciseReference;
  name: string;
  description?: string;
};
/** What the library, or the plan as it was opened, knows about an exercise. */
export type RefOf = (exerciseId: Id, itemId?: Id) => Stored;
export type Tongue = {
  /** The language of the lines the lab adds. */ ar: boolean;
  /** The name an exercise is called by in those lines: always the English one, as in the exports. */ nameOf: (
    exerciseId: Id,
  ) => string;
  /** Whether the library itself says that each side works alone. */ sidesOf: (
    exerciseId: Id,
  ) => boolean;
};
type StoredReps = { value: number } | { min: number; max: number };

const reps = (r: Range): StoredReps =>
  r.min === r.max ? { value: r.min } : { min: r.min, max: r.max };
const offGrid = (rest: number | null) =>
  rest !== null && rest % REST_STEP !== 0;

/** What of this exercise v1 has no field for. */
export function beyond(i: Item): Extra[] {
  return [
    i.tempo && 'tempo',
    i.technique && 'technique',
    i.group && 'superset',
    i.seconds && 'seconds',
    i.perSide !== undefined && 'side',
    offGrid(i.rest) && 'rest_grid',
    (Array.isArray(rirOf(i)) || i.sets.some((s) => s.reps)) && 'set_numbers',
  ].filter(Boolean) as Extra[];
}

/** Without a tongue the lines are not written and `leftOut` is what is missing. */
export function toStored(
  program: Program,
  refOf: RefOf,
  tongue?: Tongue,
): { document: WorkoutDocumentV1; leftOut: { itemId: string; what: Extra }[] } {
  const leftOut: { itemId: string; what: Extra }[] = [];
  const item = (i: Item, items: readonly Item[]) => {
    const { ref, name, description } = refOf(i.ex, i.id);
    if (!tongue)
      leftOut.push(...beyond(i).map((what) => ({ itemId: i.id, what })));
    /* v1 keeps rest in quarter minutes only. A number that is nearly right would stand beside the right one in the
       client's plan, so an exact rest is said in words. */
    const rest = offGrid(i.rest) ? null : i.rest;
    const rir = rirOf(i);
    const notes = !tongue
      ? i.note
      : [
          i.note,
          ...linesOf(
            i,
            {
              mates: i.group
                ? items
                    .filter((x) => x.group === i.group && x.id !== i.id)
                    .map((x) => tongue.nameOf(x.ex))
                : [],
              sides: i.perSide ?? tongue.sidesOf(i.ex),
              rest: rest === i.rest ? null : i.rest,
            },
            tongue.ar,
          ),
        ]
          .filter(Boolean)
          .join('\n');
    return {
      id: i.id,
      exercise: ref,
      name,
      ...(description ? { description } : {}),
      ...(i.reps && !i.seconds ? { reps: reps(i.reps) } : {}),
      ...(rest !== null ? { restSec: rest } : {}),
      ...(typeof rir === 'number' ? { rir } : {}),
      ...(notes ? { notes } : {}),
      alternatives: i.alts.map((a) => refOf(a).ref),
      sets: i.sets.map((s) => ({ id: s.id, type: s.kind, load: s.load })),
    };
  };
  return {
    document: parseWorkoutDocumentV1({
      schema_version: 1,
      ...(program.note ? { notes: program.note } : {}),
      days: program.days.map((d) => ({
        id: d.id,
        kind: d.kind,
        ...(d.title ? { title: d.title } : {}),
        ...(d.note ? { notes: d.note } : {}),
        items: d.items.map((i) => item(i, d.items)),
      })),
    }),
    leftOut,
  };
}

export function fromStored(
  document: WorkoutDocumentV1,
  tongue?: Pick<Tongue, 'nameOf' | 'sidesOf'>,
): Program {
  return {
    note: document.notes ?? '',
    days: document.days.map((d) => {
      const mates = new Map<Id, string>();
      const items = d.items.map((i): Item => {
        const r = i.reps as StoredReps | undefined,
          ex = (i.exercise as WorkoutExerciseReference).identity_id;
        const sets: Item['sets'] = i.sets.map((s) => ({
          id: s.id,
          kind: s.type,
          load: s.load as Load,
        }));
        const base: Item = {
          id: i.id,
          ex,
          reps: r
            ? 'value' in r
              ? { min: r.value, max: r.value }
              : { min: r.min, max: r.max }
            : null,
          seconds: null,
          rir: typeof i.rir === 'number' ? i.rir : null,
          rest: typeof i.restSec === 'number' ? i.restSec : null,
          note: String(i.notes ?? ''),
          alts: (i.alternatives as WorkoutExerciseReference[]).map(
            (a) => a.identity_id,
          ),
          sets,
        };
        if (!tongue || !base.note) return base;
        const w = sets.filter((s) => s.kind === 'warmup').length;
        const h = hear(base.note, {
          reps: base.reps !== null,
          rir: base.rir !== null,
          rest: base.rest !== null,
          warm: w,
          work: sets.length - w,
        });
        if (h.mates !== undefined) mates.set(i.id, h.mates);
        const own = h.seconds ?? base.reps,
          same = (x: Range) =>
            own !== null && x.min === own.min && x.max === own.max;
        const each = (list: (Range | null)[] | undefined, n: number) => {
          const x = list?.[n];
          return x && !same(x) ? { reps: x } : {};
        };
        return {
          ...base,
          note: h.note,
          seconds: h.seconds ?? null,
          rir: h.rir ?? base.rir,
          rest: h.rest ?? base.rest,
          sets:
            h.warm || h.work
              ? sets.map((s, n) => ({
                  ...s,
                  ...(n < w ? each(h.warm, n) : each(h.work, n - w)),
                }))
              : sets,
          ...(h.tempo ? { tempo: h.tempo } : {}),
          ...(h.technique ? { technique: h.technique } : {}),
          ...(h.sides !== undefined && h.sides !== tongue.sidesOf(ex)
            ? { perSide: h.sides }
            : {}),
        };
      });
      return {
        id: d.id,
        kind: d.kind,
        title: String(d.title ?? ''),
        note: String(d.notes ?? ''),
        items: tongue ? joined(items, mates, tongue.nameOf) : items,
      };
    }),
  };
}
/** Neighbours that name each other are one superset again. One whose partner is gone stands alone. */
function joined(
  items: Item[],
  mates: ReadonlyMap<Id, string>,
  nameOf: Tongue['nameOf'],
): Item[] {
  if (!mates.size) return items;
  const out = [...items];
  for (let from = 0; from < out.length; from++) {
    let to = from;
    const says = (a: Item, b: Item) =>
      (mates.get(a.id) ?? '').split(' + ').includes(nameOf(b.ex));
    while (
      to + 1 < out.length &&
      says(out[from]!, out[to + 1]!) &&
      says(out[to + 1]!, out[from]!)
    )
      to++;
    if (to > from) {
      const group = `g-${out[from]!.id}`;
      for (let n = from; n <= to; n++) out[n] = { ...out[n]!, group };
      from = to;
    }
  }
  return out;
}
