import { describe, expect, it } from 'vitest';
import {
  bmi,
  cunningham1980,
  cunningham1991,
  dayFactor,
  DEFAULT_GOALS,
  equationStatus,
  ffmi,
  ffmiAdjusted,
  goalDelta,
  goalViews,
  guards,
  harrisRevised,
  leanMass,
  mifflin,
  navyFat,
  pictureFat,
  roundTarget,
  targetFor,
  deficitShare,
  LARGE_DEFICIT,
  splitMacros,
  tenHaaf,
  waterReference,
  weightForGrams,
  DEFAULT_PRESET,
  type Body,
} from '../../lib/nutrition-lab/energy';

const A: Body = { sex: 'male', kg: 80, cm: 180, age: 28 };
const B: Body = { sex: 'female', kg: 65, cm: 163, age: 31 };
const C: Body = { sex: 'male', kg: 120, cm: 175, age: 40 };

describe('resting energy, worked by hand from the published coefficients', () => {
  it.each([
    ['Mifflin A', mifflin(A), 1790],
    ['Mifflin B', mifflin(B), 1352.75],
    ['Mifflin C', mifflin(C), 2098.75],
    [
      'Mifflin 95/160/45 woman',
      mifflin({ sex: 'female', kg: 95, cm: 160, age: 45 }),
      1564,
    ],
    [
      'Mifflin 50/158/22 woman',
      mifflin({ sex: 'female', kg: 50, cm: 158, age: 22 }),
      1216.5,
    ],
    ['Harris A', harrisRevised(A), 1864.986],
    ['Harris B', harrisRevised(B), 1419.392],
    ['Harris C', harrisRevised(C), 2308.747],
    ['ten Haaf A', tenHaaf(A), 2005.4643],
    ['ten Haaf B', tenHaaf(B), 1511.0957],
    ['Cunningham 1980', cunningham1980(65.6), 1943.2],
    ['Cunningham 1991', cunningham1991(65.6), 1786.96],
  ])('%s', (_, value, expected) => expect(value).toBeCloseTo(expected, 2));

  it('offers the athlete equation only near its own study group', () => {
    expect(equationStatus('ten-haaf', A, 5, null).ok).toBe(true);
    expect(equationStatus('ten-haaf', A, 4.9, null).ok).toBe(false);
    expect(equationStatus('ten-haaf', { ...A, age: 36 }, 8, null).ok).toBe(
      false,
    );
    expect(equationStatus('ten-haaf', { ...C, age: 30 }, 8, null).ok).toBe(
      false,
    );
  });
  it('never uses a picture for lean-mass equations', () => {
    expect(equationStatus('cunningham-1991', A, 5, null)).toEqual({
      ok: false,
      reason: 'needs-measured-fat',
    });
    expect(equationStatus('cunningham-1991', A, 5, 18).ok).toBe(true);
  });
});

describe('body', () => {
  it('lean mass, FFMI and BMI', () => {
    expect(leanMass(80, 18)).toBeCloseTo(65.6);
    expect(ffmi(65.6, 180)).toBeCloseTo(20.247, 2);
    expect(ffmiAdjusted(60, 170)).toBeCloseTo(21.391, 2);
    expect(ffmiAdjusted(75, 190)).toBeCloseTo(20.146, 2);
    expect(bmi(80, 180)).toBeCloseTo(24.691, 2);
  });
  it('a picture is a range', () =>
    expect(pictureFat(20)).toEqual({ low: 15, mid: 20, high: 25 }));
  it.each([
    ['man 180/38/85', navyFat('male', 180, { neck: 38, waist: 85 }), 16.106],
    ['man 170/36/130', navyFat('male', 170, { neck: 36, waist: 130 }), 44.64],
    ['man 175/42/110', navyFat('male', 175, { neck: 42, waist: 110 }), 30.82],
    [
      'woman 163/32/74/98',
      navyFat('female', 163, { neck: 32, waist: 74, hip: 98 }),
      28.977,
    ],
    [
      'woman 160/30/60/80',
      navyFat('female', 160, { neck: 30, waist: 60, hip: 80 }),
      13.34,
    ],
  ])('Navy %s', (_, value, expected) => expect(value).toBeCloseTo(expected, 1));
  it('Navy refuses instead of clamping', () => {
    expect(navyFat('male', 180, { neck: 40, waist: 39 })).toBeNull();
    expect(navyFat('male', 175, { neck: 40, waist: 70 })).toBeNull();
    expect(navyFat('male', 180, { neck: 38, waist: 38.5 })).toBeNull();
    expect(navyFat('female', 163, { neck: 32, waist: 74 })).toBeNull();
  });
});

describe('daily need', () => {
  const split = (
    life: 'sedentary' | 'light' | 'moderate',
    sessions: number,
    minutes: number,
    met = 3.5,
  ) => dayFactor({ method: 'split', life, sessions, minutes, met });
  it('adds training once, in multiples of the own resting rate', () => {
    expect(1790 * split('light', 4, 60)).toBeCloseTo(2791.55, 1);
    expect(1790 * split('sedentary', 0, 0)).toBeCloseTo(2506, 1);
    expect(1352.75 * split('sedentary', 3, 45, 5)).toBeCloseTo(1966.32, 1);
    expect(2098.75 * split('moderate', 5, 90, 6)).toBeCloseTo(3931.41, 1);
  });
  it('the single multiplier does not add training again', () =>
    expect(dayFactor({ method: 'multiplier', factor: 1.55 })).toBe(1.55));
});

