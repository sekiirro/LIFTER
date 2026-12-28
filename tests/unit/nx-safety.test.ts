import { describe, expect, it } from 'vitest';
import {
  solve,
  startCalc,
  type Calc,
} from '../../components/plans/nutrition/nx/calc';
import { planSafety } from '../../components/plans/nutrition/nx/safety';
import type { DayView } from '../../lib/nutrition-lab/ops';
import type { DayTotals, Totals } from '../../lib/nutrition-lab/totals';
import type { ClientNutritionProfile } from '../../lib/nutrition-lab/types';

const at = '2026-12-20T10:00:00Z';
const fact = <T>(value: T) => ({ value, source: 'intake' as const, at });
/** A man of 80 kg and 180 cm: a need far above everything asked about here, and nothing to warn about by himself. */
const profile = (patch: Partial<ClientNutritionProfile> = {}) =>
  ({
    submittedAt: at,
    sex: fact('male'),
    ageYears: fact(30),
    heightCm: fact(180),
    weightKg: fact(80),
    laterWeights: [],
    dailyActivity: fact('light'),
    wantedTrainingDays: fact(3),
    sessionMinutes: fact(60),
    ...patch,
  }) as ClientNutritionProfile;
const macros = (kcal: number) => ({ kcal, protein: 0, carbs: 0, fat: 0 });
type Plan = { target?: number; food?: number; rest?: number; lost?: boolean };
/** What the review would say about these days for this person. */
const review = (
  plan: Plan[],
  person: ClientNutritionProfile | null = profile(),
  patch: Partial<Calc> = {},
) => {
  const list = plan.map(
    ({ target, lost }, index) =>
      ({
        index,
        targets: target ? { ...macros(0), kcal: String(target) } : null,
        meals: lost ? [{ items: [{ id: `gone-${index}` }] }] : [],
      }) as unknown as DayView,
  );
  const totals = {
    days: Object.fromEntries(
      plan.map(({ food = 0, rest }, index) => [
        index,
        {
          all: macros(food),
          rest: rest === undefined ? null : macros(rest),
        } as DayTotals,
      ]),
    ),
    missing: new Set(
      plan.flatMap(({ lost }, i) => (lost ? [`gone-${i}`] : [])),
    ),
  } as unknown as Totals;
  const calc = { ...startCalc(), ...patch };
  const out = planSafety(list, totals, solve(calc, person), calc.pregnancy);
  return {
    ...out,
    stop: out.notes.filter((n) => n.level === 'stop').map((n) => n.code),
    care: out.notes.filter((n) => n.level === 'care').map((n) => n.code),
    of: (code: string) => out.notes.find((n) => n.code === code),
  };
};
const need = solve(startCalc(), profile()).result!.need;

