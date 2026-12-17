import { describe, expect, it } from 'vitest';

import {
  applyFilters,
  fold,
  inFrequency,
  noFilters,
  ribbonScale,
  summarize,
  type ExerciseInfo,
  type TemplateRecord,
} from '../../components/workout-templates/model';

const item = (id: string, exercise: string, types: string[]) => ({
  id,
  exercise: { identity_id: exercise },
  name: `stored ${exercise}`,
  sets: types.map((type) => ({ type })),
});

const record = (
  id: string,
  title: string,
  updatedAt: string,
  days: unknown[],
  notes = '',
) =>
  ({
    id,
    version: 1,
    title,
    updatedAt,
    document: { schema_version: 1, notes, days },
  }) as unknown as TemplateRecord;

const exercises = new Map<string, ExerciseInfo>([
  ['press', { nameEn: 'Bench press', nameAr: 'ضغط البنش', primary: 'chest' }],
  ['mystery', { nameEn: 'Sled push', nameAr: null, primary: null }],
]);

const upper = record('a', 'Upper strength', '2026-12-10T00:00:00Z', [
  {
    id: 'd1',
    kind: 'session',
    title: 'Push day',
    items: [
      item('i1', 'press', ['warmup', 'working', 'working', 'working']),
      item('i2', 'mystery', ['working']),
    ],
  },
  { id: 'd2', kind: 'rest', title: '', items: [] },
  { id: 'd3', kind: 'session', title: 'Empty day', items: [] },
]);
const old = record(
  'b',
  'برنامج علوي',
  '2026-01-01T00:00:00Z',
  [{ id: 'd1', kind: 'session', title: '', items: [] }],
  'deload week',
);
const all = [upper, old].map((r) => summarize(r, exercises, 'en'));
const muscles = (code: string) => (code === 'chest' ? ['Chest', 'صدر'] : []);
const now = Date.parse('2026-12-11T00:00:00Z');
const run = (patch: Partial<typeof noFilters>) =>
  applyFilters(all, { ...noFilters, ...patch }, muscles, now);

describe('workout template summaries', () => {
  const [first] = all;

  it('counts working sets only, per day and in total', () => {
    expect(first!.days.map((d) => d.sets)).toEqual([4, 0, 0]);
    expect(first!.sets).toBe(4);
    expect(first!.exerciseCount).toBe(2);
  });

  it('keeps rest days and empty training days distinct', () => {
    expect(first!.days.map((d) => d.rest)).toEqual([false, true, false]);
    expect(first!.trainingDays).toBe(2);
    expect(first!.restDays).toBe(1);
  });

  it('credits the primary muscle only and reports the rest apart', () => {
    expect(first!.muscles).toEqual([{ code: 'chest', sets: 3 }]);
    expect(first!.unclassified).toBe(1);
  });

  it('uses the Arabic exercise name, falling back to English', () => {
    const arabic = summarize(upper, exercises, 'ar');
    expect(arabic.days[0]!.exercises.map((e) => e.name)).toEqual([
      'ضغط البنش',
      'Sled push',
    ]);
  });

  it('shares one ribbon scale and never returns zero', () => {
    expect(ribbonScale(all)).toBe(4);
    expect(ribbonScale([])).toBe(1);
  });
});

describe('workout template search, filters and sorting', () => {
  it.each([
    ['upper', 'name'],
    ['push day', 'day'],
    ['bench', 'exercise'],
    ['صدر', 'muscle'],
  ])('explains why "%s" matched', (query, field) => {
    expect(run({ query }).map((r) => [r.template.id, r.match?.field])).toEqual([
      ['a', field],
    ]);
  });

  it('searches notes and folds Arabic letter forms', () => {
    expect(run({ query: 'deload' })[0]!.match?.field).toBe('notes');
    expect(run({ query: 'علوى' })[0]!.template.id).toBe('b');
    expect(fold('أُولى')).toBe(fold('اولي'));
  });

  it('filters by training frequency and modified date', () => {
    expect(run({ frequency: '1-2' })).toHaveLength(2);
    expect(run({ frequency: '5+' })).toHaveLength(0);
    expect(run({ modified: '30' }).map((r) => r.template.id)).toEqual(['a']);
    expect(inFrequency(0, '1-2')).toBe(false);
    expect(inFrequency(6, '5+')).toBe(true);
  });

  it('sorts both directions', () => {
    const ids = (ascending: boolean) =>
      run({ sort: 'sets', ascending }).map((r) => r.template.id);
    expect(ids(true)).toEqual(['b', 'a']);
    expect(ids(false)).toEqual(['a', 'b']);
  });
});
