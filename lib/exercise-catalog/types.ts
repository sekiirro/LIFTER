/**
 * The exercise catalogue contract, v1. Shared by the Exercise Library (owner of it) and the Exercise Lab.
 * Plain TypeScript, no dependencies, so either side can import it or run it in a test.
 *
 * `null` always means "not known". It is never 0 and never a guess.
 */
export const MUSCLES = [
  'chest',
  'front_delts',
  'side_delts',
  'rear_delts',
  'traps',
  'upper_back',
  'lats',
  'spinal_erectors',
  'biceps',
  'triceps',
  'forearms',
  'abs',
  'glutes',
  'abductors',
  'adductors',
  'quads',
  'hamstrings',
  'calves',
] as const;
export type Muscle = (typeof MUSCLES)[number];

export const EQUIPMENT = [
  'dumbbell',
  'barbell',
  'cable',
  'machine',
  'smith_machine',
  'bodyweight',
  'kettlebell',
  'resistance_band',
  'suspension_trainer',
  'other',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const REGIONS = [
  'upper_chest',
  'mid_chest',
  'lower_chest',
  'long_head',
  'lower_abs',
  'obliques',
  'gastrocnemius',
  'soleus',
] as const;
export type Region = (typeof REGIONS)[number];

export type Range = { min: number; max: number };

/** What the library hands over when an exercise is added. A snapshot: later edits here never reach a plan. */
export type Prescription = {
  sets: number | null;
  reps: Range | null;
  /** Timed work. Never the rest. */
  seconds: Range | null;
  /** One value per set, in order, as it was prescribed. Empty = not known. One value = every set. */
  rir: number[];
  /** Seconds between sets of this exercise. */
  rest: number | null;
};

/** Why a record is still private to the Platform Owner. */
export type Question = {
  code: 'equipment' | 'same_as' | 'muscle' | 'muscle_missing' | 'setup';
  en: string;
  ar: string;
  options?: Equipment[];
  /** The record it may repeat. */
  other?: string;
  muscle?: { en: string; ar: string };
};

export type Exercise = {
  /** Stable key of the owner's seed. Records created later use their id. */
  key: string;
  id: string;
  version: number;
  en: string;
  ar: string | null;
  /** Other names in either script. */
  aliases: string[];
  /** The movement it is a variant of (MOVEMENTS). */
  movement: string;
  primary: Muscle | null;
  secondary: Muscle[];
  region: Region | null;
  /** The first one leads. */
  equipment: Equipment[];
  /** The words that separate it from its siblings (TRAITS). */
  traits: string[];
  /** Each side works alone: counts twice in time, once in volume. */
  perSide: boolean;
  /** Stretches and holds never count as training volume. */
  kind: 'strength' | 'stretch' | 'hold';
  defaults: Prescription;
  alternatives: string[];
  notes: string | null;
  video: string | null;
  state: 'active' | 'archived';
  /** Open questions. A record with any is never shown outside the owner's queue. */
  ask: Question[];
  /** Set when the record belongs to one workspace only. */
  workspace: string | null;
};

export type Localized = { en: string; ar: string };
export type Locale = 'en' | 'ar';

export type Catalogue = {
  exercises: Exercise[];
  movements: Record<string, Localized>;
  traits: Record<string, Localized & { axis: string }>;
};
