import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientNutritionProfile } from '../../lib/nutrition-lab/types';
import type { NutritionDocumentV1 } from '../../lib/plans/nutrition/types';

const server = vi.hoisted(() => ({
  profile: null as unknown,
  entries: [] as unknown,
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/nutrition-lab/server', () => ({
  readClientNutritionProfile: vi.fn(async () => server.profile),
}));
vi.mock('../../components/plans/nutrition/nutrition-lab-reader', () => ({
  readNutritionTemplateFoods: vi.fn(async () => server.entries),
}));

import {
  checkedFacts,
  readCheckedFacts,
  solve,
  startCalc,
  type Calc,
} from '../../components/plans/nutrition/nx/calc';
import { checkBeforePublish } from '../../components/plans/nutrition/nx/publish-check.server';

const at = '2026-12-20T10:00:00Z';
const fact = <T>(value: T) => ({ value, source: 'intake' as const, at });
const person = (patch: Partial<ClientNutritionProfile> = {}) =>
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
    allergies: null,
    ...patch,
  }) as unknown as ClientNutritionProfile;
const plan = (kcal: number, items: unknown[] = []) =>
  ({
    schemaVersion: 1,
    structure: 'single_day',
    title: { ar: 'خطة', en: 'Plan' },
    notes: null,
    implicitDayTypeId: 'every',
    dayTypes: [
      {
        id: 'every',
        name: { ar: 'كل يوم', en: 'Every day' },
        targets: { kcal: String(kcal), protein: '0', carbs: '0', fat: '0' },
      },
    ],
    meals: [{ id: 'm', name: { ar: 'وجبة', en: 'Meal' }, note: null, items }],
  }) as unknown as NutritionDocumentV1;
const need = solve(startCalc(), person()).result!.need;

/** Sends this plan the way the review does, for what the coach typed and acknowledged. */
const send = (
  doc: NutritionDocumentV1,
  agreed: unknown = [],
  typed: Partial<Calc> = {},
  { version = 4, facts }: { version?: number; facts?: unknown } = {},
) => {
  const calc = { ...startCalc(), ...typed };
  const row = { data: { content: doc, draft_version: 4 }, error: null };
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => row,
  };
  return checkBeforePublish({ from: () => query } as never, {
    workspaceId: 'w',
    clientId: 'c',
    planId: 'p',
    version,
    review: { facts: facts ?? checkedFacts(calc, solve(calc, null)), agreed },
  });
};

beforeEach(() => {
  server.profile = person();
  server.entries = [];
});

describe('the check the server does before a plan is sent', () => {
  it('lets an ordinary plan through with nothing to acknowledge', async () =>
    expect(await send(plan(Math.round(need - 300)))).toBe('ok'));

  it('blocks a day under 800, whatever was acknowledged', async () => {
    const all = ['below-800', 'under-18', 'underweight-loss', 'below-resting'];
    expect(await send(plan(700), all)).toBe('safety_blocked');
    server.profile = person({ ageYears: fact(16) });
    expect(await send(plan(700), all)).toBe('safety_blocked');
  });

  it.each([
    ['under 18', 'under-18', plan(2600), person({ ageYears: fact(16) })],
    [
      'an underweight client losing more',
      'underweight-loss',
      plan(2050),
      person({ weightKg: fact(55) }),
    ],
  ])('sends %s once it was acknowledged', async (_, code, doc, who) => {
    server.profile = who;
    expect(await send(doc)).toBe('safety_not_acknowledged');
    expect(await send(doc, ['allergy'])).toBe('safety_not_acknowledged');
    expect(await send(doc, [code])).toBe('ok');
  });

  it('asks for each other warning by name', async () => {
    const doc = plan(Math.round(need - 300));
    server.profile = person({
      chronic: fact('Diabetes'),
      allergies: fact('Peanuts'),
    });
    expect(await send(doc)).toBe('safety_not_acknowledged');
    expect(await send(doc, ['medical'])).toBe('safety_not_acknowledged');
    expect(await send(doc, ['medical', 'allergy'])).toBe('ok');
  });

  it('what could not be checked has to be acknowledged too', async () => {
    server.profile = null;
    expect(await send(plan(2200))).toBe('safety_not_acknowledged');
    expect(await send(plan(2200), ['unknown-age', 'unknown-size'])).toBe('ok');
    server.profile = person();
    const lost = plan(Math.round(need), [
      {
        id: 'i',
        foodId: 'gone',
        foodVersion: 1,
        quantity: { value: '100', unit: { kind: 'basis', value: 'g' } },
        note: null,
        alternatives: [],
      },
    ]);
    expect(await send(lost)).toBe('safety_not_acknowledged');
    expect(await send(lost, ['uncounted'])).toBe('ok');
  });

  it('believes a correction the coach typed', async () => {
    server.profile = person({ ageYears: fact(3) });
    expect(await send(plan(2600))).toBe('safety_not_acknowledged');
    expect(await send(plan(2600), [], { age: 30 })).toBe('ok');
  });

  it('never sends what it could not check', async () => {
    expect(await send(plan(2600), [], {}, { version: 3 })).toBe(
      'stale_version',
    );
    expect(await send(plan(2600), 'yes')).toBe('invalid_input');
    expect(await send(plan(2600), [], {}, { facts: { age: '30' } })).toBe(
      'invalid_input',
    );
    server.entries = null;
    expect(await send(plan(2600))).toBe('unavailable');
  });
});

describe('the facts on their way to the server', () => {
  it('give the same answer on both sides', () => {
    const calc = {
      ...startCalc(),
      kg: 91,
      fat: 18,
      fatKind: 'measured',
    } as Calc;
    const here = solve(calc, person());
    const there = solve(readCheckedFacts(checkedFacts(calc, here))!, person());
    expect(there.result!.need).toBe(here.result!.need);
    expect(there.result!.lean).toBe(here.result!.lean);
  });
  it.each([
    ['text for a number', { kg: '80' }],
    ['no number at all', { kg: Number.NaN }],
    ['an equation nobody has', { equation: 'mine' }],
    ['a missing value', { met: undefined }],
  ])('refuse %s', (_, patch) => {
    const calc = startCalc();
    const facts = checkedFacts(calc, solve(calc, null));
    expect(readCheckedFacts({ ...facts, ...patch })).toBeNull();
  });
});
