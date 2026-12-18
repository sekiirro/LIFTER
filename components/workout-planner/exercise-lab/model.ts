/* Adapter between the stored workout document (schema v1) and the Exercise Lab view model. Pure. */
import {
  parseWorkoutDocumentV1,
  type WorkoutDocumentV1,
  type WorkoutExerciseReference,
} from '../../../lib/workout-planner/document';
import { isValidReps } from '../../../lib/workout-planner/entry-prescriptions';

export type LabLibraryEntry = {
  id: string;
  name: string;
  muscle: string;
  equip: string[];
  video: string | null;
  cues: string | null;
  ref: WorkoutExerciseReference;
};

export type LabAlternative = {
  name: string;
  muscle: string;
  ref: WorkoutExerciseReference;
};

type RawItem = WorkoutDocumentV1['days'][number]['items'][number];

export type LabExercise = {
  id: string;
  name: string;
  muscle: string;
  warm: number;
  sets: number;
  reps: string;
  rir: number | '';
  rest: number | '';
  note: string;
  alts: LabAlternative[];
  open: boolean;
  ref: WorkoutExerciseReference;
  raw?: RawItem;
};

export type LabDay = {
  id: string;
  name: string;
  rest: boolean;
  ex: LabExercise[];
  notes: string;
};

export function parseRepsText(text: string) {
  const match = /^\s*(\d{1,3})(?:\s*[-–—]\s*(\d{1,3}))?\s*$/.exec(text);
  if (!match) return null;
  const reps = match[2]
    ? { min: Number(match[1]), max: Number(match[2]) }
    : { value: Number(match[1]) };
  return isValidReps(reps) ? reps : null;
}

function repsText(reps: unknown) {
  if (!reps || typeof reps !== 'object') return '';
  const r = reps as { value?: number; min?: number; max?: number };
  return r.value !== undefined ? String(r.value) : `${r.min}–${r.max}`;
}

const refKey = (r: WorkoutExerciseReference) => `${r.source}:${r.identity_id}`;

export function fromDocument(
  document: WorkoutDocumentV1,
  library: LabLibraryEntry[],
): { days: LabDay[]; notes: string } {
  const byId = new Map(library.map((entry) => [entry.id, entry]));
  const byKey = new Map(library.map((entry) => [refKey(entry.ref), entry]));
  const days = document.days.map((day) => ({
    id: day.id,
    name: String(day.title ?? ''),
    rest: day.kind === 'rest',
    notes: String(day.notes ?? ''),
    ex: day.items.map((item): LabExercise => {
      const ref = item.exercise as WorkoutExerciseReference;
      const entry = byId.get(ref.identity_id);
      return {
        id: item.id,
        name: String(item.name),
        muscle: entry?.muscle ?? '',
        warm: item.sets.filter((s) => s.type === 'warmup').length,
        sets: item.sets.filter((s) => s.type === 'working').length,
        reps: repsText(item.reps),
        rir: typeof item.rir === 'number' ? item.rir : '',
        rest: typeof item.restSec === 'number' ? item.restSec : '',
        note: String(item.notes ?? ''),
        alts: (item.alternatives as WorkoutExerciseReference[]).map((alt) => {
          const found = byKey.get(refKey(alt));
          return {
            ref: alt,
            name: found?.name ?? '—',
            muscle: found?.muscle ?? '',
          };
        }),
        open: false,
        ref,
        raw: item,
      };
    }),
  }));
  return { days, notes: String(document.notes ?? '') };
}

/** Keeps each stored set (and its load); only trims or appends to match the counts. */
function setsFor(exercise: LabExercise, newId: () => string) {
  const stored = exercise.raw?.sets ?? [];
  const warm = stored.filter((s) => s.type === 'warmup');
  const working = stored.filter((s) => s.type === 'working');
  if (warm.length === exercise.warm && working.length === exercise.sets)
    return stored;
  const fit = (have: typeof stored, want: number, type: 'warmup' | 'working') =>
    Array.from(
      { length: want },
      (_, i) =>
        have[i] ?? {
          id: newId(),
          type,
          load: structuredClone(have.at(-1)?.load ?? { mode: 'bodyweight' }),
        },
    );
  return [
    ...fit(warm, exercise.warm, 'warmup'),
    ...fit(working, exercise.sets, 'working'),
  ];
}

export function toDocument(
  plan: { days: LabDay[]; notes: string },
  newId: () => string = () => crypto.randomUUID(),
): WorkoutDocumentV1 {
  const document = {
    schema_version: 1 as const,
    ...(plan.notes ? { notes: plan.notes } : {}),
    days: plan.days.map((day) => ({
      id: day.id,
      kind: day.rest ? ('rest' as const) : ('session' as const),
      ...(day.name ? { title: day.name } : {}),
      ...(day.notes ? { notes: day.notes } : {}),
      items: day.ex.map((exercise) => {
        const item: Record<string, unknown> = {
          ...exercise.raw,
          id: exercise.id,
          exercise: exercise.ref,
          name: exercise.name,
          alternatives: exercise.alts.map((alt) => alt.ref),
          sets: setsFor(exercise, newId),
        };
        const reps = parseRepsText(exercise.reps);
        if (reps) item.reps = reps;
        if (exercise.rir === '') delete item.rir;
        else item.rir = exercise.rir;
        if (exercise.rest === '') delete item.restSec;
        else item.restSec = exercise.rest;
        if (exercise.note) item.notes = exercise.note;
        else delete item.notes;
        return item as RawItem;
      }),
    })),
  };
  return parseWorkoutDocumentV1(document);
}
