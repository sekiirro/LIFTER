import { afterAll, describe, expect, it } from 'vitest';
import {
  EXERCISES,
  EXERCISE_BY_ID,
  INDEX,
  refOf,
  stock,
  type StoredExercise,
} from '../../../components/workout-lab/data/library';
import master from '../../../lib/forms/master-intake-definition.json';
import { analyse, SETTINGS } from '../../../lib/workout-lab/engine';
import {
  alternatives,
  buildIndex,
  search,
} from '../../../lib/workout-lab/find';
import { readIntake } from '../../../lib/workout-lab/intake';

const read = (answers: unknown, snapshot: unknown = null) =>
  readIntake(answers, snapshot, master.questions, '2026-12-20T10:00:00Z');

describe("the client's own answers", () => {
  it('reads goal, days and minutes in both languages', () => {
    const f = read({ T01: 'muscle_gain', T03: '5', T04: 75, T05: false });
    expect(f).toMatchObject({
      days: 5,
      minutes: 75,
      care: null,
      goal: { en: 'Muscle Gain', ar: 'تضخيم' },
    });
    expect(f.answers.map((a) => a.say.en)).toEqual([
      'Muscle Gain',
      '5 days',
      '75 minutes',
      'No',
    ]);
    expect(f.answers[2]!.say.ar).toBe('75 دقيقة');
  });
  it('takes the injury from wherever the form kept it', () => {
    for (const answers of [
      { T02: true, 'T02.details': 'الكتف الشمال' },
      { T02: { value: true, detail: 'الكتف الشمال' } },
      { T02: 'الكتف الشمال' },
    ])
      expect(read(answers).care).toBe('الكتف الشمال');
    expect(read({ T02: false }).care).toBeNull();
    expect(read({ T02: { value: false } }).care).toBeNull();
    expect(read({}).care).toBeNull();
  });
  it('does not turn words into a number', () => {
    expect(read({ T04: 'ساعة ونص' }).minutes).toBeNull();
    expect(read({ T04: '1 or 2 hours' }).minutes).toBeNull();
    expect(read({ T04: '٦٠ دقيقة' }).minutes).toBe(60);
    expect(read({ T04: '45' }).minutes).toBe(45);
    expect(read({ T03: 'maybe' }).days).toBeNull();
    expect(read({ T04: 5000 }).minutes).toBeNull();
  });
  it('uses the words the client saw, and leaves out what was not asked', () => {
    const own = {
      questions: [
        {
          id: 'T03',
          label: { en: 'Days?', ar: 'كام يوم؟' },
          choices: ['4'],
          optionLabels: [{ en: 'Four', ar: 'أربعة' }],
        },
      ],
    };
    expect(read({ T03: '4' }, own).answers).toEqual([
      {
        ask: { en: 'Days?', ar: 'كام يوم؟' },
        say: { en: 'Four', ar: 'أربعة' },
      },
    ]);
    expect(read({ T03: '4' }, own).days).toBe(4);
    expect(read({ T03: '', T06: [], Z99: 'x' }).answers).toEqual([]);
    expect(read({ T06: ['chest', 'glutes'] }).answers[0]!.say.en).toMatch(/, /);
  });
  it('never breaks on what it does not know', () => {
    for (const x of [
      null,
      'text',
      7,
      [],
      { T01: { odd: 1 }, T03: null, T04: [], T02: 3 },
    ])
      expect(() => read(x, x)).not.toThrow();
  });
});

