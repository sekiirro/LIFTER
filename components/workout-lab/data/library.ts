/* The exercises, seen the way this Lab needs them. Which ones there are, their names, muscles and numbers come from the
   database (`stock`). What the database has no field for yet, such as other names and movements, comes from the Exercise
   Library's own published records in lib/exercise-catalog. Until `stock` is called those records stand alone: that is
   the showcase. Unknown stays null: nothing is filled in. */
import data from '../../../lib/exercise-catalog/catalogue.json';
import { createIndex } from '../../../lib/exercise-catalog/search';
import type {
  Catalogue,
  Equipment,
  Exercise as Record_,
  Muscle,
  Region,
} from '../../../lib/exercise-catalog/types';
import type { Range } from '../../../lib/workout-lab/types';
import type { WorkoutExerciseReference } from '../../../lib/workout-planner/document';

export type { Equipment, Muscle };
export type Exercise = {
  id: string;
  key: string;
  version: number;
  en: string;
  ar: string;
  primary: Muscle;
  secondary: Muscle[];
  region: Region | null;
  /** The first one leads. */
  equip: Equipment;
  equipment: Equipment[];
  perSide: boolean;
  /** Prescribed in seconds. */
  timed: boolean;
  /** A stretch or a hold is never training volume. */
  counts: boolean;
  reps: Range | null;
  seconds: Range | null;
  rest: number | null;
  rir: number | number[] | null;
  sets: number | null;
};
const all = data as unknown as Catalogue;
export let CATALOGUE: Catalogue = {
  ...all,
  exercises: all.exercises.filter(
    (e) => !e.ask.length && e.state === 'active' && e.primary !== null,
  ),
};
const western = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const see = (e: Record_): Exercise => ({
  id: e.id,
  key: e.key,
  version: e.version,
  en: e.en,
  ar: western(e.ar ?? e.en),
  primary: e.primary!,
  secondary: e.secondary,
  region: e.region,
  equip: e.equipment[0] ?? 'other',
  equipment: e.equipment,
  perSide: e.perSide,
  counts: e.kind === 'strength',
  timed:
    e.kind !== 'strength' ||
    (e.defaults.seconds !== null && e.defaults.reps === null),
  reps: e.defaults.reps,
  seconds: e.defaults.seconds,
  rest: e.defaults.rest,
  sets: e.defaults.sets,
  rir: !e.defaults.rir.length
    ? null
    : e.defaults.rir.every((r) => r === e.defaults.rir[0])
      ? e.defaults.rir[0]!
      : e.defaults.rir,
});
/** What can be chosen. */
export let EXERCISES: Exercise[] = CATALOGUE.exercises.map(see);
/** What can be shown: the same, and whatever a plan still uses after it left the library. */
export let EXERCISE_BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
export let INDEX = createIndex(CATALOGUE);
const BY_NAME = new Map(EXERCISES.map((e) => [e.en, e]));
const KNOWN = {
  id: new Map(CATALOGUE.exercises.map((e) => [e.id, e])),
  name: new Map(CATALOGUE.exercises.map((e) => [e.en.toLowerCase(), e])),
};

/* ---- the workspace's own library ---- */
/** An exercise as the database tells it. */
export type StoredExercise = {
  id: string;
  scope: 'global' | 'workspace';
  version: number;
  overrideVersion: number;
  en: string;
  ar: string | null;
  primary: string;
  secondary: string[];
  equipment: string[];
  alternatives: string[];
  reps: Range | null;
  rest: number | null;
  rir: number | null;
  /** No longer in the library, still in a plan. */ gone?: boolean;
  /** What the database says beyond that, once it has a place for it. What it does not say, the published records do. */
  more?: Partial<
    Pick<
      Record_,
      'aliases' | 'movement' | 'traits' | 'region' | 'perSide' | 'kind'
    >
  > & { sets?: number | null; seconds?: Range | null; rir?: number[] };
};
let refs = new Map<string, WorkoutExerciseReference>();
/** What a plan writes down about an exercise it takes from the library. */
export const refOf = (id: string): WorkoutExerciseReference | null =>
  refs.get(id) ?? null;
