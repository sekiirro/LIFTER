import { describe, expect, it } from 'vitest';
import data from '../../lib/exercise-catalog/private/seed.json';
import { createIndex, fold } from '../../lib/exercise-catalog/search';
import type { Catalogue, Exercise } from '../../lib/exercise-catalog/types';

const all = data as unknown as Catalogue;
const open = {
  ...all,
  exercises: all.exercises.filter((e) => !e.ask.length),
} as Catalogue;
const index = createIndex(open);
const keys = (q: string, o = {}) =>
  index.search(q, o).matches.map((m) => m.exercise.key);

describe('reading a query', () => {
  it('folds Arabic letter variants, digits, the article and doubled letters', () => {
    expect(fold('الصَّدر العُلوى')).toBe(fold('صدر علوي'));
    expect(fold('رفرفه جانبى')).toBe(fold('رفرفة جانبي'));
    expect(fold('٤٥ درجة')).toBe(fold('45 درجه'));
  });
  it('باي means the muscle, not three letters', () => {
    for (const q of ['باي', 'تمرين باي', 'biceps']) {
      const r = index.search(q);
      expect(r.confidence).toBe('several');
      expect(r.matches.length).toBeGreaterThan(5);
      const biceps = r.matches.map((m) => m.exercise.primary === 'biceps');
      expect(biceps.filter(Boolean).length).toBe(
        open.exercises.filter((e) => e.primary === 'biceps').length,
      );
      // "باي عكسي" trains the forearms: reachable, but after every biceps exercise.
      expect(biceps.lastIndexOf(true)).toBeLessThan(
        biceps.includes(false) ? biceps.indexOf(false) : Infinity,
      );
    }
  });
  it('صدر علوي finds the region, and says so', () => {
    const r = index.search('صدر علوي');
    expect(r.understood[0]?.concept).toEqual({
      kind: 'region',
      codes: ['upper_chest'],
    });
    expect(r.matches.every((m) => m.exercise.region === 'upper_chest')).toBe(
      true,
    );
  });
  it('صدر علوي دامبل finds the dumbbell one first and keeps the rest reachable', () => {
    const r = index.search('صدر علوي دامبل');
    expect(r.matches.map((m) => m.exercise.key)).toEqual([
      'low-incline-dumbbell-chest-press',
    ]);
    expect(r.near?.without).toBe(fold('دامبل'));
    expect(
      r.near?.matches.some((m) => m.exercise.equipment[0] === 'cable'),
    ).toBe(true);
  });
  it('بنش دامبل offers the dumbbell presses and picks none', () => {
    const r = index.search('بنش دامبل');
    expect(r.confidence).toBe('several');
    expect(
      r.matches
        .slice(0, 2)
        .map((m) => m.exercise.key)
        .sort(),
    ).toEqual([
      'flat-dumbbell-chest-press',
      'low-incline-dumbbell-chest-press',
    ]);
  });
  it('رفرفة جانبي is every lateral raise', () => {
    expect(
      new Set(
        index.search('رفرفة جانبي').matches.map((m) => m.exercise.movement),
      ),
    ).toEqual(new Set(['lateral_raise']));
  });
  it('مجنص is the lats', () => {
    expect(index.search('مجنص').matches[0]?.exercise.primary).toBe('lats');
  });
  it('تراي كابل is triceps on a cable', () => {
    const r = index.search('تراي كابل');
    expect(r.matches.length).toBeGreaterThan(5);
    expect(
      r.matches.every(
        (m) =>
          m.exercise.primary === 'triceps' &&
          m.exercise.equipment[0] === 'cable',
      ),
    ).toBe(true);
  });
});

describe('being sure', () => {
  it('an exact abbreviation is exact', () => {
    const r = index.search('SLDL');
    expect([
      r.confidence,
      r.matches[0]?.exercise.key,
      r.matches[0]?.reason,
    ]).toEqual(['exact', 'stiff-leg-deadlift', 'alias']);
  });
  it('an exact name beats everything else', () => {
    const r = index.search('incline dumbbell curl');
    expect([r.confidence, r.matches[0]?.exercise.key]).toEqual([
      'exact',
      'incline-dumbbell-curl',
    ]);
  });
  it('DB press is two movements, so nothing is chosen', () => {
    const r = index.search('DB press');
    expect(r.confidence).toBe('several');
    expect(new Set(r.matches.map((m) => m.exercise.movement))).toEqual(
      new Set(['chest_press', 'shoulder_press']),
    );
  });
  it('RDL has one candidate but the coach did not say dumbbell, so it still asks', () => {
    const r = index.search('RDL');
    expect(r.matches.map((m) => m.exercise.key)).toEqual([
      'dumbbell-romanian-deadlift',
    ]);
    expect([r.confidence, r.matches[0]?.unsaid]).toEqual([
      'several',
      ['dumbel'],
    ]);
  });
  it('a misspelling is corrected, named, and never treated as certain', () => {
    const r = index.search('latral raise');
    expect(r.understood.some((u) => u.corrected)).toBe(true);
    expect(r.matches[0]?.exercise.movement).toBe('lateral_raise');
    expect(r.confidence).toBe('several');
  });
  it('nonsense finds nothing', () => {
    expect(index.search('qwxzpt').confidence).toBe('none');
    expect(index.search('   ').matches).toEqual([]);
  });
});

