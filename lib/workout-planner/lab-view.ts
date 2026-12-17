import type { WorkoutDocumentV1 } from './document';
import { isValidReps, isValidRestSec, isValidRir } from './entry-prescriptions';

/**
 * Display-only shaping for the Workout Lab (S92 P07). The document itself is
 * always parsed and mutated through lib/workout-planner/document.ts; these
 * helpers only count what the document already contains and filter the
 * exercise options a coach can pick from. Nothing here is persisted.
 */

export type WorkoutCounts = {
  /** Training days. */
  sessions: number;
  rest: number;
  /** Exercises on training days. */
  exercises: number;
  /** Working sets (warm-ups excluded, matching volume.ts). */
  workingSets: number;
  warmupSets: number;
};

export function summarizeWorkoutDay(
  day: WorkoutDocumentV1['days'][number],
): Pick<WorkoutCounts, 'exercises' | 'workingSets' | 'warmupSets'> {
  if (day.kind !== 'session')
    return { exercises: 0, workingSets: 0, warmupSets: 0 };
  let workingSets = 0;
  let warmupSets = 0;
  for (const item of day.items)
    for (const set of item.sets)
      if (set.type === 'working') workingSets += 1;
      else warmupSets += 1;
  return { exercises: day.items.length, workingSets, warmupSets };
}

export function summarizeWorkoutPlan(
  document: WorkoutDocumentV1,
): WorkoutCounts {
  const total: WorkoutCounts = {
    sessions: 0,
    rest: 0,
    exercises: 0,
    workingSets: 0,
    warmupSets: 0,
  };
  for (const day of document.days) {
    if (day.kind === 'session') total.sessions += 1;
    else total.rest += 1;
    const part = summarizeWorkoutDay(day);
    total.exercises += part.exercises;
    total.workingSets += part.workingSets;
    total.warmupSets += part.warmupSets;
  }
  return total;
}

/** Case-insensitive match on the exercise label; empty query keeps all. */
export function filterExerciseOptions<T extends { label: string }>(
  options: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return [...options];
  return options.filter((option) =>
    option.label.toLocaleLowerCase().includes(needle),
  );
}

export type PrescriptionField = 'reps' | 'rest' | 'rir' | 'load';

/** Parse a whole-number text field; empty and non-integer text are NaN. */
function wholeNumber(raw: string): number {
  return /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN;
}

export type RepsDraft =
  | { mode: 'fixed'; value: string }
  | { mode: 'range'; min: string; max: string };

/** Valid reps object for a draft, or null when it breaks the document rules. */
export function parseRepsDraft(
  draft: RepsDraft,
): { value: number } | { min: number; max: number } | null {
  const reps =
    draft.mode === 'fixed'
      ? { value: wholeNumber(draft.value) }
      : { min: wholeNumber(draft.min), max: wholeNumber(draft.max) };
  return isValidReps(reps) ? reps : null;
}

/** Empty text clears the field (undefined); invalid text is null. */
export function parseRestDraft(raw: string): number | undefined | null {
  if (raw.trim() === '') return undefined;
  const value = wholeNumber(raw);
  return isValidRestSec(value) ? value : null;
}

export function parseRirDraft(raw: string): number | undefined | null {
  if (raw.trim() === '') return undefined;
  const value = wholeNumber(raw);
  return isValidRir(value) ? value : null;
}

/** Positive decimal in the document's DECIMAL shape (no leading zeros, no sign). */
export function isValidLoadText(raw: string): boolean {
  return /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw) && Number(raw) > 0;
}
