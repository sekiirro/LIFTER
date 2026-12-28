import { describe, expect, it } from 'vitest';
import {
  checkProgram,
  countChanges,
  diffPrograms,
  putBack,
} from '../../../lib/workout-lab/diff';
import {
  addItems,
  blankDay,
  addDay,
  moveItems,
  removeItems,
  replaceExercise,
  setField,
  setNote,
  stepItems,
} from '../../../lib/workout-lab/ops';
import type { Item, Program } from '../../../lib/workout-lab/types';

const item = (id: string, sets = 3): Item => ({
  id,
  ex: `ex-${id}`,
  reps: { min: 8, max: 12 },
  seconds: null,
  rir: 1,
  rest: 90,
  note: '',
  alts: [],
  sets: Array.from({ length: sets }, (_, i) => ({
    id: `${id}${i}`,
    kind: 'working',
    load: { mode: 'bodyweight' },
  })),
});
const base: Program = {
  note: '',
  days: [
    {
      id: 'd1',
      kind: 'session',
      title: 'A',
      note: '',
      items: [item('a'), item('b'), item('c')],
    },
    { id: 'd2', kind: 'session', title: 'B', note: '', items: [item('e')] },
  ],
};
const ids = (...x: string[]) => new Set(x);

describe('what changed', () => {
  it('is nothing for the same program', () =>
    expect(diffPrograms(base, structuredClone(base))).toEqual([]));
  it('names each number', () => {
    const now = setField(
      setField(base, ids('a'), 'sets', 4),
      ids('a'),
      'rest',
      120,
    );
    const [d] = diffPrograms(base, now);
    expect(d!.items).toMatchObject([
      { kind: 'changed', id: 'a', what: ['sets', 'rest'] },
    ]);
    expect(countChanges(diffPrograms(base, now))).toBe(1);
  });
  it('keeps a replaced exercise as one row', () =>
    expect(
      diffPrograms(base, replaceExercise(base, ids('b'), 'other'))[0]!.items,
    ).toMatchObject([{ kind: 'changed', what: ['ex'] }]));
  it('says a moved exercise came from another day and is not removed there', () => {
    const list = diffPrograms(base, moveItems(base, ids('a'), 'd2', 0));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: 'd2',
      items: [{ kind: 'changed', what: ['day'], fromDay: 'd1' }],
    });
  });
  it('sees a new order without blaming any exercise', () =>
    expect(diffPrograms(base, stepItems(base, ids('a'), 1))[0]).toMatchObject({
      reordered: true,
      items: [],
    }));
});
describe('putting one change back', () => {
  const back = (now: Program, day: string) => {
    const d = diffPrograms(base, now).find((x) => x.id === day)!;
    return putBack(base, now, d.items[0]!, day);
  };
  it.each([
    ['numbers', setField(base, ids('a'), 'sets', 5), 'd1'],
    ['a removal', removeItems(base, ids('b')), 'd1'],
    ['an addition', addItems(base, 'd2', [item('z')]), 'd2'],
    ['a move', moveItems(base, ids('b'), 'd2'), 'd2'],
    ['a note', setNote(base, 'c', 'slow'), 'd1'],
  ])('%s', (_n, now, day) =>
    expect(diffPrograms(base, back(now, day))).toEqual([]),
  );
  it('leaves other changes alone', () => {
    const now = setField(removeItems(base, ids('b')), ids('c'), 'rir', 0);
    const d = diffPrograms(base, now)[0]!;
    const out = putBack(
      base,
      now,
      d.items.find((c) => c.kind === 'removed')!,
      'd1',
    );
    expect(diffPrograms(base, out)[0]!.items).toMatchObject([
      { id: 'c', what: ['rir'] },
    ]);
  });
});
describe('before publishing', () => {
  it('stops at an empty day and only points at a missing number', () => {
    const p = setField(
      addDay(base, blankDay('session')),
      ids('a'),
      'rest',
      null,
    );
    const { stops, looks } = checkProgram(p);
    expect(stops.map((s) => s.kind)).toEqual(['empty_day']);
    expect(looks).toEqual([{ kind: 'no_rest', ids: ['a'] }]);
  });
  it('a plan of rest days has nothing to publish', () =>
    expect(
      checkProgram({ note: '', days: [blankDay('rest')] }).stops[0]!.kind,
    ).toBe('no_days'));
});