describe('order, scripts and half-typed words', () => {
  it('words may come in any order and in both scripts', () => {
    expect(keys('biceps cable')).toEqual(keys('cable biceps'));
    expect(keys('db بنش مايل')[0]).toBe('low-incline-dumbbell-chest-press');
    expect(keys('كتف خلفي كابل')[0]).toBe('cable-rear-delt-hyperextension');
  });
  it('answers while the last word is still being typed', () => {
    expect(keys('later')[0]).toMatch(/lateral-raise/);
    expect(keys('incl').length).toBeGreaterThan(2);
    expect(index.search('hack sq').matches[0]?.exercise.key).toBe('hack-squat');
  });
  it('a chosen filter hides, a preference only lifts', () => {
    expect(
      index
        .search('press', { equipment: 'machine' })
        .matches.every((m) => m.exercise.equipment.includes('machine')),
    ).toBe(true);
    const lifted = index.search('press', { prefer: ['machine'] }).matches;
    expect(lifted[0]?.exercise.equipment[0]).toBe('machine');
    expect(lifted.some((m) => m.exercise.equipment[0] === 'dumbbell')).toBe(
      true,
    );
  });
  it('never returns a record that still has an open question', () => {
    const asked = new Set(
      all.exercises.filter((e) => e.ask.length).map((e) => e.key),
    );
    for (const q of ['باي', 'press', 'row', 'kelso', 'raise', 'neck', 'رقبة'])
      expect(keys(q).filter((k) => asked.has(k))).toEqual([]);
  });
});

describe('alternatives and new names', () => {
  it('puts the owner’s own choice first, then the same movement', () => {
    const r = index.alternatives(index.get('incline-smith-machine-press')!);
    expect(r[0]?.exercise.key).toBe('incline-machine-chest-press');
    expect(r[0]?.reasons).toContain('chosen');
    expect(
      r.every((a) => a.exercise.key !== 'incline-smith-machine-press'),
    ).toBe(true);
  });
  it('avoids equipment the client does not have', () => {
    const r = index.alternatives(index.get('cable-lateral-raise')!, {
      avoid: ['cable'],
    });
    expect(r.length).toBeGreaterThan(0);
    expect(r.some((a) => a.exercise.equipment.includes('cable'))).toBe(false);
  });
  it('sees that a new name already exists', () => {
    expect(index.describe('SLDL').same.map((e) => e.key)).toEqual([
      'stiff-leg-deadlift',
    ]);
    expect(
      index.describe('sitting DB lateral raise').repeats.map((e) => e.key),
    ).toEqual(['seated-dumbbell-lateral-raise']);
  });
  it('gives a new variant its family’s muscles', () => {
    const d = index.describe('Kneeling Cable Lateral Raise');
    expect(d).toMatchObject({
      movement: 'lateral_raise',
      equipment: ['cable'],
      traits: ['kneeling'],
      primary: 'side_delts',
    });
    expect(d.same).toEqual([]);
  });
});

it('leaves out what only shares a word, once the query says more than one thing', () => {
  expect(
    index.search('db بنش مايل').matches.map((m) => m.exercise.movement),
  ).toEqual(['chest_press']);
  expect(
    index.search('باي').matches.some((m) => m.exercise.primary !== 'biceps'),
  ).toBe(true);
});

it('never turns a real exercise word into a similar one it happens to hold', () => {
  for (const q of ['plank', 'Plank', 'bear crawl', 'بلانك'])
    expect([
      q,
      index.search(q).confidence,
      index.search(q).matches.length,
    ]).toEqual([q, 'none', 0]);
  for (const q of ['belt', 'rack', 'farmer walk'])
    expect(index.search(q).understood.some((u) => u.corrected)).toBe(false);
  expect(index.search('latral raise').matches[0]!.exercise.movement).toBe(
    'lateral_raise',
  );
});

it('answers 1,000 exercises in under 4 ms per key', () => {
  const many: Exercise[] = Array.from({ length: 1000 }, (_, i) => ({
    ...open.exercises[i % open.exercises.length]!,
    key: `k${i}`,
    id: `k${i}`,
    en: `${open.exercises[i % open.exercises.length]!.en} ${i}`,
  }));
  const big = createIndex({ ...all, exercises: many });
  const queries = [
    'l',
    'la',
    'lat',
    'latral raise',
    'صدر علوي دامبل',
    'db بنش مايل',
    'تراي كابل',
    'incline dumbel pres',
  ];
  big.search('warm up');
  const times: number[] = [];
  for (let n = 0; n < 12; n++)
    for (const q of queries) {
      const t = performance.now();
      big.search(q);
      times.push(performance.now() - t);
    }
  times.sort((a, b) => a - b);
  console.log(
    'median ms',
    times[times.length >> 1]!.toFixed(2),
    'p95',
    times[Math.floor(times.length * 0.95)]!.toFixed(2),
  );
  expect(times[times.length >> 1]!).toBeLessThan(4);
});
