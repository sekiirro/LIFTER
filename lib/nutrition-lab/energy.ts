/**
 * Nutrition calculators. Pure, no rounding until display. Every constant has a source or is marked
 * as a LIFTER choice; the sheet is ~/.lifter/nutrition-lab/science/METHODS.md.
 * Units: kg, cm, years, minutes, kcal/day, body fat in percent.
 */
import type { CalculatorPreset, GoalKind, RmrEquation } from './types';

export type Sex = 'male' | 'female';
export type DailyActivity = 'sedentary' | 'light' | 'moderate' | 'high';
export type Range = { low: number; mid: number; high: number };

/* ---- Resting energy ------------------------------------------------------------------------- */

export const mifflin = (p: Body) =>
  10 * p.kg + 6.25 * p.cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);

export const harrisRevised = (p: Body) =>
  p.sex === 'male'
    ? 88.362 + 13.397 * p.kg + 4.799 * p.cm - 5.677 * p.age
    : 447.593 + 9.247 * p.kg + 3.098 * p.cm - 4.33 * p.age;

/** Published in kJ/day with height in metres. */
export const tenHaaf = (p: Body) =>
  (49.94 * p.kg +
    2459.053 * (p.cm / 100) -
    34.014 * p.age +
    799.257 * (p.sex === 'male' ? 1 : 0) +
    122.502) /
  4.184;

export const cunningham1980 = (ffm: number) => 500 + 22 * ffm;
export const cunningham1991 = (ffm: number) => 370 + 21.6 * ffm;

export type Body = { sex: Sex; kg: number; cm: number; age: number };

export type EquationStatus =
  { ok: true } | { ok: false; reason: 'needs-measured-fat' | 'outside-group' };

/**
 * When an equation may be used. ten Haaf was built on 90 athletes aged 18-35 training about
 * 9 h/week; Cunningham needs lean mass from a real measurement, never from a picture.
 */
export function equationStatus(
  equation: RmrEquation,
  body: Body,
  weeklyHours: number,
  measuredFat: number | null,
): EquationStatus {
  if (equation === 'cunningham-1980' || equation === 'cunningham-1991')
    return measuredFat === null
      ? { ok: false, reason: 'needs-measured-fat' }
      : { ok: true };
  if (equation === 'ten-haaf')
    return body.age >= 18 &&
      body.age <= 35 &&
      bmi(body.kg, body.cm) < 27 &&
      weeklyHours >= 5
      ? { ok: true }
      : { ok: false, reason: 'outside-group' };
  return { ok: true };
}

export function restingEnergy(
  equation: RmrEquation,
  body: Body,
  measuredFat: number | null,
): number | null {
  switch (equation) {
    case 'mifflin':
      return mifflin(body);
    case 'harris':
      return harrisRevised(body);
    case 'ten-haaf':
      return tenHaaf(body);
    case 'cunningham-1980':
      return measuredFat === null
        ? null
        : cunningham1980(leanMass(body.kg, measuredFat));
    case 'cunningham-1991':
      return measuredFat === null
        ? null
        : cunningham1991(leanMass(body.kg, measuredFat));
  }
}

/* ---- Body ----------------------------------------------------------------------------------- */

export const bmi = (kg: number, cm: number) => kg / (cm / 100) ** 2;
export const leanMass = (kg: number, fat: number) => kg * (1 - fat / 100);
export const ffmi = (lean: number, cm: number) => lean / (cm / 100) ** 2;
/** Height-adjusted, men only (Kouri 1995). Always labelled separately from the plain value. */
export const ffmiAdjusted = (lean: number, cm: number) =>
  ffmi(lean, cm) + 6.3 * (1.8 - cm / 100);

/** A picture choice is an estimate: shown as five points either side (LIFTER choice). */
export function pictureFat(label: number): Range {
  return { low: Math.max(3, label - 5), mid: label, high: label + 5 };
}

export type Tape = { neck: number; waist: number; hip?: number };

/** US Navy method. Outside 2-60% it refuses; it never clamps to a believable number. */
export function navyFat(sex: Sex, cm: number, tape: Tape): number | null {
  const girth =
    sex === 'male'
      ? tape.waist - tape.neck
      : tape.waist + (tape.hip ?? NaN) - tape.neck;
  if (!(girth > 0) || !(cm > 0)) return null;
  const density =
    sex === 'male'
      ? 1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(cm)
      : 1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(cm);
  const fat = 495 / density - 450;
  return fat >= 2 && fat <= 60 ? fat : null;
}

