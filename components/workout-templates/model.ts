/* A saved template as the server reads it, and the short form the Exercise Lab hands to the window that gives it to a client. */
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';

export type TemplateRecord = {
  id: string;
  version: number;
  title: string;
  updatedAt: string;
  document: WorkoutDocumentV1;
};

export type DayExercise = {
  id: string;
  name: string;
  muscle: string | null;
  sets: number;
};

export type Day = {
  id: string;
  name: string;
  rest: boolean;
  /** Working sets only; warm-up sets are never counted. */
  sets: number;
  exercises: DayExercise[];
};

export type Template = {
  id: string;
  version: number;
  title: string;
  updatedAt: string;
  notes: string;
  days: Day[];
  trainingDays: number;
  restDays: number;
  exerciseCount: number;
  sets: number;
  /** Working sets by primary muscle, largest first. */
  muscles: { code: string; sets: number }[];
  /** Working sets whose exercise has no known primary muscle. */
  unclassified: number;
};
