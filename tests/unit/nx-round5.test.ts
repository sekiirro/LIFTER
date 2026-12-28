import { describe, expect, it } from 'vitest';
import type { CheckinQuestion } from '../../lib/client-record/checkin-compare';
import {
  itemOf,
  partOf,
} from '../../components/plans/nutrition/nx/answer-items';
import {
  GOAL_IDS,
  solve,
  startCalc,
  type Calc,
} from '../../components/plans/nutrition/nx/calc';
import { settle } from '../../components/plans/nutrition/nx/together';
import { parseLine } from '../../lib/nutrition-lab/parse';
import { readAmount } from '../../lib/nutrition-lab/text';
import type { ClientNutritionProfile } from '../../lib/nutrition-lab/types';

const at = '2026-12-20T10:00:00Z';
const fact = <T>(value: T) => ({ value, source: 'intake' as const, at });
const profile = {
  submittedAt: at,
  sex: fact('male'),
  ageYears: fact(28),
  heightCm: fact(178),
  weightKg: fact(88.5),
  laterWeights: [],
  goal: fact('cutting'),
  dailyActivity: fact('light'),
  wantedTrainingDays: fact(4),
  sessionMinutes: fact(60),
} as unknown as ClientNutritionProfile;
const calc = (patch: Partial<Calc> = {}) =>
  solve({ ...startCalc(), ...patch }, profile);

describe('the calculated target and the one set by hand', () => {
  it('are the same until somebody moves it', () => {
    const { manual, shared, result } = calc();
    expect({ manual, shared }).toEqual({ manual: false, shared: false });
    expect(result!.target).toBe(result!.planned);
  });
  it('a moved target says so and remembers where it was', () => {
    const before = calc().result!;
    const { manual, shared, result } = calc({
      goal: 'cut',
      tweaks: { cut: { setting: { mode: 'kcal', value: -200 } } },
    });
    expect({ manual, shared }).toEqual({ manual: true, shared: false });
    expect(result!.target).not.toBe(before.target);
    expect(result!.planned).toBe(before.target);
  });
  it('a goal keeps saying what it gives by itself, whatever was set by hand', () => {
    const own = calc().result!.each;
    const moved = calc({
      goal: 'cut',
      tweaks: { cut: { setting: { mode: 'kcal', value: 386 } } },
    });
    expect(moved.manual).toBe(true);
    expect(moved.result!.each).toEqual(own);
  });
  it('changing protein alone is not a moved target', () => {
    const { manual, shared, result } = calc({
      goal: 'cut',
      tweaks: { cut: { protein: { basis: 'weight', perKg: 2.2 } } },
    });
    expect({ manual, shared }).toEqual({ manual: false, shared: true });
    expect(result!.target).toBe(result!.planned);
  });
  it('what stands under a goal is what it gives once it is chosen', () => {
    const { each } = calc().result!;
    for (const goal of GOAL_IDS) {
      const { target, need } = calc({ goal }).result!;
      const by = target - need;
      expect(each[goal]).toBe(Math.abs(by) < 6 ? 0 : Math.round(by));
    }
  });
});

describe('the answers of the form', () => {
  const question = (id: string, patch: Partial<CheckinQuestion> = {}) =>
    ({
      id,
      type: 'shortText',
      label: `سؤال ${id}`,
      unit: null,
      choices: {},
      locale: 'ar',
      ...patch,
    }) as CheckinQuestion;
  const t = (ar: string) => ar;

  it('every kind of answer is kept and has a place', () => {
    const answers: [CheckinQuestion, unknown][] = [
      [question('B02', { type: 'computedAge' }), 29],
      [question('B03', { type: 'boolean' }), true],
      [question('N04', { type: 'boolean' }), { value: true, detail: 'لاكتوز' }],
      [question('N05', { type: 'boolean' }), { value: false }],
      [question('T03', { type: 'singleChoice' }), '4'],
      [question('N11', { type: 'slider' }), 0],
      [question('N09.liked', { renderer: 'tagInput' }), 'رز، موز'],
      [question('N06', { type: 'longText' }), 'س'.repeat(900)],
      [question('X77'), 'سؤال من الكوتش'],
      [question('X78', { type: 'multiChoice' }), ['a', 'b']],
      [question('X79', { type: 'number' }), 0],
    ];
    for (const [ask, raw] of answers) {
      const item = itemOf(ask, raw, t);
      expect(item, ask.id).not.toBeNull();
      expect(item!.text, ask.id).not.toBe('');
      expect(partOf(ask.id)).toBeTruthy();
    }
  });
  it('a "yes" keeps what was written beside it, and a "no" is still an answer', () => {
    expect(
      itemOf(
        question('N04', { type: 'boolean' }),
        { value: true, detail: 'لاكتوز' },
        t,
      ),
    ).toMatchObject({ kind: 'check', yes: true, more: 'لاكتوز' });
    expect(
      itemOf(question('B03', { type: 'boolean' }), false, t),
    ).toMatchObject({ kind: 'check', yes: false });
  });
  it('allergies, illness, medication and injuries are read together', () => {
    for (const id of ['B03', 'N04', 'N05', 'T02'])
      expect(partOf(id)).toBe('health');
    expect(partOf('N07.meal_count')).toBe('food');
    expect(partOf('T08.system')).toBe('training');
    expect(partOf('whatever')).toBe('more');
  });
  it('an empty answer is not shown as one', () => {
    for (const raw of [null, undefined, '', '  '])
      expect(itemOf(question('B05'), raw, t)).toBeNull();
  });
});

describe('the shared movement', () => {
  it('goes from rest to rest without passing the end', () => {
    expect(settle(0)).toBeCloseTo(0, 3);
    expect(settle(1)).toBeCloseTo(1, 2);
    let last = 0;
    for (let i = 1; i <= 50; i++) {
      const now = settle(i / 50);
      expect(now).toBeGreaterThanOrEqual(last - 1e-9);
      expect(now).toBeLessThanOrEqual(1.0001);
      last = now;
    }
  });
});

describe('typed amounts', () => {
  it('a comma between thousands is not a decimal point', () => {
    expect(readAmount('1,250')).toBe(1250);
    expect(readAmount('1,250.5')).toBe(1250.5);
    expect(readAmount('١٬٢٥٠')).toBe(1250);
  });
  it('a comma before a fraction still is one', () => {
    expect(readAmount('0,5')).toBe(0.5);
    expect(readAmount('12,5')).toBe(12.5);
    expect(readAmount('0,125')).toBe(0.125);
    expect(readAmount('٢٫٥')).toBe(2.5);
  });
  it('the writing line reads them the same way', () => {
    expect(parseLine('1,250 جم رز')).toMatchObject({ amount: 1250, unit: 'g' });
    expect(parseLine('150,5 جم رز')).toMatchObject({ amount: 150.5 });
    expect(parseLine('150 جم رز, فراخ')).toMatchObject({ amount: 150 });
  });
  it('what is not an amount is refused', () => {
    for (const text of ['', '0', '-5', '1e9', 'abc', '1,25,0', '99999999'])
      expect(readAmount(text)).toBeNull();
  });
});
