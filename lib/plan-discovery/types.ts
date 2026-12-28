/**
 * Plan discovery: one search engine for saved nutrition templates and existing client plans.
 * Pure and deterministic. No AI, no network, no database access in this folder, except `*.server.ts`.
 */
import type { Macros } from '../nutrition-lab/types';

export type Source = 'templates' | 'clients';

/** Set by a coach, or taken from the client's recorded goal. Never worked out from calories. */
export type Goal = 'cut' | 'bulk' | 'maintain' | 'recomp';

export type NumberField =
  'kcal' | 'protein' | 'carbs' | 'fat' | 'meals' | 'days';
export type NumberOp =
  'about' | 'exact' | 'lt' | 'lte' | 'gt' | 'gte' | 'between';
export type Trait =
  'high-protein' | 'low-carb' | 'training-meals' | 'alternatives' | 'favourite';

export type NumberCondition = {
  kind: 'number';
  field: NumberField;
  op: NumberOp;
  value: number;
  /** Upper end for `between`. */
  max?: number;
  /** The coach wrote their own tolerance: 1800 ± 50. */
  within?: number;
  /** "حوالي 1800": the coach already said near is fine, so the wide band is in. */
  loose?: true;
};
export type Condition =
  | NumberCondition
  | { kind: 'goal'; goal: Goal | null }
  | { kind: 'trait'; trait: Trait }
  | { kind: 'tag'; tag: string }
  | { kind: 'food'; food: string; exclude: boolean }
  | { kind: 'target' }
  | { kind: 'text'; text: string };

/** A piece of what the coach wrote, exactly where they wrote it. */
export type Part = {
  start: number;
  end: number;
  condition: Condition;
  /** The words did not say which measure this is, so it is a guess the coach can change. */
  assumed?: true;
  /** What the engine read when the spelling was off. */
  read?: string;
};
export type Query = { text: string; parts: Part[] };

/** One meal as a drawing needs it: where it sits in the day, how much it weighs, and what is on the plate. */
export type Plate = {
  id: string;
  name: { ar: string; en: string };
  slot: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'training' | 'suhoor';
  all: Macros;
  /** Food ids in the order they were written; names live in `VersionFacts.foods`. */
  foods: string[];
  trainingOnly?: true;
};
export type DayFacts = {
  /** Missing on facts saved before plates existed, and when a food can no longer be read. */
  plates?: Plate[];
  /** 0-based position in the plan. */
  index: number;
  name: { ar: string; en: string } | null;
  all: Macros;
  meals: number;
  /** Without the meals marked for training days. */
  rest: (Macros & { meals: number }) | null;
};
export type FoodFact = {
  id: string;
  ar: string;
  en: string;
  /** What a coach calls it in one breath: "رايس كيك", "فراخ". From the catalogue's food family. */
  short: { ar: string; en: string };
  /** Extra search words: aliases and brand. */
  words?: string[];
  /** Appears only among the alternatives, so the client may never eat it. */
  onlyAlternative: boolean;
};
/** Everything search needs about one immutable version. Worked out once, never stale. */
export type VersionFacts = {
  version: number;
  at: string;
  days: DayFacts[];
  /** Mean of the days. Equal to the only day when there is one. */
  average: Macros;
  foods: FoodFact[];
  alternatives: boolean;
  /** Foods whose exact version can no longer be read: totals are then unknown, not zero. */
  unreadable: number;
};
export type PlanEntry = {
  id: string;
  source: Source;
  name: string;
  client?: { id: string; name: string };
  coach?: string;
  goal: Goal | null;
  tags: string[];
  favourite: boolean;
  archived: boolean;
  /** Revision of a template's goal and tags. A change made against an older one is refused, not merged. */
  rev?: number;
  uses: number;
  usedAt: string | null;
  /** Newest first. Templates carry the current version, client plans every published one. */
  versions: VersionFacts[];
};

/** Which figure of the plan met the number: the whole day, the rest day, one day, or the mean. */
export type Which =
  | { kind: 'day' }
  | { kind: 'training' }
  | { kind: 'rest' }
  | { kind: 'average' }
  | { kind: 'one-day'; index: number };
export type NumberMatch = {
  field: NumberField;
  value: number;
  /** Plan minus what was asked. Zero for strict conditions. */
  diff: number;
  which: Which;
};
/** Why a plan that did not meet every word is still worth naming. Each group is labelled on screen. */
export type Match = {
  entry: PlanEntry;
  version: VersionFacts;
  numbers: NumberMatch[];
  /** The food asked to leave out is still offered as an alternative. */
  excludedInAlternatives: string[];
  /** Strict limits only: the first day that breaks it. */
  brokenBy?: { field: NumberField; value: number; which: Which };
};
export type SearchResult = {
  /** Meets every word. Numbers are near what was asked, strict limits are kept on every day. */
  matches: Match[];
  /** One step further out on the numbers. */
  wider: Match[];
  /** Meets everything except the goal, because nobody has given it one yet. */
  noGoal: Match[];
  /** The number is in the plan's name, but the food adds up to something else. */
  byName: Match[];
  /** Keeps the strict limit on some days only. */
  someDays: Match[];
};
