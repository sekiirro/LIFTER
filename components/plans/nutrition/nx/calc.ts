/**
 * What the calculator knows, what it assumes and what is missing. Pure: the panel only draws it.
 *
 * Every value has three possible owners, always in this order: what the coach typed for this client, what the client
 * gave, and nothing. What the client gave fills the field by itself; it is never copied, so putting it back is only
 * forgetting what was typed.
 */
import {
  bmi,
  dayFactor,
  deficitShare,
  DEFAULT_GOALS,
  DEFAULT_PRESET,
  equationStatus,
  goalDelta,
  goalViews,
  guards,
  leanMass,
  LIFE,
  restingEnergy,
  splitMacros,
  targetFor,
  TRAINING_MET,
  trainingShare,
  weightForGrams,
  type Activity,
  type Body,
  type DailyActivity,
  type GoalSetting,
  type Guard,
  type Sex,
} from '../../../../lib/nutrition-lab/energy';
import type {
  CalculatorPreset,
  ClientNutritionProfile,
  GoalKind,
  RmrEquation,
} from '../../../../lib/nutrition-lab/types';
import type { PresetMethod } from '../../../../lib/nutrition-lab/presets';

/** What the client is after. How it is counted, and how much, are separate answers. */
export type Goal = Exclude<GoalKind, 'percent' | 'manual'>;
export const GOAL_IDS: Goal[] = [
  'cut-hard',
  'cut',
  'recomp',
  'maintain',
  'bulk',
];
/** Everything a goal decides: the size of the change, protein and fat. Carbs are always what is left. */
export type Rules = {
  setting: GoalSetting;
  protein: CalculatorPreset['protein'];
  fat: CalculatorPreset['fat'];
};
/** The coach's own version of each goal. A starting point only: saved plans never read it. */
export type GoalPresets = Partial<Record<Goal, Rules>> & {
  method?: PresetMethod;
};

export type FatKind = 'measured' | 'estimate';
export const LINES = ['body', 'life', 'training', 'goal', 'macros'] as const;
export type Line = (typeof LINES)[number];

export type Calc = {
  tab: 'goal' | 'swap';
  /** The line of the sum that is open. */
  line: Line | null;
  /** Typed by the coach for this client. null means: use what the client gave. */
  kg: number | null;
  cm: number | null;
  age: number | null;
  sex: Sex | null;
  fat: number | null;
  /** null follows the form: a picture is an estimate. */
  fatKind: FatKind | null;
  tape: { neck: number | null; waist: number | null; hip: number | null };
  equation: RmrEquation | null;
  method: 'split' | 'multiplier' | null;
  factor: number;
  life: DailyActivity | null;
  sessions: number | null;
  minutes: number | null;
  met: number;
  goal: Goal | null;
  /** This client only, kept apart for each goal, so trying another goal and coming back loses nothing. */
  tweaks: Partial<Record<Goal, Partial<Rules>>>;
  swap: { from: string | null; amount: string; to: string | null };
};

export function startCalc(): Calc {
  return {
    tab: 'goal',
    line: null,
    kg: null,
    cm: null,
    age: null,
    sex: null,
    fat: null,
    fatKind: null,
    tape: { neck: null, waist: null, hip: null },
    equation: null,
    method: null,
    factor: 1.55,
    life: null,
    sessions: null,
    minutes: null,
    met: TRAINING_MET.usual,
    goal: null,
    tweaks: {},
    swap: { from: null, amount: '150', to: null },
  };
}

/** LIFTER's own starting point for a goal. */
export const standard = (goal: Goal): Rules => ({
  setting: DEFAULT_GOALS[goal],
  protein: DEFAULT_PRESET.protein,
  fat: DEFAULT_PRESET.fat,
});
/** Where this coach starts: their saved version of the goal, else their general default, else LIFTER's. */
export const startOf = (
  goal: Goal,
  base: CalculatorPreset | null,
  presets: GoalPresets,
): Rules =>
  presets[goal] ?? {
    setting: base?.goals[goal] ?? DEFAULT_GOALS[goal],
    protein: base?.protein ?? DEFAULT_PRESET.protein,
    fat: base?.fat ?? DEFAULT_PRESET.fat,
  };
