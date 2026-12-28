/**
 * Shared contract between the Nutrition Lab interface, its pure engine and its server side.
 * Owned by the Nutrition Lab lead: change it only by agreement, both sides compile against it.
 */
import type { NutritionQuantity } from '../plans/nutrition/types';

export type FoodState = 'raw' | 'cooked' | 'dry' | 'drained' | 'ready';

export type FoodGroup =
  | 'poultry'
  | 'red-meat'
  | 'processed-meat'
  | 'fish'
  | 'seafood'
  | 'egg'
  | 'milk'
  | 'yogurt'
  | 'cheese'
  | 'legume'
  | 'protein-supplement'
  | 'rice-grain'
  | 'pasta'
  | 'bread'
  | 'cereal'
  | 'starchy-veg'
  | 'vegetable'
  | 'fruit'
  | 'dried-fruit'
  | 'nut-seed'
  | 'oil-fat'
  | 'snack'
  | 'sweet'
  | 'sauce'
  | 'beverage'
  | 'dish';

export type Macros = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
};

/** One food as the lab sees it. Values are per 100 of `basis`, exactly as recorded. */
export type LabFood = {
  id: string;
  version: number;
  /** Stable catalogue slug, null for foods a coach added by hand. */
  slug: string | null;
  names: { ar: string; en: string };
  aliases: string[];
  brand: { ar: string; en: string } | null;
  /** null when nobody classified the food yet: never guessed, never suggested automatically. */
  group: FoodGroup | null;
  family: string | null;
  state: FoodState;
  basis: 'g' | 'ml';
  per100: Macros & { fiber: number | null };
  servings: {
    unitKey: string;
    ar: string;
    en: string;
    quantity: number;
  }[];
  practical: {
    step: number;
    min: number;
    typical: number;
    max: number;
  } | null;
  contains: Partial<
    Record<
      | 'milk'
      | 'egg'
      | 'gluten'
      | 'fish'
      | 'shellfish'
      | 'peanut'
      | 'treeNut'
      | 'soy'
      | 'sesame',
      'yes' | 'no' | 'unknown'
    >
  > | null;
  diet: {
    pork: boolean;
    alcohol: boolean;
    vegetarian: boolean;
    vegan: boolean;
  } | null;
  popularity: 1 | 2 | 3 | null;
  /** `estimated`: the values depend on a recipe, and the coach is told so. Hidden foods never reach the lab. */
  trust: 'verified' | 'estimated';
  /** What the coach should know about the values, or null. */
  note: { ar: string; en: string } | null;
  /** How often coaches reach for it, 0 to 100. It only orders results. */
  weight: number;
  /** Shown only when it is asked for by name. */
  exact: boolean;
  /** Flavours of one product share a line: search shows one of them until a flavour is written. */
  line: string | null;
  origin: 'usda' | 'egypt-nni' | 'database' | 'manufacturer' | 'label' | null;
};

export type LabCatalogue = { version: string; foods: LabFood[] };

/** This coach's own recent use, from their own plans in this workspace. Never names a client. */
export type LabMemory = {
  foods: {
    foodId: string;
    quantity: NutritionQuantity;
    uses: number;
    lastUsedAt: string;
  }[];
  meals: {
    name: { ar: string; en: string };
    items: {
      foodId: string;
      foodVersion: number;
      quantity: NutritionQuantity;
    }[];
    usedAt: string;
  }[];
};

export type RmrEquation =
  'mifflin' | 'ten-haaf' | 'cunningham-1991' | 'cunningham-1980' | 'harris';
export type GoalKind =
  'maintain' | 'recomp' | 'cut' | 'cut-hard' | 'bulk' | 'percent' | 'manual';

/** A coach's own defaults. They fill an empty calculator; they never change a saved plan. */
export type CalculatorPreset = {
  equation: RmrEquation;
  activityMethod: 'split' | 'multiplier';
  protein: { basis: 'weight' | 'lean'; perKg: number };
  fat: { basis: 'weight' | 'percent'; value: number };
  goals: Partial<
    Record<GoalKind, { mode: 'pace' | 'percent' | 'kcal'; value: number }>
  >;
};

export type CoachNutritionSettings = {
  preset: CalculatorPreset | null;
  /** Saved swap sets, by food id: the coach's own replacements. */
  swaps: Record<string, string[]>;
  favourites: string[];
  quickActions: string[];
  singleKeys: boolean;
  /** Keys the coach changed, by command. null: that command has none. */
  keys?: Record<string, string | null>;
};

/** One fact about the client, with where it came from. */
export type ProfileFact<T> = {
  value: T;
  source: 'intake' | 'checkin' | 'profile';
  /** ISO date the client gave it. */
  at: string;
} | null;

/** Everything the lab needs from the client in one recorded read. Text is shown as written. */
export type ClientNutritionProfile = {
  assignmentId: string | null;
  formTitle: string | null;
  submittedAt: string | null;
  sex: ProfileFact<'male' | 'female'>;
  dateOfBirth: ProfileFact<string>;
  ageYears: ProfileFact<number>;
  heightCm: ProfileFact<number>;
  weightKg: ProfileFact<number>;
  /** Newer weights than the intake one, newest first, only from questions mapped as body weight. */
  laterWeights: { kg: number; at: string }[];
  goal: ProfileFact<
    'cutting' | 'extreme_cutting' | 'muscle_gain' | 'recomposition'
  >;
  clientGoalType: ProfileFact<'fat_loss' | 'muscle_gain' | 'maintenance'>;
  dailyActivity: ProfileFact<'sedentary' | 'light' | 'moderate' | 'high'>;
  /** Wishes, not confirmed habits: the form asks what the client would like. */
  wantedTrainingDays: ProfileFact<number>;
  sessionMinutes: ProfileFact<number>;
  otherSport: ProfileFact<string>;
  /** Picture choice, for example 20 for "male-20". An estimate, never a measurement. */
  bodyFatPicture: ProfileFact<number>;
  mealCount: ProfileFact<number>;
  trainingTiming: ProfileFact<string>;
  weighing: ProfileFact<string>;
  hunger: ProfileFact<number>;
  budget: ProfileFact<'low' | 'medium' | 'high'>;
  /** Foods the client ticked as affordable, as readable labels. */
  budgetFoods: { ar: string; en: string }[];
  liked: { foodId: string | null; label: string }[];
  disliked: { foodId: string | null; label: string }[];
  allergies: ProfileFact<string>;
  medication: ProfileFact<string>;
  chronic: ProfileFact<string>;
  job: ProfileFact<string>;
  typicalDay: ProfileFact<string>;
};

export type PublishBlocker =
  | 'no_subscription'
  | 'intake_required'
  | 'empty_plan'
  | 'client_inactive'
  | 'not_permitted';
