/**
 * Normalized, template-independent data contracts for the LIFTER Document Engine.
 * Templates NEVER touch Supabase, authorization, or raw database rows.
 */

export type DocumentKind = 'nutrition' | 'workout';
export type DocumentLocale = 'en' | 'ar';
export type DocumentTemplateId = 'pulse' | 'spectrum' | 'elite';
/** LIFTER's three designs, or the workspace's own, made from a PDF the Platform Owner uploaded. */
export type DocumentDesignId = DocumentTemplateId | 'own';
export type DocumentColorMode = 'workspace' | 'template' | 'custom';
export type DocumentLocaleMode = 'client' | 'en' | 'ar';

export type LocalizedText = {
  en: string;
  ar: string;
};

export type DocumentBrandTokens = {
  brand: string;
  brandHi: string;
  brandLo: string;
  brandSoft: string;
  brandInk: '#111111' | '#ffffff';
};

export type DocumentBrandInfo = {
  workspaceName: string;
  monogram: string;
  /** Optional safe same-origin or data: URI logo replacing monogram when enabled. */
  logoUrl?: string | null;
  accentHex: string;
  tokens: DocumentBrandTokens;
};

/** Which artwork a book was published with. Rows written before editions existed are the first one. */
export type DocumentEdition = 1 | 2;

export type DocumentSlotConfig = {
  /** Left out by configurations of version 1. */
  edition?: DocumentEdition;
  templateId: DocumentDesignId;
  colorMode: DocumentColorMode;
  accentColor: string | null;
  /** Which of the workspace's own designs. Only and always with `templateId: 'own'`. */
  artwork?: string;
};

export type ArtworkRole = 'cover' | 'opening' | 'inside' | 'last';
/** One page of an own design: a picture, and the clear space on it, on a page of 120 by 200. */
export type ArtworkPage = {
  role: ArtworkRole;
  src: string;
  /** From the left, from the top, how wide, how high. */
  area: readonly [number, number, number, number];
  /** What words on it are written in. */
  ink: 'dark' | 'light';
};
export type BookArtwork = { id: string; pages: readonly ArtworkPage[] };

export type DocumentConfig = {
  schemaVersion: 1 | 2;
  nutrition: DocumentSlotConfig;
  workout: DocumentSlotConfig;
  useWorkspaceLogo: boolean;
  showCover: boolean;
  localeMode: DocumentLocaleMode;
};

export type MacroTargets = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
};

export type NutritionAlternativeItem = {
  id: string;
  name: LocalizedText;
  quantityValue: string;
  unit: LocalizedText;
  note?: LocalizedText | null;
  macros: MacroTargets;
};

export type NutritionFoodRow = {
  id: string;
  name: LocalizedText;
  quantityValue: string;
  unit: LocalizedText;
  prepNote?: LocalizedText | null;
  /** Coach-original food note shown when client selected an alternative. */
  originalNote?: string | null;
  /** The same, in parts, so each language can say it. */
  original?: {
    name: LocalizedText;
    quantityValue: string;
    unit: LocalizedText;
  } | null;
  macros: MacroTargets;
  alternatives: NutritionAlternativeItem[];
};

export type NutritionMealData = {
  id: string;
  name: LocalizedText;
  timing?: LocalizedText | null;
  note?: string | null;
  recipeUrl?: string | null;
  trainingOnly?: boolean;
  totals: MacroTargets;
  items: NutritionFoodRow[];
};

export type NutritionDayTypeData = {
  id: string;
  kind: 'training' | 'rest' | 'custom';
  name: LocalizedText;
  /** 1-based day numbers using this day type (e.g. [1, 2, 4, 5]). */
  dayNumbers: number[];
  planned: MacroTargets;
  /** The day without the meals that are only for training days. Left out where there are none. */
  restPlanned?: MacroTargets;
  targets: MacroTargets | null;
  meals: NutritionMealData[];
  note?: string | null;
};

export type NutritionWeekSlot = {
  /** Always 1-based display number (1..N). */
  dayNumber: number;
  dayTypeId: string;
  kind: 'training' | 'rest' | 'custom';
  label: LocalizedText;
};

export type CoachNoteEntry = {
  title: LocalizedText;
  body: LocalizedText;
};

export type NutritionBookData = {
  kind: 'nutrition';
  structure: 'single_day' | 'seven_day' | 'cycle';
  title: LocalizedText;
  clientName?: string | null;
  coachName?: string | null;
  revisionLabel: string;
  issuedDate?: string | null;
  isSample?: boolean;
  dayTypes: NutritionDayTypeData[];
  weekSchedule: NutritionWeekSlot[];
  coachNotes: CoachNoteEntry[];
  rawNotes?: string | null;
};

export type MuscleCode =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'biceps'
  | 'triceps'
  | 'calves'
  | 'abs'
  | 'core'
  | 'forearms'
  | 'traps'
  | 'adductors'
  | 'abductors'
  | (string & {});

export type WorkoutAlternativeData = {
  name: string;
  note?: LocalizedText | null;
  videoUrl?: string | null;
};

export type WorkoutExerciseLoad =
  | { mode: 'bodyweight' }
  | { mode: 'added_weight' | 'assisted'; value: string; unit: 'kg' | 'lb' };

export type WorkoutSetData = {
  type: 'warmup' | 'working';
  load: WorkoutExerciseLoad;
};

export type WorkoutExerciseData = {
  id: string;
  /** Exercise names stay English per FR-018. */
  name: string;
  subtitle?: LocalizedText | null;
  description?: string | null;
  primaryMuscle?: MuscleCode | null;
  secondaryMuscles: MuscleCode[];
  sets: WorkoutSetData[];
  workingSetsCount: number;
  repsLabel: string;
  rir?: number | null;
  restSec?: number | null;
  coachingNote?: string | null;
  videoUrl?: string | null;
  alternatives: WorkoutAlternativeData[];
};

export type WorkoutDayData = {
  /** Always 1-based display number (1..N). */
  dayNumber: number;
  kind: 'session' | 'rest';
  title: LocalizedText;
  shortLabel?: LocalizedText | null;
  notes?: string | null;
  exercises: WorkoutExerciseData[];
  workingSets: number;
  exerciseCount: number;
};

export type MuscleSetEntry = {
  code: MuscleCode;
  sets: number;
};

export type WorkoutBookData = {
  kind: 'workout';
  title: LocalizedText;
  weeksLabel?: LocalizedText | null;
  clientName?: string | null;
  coachName?: string | null;
  revisionLabel: string;
  issuedDate?: string | null;
  isSample?: boolean;
  days: WorkoutDayData[];
  muscleSets: MuscleSetEntry[];
  totalWorkingSets: number;
  programNotes: CoachNoteEntry[];
  rawPlanNotes?: string | null;
  rawDocumentNotes?: string | null;
};

export type DocumentData = NutritionBookData | WorkoutBookData;