/** Weight used for grams per kilo: real weight up to BMI 27.5, then the weight at 27.5. No jump. */
export const weightForGrams = (kg: number, cm: number) =>
  Math.min(kg, 27.5 * (cm / 100) ** 2);

/* ---- Daily need ----------------------------------------------------------------------------- */

/** Life outside training. LIFTER mapping of the intake answer, anchored on FAO and DRI ranges. */
export const LIFE: Record<DailyActivity, number> = {
  sedentary: 1.4,
  light: 1.5,
  moderate: 1.65,
  high: 1.85,
};
/** The familiar single multiplier, for coaches who prefer it. It already contains training. */
export const MULTIPLIERS = [1.2, 1.375, 1.55, 1.725, 1.9] as const;
export const TRAINING_MET = { usual: 3.5, heavy: 5, vigorous: 6 } as const;

export type Activity =
  | {
      method: 'split';
      life: DailyActivity;
      sessions: number;
      minutes: number;
      met: number;
    }
  | { method: 'multiplier'; factor: number };

/** Whole-day factor. Training uses multiples of the person's own resting rate (FAO/WHO/UNU 2004). */
export function dayFactor(activity: Activity): number {
  if (activity.method === 'multiplier') return activity.factor;
  const training =
    ((activity.met - 1) * (activity.minutes / 60) * activity.sessions) / 168;
  return LIFE[activity.life] + Math.max(0, training);
}
export const trainingShare = (resting: number, activity: Activity) =>
  activity.method === 'multiplier'
    ? null
    : resting * (dayFactor(activity) - LIFE[activity.life]);

/* ---- Target --------------------------------------------------------------------------------- */

const KCAL_PER_KG = 7700; // planning shortcut only: real loss slows down (Hall 2011)

export type GoalSetting = { mode: 'pace' | 'percent' | 'kcal'; value: number };

/**
 * Starting points. The two cuts are fixed amounts, decided by the owner on 2026-12-25: 500 and 1,000 kcal a day under
 * the need, whoever the person is. How large that is for this person is `deficitShare`, and `guards` still speaks up.
 */
export const DEFAULT_GOALS: Record<
  Exclude<GoalKind, 'percent' | 'manual'>,
  GoalSetting
> = {
  maintain: { mode: 'percent', value: 0 },
  recomp: { mode: 'percent', value: 0 },
  cut: { mode: 'kcal', value: -500 },
  'cut-hard': { mode: 'kcal', value: -1000 },
  bulk: { mode: 'percent', value: 10 },
};

/** Change from the daily need, in kcal. Negative is a deficit. */
export function goalDelta(
  setting: GoalSetting,
  need: number,
  kg: number,
): number {
  if (setting.mode === 'kcal') return setting.value;
  if (setting.mode === 'percent') return (need * setting.value) / 100;
  return ((setting.value / 100) * kg * KCAL_PER_KG) / 7;
}
/** The same change expressed the other two ways, so switching modes never changes the target. */
export function goalViews(delta: number, need: number, kg: number) {
  return {
    kcal: delta,
    percent: need > 0 ? (delta / need) * 100 : 0,
    pace: kg > 0 ? ((delta * 7) / KCAL_PER_KG / kg) * 100 : 0,
  };
}

export const roundTarget = (kcal: number) => Math.round(kcal / 10) * 10;
/**
 * The target a goal gives. No change is the need itself, to the calorie: 2,284 stays 2,284. A change written in
 * calories is kept to the calorie too: 2,556 less 500 is 2,056. A share or a weekly pace is an estimate itself, so what
 * comes out of it is rounded to ten.
 */
export const targetFor = (setting: GoalSetting, need: number, kg: number) => {
  const target = need + goalDelta(setting, need, kg);
  return Math.max(
    0,
    setting.mode === 'kcal' || setting.value === 0
      ? Math.round(target)
      : roundTarget(target),
  );
};

/** How much of the need is taken away, from 0 to 1. A surplus is none. */
export const deficitShare = (need: number, target: number) =>
  need > 0 ? Math.max(0, (need - target) / need) : 0;
/**
 * From here a deficit is large for this person: 30% of the need. It is the largest deficit the AHA/ACC/TOS 2013 evidence
 * review weighs (500 kcal, 750 kcal or 30%), and the level at which trained athletes stopped gaining lean mass while a
 * 19% deficit still did (Garthe 2011). A reminder to look again, never a limit: the limits are in `guards`.
 */