/** A name, for something a plan has and nobody knows any more. */
export const stranger = (id: string, name: string): Exercise => ({
  id,
  key: `x:${id}`,
  version: 1,
  en: name,
  ar: name,
  primary: 'unknown' as Muscle,
  secondary: [],
  region: null,
  equip: 'other',
  equipment: [],
  perSide: false,
  timed: false,
  counts: false,
  reps: null,
  seconds: null,
  rest: null,
  rir: null,
  sets: null,
});

/** Puts the workspace's library in place of the published records. In the browser only, before the lab is made. */
export function stock(rows: readonly StoredExercise[], workspaceId: string) {
  const own: Catalogue['movements'] = {};
  const read = (x: StoredExercise): Record_ => {
    const m = x.more ?? {};
    const k =
      KNOWN.id.get(x.id) ??
      (x.scope === 'global' ? KNOWN.name.get(x.en.toLowerCase()) : undefined);
    /* A movement is what a search groups by. One nobody has named yet is a movement of its own. */
    const movement =
      m.movement && m.movement in all.movements
        ? m.movement
        : (k?.movement ?? `own:${x.id}`);
    if (movement === `own:${x.id}`)
      own[movement] = { en: x.en, ar: x.ar ?? x.en };
    const aliases = [
      ...(m.aliases ?? k?.aliases ?? []),
      ...[k?.en, k?.ar].filter(
        (n): n is string => Boolean(n) && n !== x.en && n !== x.ar,
      ),
    ];
    return {
      key: k?.key ?? x.id,
      id: x.id,
      version: x.version,
      en: x.en,
      ar: x.ar,
      aliases,
      movement,
      primary: x.primary as Muscle,
      secondary: x.secondary as Muscle[],
      region:
        m.region !== undefined
          ? m.region
          : k && k.primary === x.primary
            ? k.region
            : null,
      equipment: x.equipment as Equipment[],
      traits: m.traits ?? k?.traits ?? [],
      perSide: m.perSide ?? k?.perSide ?? false,
      kind: m.kind ?? k?.kind ?? 'strength',
      defaults: {
        sets: m.sets !== undefined ? m.sets : (k?.defaults.sets ?? null),
        reps: x.reps,
        seconds:
          m.seconds !== undefined ? m.seconds : (k?.defaults.seconds ?? null),
        rest: x.rest,
        rir: m.rir ?? (x.rir !== null ? [x.rir] : (k?.defaults.rir ?? [])),
      },
      alternatives: [],
      notes: null,
      video: null,
      state: x.gone ? 'archived' : 'active',
      ask: [],
      workspace: x.scope === 'workspace' ? workspaceId : null,
    };
  };
  const list = rows.map(read);
  /* The alternatives this workspace chose in its library stand first when an exercise is replaced. */
  const keys = new Map(list.map((e) => [e.id, e.key]));
  list.forEach((e, i) => {
    e.alternatives = rows[i]!.alternatives.flatMap((id) => keys.get(id) ?? []);
  });
  CATALOGUE = {
    ...all,
    movements: { ...all.movements, ...own },
    exercises: list.filter((e) => e.state === 'active' && e.primary),
  };
  EXERCISES = CATALOGUE.exercises.map(see);
  EXERCISE_BY_ID = new Map(list.map((e) => [e.id, see(e)]));
  INDEX = createIndex(CATALOGUE);
  refs = new Map(
    rows.map((x) => [
      x.id,
      x.scope === 'workspace'
        ? {
            source: 'workspace_private',
            identity_id: x.id,
            version: x.version,
            workspace_id: workspaceId,
          }
        : {
            source: 'global',
            identity_id: x.id,
            version: x.version,
            ...(x.overrideVersion > 0
              ? {
                  overrideVersion: x.overrideVersion,
                  overrideWorkspaceId: workspaceId,
                }
              : {}),
          },
    ]),
  );
}
/** Exercises of a plan that came later, such as another client's. What is known already stays. */
export function meet(more: Iterable<Exercise>) {
  for (const e of more)
    if (!EXERCISE_BY_ID.has(e.id)) EXERCISE_BY_ID.set(e.id, e);
}

/** Fixture helper: fails loudly when a sample plan names an exercise that does not exist. */
export function exerciseNamed(en: string): Exercise {
  const found = BY_NAME.get(en);
  if (!found) throw new Error(`Unknown sample exercise: ${en}`);
  return found;
}
