import { describe, expect, it } from 'vitest';
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';
import {
  filterExerciseOptions,
  isValidLoadText,
  parseRepsDraft,
  parseRestDraft,
  parseRirDraft,
  summarizeWorkoutDay,
  summarizeWorkoutPlan,
} from '../../lib/workout-planner/lab-view';

const ref = {
  source: 'global' as const,
  identity_id: '11111111-1111-4111-8111-111111111111',
  version: 1,
};
const set = (id: string, type: 'warmup' | 'working') => ({
  id,
  type,
  load: { mode: 'bodyweight' as const },
});
const doc: WorkoutDocumentV1 = {
  schema_version: 1,
  days: [
    {
      id: '21111111-1111-4111-8111-111111111111',
      kind: 'session',
      items: [
        {
          id: '31111111-1111-4111-8111-111111111111',
          exercise: ref,
          name: 'Back squat',
          alternatives: [],
          sets: [
            set('41111111-1111-4111-8111-111111111111', 'warmup'),
            set('41111111-1111-4111-8111-111111111112', 'working'),
            set('41111111-1111-4111-8111-111111111113', 'working'),
          ],
        },
        {
          id: '31111111-1111-4111-8111-111111111112',
          exercise: ref,
          name: 'Press',
          alternatives: [],
          sets: [],
        },
      ],
    },
    { id: '21111111-1111-4111-8111-111111111112', kind: 'rest', items: [] },
  ],
};

describe('workout lab summaries', () => {
  it('counts working sets only toward volume and keeps warm-ups apart', () => {
    expect(summarizeWorkoutDay(doc.days[0]!)).toEqual({
      exercises: 2,
      workingSets: 2,
      warmupSets: 1,
    });
  });
  it('rest days contribute zero', () => {
    expect(summarizeWorkoutDay(doc.days[1]!)).toEqual({
      exercises: 0,
      workingSets: 0,
      warmupSets: 0,
    });
  });
  it('sums the plan', () => {
    expect(summarizeWorkoutPlan(doc)).toEqual({
      sessions: 1,
      rest: 1,
      exercises: 2,
      workingSets: 2,
      warmupSets: 1,
    });
  });
});

describe('exercise search', () => {
  const options = [
    { label: 'Back squat' },
    { label: 'سكوات خلفي' },
    { label: 'Bench press' },
  ];
  it('matches case-insensitively and keeps all on empty query', () => {
    expect(filterExerciseOptions(options, 'SQUAT')).toEqual([options[0]]);
    expect(filterExerciseOptions(options, 'سكوات')).toEqual([options[1]]);
    expect(filterExerciseOptions(options, '  ')).toHaveLength(3);
    expect(filterExerciseOptions(options, 'zzz')).toEqual([]);
  });
});

describe('prescription drafts follow the document rules', () => {
  it('reps', () => {
    expect(parseRepsDraft({ mode: 'fixed', value: '8' })).toEqual({ value: 8 });
    expect(parseRepsDraft({ mode: 'fixed', value: '0' })).toBeNull();
    expect(parseRepsDraft({ mode: 'fixed', value: '' })).toBeNull();
    expect(parseRepsDraft({ mode: 'fixed', value: '101' })).toBeNull();
    expect(parseRepsDraft({ mode: 'range', min: '6', max: '10' })).toEqual({
      min: 6,
      max: 10,
    });
    expect(parseRepsDraft({ mode: 'range', min: '10', max: '6' })).toBeNull();
  });
  it('rest', () => {
    expect(parseRestDraft('')).toBeUndefined();
    expect(parseRestDraft('90')).toBe(90);
    expect(parseRestDraft('100')).toBeNull();
    expect(parseRestDraft('615')).toBeNull();
    expect(parseRestDraft('1.5')).toBeNull();
  });
  it('rir', () => {
    expect(parseRirDraft('')).toBeUndefined();
    expect(parseRirDraft('0')).toBe(0);
    expect(parseRirDraft('5')).toBe(5);
    expect(parseRirDraft('6')).toBeNull();
  });
  it('load text', () => {
    expect(isValidLoadText('20')).toBe(true);
    expect(isValidLoadText('22.5')).toBe(true);
    expect(isValidLoadText('0')).toBe(false);
    expect(isValidLoadText('-5')).toBe(false);
    expect(isValidLoadText('01')).toBe(false);
    expect(isValidLoadText('')).toBe(false);
  });
});
