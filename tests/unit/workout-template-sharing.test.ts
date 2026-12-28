import { describe, expect, it } from 'vitest';
import {
  sharedWorkoutsFrom,
  workoutSharingFrom,
} from '../../lib/workout-templates/sharing';

describe('what the database says about sending a workout template', () => {
  it('is read as it is, and a line of an unknown kind is left out', () => {
    const s = workoutSharingFrom({
      status: 'ok',
      name: 'Push',
      version: 3,
      title: null,
      left: {
        count: 9,
        lines: [
          { kind: 'note', day: 1, at: 'Bench', said: 'His knee' },
          { kind: 'price', said: 'x' },
        ],
      },
      trouble: { own: ['Our press', 4], gone: [], stop: 'surprise' },
      places: [
        { id: 'a', name: 'A', state: 'open', fresh: true },
        { id: 'b', name: 'B', state: 'has', changed: true },
        { id: 'c', name: 'C', state: 'maybe' },
      ],
    })!;
    expect(s.title).toBeNull();
    expect(s.left).toEqual({
      count: 9,
      lines: [{ kind: 'note', day: 1, at: 'Bench', said: 'His knee' }],
    });
    expect(s.trouble).toEqual({ own: ['Our press'], gone: [], stop: null });
    expect(s.places.map((p) => [p.id, p.state, p.fresh, p.changed])).toEqual([
      ['a', 'open', true, false],
      ['b', 'has', false, true],
    ]);
  });
  it('is nothing when it did not answer', () => {
    for (const v of [null, {}, { status: 'gone' }, { status: 'ok' }]) {
      expect(workoutSharingFrom(v)).toBeNull();
      expect(sharedWorkoutsFrom(v)).toBeNull();
    }
    expect(sharedWorkoutsFrom({ status: 'ok', templates: [] })).toEqual([]);
  });
});
