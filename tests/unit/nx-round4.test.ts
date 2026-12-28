import { describe, expect, it } from 'vitest';
import {
  settingFor,
  solve,
  standard,
  startCalc,
} from '../../components/plans/nutrition/nx/calc';
import {
  EDITOR_TIGHT,
  LOW,
  RAIL,
  share,
} from '../../components/plans/nutrition/nx/share';
import {
  mainMacro,
  wholeShares,
} from '../../components/plans/nutrition/nx/split';
import * as ops from '../../lib/nutrition-lab/ops';
import type { ClientNutritionProfile } from '../../lib/nutrition-lab/types';
import { F, id, item, meal, plan } from './nx-fixture';

const at = '2026-12-20T10:00:00Z';
const fact = <T>(value: T) => ({ value, source: 'intake' as const, at });
const profile = (patch: Partial<ClientNutritionProfile> = {}) =>
  ({
    assignmentId: null,
    formTitle: null,
    submittedAt: at,
    sex: fact('female'),
    dateOfBirth: null,
    ageYears: fact(28),
    heightCm: fact(164),
    weightKg: fact(62),
    laterWeights: [],
    goal: fact('cutting'),
    clientGoalType: null,
    dailyActivity: fact('moderate'),
    wantedTrainingDays: fact(4),
    sessionMinutes: fact(50),
    otherSport: null,
    bodyFatPicture: fact(25),
    mealCount: null,
    trainingTiming: null,
    weighing: null,
    hunger: null,
    budget: null,
    budgetFoods: [],
    liked: [],
    disliked: [],
    allergies: null,
    medication: null,
    chronic: null,
    job: null,
    typicalDay: null,
    ...patch,
  }) as ClientNutritionProfile;

describe('the form fills the calculator', () => {
  it('uses the training days and minutes by themselves', () => {
    const { known, result } = solve(startCalc(), profile());
    expect(known.sessions).toMatchObject({ value: 4, source: 'intake' });
    expect(known.minutes).toMatchObject({ value: 50, source: 'intake' });
    expect(result!.training).toBeGreaterThan(0);
    expect(result!.resting + result!.life + result!.training).toBeCloseTo(
      result!.need,
      6,
    );
  });
  it('a typed value wins, and forgetting it brings the form back', () => {
    const typed = solve({ ...startCalc(), sessions: 0 }, profile());
    expect(typed.known.sessions).toMatchObject({
      value: 0,
      source: 'typed',
      given: 4,
    });
    expect(typed.result!.training).toBe(0);
    expect(solve(startCalc(), profile()).known.sessions.value).toBe(4);
  });
  it('never invents training when the form has none', () => {
    const { known, result } = solve(
      startCalc(),
      profile({ wantedTrainingDays: null, sessionMinutes: null }),
    );
    expect(known.sessions).toMatchObject({ value: null, source: 'missing' });
    expect(known.minutes.source).toBe('assumed');
    expect(result!.training).toBe(0);
  });
  it('a body-fat picture is an estimate until someone says it was measured', () => {
    const guess = solve(startCalc(), profile());
    expect(guess.known.fat.value).toBe(25);
    expect(guess.known.fatKind).toBe('estimate');
    expect(guess.measuredFat).toBeNull();
    expect(guess.result!.lean).toBeNull();
    const corrected = solve({ ...startCalc(), fat: 27 }, profile());
    expect(corrected.known.fatKind).toBe('estimate');
    const real = solve(
      { ...startCalc(), fat: 27, fatKind: 'measured' },
      profile(),
    );
    expect(real.measuredFat).toBe(27);
  });
  it('one multiplier never counts training twice', () => {
    const { result } = solve(
      { ...startCalc(), method: 'multiplier', factor: 1.55 },
      profile(),
    );
    expect(result!.training).toBe(0);
    expect(result!.need).toBeCloseTo(result!.resting * 1.55, 6);
  });
});

describe('pregnancy', () => {
  it('an old answer never reaches a man', () => {
    const calc = { ...startCalc(), pregnancy: 'yes' as const };
    const codes = (p: ClientNutritionProfile) =>
      solve(calc, p).result!.guards.map((guard) => guard.code);
    expect(codes(profile())).toContain('pregnancy');
    expect(codes(profile({ sex: fact('male') }))).not.toContain('pregnancy');
  });
});

describe('goals', () => {
  it('a change for one client stays with that goal', () => {
    const setting = { mode: 'kcal' as const, value: -300 };
    const calc = { ...startCalc(), tweaks: { cut: { setting } } };
    const cut = solve(calc, profile());
    expect(cut.goal).toBe('cut');
    expect(cut.tweaked).toBe(true);
    expect(cut.result!.target).toBeCloseTo(cut.result!.need - 300, -1);
    const bulk = solve({ ...calc, goal: 'bulk' }, profile());
    expect(bulk.tweaked).toBe(false);
    expect(bulk.rules).toEqual(standard('bulk'));
  });
  it('the coach’s own start is used, and can be put back', () => {
    const mine = {
      ...standard('cut'),
      setting: { mode: 'percent' as const, value: -15 },
      protein: { basis: 'weight' as const, perKg: 2.2 },
    };
    const own = solve(startCalc(), profile(), null, { cut: mine });
    expect(own.rules).toEqual(mine);
    expect(own.tweaked).toBe(false);
    expect(solve(startCalc(), profile()).rules).toEqual(standard('cut'));
  });
  it('the same change reads the same in every unit', () => {
    for (const mode of ['kcal', 'percent', 'pace'] as const) {
      const setting = settingFor(mode, -400, 2200, 62);
      const { result } = solve(
        { ...startCalc(), goal: 'cut', tweaks: { cut: { setting } } },
        profile(),
      );
      const exact =
        mode === 'percent' ? (setting.value / 100) * result!.need : -400;
      // Calories are kept to the calorie; a share or a pace is rounded to ten.
      const step = mode === 'kcal' ? 1 : 10;
      expect(result!.target).toBe(
        Math.round((result!.need + exact) / step) * step,
      );
    }
  });
});

