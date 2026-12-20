/**
 * Deterministic height-budget pagination engine for LIFTER Digital Books.
 *
 * Page frame: 180 × 240 mm (3:4 portrait).
 * Inner body height:
 *   Pulse / Spectrum: 240 - 13 (top) - 17 (bottom) = 210 mm
 *   Elite:            240 - 16 (top) - 19 (bottom) = 205 mm
 *
 * Every day begins on a fresh page. When a day's meals or exercises exceed the
 * available height, it spills cleanly onto continuation pages that repeat the
 * day number, name, and "continued" label — preventing orphaned headings,
 * mid-meal splits, clipped content, or overflowing footers.
 */
import type {
  NutritionDayTypeData,
  NutritionMealData,
  WorkoutDayData,
  WorkoutExerciseData,
} from './types';

export type PaginationBudgets = {
  /** Usable inner page height in mm (210 for Pulse/Spectrum, 205 for Elite). */
  pageInnerMm: number;
  /** Height consumed by Day header + Meal distribution bar on page 1 of a day. */
  nutritionDayFirstHeaderMm: number;
  /** Height consumed by Continuation header on pages 2+ of a day. */
  nutritionDayContHeaderMm: number;
  /** Height consumed by Coach Notes section block (4-note 2×2 grid). */
  coachNotesMm: number;
  /** Workout Day header height on page 1 of a session. */
  workoutDayFirstHeaderMm: number;
  /** Workout continuation header height on pages 2+ of a dense session (9+ ex). */
  workoutDayContHeaderMm: number;
  /** Rest day band trailing after a training session. */
  restBandMm: number;
};

export const PULSE_BUDGETS: PaginationBudgets = {
  pageInnerMm: 210,
  nutritionDayFirstHeaderMm: 50,
  nutritionDayContHeaderMm: 14,
  coachNotesMm: 54,
  workoutDayFirstHeaderMm: 28,
  workoutDayContHeaderMm: 14,
  restBandMm: 16,
};

/** Estimate the rendered height (in mm) of a single meal card. */
export function estimateMealHeightMm(meal: NutritionMealData): number {
  let mm = 15; // card padding + header row
  if (meal.note && meal.note.trim().length > 0) {
    const lines = Math.max(1, Math.ceil(meal.note.length / 78));
    mm += 4 + lines * 4;
  }
  for (const item of meal.items) {
    const hasSub = Boolean(
      item.prepNote?.en || item.prepNote?.ar || item.originalNote,
    );
    mm += hasSub ? 9.5 : 7.5;
    for (const alt of item.alternatives) {
      const altSub = Boolean(alt.note?.en || alt.note?.ar);
      mm += altSub ? 7.5 : 6;
    }
  }
  return mm + 4; // bottom margin
}

/** Estimate the rendered height (in mm) of a single exercise row. */
export function estimateExerciseHeightMm(ex: WorkoutExerciseData): number {
  let mm = 15; // name + muscles + prescription baseline
  if (ex.subtitle) mm += 3.5;
  if (ex.description && ex.description.trim().length > 0) {
    mm += Math.max(1, Math.ceil(ex.description.length / 75)) * 3.8;
  }
  if (ex.coachingNote && ex.coachingNote.trim().length > 0) {
    mm += 3 + Math.max(1, Math.ceil(ex.coachingNote.length / 66)) * 3.9;
  }
  mm += ex.alternatives.length * 6;
  // Tall vertical stack of set checkboxes (6+ sets)
  const setHeight = ex.sets.length * 4.4 + 4;
  return Math.max(mm, setHeight) + 2;
}

export type NutritionDayPageSlice = {
  id: string;
  dayType: NutritionDayTypeData;
  /** 1-based section index matching the reference numbering (`02`, `03`, ...). */
  sectionNumber: number;
  continuation: boolean;
  meals: { meal: NutritionMealData; index: number }[];
  includeCoachNotes: boolean;
};

/**
 * Pack nutrition day types into deterministic pages, placing coach notes on
 * the final page when they fit (or on their own clean trailing page).
 */