const near = (a: number, b: number) => Math.abs(a - b) < 0.0005;
export const sameRules = (a: Rules, b: Rules) =>
  a.setting.mode === b.setting.mode &&
  near(a.setting.value, b.setting.value) &&
  a.protein.basis === b.protein.basis &&
  near(a.protein.perKg, b.protein.perKg) &&
  a.fat.basis === b.fat.basis &&
  near(a.fat.value, b.fat.value);

export type Source =
  'typed' | 'intake' | 'checkin' | 'profile' | 'assumed' | 'missing';
export type Known<T> = {
  value: T | null;
  source: Source;
  at: string | null;
  /** What the client gave, still there under a typed value. */
  given: T | null;
};

const known = <T>(
  typed: T | null,
  fact: { value: T; source: Source; at: string } | null | undefined,
): Known<T> => {
  const given = fact?.value ?? null;
  return typed !== null
    ? { value: typed, source: 'typed', at: null, given }
    : fact
      ? { value: fact.value, source: fact.source, at: fact.at, given }
      : { value: null, source: 'missing', at: null, given };
};

function ageFrom(dob: string): number | null {
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - born.getFullYear();
  if (
    now.getMonth() < born.getMonth() ||
    (now.getMonth() === born.getMonth() && now.getDate() < born.getDate())
  )
    age -= 1;
  return age > 0 && age < 120 ? age : null;
}

/** One age everywhere: worked out from the birth date when there is one, else what the form says. */
export const ageOf = (profile: ClientNutritionProfile | null) =>
  (profile?.dateOfBirth ? ageFrom(profile.dateOfBirth.value) : null) ??
  profile?.ageYears?.value ??
  null;

export function facts(calc: Calc, profile: ClientNutritionProfile | null) {
  const latest = profile?.laterWeights[0];
  const dobAge = profile?.dateOfBirth
    ? ageFrom(profile.dateOfBirth.value)
    : null;
  const days = profile?.wantedTrainingDays;
  const minutes = known(calc.minutes, profile?.sessionMinutes);
  const fat = known(calc.fat, profile?.bodyFatPicture);
  return {
    kg: known(
      calc.kg,
      latest
        ? { value: latest.kg, source: 'checkin' as const, at: latest.at }
        : profile?.weightKg,
    ),
    cm: known(calc.cm, profile?.heightCm),
    age: known(
      calc.age,
      dobAge !== null
        ? {
            value: dobAge,
            source: 'profile' as const,
            at: profile!.dateOfBirth!.at,
          }
        : profile?.ageYears,
    ),
    sex: known(calc.sex, profile?.sex),
    life: known(calc.life, profile?.dailyActivity),
    /** The form asks how many days the client trains or wants to. It is the default, and it says where it is from. */
    sessions: known(
      calc.sessions,
      days && {
        ...days,
        value: Math.min(14, Math.max(0, Math.round(days.value))),
      },
    ),
    minutes:
      minutes.value === null
        ? { ...minutes, value: 60, source: 'assumed' as Source }
        : minutes,
    fat,
    /** A picture stays an estimate, even after the number is corrected, until someone says it was measured. */
    fatKind: (fat.value === null
      ? null
      : (calc.fatKind ?? 'estimate')) as FatKind | null,
  };
}

export function suggestedGoal(
  profile: ClientNutritionProfile | null,
): Goal | null {
  switch (profile?.goal?.value) {
    case 'cutting':
      return 'cut';
    case 'extreme_cutting':
      return 'cut-hard';
    case 'muscle_gain':
      return 'bulk';
    case 'recomposition':
      return 'recomp';
  }
  switch (profile?.clientGoalType?.value) {
    case 'fat_loss':
      return 'cut';
    case 'muscle_gain':
      return 'bulk';
    case 'maintenance':
      return 'maintain';
  }
  return null;
}