describe('goals', () => {
  const need = 2791.5476;
  it('loss follows body weight, not a flat cap', () => {
    expect(goalDelta({ mode: 'pace', value: -0.7 }, need, 80)).toBeCloseTo(
      -616,
      5,
    );
    expect(goalDelta({ mode: 'pace', value: -0.7 }, 3931.4, 120)).toBeCloseTo(
      -924,
      5,
    );
  });
  it('switching between pace, percent and calories keeps the same target', () => {
    const delta = goalDelta(DEFAULT_GOALS.cut, need, 80);
    const views = goalViews(delta, need, 80);
    expect(
      goalDelta({ mode: 'percent', value: views.percent }, need, 80),
    ).toBeCloseTo(delta, 6);
    expect(
      goalDelta({ mode: 'kcal', value: views.kcal }, need, 80),
    ).toBeCloseTo(delta, 6);
    expect(
      goalDelta({ mode: 'pace', value: views.pace }, need, 80),
    ).toBeCloseTo(delta, 6);
  });
  it('the two cuts are 500 and 1,000 kcal under the need, to the calorie', () => {
    expect(targetFor(DEFAULT_GOALS.cut, 2556, 80)).toBe(2056);
    expect(targetFor(DEFAULT_GOALS['cut-hard'], 2556, 80)).toBe(1556);
    // Whoever the person is: the amount does not follow weight.
    expect(targetFor(DEFAULT_GOALS.cut, 2556, 140)).toBe(2056);
    expect(targetFor(DEFAULT_GOALS.cut, 2556.4, 80)).toBe(2056);
  });
  it('a share and a weekly pace are still rounded to ten', () => {
    expect(targetFor({ mode: 'percent', value: 10 }, need, 80)).toBe(3070);
    expect(targetFor({ mode: 'pace', value: -0.7 }, need, 80)).toBe(2180);
  });
  it('never goes under zero', () =>
    expect(targetFor(DEFAULT_GOALS['cut-hard'], 700, 40)).toBe(0));
  it('knows how much of the need is taken away', () => {
    expect(deficitShare(2556, 2056)).toBeCloseTo(0.1956, 4);
    expect(deficitShare(2556, 1556)).toBeCloseTo(0.3912, 4);
    expect(deficitShare(2000, 1400)).toBe(LARGE_DEFICIT);
    expect(deficitShare(2000, 2300)).toBe(0);
    expect(deficitShare(0, 0)).toBe(0);
  });
  it('rounds to 10', () => expect(roundTarget(2175.5)).toBe(2180));
});

describe('notes for the coach', () => {
  const base = {
    body: A,
    resting: 1790,
    need: 2792,
    pregnancy: 'no' as const,
    medical: false,
  };
  const codes = (target: number, more = {}) =>
    guards({ ...base, target, ...more }).map((g) => `${g.level}:${g.code}`);
  it('says nothing for a normal target', () => expect(codes(2792)).toEqual([]));
  it('mentions, without warning, that muscle gain is unlikely past 500', () =>
    expect(codes(2180)).toEqual(['info:muscle-gain-unlikely']));
  it('flags a pace faster than studied and a target below resting', () =>
    expect(codes(1700)).toEqual([
      'care:below-resting',
      'care:faster-than-studied',
    ]));
  it('stops under 18, in pregnancy, when underweight and losing, and below 800', () => {
    expect(codes(2792, { body: { ...A, age: 17 } })).toContain('stop:under-18');
    expect(codes(2792, { pregnancy: 'yes' })).toContain('stop:pregnancy');
    expect(codes(1600, { body: { ...A, kg: 55 } })).toContain(
      'stop:underweight-loss',
    );
    expect(codes(790)).toContain('stop:below-800');
  });
  it('mentions the guideline range by sex', () => {
    expect(codes(1450, { resting: 1300, need: 1900 })).toContain(
      'care:below-guideline',
    );
    expect(codes(1250, { body: B, resting: 1200, need: 1600 })).not.toContain(
      'care:below-guideline',
    );
  });
  it('checks energy availability only with measured lean mass', () => {
    expect(codes(2000, { leanKg: 65.6, trainingKcal: 106.55 })).toContain(
      'care:low-availability',
    );
    expect(codes(2000)).not.toContain('care:low-availability');
  });
});

describe('macros', () => {
  it('carbs are what is left', () => {
    const m = splitMacros(
      2350,
      A,
      DEFAULT_PRESET.protein,
      DEFAULT_PRESET.fat,
      null,
    );
    expect(m).toMatchObject({ protein: 144, fat: 64, possible: true });
    expect(m.carbs).toBe(300); // 299.5
  });
  it('reports an impossible split', () =>
    expect(
      splitMacros(
        900,
        C,
        { basis: 'weight', perKg: 2.5 },
        { basis: 'weight', value: 1.2 },
        null,
      ).possible,
    ).toBe(false));
  it('a heavier client never gets less protein weight', () => {
    for (let kg = 50; kg < 160; kg += 0.5)
      expect(weightForGrams(kg + 0.5, 175)).toBeGreaterThanOrEqual(
        weightForGrams(kg, 175),
      );
    expect(weightForGrams(120, 175)).toBeCloseTo(84.22, 2);
    expect(weightForGrams(80, 180)).toBe(80);
  });
});

it('water: drinks are 80% of the EFSA total', () => {
  expect(waterReference('male')).toEqual({ total: 2.5, drinks: 2 });
  expect(waterReference('female')).toEqual({ total: 2, drinks: 1.6 });
});
