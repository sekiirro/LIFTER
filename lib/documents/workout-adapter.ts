/**
 * Adapts LIFTER's real `WorkoutExportPayload` into the template-independent
 * `WorkoutBookData` contract.
 *
 * Strictly preserves FR-018:
 * - Exercise names stay English
 * - Video URLs remain live-resolved & sanitized (`http:` / `https:` only)
 * - NEVER invents Tempo, RPE, supersets, dropsets, or exercise images
 * - Primary muscle sets are counted ONCE (secondary muscles never double-counted)
 */
import type {
  WorkoutExportPayload,
  WorkoutExportReps,
} from '../workout-planner/export-payload';
import { fmtPad2 } from './localization';
import { sanitizeDocumentUrl } from './validation';
import type {
  CoachNoteEntry,
  DocumentEdition,
  LocalizedText,
  MuscleCode,
  MuscleSetEntry,
  WorkoutBookData,
  WorkoutDayData,
  WorkoutExerciseData,
} from './types';

function formatReps(reps: WorkoutExportReps | undefined): string {
  if (!reps) return '—';
  if ('value' in reps) return String(reps.value);
  return `${reps.min}–${reps.max}`;
}

export type WorkoutExerciseMuscleHint = {
  primaryMuscle?: MuscleCode | null;
  secondaryMuscles?: MuscleCode[];
};

export function adaptWorkoutPayload(
  payload: WorkoutExportPayload,
  metadata?: {
    clientName?: string | null;
    coachName?: string | null;
    issuedDate?: string | null;
    revisionNumber?: number | null;
    edition?: DocumentEdition;
    /** Optional live muscle taxonomy keyed by exercise name when caller provides it. */
    muscleHints?: Record<string, WorkoutExerciseMuscleHint>;
  },
): WorkoutBookData {
  const muscleCounts = new Map<MuscleCode, number>();
  let totalWorkingSets = 0;

  const days: WorkoutDayData[] = payload.days.map((day, idx) => {
    const dayNumber = idx + 1;
    if (day.kind === 'rest') {
      return {
        dayNumber,
        kind: 'rest',
        title: {
          en: day.title || `Day ${dayNumber}`,
          ar: day.title || `يوم ${dayNumber}`,
        },
        shortLabel: { en: 'Rest', ar: 'راحة' },
        notes: day.notes ?? null,
        exercises: [],
        workingSets: 0,
        exerciseCount: 0,
      };
    }

    let dayWorkingSets = 0;
    const exercises: WorkoutExerciseData[] = day.items.map((item, exIdx) => {
      const workingSetsCount = item.sets.filter(
        (s) => s.type === 'working',
      ).length;
      dayWorkingSets += workingSetsCount;
      totalWorkingSets += workingSetsCount;

      const hint = metadata?.muscleHints?.[item.name];
      const primaryMuscle = hint?.primaryMuscle ?? null;
      const secondaryMuscles = hint?.secondaryMuscles ?? [];
      if (primaryMuscle && workingSetsCount > 0) {
        muscleCounts.set(
          primaryMuscle,
          (muscleCounts.get(primaryMuscle) ?? 0) + workingSetsCount,
        );
      }

      return {
        id: `d${dayNumber}-e${exIdx + 1}`,
        name: item.name,
        description: item.description ?? null,
        primaryMuscle,
        secondaryMuscles,
        sets: item.sets.map((s) => ({ type: s.type, load: s.load })),
        workingSetsCount,
        repsLabel: formatReps(item.reps),
        rir: item.rir ?? null,
        restSec: item.restSec ?? null,
        coachingNote: item.notes ?? null,
        videoUrl: sanitizeDocumentUrl(item.videoUrl),
        alternatives: item.alternatives.map((alt) => ({
          name: alt.name,
          videoUrl: sanitizeDocumentUrl(alt.videoUrl),
        })),
      };
    });

    const fallbackTitle = `Day ${dayNumber}`;
    return {
      dayNumber,
      kind: 'session',
      title: {
        en: day.title || fallbackTitle,
        ar: day.title || `اليوم ${dayNumber}`,
      },
      shortLabel: {
        en: day.title || fallbackTitle,
        ar: day.title || `اليوم ${dayNumber}`,
      },
      notes: day.notes ?? null,
      exercises,
      workingSets: dayWorkingSets,
      exerciseCount: exercises.length,
    };
  });

  const muscleSets: MuscleSetEntry[] = [...muscleCounts.entries()]
    .map(([code, sets]) => ({ code, sets }))
    .sort((a, b) => b.sets - a.sets);

  const programNotes: CoachNoteEntry[] = [];
  if (payload.planNotes && payload.planNotes.trim().length > 0) {
    programNotes.push({
      title: { en: 'Plan notes', ar: 'ملاحظات الخطة' },
      body: { en: payload.planNotes.trim(), ar: payload.planNotes.trim() },
    });
  }
  if (
    payload.documentNotes &&
    payload.documentNotes.trim().length > 0 &&
    payload.documentNotes.trim() !== payload.planNotes?.trim()
  ) {
    programNotes.push({
      title: { en: 'Program notes', ar: 'ملاحظات البرنامج' },
      body: {
        en: payload.documentNotes.trim(),
        ar: payload.documentNotes.trim(),
      },
    });
  }

  const parsedRev =
    metadata?.revisionNumber ??
    (Number.isFinite(Number(payload.planIdentity))
      ? Number(payload.planIdentity)
      : null);

  /* A plan nobody named is called what it is. Books published before keep the word they had. */
  const name = payload.planTitle?.trim();
  const first = metadata?.edition === 1;
  const title: LocalizedText = {
    en: name || (first ? 'Plan' : 'Training plan'),
    ar: name || (first ? 'البرنامج' : 'خطة التمرين'),
  };

  return {
    kind: 'workout',
    title,
    clientName: metadata?.clientName ?? null,
    coachName: metadata?.coachName ?? null,
    revisionLabel:
      parsedRev !== null ? fmtPad2(parsedRev) : payload.planIdentity || '01',
    issuedDate: metadata?.issuedDate ?? null,
    isSample: false,
    days,
    muscleSets,
    totalWorkingSets,
    programNotes,
    rawPlanNotes: payload.planNotes ?? null,
    rawDocumentNotes: payload.documentNotes ?? null,
  };
}
