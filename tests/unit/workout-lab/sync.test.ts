import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSync,
  type Page,
  type Reply,
  type SaveState,
} from '../../../lib/workout-lab/sync';

const page = (id: string, text: string, more: Partial<Page> = {}): Page => ({
  id,
  name: 'A',
  archived: false,
  document: JSON.stringify({ text }),
  blank: !text,
  ...more,
});
function world(pages: Page[]) {
  const states: SaveState[] = [],
    calls: [string, Record<string, unknown>][] = [],
    held: Record<string, unknown>[] = [],
    answer: { next: (Reply | 'throw')[] } = { next: [] };
  let version = 1,
    now = pages,
    room = true,
    online = true;
  const reply = (
    kind: string,
    input: Record<string, unknown>,
    good: () => Reply,
  ) => {
    calls.push([kind, input]);
    const a = answer.next.shift();
    if (a === 'throw') return Promise.reject(new Error('net'));
    return Promise.resolve(a ?? good());
  };
  let n = 0;
  const sync = createSync(
    {
      save: (i) =>
        reply('save', i, () => ({ status: 'ok', version: ++version })),
      label: (i) => reply('label', i, () => ({ status: 'ok' })),
      create: (i) =>
        reply('create', i, () => ({
          status: 'ok',
          planId: 'real',
          version: 1,
        })),
    },
    {
      state: (s) => states.push(s),
      pages: () => now,
      online: () => online,
      hold: (k) => {
        held.push(k);
        return room;
      },
      created: (a, b) => {
        now = now.map((p) => (p.id === a ? { ...p, id: b } : p));
      },
    },
    { uuid: () => `k${++n}` },
  );
  return {
    sync,
    states,
    calls,
    held,
    room: (free: boolean) => {
      room = free;
    },
    answer,
    set: (p: Page[]) => {
      now = p;
    },
    get: () => now,
    offline: (v: boolean) => {
      online = !v;
    },
    kinds: () => calls.map((c) => c[0]),
  };
}
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('saving', () => {
  it('writes nothing when nothing changed', async () => {
    const w = world([page('p', 'x')]);
    w.sync.track(page('p', 'x'), 1);
    await w.sync.flush();
    expect(w.calls).toEqual([]);
    expect(w.states).toEqual(['saved']);
  });
  it('waits for the hand to rest, then writes the last state once', async () => {
    const w = world([page('p', 'x')]);
    w.sync.track(page('p', 'x'), 1);
    for (const t of ['a', 'ab', 'abc']) {
      w.set([page('p', t)]);
      w.sync.changed();
      await vi.advanceTimersByTimeAsync(200);
    }
    await vi.advanceTimersByTimeAsync(900);
    expect(w.calls).toHaveLength(1);
    expect(w.calls[0]![1]).toMatchObject({
      planId: 'p',
      version: 1,
      document: { text: 'abc' },
    });
    expect(w.sync.version('p')).toBe(2);
    expect(w.states.at(-1)).toBe('saved');
  });
  it('tries a lost write again with the same key, so it cannot count twice', async () => {
    const w = world([page('p', 'y')]);
    w.sync.track(page('p', 'x'), 1);
    w.answer.next = ['throw'];
    expect(await w.sync.flush()).toBe(false);
    expect(w.states.at(-1)).toBe('failed');
    expect(w.sync.isDirty()).toBe(true);
    await vi.advanceTimersByTimeAsync(4100);
    expect(w.calls.map((c) => c[1].key)).toEqual(['k1', 'k1']);
    expect(w.states.at(-1)).toBe('saved');
    expect(w.sync.isDirty()).toBe(false);
  });
  it('sends a write that was on its way when the page closed with its own key', async () => {
    const w = world([page('p', 'y')]);
    w.sync.track(page('p', 'x'), 1, null, {
      document: page('p', 'y').document,
      key: 'old',
    });
    await w.sync.flush();
    expect(w.calls[0]![1]).toMatchObject({ key: 'old', version: 1 });
  });
  describe('changed somewhere else', () => {
    const mine = page('p', 'mine').document;
    it('shows work from before without sending it, and keeps what is written after', async () => {
      const w = world([page('p', 'mine')]);
      w.sync.track(
        page('p', 'theirs'),
        3,
        null,
        { document: mine, key: 'old' },
        true,
      );
      expect(w.sync.isStale('p')).toBe(true);
      expect(await w.sync.flush()).toBe(false);
      expect(w.calls).toEqual([]);
      // What was brought back is already on the device: not written again, and nothing to ask about on leaving.
      expect(w.held).toEqual([]);
      expect(w.sync.isDirty()).toBe(false);
      w.set([page('p', 'mine, and more')]);
      await w.sync.flush();
      expect(w.calls).toEqual([]);
      expect(w.held).toHaveLength(1);
      expect(w.held[0]).toMatchObject({
        planId: 'p',
        version: 3,
        document: page('p', 'mine, and more').document,
      });
      expect(w.sync.unsent()).toEqual([
        expect.objectContaining({ planId: 'p', version: 3 }),
      ]);
    });
    it('keeps what the server refused, and asks on leaving when it could not', async () => {
      const w = world([page('p', 'mine')]);
      w.sync.track(page('p', 'x'), 1);
      w.answer.next = [{ status: 'stale_version' }];
      w.room(false);
      await w.sync.flush();
      expect(w.sync.isDirty()).toBe(true);
      w.room(true);
      await w.sync.flush();
      expect(w.held.at(-1)).toMatchObject({ version: 1, document: mine });
      expect(w.sync.isDirty()).toBe(false);
      expect(w.calls).toHaveLength(1);
    });
  });
  it('says so when there is no connection', async () => {
    const w = world([page('p', 'y')]);
    w.sync.track(page('p', 'x'), 1);
    w.offline(true);
    w.answer.next = ['throw'];
    await w.sync.flush();
    expect(w.states.at(-1)).toBe('offline');
  });
  it('never writes over a change made somewhere else', async () => {
    const w = world([page('p', 'y'), page('q', 'z')]);
    // No room on the device: then there is something to lose by leaving.
    w.room(false);
    w.sync.track(page('p', 'x'), 1);
    w.sync.track(page('q', 'q'), 5);
    w.answer.next = [{ status: 'stale_version' }];
    await w.sync.flush();
    expect(w.states.at(-1)).toBe('stale');
    expect(w.kinds()).toEqual(['save', 'save']);
    w.set([page('p', 'more'), page('q', 'z')]);
    await w.sync.flush();
    expect(w.calls).toHaveLength(2);
    expect(w.sync.isStale('p')).toBe(true);
    expect(w.sync.isDirty()).toBe(true);
  });
  it('stops when this person may not write', async () => {
    const w = world([page('p', 'y')]);
    w.sync.track(page('p', 'x'), 1);
    w.answer.next = [{ status: 'not_permitted' }];
    await w.sync.flush();
    await vi.advanceTimersByTimeAsync(60000);
    expect(w.calls).toHaveLength(1);
    expect(w.states.at(-1)).toBe('refused');
  });
  it('two flushes at once write one after the other', async () => {
    const w = world([page('p', 'y')]);
    w.sync.track(page('p', 'x'), 1);
    await Promise.all([w.sync.flush(), w.sync.flush()]);
    expect(w.calls).toHaveLength(1);
  });
});
describe('plans', () => {
  it('a new plan gets its place with its first content, and only one', async () => {
    const w = world([page('p-1', '', { name: '' })]);
    await w.sync.flush();
    expect(w.calls).toEqual([]);
    w.set([page('p-1', 'first', { name: '' })]);
    w.answer.next = ['throw'];
    await w.sync.flush();
    await vi.advanceTimersByTimeAsync(4100);
    expect(w.kinds()).toEqual(['create', 'create']);
    expect(w.calls[0]![1].key).toBe(w.calls[1]![1].key);
    expect(w.get()[0]!.id).toBe('real');
    expect(w.sync.realOf('p-1')).toBe('real');
    w.set([page('real', 'second', { name: '' })]);
    await w.sync.flush();
    expect(w.calls[2]).toEqual([
      'save',
      expect.objectContaining({ planId: 'real', version: 1 }),
    ]);
  });
  it('names, archives, removes and brings back', async () => {
    const w = world([page('p', 'x', { name: 'B' })]);
    w.sync.track(page('p', 'x'), 1, 3);
    await w.sync.flush();
    expect(w.calls.at(-1)).toEqual([
      'label',
      { planId: 'p', title: 'B', position: 3, archived: false, removed: false },
    ]);
    w.set([page('p', 'x', { name: 'B', archived: true })]);
    await w.sync.flush();
    expect(w.calls.at(-1)![1]).toMatchObject({ archived: true });
    w.set([]);
    await w.sync.flush();
    expect(w.calls.at(-1)![1]).toMatchObject({ removed: true });
    await w.sync.flush();
    expect(w.calls).toHaveLength(3);
    w.set([page('p', 'x', { name: 'B' })]);
    await w.sync.flush();
    expect(w.calls.at(-1)![1]).toMatchObject({
      removed: false,
      archived: false,
    });
  });
});
