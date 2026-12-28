import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
import {
  solve,
  startCalc,
  type Calc,
} from '../../components/plans/nutrition/nx/calc';
import {
  QUIET,
  weigh,
  type Said,
} from '../../components/plans/nutrition/nx/deficit';
import { copyForReuse, namesPerson } from '../../lib/plan-discovery/reuse';
import type { ClientNutritionProfile } from '../../lib/nutrition-lab/types';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';

const at = '2026-12-20T10:00:00Z';
const fact = <T>(value: T) => ({ value, source: 'intake' as const, at });
const profile = (patch: object = {}) =>
  ({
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
    ...patch,
  }) as unknown as ClientNutritionProfile;
const of = (patch: Partial<Calc> = {}, who = profile()) =>
  solve({ ...startCalc(), ...patch }, who).result!;

describe('the two cuts', () => {
  it('stand exactly 500 and 1,000 under the need that is written above them', () => {
    for (const kg of [48.3, 62, 71.7, 88.5, 120]) {
      const who = profile({ weightKg: fact(kg) });
      const cut = of({ goal: 'cut' }, who);
      const hard = of({ goal: 'cut-hard' }, who);
      expect(Math.round(cut.need) - cut.target).toBe(500);
      expect(Math.round(hard.need) - hard.target).toBe(1000);
      expect([cut.each.cut, cut.each['cut-hard']]).toEqual([-500, -1000]);
    }
  });
  it('leave a share as it was, rounded to ten, and no change at the need itself', () => {
    expect(of({ goal: 'bulk' }).target % 10).toBe(0);
    for (const goal of ['recomp', 'maintain'] as const)
      expect(of({ goal }).target).toBe(Math.round(of({ goal }).need));
  });
  it('know the share of the need that is taken away', () => {
    const hard = of({ goal: 'cut-hard' });
    expect(hard.deficit).toBeCloseTo(1000 / hard.need, 3);
    expect(of({ goal: 'bulk' }).deficit).toBe(0);
  });
  it('can still be moved by hand, and remember where they stood', () => {
    const own = of({ goal: 'cut' });
    const moved = of({
      goal: 'cut',
      tweaks: { cut: { setting: { mode: 'kcal', value: -735 } } },
    });
    expect(Math.round(moved.need) - moved.target).toBe(735);
    expect(moved.planned).toBe(own.target);
  });
  it('do not silence the protections: a small person’s hard cut still says so', () => {
    const small = profile({
      sex: fact('female'),
      weightKg: fact(48),
      heightCm: fact(155),
      dailyActivity: fact('sedentary'),
      wantedTrainingDays: fact(0),
    });
    const codes = of({ goal: 'cut-hard' }, small).guards.map((g) => g.code);
    expect(codes).toContain('below-800');
    expect(codes).toContain('faster-than-studied');
  });
});

describe('the word about a large deficit', () => {
  /** Plays a line of deficits, a second apart, and gives back when something was said. */
  const play = (shares: number[], step = 1000, accepted = false) => {
    let was: Said | undefined;
    return shares.flatMap((share, i) => {
      const { next, say } = weigh(was, share, accepted, i * step);
      was = next;
      return say ? [i] : [];
    });
  };
  it('starts at 30% of the need, not before', () => {
    expect(play([0.299])).toEqual([]);
    expect(play([0.3])).toEqual([0]);
  });
  it('is said once, however the number moves above the line', () =>
    expect(play([0.31, 0.35, 0.42, 0.33, 0.5])).toEqual([0]));
  it('does not come back for every crossing', () =>
    expect(play([0.4, 0.1, 0.4, 0.1, 0.4])).toEqual([0]));
  it('is said again when the line is crossed much later', () =>
    expect(play([0.4, 0.1, 0.4], QUIET)).toEqual([0, 2]));
  it('takes itself back only when the deficit clearly has', () => {
    const over = weigh(undefined, 0.31, false, 0).next;
    expect(weigh(over, 0.29, false, 1).drop).toBe(false);
    expect(weigh(over, 0.27, false, 1).drop).toBe(true);
  });
  it('is not said about a target the day already has', () =>
    expect(play([0.4, 0.45], 1000, true)).toEqual([]));
});

describe('what may leave a client', () => {
  const doc = {
    schemaVersion: 1,
    structure: 'single_day',
    title: { ar: 'خطة منى', en: 'Mona' },
    notes: 'حساسية من البيض',
    dayTypes: [
      {
        id: 't',
        name: { ar: 'يوم منى', en: 'Day' },
        trainingDay: null,
        targets: { kcal: '3100', protein: '185', carbs: '390', fat: '85' },
      },
    ],
    implicitDayTypeId: 't',
    meals: [
      {
        id: 'm',
        name: { ar: 'فطار لمنى', en: 'Breakfast' },
        note: 'من غير لبن',
        recipeUrl: null,
        items: [
          {
            id: 'i',
            foodId: 'f',
            foodVersion: 1,
            quantity: { value: '100', unit: { kind: 'basis', value: 'g' } },
            note: 'خاص',
            alternatives: [],
          },
        ],
      },
    ],
  } as unknown as NutritionDocumentV1;
  it('is food only: no note, target, title or name', () => {
    const text = JSON.stringify(
      copyForReuse(doc, {
        scope: { kind: 'plan' },
        fromClient: true,
        clientName: 'منى أحمد',
      }),
    );
    // A made-up id may hold any three digits.
    const said = text.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '');
    for (const secret of ['حساسية', 'لبن', 'خاص', '3100', '185', 'منى', 'Mona'])
      expect(said).not.toContain(secret);
    expect(text).toContain('"foodId":"f"');
  });
  it('knows a name inside a word, and leaves other words alone', () => {
    const named = namesPerson('منى أحمد');
    expect(named({ ar: 'وجبة لمنى', en: '' })).toBe(true);
    expect(named({ ar: 'فطار', en: 'Breakfast' })).toBe(false);
    expect(namesPerson(null)({ ar: 'منى' })).toBe(false);
  });
});