export type Missing = 'kg' | 'cm' | 'age' | 'sex' | 'life';
export type Solved = {
  known: ReturnType<typeof facts>;
  missing: Missing[];
  goal: Goal;
  rules: Rules;
  /** Where this coach starts for this goal, and whether this client is different. */
  start: Rules;
  tweaked: boolean;
  /** The size of the change was set by hand for this client, whatever was done to the macros. */
  manual: boolean;
  /** Protein or fat were set by hand for this client. */
  shared: boolean;
  method: 'split' | 'multiplier';
  equation: RmrEquation;
  measuredFat: number | null;
  /** The form names a long-term condition. */
  medical: boolean;
  result: {
    body: Body;
    equation: RmrEquation;
    /** The chosen equation cannot be used for this person, so Mifflin stands in. */
    fellBack: 'needs-measured-fat' | 'outside-group' | null;
    resting: number;
    /** What a day without training adds. */
    life: number;
    training: number;
    need: number;
    target: number;
    /** How much of the need is taken away, from 0 to 1. Never shown: it decides when a deficit is worth a word. */
    deficit: number;
    /** What this goal gives by itself, before anything was set by hand. */
    planned: number;
    /** What each goal gives by itself. What was set by hand is said beside the target, never on the goal. */
    each: Record<Goal, number>;
    /** The change as it was asked for, before the target is rounded to ten. */
    views: ReturnType<typeof goalViews>;
    macros: ReturnType<typeof splitMacros>;
    /** The weight grams are counted on: capped, so extra weight does not raise them. */
    gramsKg: number;
    guards: Guard[];
    bmi: number;
    lean: number | null;
  } | null;
};

export function solve(
  calc: Calc,
  profile: ClientNutritionProfile | null,
  base: CalculatorPreset | null = null,
  presets: GoalPresets = {},
): Solved {
  const k = facts(calc, profile);
  const goal = calc.goal ?? suggestedGoal(profile) ?? 'maintain';
  const start = startOf(goal, base, presets);
  const rules = { ...start, ...calc.tweaks[goal] };
  /* The account's own method comes first; one saved earlier for this workspace alone still counts after it. */
  const own = presets.method ?? base;
  const method = calc.method ?? own?.activityMethod ?? 'split';
  const equation = calc.equation ?? own?.equation ?? 'mifflin';
  const measuredFat =
    k.fatKind === 'measured' &&
    k.fat.value !== null &&
    k.fat.value >= 3 &&
    k.fat.value <= 60
      ? k.fat.value
      : null;
  const missing = (['kg', 'cm', 'age', 'sex'] as Missing[]).filter(
    (key) => k[key as 'kg'].value === null,
  );
  if (method === 'split' && k.life.value === null) missing.push('life');
  const common = {
    known: k,
    missing,
    goal,
    rules,
    start,
    tweaked: !sameRules(rules, start),
    manual: !sameRules({ ...start, setting: rules.setting }, start),
    shared: !sameRules({ ...rules, setting: start.setting }, start),
    method,
    equation,
    measuredFat,
    medical: Boolean(
      profile?.chronic?.value && !/^(no|لا|لأ)$/i.test(profile.chronic.value),
    ),
  };
  if (missing.length) return { ...common, result: null };

  const body: Body = {
    kg: k.kg.value!,
    cm: k.cm.value!,
    age: k.age.value!,
    sex: k.sex.value!,
  };
  const sessions = k.sessions.value ?? 0;
  const minutes = k.minutes.value!;
  const activity: Activity =
    method === 'multiplier'
      ? { method, factor: calc.factor }
      : { method, life: k.life.value!, sessions, minutes, met: calc.met };
  const hours = method === 'split' ? (sessions * minutes) / 60 : 0;
  const status = equationStatus(equation, body, hours, measuredFat);
  const usable =
    status.ok || (status.reason === 'outside-group' && measuredFat === null)
      ? equation
      : 'mifflin';
  const resting =
    restingEnergy(usable, body, measuredFat) ??
    restingEnergy('mifflin', body, null)!;
  const need = resting * dayFactor(activity);
  const delta = goalDelta(rules.setting, need, body.kg);
  const target = targetFor(rules.setting, need, body.kg);
  const planned = targetFor(start.setting, need, body.kg);
  /* From the target itself, so it is the same difference that is written beside it once it is chosen. */
  const each = Object.fromEntries(
    GOAL_IDS.map((id) => {
      const { setting } = startOf(id, base, presets);
      const gives = targetFor(setting, need, body.kg);
      const by =
        setting.mode === 'kcal' && gives > 0 ? setting.value : gives - need;
      return [id, Math.abs(by) < 6 ? 0 : Math.round(by)];
    }),
  ) as Record<Goal, number>;
  const lean = measuredFat === null ? null : leanMass(body.kg, measuredFat);
  const training = trainingShare(resting, activity);
  return {
    ...common,
    result: {
      body,
      equation: usable,
      fellBack: status.ok ? null : status.reason,
      resting,
      life:
        activity.method === 'split'
          ? resting * (LIFE[activity.life] - 1)
          : need - resting,
      training: training ?? 0,
      need,
      target,
      deficit: deficitShare(need, target),
      planned,
      each,
      views: goalViews(delta, need, body.kg),
      macros: splitMacros(target, body, rules.protein, rules.fat, measuredFat),
      gramsKg: weightForGrams(body.kg, body.cm),
      guards: guards({
        body,
        resting,
        need,
        target,
        medical: common.medical,
        leanKg: lean,
        trainingKcal: training,
      }),
      bmi: bmi(body.kg, body.cm),
      lean,
    },
  };
}