export const LARGE_DEFICIT = 0.3;

/* ---- Notes for the coach -------------------------------------------------------------------- */

/**
 * `stop` blocks publishing, `care` has to be acknowledged first, `info` is only said (owner, 2026-12-28). Which warning is
 * which is provisional until the clinical review: `specs/018-nutrition-planner/addendum-safety-before-publishing-2026-12-28.md`.
 */
export type Guard =
  | { level: 'stop'; code: 'under-18' | 'underweight-loss' }
  | { level: 'stop'; code: 'below-800' }
  | {
      level: 'care';
      code:
        | 'below-resting'
        | 'below-guideline'
        | 'faster-than-studied'
        | 'underweight'
        | 'bmi-40'
        | 'over-65'
        | 'medical'
        | 'low-availability';
    }
  | { level: 'info'; code: 'muscle-gain-unlikely' | 'surplus-large' };

export function guards(input: {
  body: Body;
  resting: number;
  need: number;
  target: number;
  medical: boolean;
  /** Only when body fat was measured. */
  leanKg?: number | null;
  trainingKcal?: number | null;
}): Guard[] {
  const { body, resting, need, target } = input;
  const out: Guard[] = [];
  const index = bmi(body.kg, body.cm);
  const deficit = need - target;
  const pace = -goalViews(-deficit, need, body.kg).pace;
  if (body.age < 18) out.push({ level: 'stop', code: 'under-18' });
  if (index < 18.5 && deficit > 0)
    out.push({ level: 'stop', code: 'underweight-loss' });
  else if (index < 18.5) out.push({ level: 'care', code: 'underweight' });
  // Very-low-calorie diets belong in medical care (AHA/ACC/TOS 2013).
  if (target < 800) out.push({ level: 'stop', code: 'below-800' });
  else {
    if (target < resting - 0.5)
      out.push({ level: 'care', code: 'below-resting' });
    if (target < (body.sex === 'male' ? 1500 : 1200))
      out.push({ level: 'care', code: 'below-guideline' });
  }
  if (pace > 1.0001) out.push({ level: 'care', code: 'faster-than-studied' });
  else if (deficit > 500)
    out.push({ level: 'info', code: 'muscle-gain-unlikely' });
  if (deficit < 0 && -deficit > need * 0.2)
    out.push({ level: 'info', code: 'surplus-large' });
  if (index >= 40) out.push({ level: 'care', code: 'bmi-40' });
  if (body.age > 65) out.push({ level: 'care', code: 'over-65' });
  if (input.medical) out.push({ level: 'care', code: 'medical' });
  if (input.leanKg && (target - (input.trainingKcal ?? 0)) / input.leanKg < 30)
    out.push({ level: 'care', code: 'low-availability' });
  return out;
}

/* ---- Macros --------------------------------------------------------------------------------- */

export type MacroPlan = {
  protein: number;
  fat: number;
  carbs: number;
  possible: boolean;
};

export function splitMacros(
  kcal: number,
  body: Pick<Body, 'kg' | 'cm'>,
  protein: CalculatorPreset['protein'],
  fat: CalculatorPreset['fat'],
  measuredFat: number | null,
): MacroPlan {
  const weight = weightForGrams(body.kg, body.cm);
  const base =
    protein.basis === 'lean' && measuredFat !== null
      ? leanMass(body.kg, measuredFat)
      : weight;
  const p = Math.round(base * protein.perKg);
  const f = Math.round(
    fat.basis === 'percent' ? (kcal * fat.value) / 100 / 9 : weight * fat.value,
  );
  const carbs = (kcal - 4 * p - 9 * f) / 4;
  return { protein: p, fat: f, carbs: Math.round(carbs), possible: carbs >= 0 };
}

export const DEFAULT_PRESET: CalculatorPreset = {
  equation: 'mifflin',
  activityMethod: 'split',
  protein: { basis: 'weight', perKg: 1.8 },
  fat: { basis: 'weight', value: 0.8 },
  goals: {},
};

/* ---- Water ---------------------------------------------------------------------------------- */

/**
 * EFSA 2010 adequate intake of TOTAL water at moderate temperature and activity. Foods usually give
 * about a fifth, so the drinks figure is 80%. A reference, not a personal prescription.
 */
export function waterReference(sex: Sex) {
  const total = sex === 'male' ? 2.5 : 2;
  return { total, drinks: total * 0.8 };
}