describe('sharing the width', () => {
  const base = {
    width: 1184,
    folded: { plan: false, meals: false, editor: false },
    sizes: { plan: null, meals: null },
    recent: [] as ('plan' | 'meals' | 'editor')[],
    tool: false,
    focus: false,
  };
  it('always adds up, and never leaves everything folded', () => {
    for (const width of [760, 900, 1040, 1184, 1440, 1900])
      for (const plan of [true, false])
        for (const meals of [true, false])
          for (const editor of [true, false])
            for (const tool of [true, false]) {
              const shape = share({
                ...base,
                width,
                tool,
                folded: { plan, meals, editor },
              });
              const { widths, rail } = shape;
              expect(widths.plan + widths.meals + widths.editor).toBe(
                width - 48,
              );
              expect(rail.plan && rail.meals && rail.editor).toBe(false);
              for (const key of ['plan', 'meals'] as const)
                if (rail[key]) expect(widths[key]).toBe(RAIL);
              if (rail.editor) expect(widths.editor).toBe(RAIL);
            }
  });
  it('gives way in the order columns were opened', () => {
    const narrow = { ...base, width: 1000 };
    expect(share({ ...narrow, recent: ['plan', 'meals'] }).rail).toMatchObject({
      plan: false,
      meals: true,
    });
    expect(share({ ...narrow, recent: ['meals', 'plan'] }).rail).toMatchObject({
      plan: true,
      meals: false,
    });
  });
  it('a tool from the rail opens its column beside the editor, and the day gives way only when it must', () => {
    const asked = { ...base, tool: true };
    const plan = { plan: true, meals: false, editor: false };
    const roomy = share({ ...asked, width: 1184, folded: plan });
    expect(roomy).toMatchObject({ lent: true, tight: false });
    expect(roomy.rail).toEqual({ plan: false, meals: false, editor: false });
    const narrow = share({ ...asked, width: 900, folded: plan });
    expect(narrow).toMatchObject({ lent: true, tight: true });
    expect(narrow.rail).toEqual({ plan: false, meals: true, editor: false });
    expect(narrow.widths.editor).toBeGreaterThanOrEqual(EDITOR_TIGHT);
    // Its own column is open: the tool is no guest.
    expect(share({ ...asked, width: 1500 }).lent).toBe(false);
  });
  it('with the editor folded the two sides share the desk, each with its smallest width', () => {
    const wide = (width: number, size: number | null) =>
      share({
        ...base,
        width,
        folded: { plan: false, meals: false, editor: true },
        sizes: { plan: null, meals: null, wide: size },
      }).widths;
    for (const width of [1040, 1440, 1900])
      for (const size of [null, 0, 400, 5000]) {
        const { plan, meals, editor } = wide(width, size);
        expect(editor).toBe(RAIL);
        expect(plan).toBeGreaterThanOrEqual(LOW.plan);
        expect(meals).toBeGreaterThanOrEqual(LOW.meals);
      }
    expect(wide(1900, 900).plan).toBe(900);
  });
  it('an open editor keeps its smallest useful width beside two columns', () => {
    expect(share(base).widths.editor).toBeGreaterThanOrEqual(LOW.editor);
  });
});

describe('days', () => {
  const two = () =>
    ops.duplicateDay(
      plan([meal('الفطار', [item(F.oats, 80)])]),
      0,
      { ar: 'يوم 2', en: 'Day 2' },
      { ar: 'يوم 1', en: 'Day 1' },
      id,
    );
  it('moves with everything that belongs to it', () => {
    const doc = ops.setDayNote(two(), 1, 'ملاحظة');
    const moved = ops.days(ops.moveDay(doc, 1, 0));
    expect(moved.map((day) => day.name?.en)).toEqual(['Day 2', 'Day 1']);
    expect(moved[0]!.note).toBe('ملاحظة');
    expect(moved.map((day) => day.index)).toEqual([0, 1]);
    expect(ops.moveDay(doc, 1, 1)).toBe(doc);
  });
  it('clears the food of one day only', () => {
    const cleared = ops.days(ops.clearDay(two(), 1));
    expect(cleared[1]!.meals).toEqual([]);
    expect(cleared[0]!.meals).toHaveLength(1);
    expect(cleared[1]!.name?.en).toBe('Day 2');
  });
  it('never removes the only day', () => {
    const one = plan([meal('الفطار', [])]);
    expect(ops.removeDay(one, 0)).toBe(one);
  });
});

describe('numbers that are read together', () => {
  it('always share out a whole hundred', () => {
    for (const parts of [
      [157 * 4, 241 * 4, 70 * 9],
      [112 * 4, 346 * 4, 50 * 9],
      [1, 1, 1],
      [0, 5, 0],
    ])
      expect(wholeShares(parts).reduce((a, b) => a + b, 0)).toBe(100);
    expect(wholeShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholeShares([0, 0, 0])).toEqual([0, 0, 0]);
  });
  it('name what a food is for, and nothing when nothing leads', () => {
    expect(mainMacro({ kcal: 297, protein: 56, carbs: 0, fat: 6.4 })).toBe(
      'protein',
    );
    expect(mainMacro({ kcal: 88, protein: 0, carbs: 0, fat: 10 })).toBe('fat');
    expect(mainMacro({ kcal: 0, protein: 0, carbs: 0, fat: 0 })).toBeNull();
    expect(mainMacro({ kcal: 108, protein: 9, carbs: 9, fat: 4 })).toBeNull();
  });
});