export function paginateNutritionBook(
  dayTypes: readonly NutritionDayTypeData[],
  hasCoachNotes: boolean,
  budgets: PaginationBudgets = PULSE_BUDGETS,
): NutritionDayPageSlice[] {
  const pages: NutritionDayPageSlice[] = [];

  dayTypes.forEach((dayType, dayIdx) => {
    const sectionNumber = dayIdx + 2; // 01 is always Overview
    let current: NutritionDayPageSlice = {
      id: `day-${dayType.id}`,
      dayType,
      sectionNumber,
      continuation: false,
      meals: [],
      includeCoachNotes: false,
    };
    let usedMm = budgets.nutritionDayFirstHeaderMm;

    dayType.meals.forEach((meal, mealIdx) => {
      const est = estimateMealHeightMm(meal);
      if (current.meals.length > 0 && usedMm + est > budgets.pageInnerMm) {
        pages.push(current);
        current = {
          id: `day-${dayType.id}-p${pages.length + 1}`,
          dayType,
          sectionNumber,
          continuation: true,
          meals: [],
          includeCoachNotes: false,
        };
        usedMm = budgets.nutritionDayContHeaderMm;
      }
      current.meals.push({ meal, index: mealIdx + 1 });
      usedMm += est;
    });

    pages.push(current);

    // On the last day type, try tucking coach notes cleanly onto the final page.
    if (hasCoachNotes && dayIdx === dayTypes.length - 1) {
      if (usedMm + budgets.coachNotesMm <= budgets.pageInnerMm) {
        current.includeCoachNotes = true;
      } else {
        pages.push({
          id: 'coach-notes',
          dayType,
          sectionNumber,
          continuation: true,
          meals: [],
          includeCoachNotes: true,
        });
      }
    }
  });

  if (pages.length === 0 && hasCoachNotes) {
    // Edge case: no day types at all, keep notes visible safely.
  }

  return pages;
}

export type WorkoutSessionPageSlice = {
  id: string;
  day: WorkoutDayData;
  continuation: boolean;
  exercises: { exercise: WorkoutExerciseData; index: number }[];
  trailingRestDays: WorkoutDayData[];
};

/**
 * Pack workout sessions into deterministic pages.
 * Each training session starts on a fresh page; trailing rest days attach as
 * a compact band beneath the preceding session. Dense sessions (9+ exercises)
 * split cleanly onto continuation pages instead of clipping.
 */
export function paginateWorkoutBook(
  days: readonly WorkoutDayData[],
  budgets: PaginationBudgets = PULSE_BUDGETS,
): WorkoutSessionPageSlice[] {
  const pages: WorkoutSessionPageSlice[] = [];
  const sessions: { day: WorkoutDayData; restAfter: WorkoutDayData[] }[] = [];

  for (const day of days) {
    if (day.kind === 'session') {
      sessions.push({ day, restAfter: [] });
    } else if (sessions.length > 0) {
      sessions[sessions.length - 1]?.restAfter.push(day);
    }
  }

  for (const { day, restAfter } of sessions) {
    let current: WorkoutSessionPageSlice = {
      id: `session-${day.dayNumber}`,
      day,
      continuation: false,
      exercises: [],
      trailingRestDays: [],
    };
    let usedMm = budgets.workoutDayFirstHeaderMm;

    day.exercises.forEach((exercise, idx) => {
      const est = estimateExerciseHeightMm(exercise);
      if (current.exercises.length > 0 && usedMm + est > budgets.pageInnerMm) {
        pages.push(current);
        current = {
          id: `session-${day.dayNumber}-p${pages.length + 1}`,
          day,
          continuation: true,
          exercises: [],
          trailingRestDays: [],
        };
        usedMm = budgets.workoutDayContHeaderMm;
      }
      current.exercises.push({ exercise, index: idx + 1 });
      usedMm += est;
    });

    if (restAfter.length > 0) {
      if (usedMm + budgets.restBandMm <= budgets.pageInnerMm) {
        current.trailingRestDays = restAfter;
      } else {
        // Rare ultra-dense page: emit rest band on continuation page instead of clipping.
        pages.push(current);
        current = {
          id: `session-${day.dayNumber}-rest`,
          day,
          continuation: true,
          exercises: [],
          trailingRestDays: restAfter,
        };
      }
    }

    pages.push(current);
  }

  return pages;
}
