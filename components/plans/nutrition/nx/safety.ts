/*
 * What the calculator's own safety rules say about the plan that is about to be sent, however it was written: with the
 * calculator, by hand, or from a template. The limits live in `lib/nutrition-lab/energy.ts` and only there. This file decides
 * which calories they are asked about, and what has to happen before the plan may be sent (owner, 2026-12-28): a `stop`
 * blocks it, everything else that was found or could not be checked has to be acknowledged. Its silence is not a doctor's yes.
 */
import {
  deficitShare,
  guards,
  LARGE_DEFICIT,
  type Body,
  type Guard,
} from '../../../../lib/nutrition-lab/energy';
import type { DayView } from '../../../../lib/nutrition-lab/ops';
import type { Totals } from '../../../../lib/nutrition-lab/totals';
import type { ClientNutritionProfile } from '../../../../lib/nutrition-lab/types';
import type { Solved } from './calc';
import { no } from './client-words';

export type SafetyNote = {
  level: 'stop' | 'care';
  code: Guard['code'] | 'large-deficit';
  /** The days it is about, counted from 1. null: the whole plan. */
  days: number[] | null;
};
export type Safety = {
  notes: SafetyNote[];
  /** What the client's file does not say, so nothing could be checked against it. */
  unchecked: ('age' | 'size' | 'need')[];
};

/** Somebody the rules have nothing to say about. Stands in for what is not known, so an unknown never makes a warning. */
const NOBODY: Body = { kg: 70, cm: 178, age: 30, sex: 'female' };
/** The difference below which the calculator calls a target the need itself. */
const SAME = 6;
const mean = (list: number[]) =>
  list.reduce((sum, value) => sum + value, 0) / list.length;

export function planSafety(
  list: readonly DayView[],
  totals: Totals,
  solved: Solved,
): Safety {
  const { known, result } = solved;
  const { kg, cm, age, sex } = known;
  const sized = kg.value !== null && cm.value !== null;
  const body: Body = {
    kg: sized ? kg.value! : NOBODY.kg,
    cm: sized ? cm.value! : NOBODY.cm,
    age: age.value ?? NOBODY.age,
    sex: sex.value ?? NOBODY.sex,
  };

  /* A target and the food are two things a client can be told to follow, and both are looked at. Food that cannot be counted
     would make a day look smaller than it is, and the review says that by itself. */
  const read = list.map((day) => {
    const food = totals.days[day.index];
    const whole = !day.meals.some((meal) =>
      meal.items.some((item) => totals.missing.has(item.id)),
    );
    const eaten = whole && food && food.all.kcal > 0 ? food : null;
    return {
      target: Number(day.targets?.kcal ?? 0) || null,
      food: eaten?.all.kcal ?? null,
      /* Without the meals of a training day. */
      rest: eaten?.rest && eaten.rest.kcal > 0 ? eaten.rest.kcal : null,
    };
  });

  const found = new Map<SafetyNote['code'], SafetyNote>();
  const add = (level: Guard['level'], code: SafetyNote['code']) => {
    if (level !== 'info') found.set(code, { level, code, days: null });
  };
  const ask = (need: number, target: number, resting: number) =>
    guards({
      body,
      resting,
      need,
      target,
      medical: solved.medical,
      leanKg: result?.lean,
      trainingKcal: result?.training,
    });

  /* What is true of the person is true whatever the plan says. */
  for (const { level, code } of ask(3000, 3000, 0))
    if (code !== 'medical' && code !== 'low-availability') add(level, code);

  /* How fast somebody loses weight comes from all the days together, not from the lightest one. */
  const whole = [read.map((day) => day.target), read.map((day) => day.food)]
    .filter((days): days is number[] => days.every((kcal) => kcal !== null))
    .filter((days) => days.length > 0)
    .map(mean);
  for (const kcal of whole) {
    const need = result?.need ?? kcal;
    const less = kcal < need - SAME;
    for (const { level, code } of ask(need, kcal, result?.resting ?? 0)) {
      if (code === 'below-800') continue;
      if (!less && (code === 'medical' || code === 'underweight-loss'))
        continue;
      if (code === 'low-availability' && !result) continue;
      add(level, code);
    }
    if (deficitShare(need, kcal) >= LARGE_DEFICIT) add('care', 'large-deficit');
  }
  /* The same thing is said once, by the one that says more about it. */
  if (found.has('underweight-loss')) found.delete('underweight');
  if (found.has('faster-than-studied')) found.delete('large-deficit');

  /* A day under 800 is a day under 800, whatever the others are. */
  const low = read.flatMap((day, at) =>
    [day.target, day.food, day.rest].some(
      (kcal) =>
        kcal !== null &&
        ask(kcal, kcal, 0).some((guard) => guard.code === 'below-800'),
    )
      ? [at + 1]
      : [],
  );
  if (low.length)
    found.set('below-800', {
      level: 'stop',
      code: 'below-800',
      days: low.length === list.length ? null : low,
    });

  return {
    notes: [...found.values()].sort(
      (a, b) => Number(a.level === 'care') - Number(b.level === 'care'),
    ),
    unchecked: [
      ...(age.value === null ? (['age'] as const) : []),
      ...(sized ? [] : (['size'] as const)),
      /* Without these two the need cannot be known either, and that is already said. */
      ...(result === null && sized && age.value !== null
        ? (['need'] as const)
        : []),
    ],
  };
}

export type PublishGate = {
  /** Nobody can send the plan while one of these is there. */
  stops: SafetyNote['code'][];
  /** Each has to be acknowledged. Names, so something new is never covered by an older yes. */
  asks: string[];
};
export const publishGate = (
  { notes, unchecked }: Safety,
  profile: ClientNutritionProfile | null,
  /** Foods that could not be counted make every number above unsure. */
  uncounted: boolean,
): PublishGate => ({
  stops: notes.filter(({ level }) => level === 'stop').map(({ code }) => code),
  asks: [
    ...notes.filter(({ level }) => level === 'care').map(({ code }) => code),
    ...unchecked.map((gap) => `unknown-${gap}`),
    ...(no(profile?.allergies?.value) ? [] : ['allergy']),
    ...(uncounted ? ['uncounted'] : []),
  ],
});
