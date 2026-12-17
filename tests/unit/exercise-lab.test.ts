import { describe, expect, it, vi } from 'vitest';
import {
  fromDocument,
  parseRepsText,
  toDocument,
  type LabLibraryEntry,
} from '../../components/workout-planner/exercise-lab/model';
import {
  createSync,
  type SyncPlan,
} from '../../components/workout-planner/exercise-lab/sync';
import type { WorkoutDocumentV1 } from '../../lib/workout-planner/document';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ref = { source: 'global' as const, identity_id: id(9), version: 1 };
const library: LabLibraryEntry[] = [
  {
    id: id(9),
    name: 'Press',
    muscle: 'Chest',
    equip: [],
    video: null,
    cues: null,
    ref,
  },
];
const stored = {
  schema_version: 1,
  notes: 'plan note',
  days: [
    {
      id: id(1),
      kind: 'session',
      title: 'Push',
      items: [
        {
          id: id(2),
          exercise: ref,
          name: 'Press',
          reps: { min: 6, max: 10 },
          restSec: 90,
          rir: 2,
          alternatives: [],
          sets: [
            { id: id(3), type: 'warmup', load: { mode: 'bodyweight' } },
            {
              id: id(4),
              type: 'working',
              load: { mode: 'added_weight', value: '80', unit: 'kg' },
            },
          ],
        },
      ],
    },
  ],
} as unknown as WorkoutDocumentV1;

describe('exercise lab model', () => {
  it('parses reps', () => {
    expect(parseRepsText('8')).toEqual({ value: 8 });
    expect(parseRepsText('6-10')).toEqual({ min: 6, max: 10 });
    expect(parseRepsText('10-6')).toBeNull();
    expect(parseRepsText('101')).toBeNull();
    expect(parseRepsText('amrap')).toBeNull();
  });

  it('round-trips a stored document without losing sets or loads', () => {
    const plan = fromDocument(stored, library);
    expect(plan.days[0]!.ex[0]!).toMatchObject({
      muscle: 'Chest',
      warm: 1,
      sets: 1,
      reps: '6–10',
    });
    expect(toDocument(plan)).toEqual(stored);
  });

  it('copies the last load when a set is added', () => {
    const plan = fromDocument(stored, library);
    plan.days[0]!.ex[0]!.sets = 2;
    const sets = toDocument(plan, () => id(5)).days[0]!.items[0]!.sets;
    expect(sets).toHaveLength(3);
    expect(sets[2]).toEqual({
      id: id(5),
      type: 'working',
      load: { mode: 'added_weight', value: '80', unit: 'kg' },
    });
  });
});

const plan = (): SyncPlan => ({
  id: id(7),
  name: '',
  status: 'draft',
  order: 0,
  ...fromDocument(stored, library),
});

function setup() {
  const api = {
    saveDraft: vi.fn(async () => ({ status: 'ok', version: 2 })),
    saveLabel: vi.fn(async () => ({ status: 'ok' })),
  };
  const states: string[] = [];
  const sync = createSync(api, (s) => states.push(s), 0);
  const current = plan();
  sync.track(current, 1, null);
  return { api, states, sync, current };
}

describe('exercise lab sync', () => {
  it('writes nothing when nothing changed', async () => {
    const { api, sync, current } = setup();
    sync.changed(() => [current]);
    expect(await sync.flush()).toBe(true);
    expect(api.saveDraft).not.toHaveBeenCalled();
    expect(api.saveLabel).not.toHaveBeenCalled();
  });

  it('saves a changed draft once and a rename as a label', async () => {
    const { api, sync, current, states } = setup();
    current.name = 'Block A';
    current.days[0]!.name = 'Pull';
    sync.changed(() => [current]);
    await sync.flush();
    await sync.flush();
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    expect(api.saveLabel).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Block A', removed: false }),
    );
    expect(sync.version(current.id)).toBe(2);
    expect(states.at(-1)).toBe('saved');
  });

  it('reuses the operation key when retrying a failed write', async () => {
    const { api, sync, current } = setup();
    api.saveDraft.mockRejectedValueOnce(new Error('offline'));
    current.days[0]!.name = 'Pull';
    sync.changed(() => [current]);
    expect(await sync.flush()).toBe(false);
    expect(sync.isDirty()).toBe(true);
    expect(await sync.flush()).toBe(true);
    const calls = api.saveDraft.mock.calls as unknown as {
      operationKey: string;
    }[][];
    expect(calls[1]![0]!.operationKey).toBe(calls[0]![0]!.operationKey);
  });

  it('stops writing after a stale version', async () => {
    const { api, sync, current, states } = setup();
    api.saveDraft.mockResolvedValue({ status: 'stale_version', version: 0 });
    current.days[0]!.name = 'Pull';
    sync.changed(() => [current]);
    await sync.flush();
    await sync.flush();
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe('stale');
  });

  it('marks a deleted plan as removed', async () => {
    const { api, sync } = setup();
    sync.changed(() => []);
    await sync.flush();
    expect(api.saveLabel).toHaveBeenCalledWith(
      expect.objectContaining({ planId: id(7), removed: true }),
    );
  });
});