describe("the workspace's own library", () => {
  const before = EXERCISES.map((e) => e.id),
    press = EXERCISES.find((e) => e.en === 'Leg Press')!;
  const row = (x: Partial<StoredExercise>): StoredExercise => ({
    id: crypto.randomUUID(),
    scope: 'global',
    version: 1,
    overrideVersion: 0,
    en: 'X',
    ar: null,
    primary: 'quads',
    secondary: [],
    equipment: ['machine'],
    alternatives: [],
    reps: null,
    rest: null,
    rir: null,
    ...x,
  });
  const mine = row({
    scope: 'workspace',
    en: 'Gym Corner Sled',
    ar: 'زلاجة الركن',
    primary: 'quads',
    secondary: ['glutes'],
    reps: { min: 10, max: 20 },
    rest: 75,
    rir: 1,
  });
  const leg = row({
    id: press.id,
    version: 4,
    overrideVersion: 2,
    en: 'Leg Press',
    ar: 'ليج برس بتاعنا',
    secondary: ['glutes'],
  });
  const old = row({ en: 'Forgotten Machine', primary: 'chest', gone: true });
  /* Once the database has a place for them, its own facts win over the published records. */
  const told = row({
    id: EXERCISES.find((e) => e.en === 'Hack Squat')!.id,
    en: 'Hack Squat',
    more: {
      aliases: ['sled squat'],
      movement: 'hip_extension',
      perSide: true,
      kind: 'hold',
      sets: 5,
      seconds: { min: 20, max: 40 },
      rir: [2, 1],
    },
  });
  stock([mine, leg, old, told], 'w');
  afterAll(() => {
    expect(before.length).toBe(86);
  });

  it('can choose what the workspace has, and only that', () => {
    expect(EXERCISES.map((e) => e.en).sort()).toEqual([
      'Gym Corner Sled',
      'Hack Squat',
      'Leg Press',
    ]);
    expect(EXERCISE_BY_ID.get(old.id)).toMatchObject({
      en: 'Forgotten Machine',
      primary: 'chest',
      counts: true,
    });
  });
  it('keeps the workspace’s names and numbers', () => {
    expect(EXERCISE_BY_ID.get(leg.id)!.ar).toBe('ليج برس بتاعنا');
    expect(EXERCISE_BY_ID.get(mine.id)).toMatchObject({
      reps: { min: 10, max: 20 },
      rest: 75,
      rir: 1,
      sets: null,
    });
  });
  it('believes the database about what it has a place for', () => {
    expect(EXERCISE_BY_ID.get(told.id)).toMatchObject({
      perSide: true,
      counts: false,
      timed: true,
      sets: 5,
      seconds: { min: 20, max: 40 },
      rir: [2, 1],
    });
    expect(
      search(buildIndex(INDEX, EXERCISES), 'sled squat').hits[0]!.entry.id,
    ).toBe(told.id);
  });
  it('writes the exact version, and whose it is', () => {
    expect(refOf(leg.id)).toEqual({
      source: 'global',
      identity_id: leg.id,
      version: 4,
      overrideVersion: 2,
      overrideWorkspaceId: 'w',
    });
    expect(refOf(mine.id)).toEqual({
      source: 'workspace_private',
      identity_id: mine.id,
      version: 1,
      workspace_id: 'w',
    });
    expect(refOf(crypto.randomUUID())).toBeNull();
  });
  it('finds them by either name and by the names coaches use', () => {
    const index = buildIndex(INDEX, EXERCISES);
    expect(search(index, 'corner sled').hits[0]!.entry.id).toBe(mine.id);
    expect(search(index, 'زلاجة').hits[0]!.entry.id).toBe(mine.id);
    expect(search(index, 'ليج برس').hits[0]!.entry.id).toBe(leg.id);
    expect(
      search(index, 'forgotten machine').hits.some(
        (h) => h.entry.id === old.id,
      ),
    ).toBe(false);
    expect(
      alternatives(index, mine.id)
        .map((a) => a.entry.id)
        .filter((id) => id !== told.id),
    ).toEqual([leg.id]);
  });
  it('counts an exercise that left the library, and nothing for one nobody knows', () => {
    const item = (ex: string) => ({
      id: crypto.randomUUID(),
      ex,
      reps: null,
      seconds: null,
      rir: null,
      rest: null,
      note: '',
      alts: [],
      sets: [1, 2, 3].map(() => ({
        id: crypto.randomUUID(),
        kind: 'working' as const,
        load: { mode: 'bodyweight' as const },
      })),
    });
    const a = analyse(
      {
        note: '',
        days: [
          {
            id: 'd',
            kind: 'session',
            title: '',
            note: '',
            items: [item(old.id), item('nobody')],
          },
        ],
      },
      EXERCISE_BY_ID,
      SETTINGS,
    );
    expect([...a.muscles.keys()]).toEqual(['chest']);
  });
  /* Last: it puts another library in place. */
  it('offers what the workspace chose instead of an exercise first, whatever its muscle', () => {
    const bench = row({ en: 'Our Press', primary: 'chest' }),
      close = row({ en: 'Our Second Press', primary: 'chest' }),
      far = row({ en: 'Our Pull', primary: 'lats', equipment: ['cable'] });
    bench.alternatives = [far.id, crypto.randomUUID()];
    stock([bench, close, far], 'w');
    const found = alternatives(buildIndex(INDEX, EXERCISES), bench.id);
    expect(found.map((a) => a.entry.id)).toEqual([far.id, close.id]);
    expect(found[0]!.reasons[0]).toBe('chosen');
    expect(found[1]!.reasons).not.toContain('chosen');
  });
});