describe('what the review says before a plan is sent', () => {
  it('says nothing about an ordinary plan for an adult', () => {
    const { notes, unchecked } = review([{ target: Math.round(need - 400) }]);
    expect(notes).toEqual([]);
    expect(unchecked).toEqual([]);
  });

  it('under 18 is said whatever the plan is, also when nothing else is known', () => {
    expect(
      review([{ target: 2600 }], profile({ ageYears: fact(17) })).stop,
    ).toEqual(['under-18']);
    const only = {
      ...profile(),
      sex: null,
      heightCm: null,
      weightKg: null,
      dailyActivity: null,
      ageYears: fact(15),
    } as ClientNutritionProfile;
    expect(review([{ food: 2000 }], only).stop).toEqual(['under-18']);
    expect(review([{ target: 2600 }]).stop).toEqual([]);
  });

  it('the birth date is believed before the age on the form', () => {
    const year = new Date().getFullYear();
    const person = profile({
      ageYears: fact(25),
      dateOfBirth: fact(`${year - 16}-01-01`),
    });
    expect(review([{ target: 2600 }], person).stop).toContain('under-18');
  });

  it('pregnancy is said for a woman, never for a man', () => {
    const woman = profile({ sex: fact('female') });
    const yes = { pregnancy: 'yes' as const };
    expect(review([{ target: 2100 }], woman, yes).stop).toContain('pregnancy');
    expect(review([{ target: 2100 }], profile(), yes).stop).toEqual([]);
  });

  it('an unanswered pregnancy question is a reminder, and only with a deficit', () => {
    const woman = profile({ sex: fact('female') });
    const hers = solve(startCalc(), woman).result!.need;
    const cut = [{ target: Math.round(hers - 400) }];
    expect(review(cut, woman).care).toContain('pregnancy-unasked');
    expect(review(cut, woman, { pregnancy: 'no' }).care).toEqual([]);
    expect(review([{ target: Math.round(hers) }], woman).care).toEqual([]);
  });

  it('under 800 is said for a target, for food written by hand and for a rest day', () => {
    expect(review([{ target: 799 }]).stop).toEqual(['below-800']);
    expect(review([{ target: 800 }]).stop).toEqual([]);
    expect(review([{ food: 700 }]).stop).toEqual(['below-800']);
    expect(review([{ target: 2000, food: 1900, rest: 750 }]).stop).toEqual([
      'below-800',
    ]);
    expect(review([{ target: 2000, food: 640 }]).stop).toEqual(['below-800']);
  });

  it('and it names the days, unless it is every day', () => {
    const days = [{ target: 2400 }, { target: 700 }, { target: 2400 }];
    expect(review(days).of('below-800')?.days).toEqual([2]);
    expect(
      review([{ target: 700 }, { target: 700 }]).of('below-800')?.days,
    ).toBeNull();
  });

  it('needs nothing about the client to see a day under 800', () =>
    expect(review([{ target: 600 }], null).stop).toEqual(['below-800']));

  it('an underweight client who is to lose more is said once, by the graver of the two', () => {
    const light = profile({ weightKg: fact(55) });
    const theirs = solve(startCalc(), light).result!.need;
    const loses = review([{ target: Math.round(theirs - 300) }], light);
    expect(loses.stop).toEqual(['underweight-loss']);
    expect(loses.care).not.toContain('underweight');
    const gains = review([{ target: Math.round(theirs + 200) }], light);
    expect(gains.stop).toEqual([]);
    expect(gains.care).toEqual(['underweight']);
  });

  it('a loss faster than 1% a week is not also called a large deficit', () => {
    const { care } = review([{ target: Math.round(need * 0.45) }]);
    expect(care).toContain('faster-than-studied');
    expect(care).not.toContain('large-deficit');
  });

  it('the large deficit of the calculator is said here too', () => {
    expect(review([{ target: Math.round(need * 0.69) }]).care).toContain(
      'large-deficit',
    );
    expect(review([{ target: Math.round(need * 0.75) }]).care).not.toContain(
      'large-deficit',
    );
    expect(review([{ food: Math.round(need * 0.69) }]).care).toContain(
      'large-deficit',
    );
  });

  it('one light day in a week is not a fast loss', () => {
    const week = Array.from({ length: 7 }, (_, i) => ({
      target: Math.round(i === 0 ? need * 0.6 : need * 0.95),
    }));
    expect(review(week).notes).toEqual([]);
  });

  it('a long-term condition counts when calories are taken away', () => {
    const ill = profile({ chronic: fact('Diabetes') });
    expect(review([{ target: Math.round(need - 400) }], ill).care).toEqual([
      'medical',
    ]);
    expect(review([{ target: Math.round(need) }], ill).care).toEqual([]);
  });

  it('food that cannot be counted never makes a day look small', () =>
    expect(review([{ food: 300, lost: true }]).stop).toEqual([]));

  it('what is not known is named, so silence is not read as safe', () => {
    expect(review([{ target: 2200 }], null).unchecked).toEqual(['age', 'size']);
    expect(
      review([{ target: 2200 }], profile({ dailyActivity: null })).unchecked,
    ).toEqual(['need']);
  });

  it('what must be stopped at comes first', () => {
    const small = profile({
      sex: fact('female'),
      ageYears: fact(16),
      weightKg: fact(45),
      heightCm: fact(165),
    });
    const { notes } = review([{ target: 700 }], small);
    const levels = notes.map((note) => note.level);
    expect(levels).toEqual([...levels].sort().reverse());
    expect(notes[0]!.level).toBe('stop');
  });
});