/** The same change in calories, written the way the coach is counting it. */
export function settingFor(
  mode: GoalSetting['mode'],
  delta: number,
  need: number,
  kg: number,
): GoalSetting {
  return { mode, value: goalViews(delta, need, kg)[mode] };
}

/* ---- What the safety check needs from the calculator ---------------------------------------- */

/** What the coach typed about the person, and how the need is worked out. Nothing about the goal: the check looks at the plan. */
export type CheckedFacts = Pick<
  Calc,
  | 'kg'
  | 'cm'
  | 'age'
  | 'sex'
  | 'fat'
  | 'fatKind'
  | 'life'
  | 'sessions'
  | 'minutes'
  | 'met'
  | 'factor'
> & { equation: RmrEquation; method: 'split' | 'multiplier' };

/** The coach's own defaults are already in `solved`, so the server does not have to read them again. */
export const checkedFacts = (calc: Calc, solved: Solved): CheckedFacts => ({
  kg: calc.kg,
  cm: calc.cm,
  age: calc.age,
  sex: calc.sex,
  fat: calc.fat,
  fatKind: calc.fatKind,
  life: calc.life,
  sessions: calc.sessions,
  minutes: calc.minutes,
  met: calc.met,
  factor: calc.factor,
  equation: solved.equation,
  method: solved.method,
});

const EQUATION_IDS: readonly RmrEquation[] = [
  'mifflin',
  'ten-haaf',
  'cunningham-1991',
  'cunningham-1980',
  'harris',
];

/** The same facts as they arrive on the server. null: something in them is not what the calculator sends. */
export function readCheckedFacts(input: unknown): Calc | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const from = input as Record<string, unknown>;
  const amount = (key: string) => {
    const value = from[key];
    return typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 10000
      ? value
      : undefined;
  };
  const maybe = (key: string) => (from[key] === null ? null : amount(key));
  const one = <T extends string>(key: string, of: readonly T[]) =>
    of.find((id) => id === from[key]);
  const pick = <T extends string>(key: string, of: readonly T[]) =>
    from[key] === null ? null : one(key, of);
  const read = {
    kg: maybe('kg'),
    cm: maybe('cm'),
    age: maybe('age'),
    sex: pick('sex', ['male', 'female'] as const),
    fat: maybe('fat'),
    fatKind: pick('fatKind', ['measured', 'estimate'] as const),
    life: pick('life', ['sedentary', 'light', 'moderate', 'high'] as const),
    sessions: maybe('sessions'),
    minutes: maybe('minutes'),
    met: amount('met'),
    factor: amount('factor'),
    equation: one('equation', EQUATION_IDS),
    method: one('method', ['split', 'multiplier'] as const),
  };
  return Object.values(read).includes(undefined)
    ? null
    : ({ ...startCalc(), ...read } as Calc);
}
