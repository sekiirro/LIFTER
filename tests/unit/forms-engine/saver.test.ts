import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshForm } from '../../../lib/forms-studio/make';
import { same } from '../../../lib/forms-studio/same';
import {
  createSaver,
  SAVE_WAIT,
  type SaveAnswer,
  type SaverPort,
} from '../../../lib/forms-studio/saver';
import type { StaffFormDraft } from '../../../lib/forms/staff-contracts';

const base: StaffFormDraft = { ...freshForm('f'), revision: 4 };
const named = (ar: string): StaffFormDraft => ({
  ...base,
  title: { ar, en: '' },
});
type Send = SaverPort['send'];
function setup(send: Send, read: SaverPort['read'] = async () => null) {
  const states: string[] = [];
  const others = vi.fn();
  const port = {
    send: vi.fn(send),
    read: vi.fn(read),
    onState: (s: string) => void states.push(s),
  };
  const saver = createSaver(port);
  saver.onOthers(others);
  return { saver, port, states, others };
}
let revision = 4;
const ok: Send = async () => ({ status: 'ok', revision: (revision += 1) });
beforeEach(() => {
  revision = 4;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('saving drafts', () => {
  it('waits for a pause, then saves the newest words once', async () => {
    const { saver, port, states } = setup(ok);
    saver.hold(base);
    for (const t of ['خ', 'خط', 'خطة']) saver.write(named(t));
    await vi.advanceTimersByTimeAsync(SAVE_WAIT);
    expect(port.send).toHaveBeenCalledTimes(1);
    expect(port.send.mock.calls[0]![0].title.ar).toBe('خطة');
    expect(port.send.mock.calls[0]![1]).toBe(4);
    expect(states).toEqual(['saving', 'saved']);
  });
  it('sends the whole form once when the server holds something else, though nobody wrote', async () => {
    const { saver, port } = setup(ok);
    saver.hold(base);
    expect(await saver.flush(base.id)).toBe(true);
    expect(port.send).not.toHaveBeenCalled();
    saver.whole(base);
    expect(await saver.flush(base.id)).toBe(true);
    expect(await saver.flush(base.id)).toBe(true);
    expect(port.send).toHaveBeenCalledTimes(1);
    expect(port.send.mock.calls[0]![1]).toBe(4);
  });
  it('does not wait for ever while someone keeps typing', async () => {
    const { saver, port } = setup(ok);
    saver.hold(base);
    for (let i = 0; i < 40; i += 1) {
      saver.write(named(`س${i}`));
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(port.send.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
  it('sends what was written during a request right after it, on the new number', async () => {
    let free: (a: SaveAnswer) => void = () => {};
    const { saver, port } = setup((_d, n) =>
      n === 4 ? new Promise((r) => (free = r)) : ok(_d, n, ''),
    );
    saver.hold(base);
    saver.write(named('أول'), 0);
    await vi.advanceTimersByTimeAsync(1);
    saver.write(named('تاني'), 0);
    await vi.advanceTimersByTimeAsync(1);
    expect(port.send).toHaveBeenCalledTimes(1);
    free({ status: 'ok', revision: 9 });
    await vi.advanceTimersByTimeAsync(1);
    expect(port.send.mock.calls[1]!.slice(0, 2)).toEqual([named('تاني'), 9]);
  });
  it('tries again with the same request number after a lost connection', async () => {
    let calls = 0;
    const { saver, port, states } = setup(async (d, n, id) => {
      calls += 1;
      if (calls === 1) throw new Error('offline');
      return ok(d, n, id);
    });
    saver.hold(base);
    saver.write(named('خطة'), 0);
    await vi.advanceTimersByTimeAsync(1);
    expect(states.at(-1)).toBe('failed');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(states.at(-1)).toBe('saved');
    expect(port.send.mock.calls[0]![2]).toBe(port.send.mock.calls[1]![2]);
  });
  it('carries on when only the number moved', async () => {
    const { saver, port, others } = setup(
      async (d, n, id) => (n === 4 ? { status: 'conflict' } : ok(d, n, id)),
      async () => ({ ...base, revision: 7 }),
    );
    saver.hold(base);
    saver.write(named('خطة'), 0);
    await vi.advanceTimersByTimeAsync(1);
    expect(port.send.mock.calls[1]![1]).toBe(7);
    expect(others).not.toHaveBeenCalled();
  });
  it('keeps the other coach’s words and hands mine back', async () => {
    const theirs = { ...named('بتاعته'), revision: 8 };
    const { saver, port, others } = setup(
      async (d, n, id) => (n === 4 ? { status: 'conflict' } : ok(d, n, id)),
      async () => theirs,
    );
    saver.hold(base);
    saver.write(named('بتاعتي'), 0);
    await vi.advanceTimersByTimeAsync(1);
    expect(others).toHaveBeenCalledWith(theirs, named('بتاعتي'));
    expect(port.send).toHaveBeenCalledTimes(1);
    // Undo: mine goes over theirs, on their number.
    saver.write(named('بتاعتي'), 0);
    await vi.advanceTimersByTimeAsync(1);
    expect(port.send.mock.calls[1]!.slice(0, 2)).toEqual([named('بتاعتي'), 8]);
  });
  it('gives an untouched new form no row, and its first word one', async () => {
    const { saver, port } = setup(ok);
    const blank = freshForm('n');
    saver.holdBlank(blank);
    await saver.flush('n');
    expect(port.send).not.toHaveBeenCalled();
    expect(saver.stored('n')).toBe(false);
    saver.write({ ...blank, title: { ar: 'جديدة', en: '' } }, 0);
    await vi.advanceTimersByTimeAsync(1);
    expect(port.send.mock.calls[0]![1]).toBe(0);
    expect(saver.stored('n')).toBe(true);
  });
  it('saves a copy at once, still sends what waits when the page closes, and tells nobody then', async () => {
    const { saver, port, states } = setup(ok);
    saver.hold({ ...base, id: 'c' }, false);
    saver.write({ ...base, id: 'c' }, 0);
    await vi.advanceTimersByTimeAsync(1);
    expect(port.send).toHaveBeenCalledTimes(1);
    const before = states.length;
    saver.write({ ...named('آخر كلمة'), id: 'c' });
    await saver.close();
    expect(port.send).toHaveBeenCalledTimes(2);
    expect(states.length).toBe(before);
  });
  it('says so when the server refuses, and publishing does not go on', async () => {
    const { saver, states } = setup(async () => ({ status: 'forbidden' }));
    saver.hold(base);
    saver.write(named('خطة'));
    expect(await saver.flush('f')).toBe(false);
    expect(states.at(-1)).toBe('failed');
  });
});

describe('a form that is not there any more', () => {
  it('hands back what was being written, and stops asking', async () => {
    const { saver, port, states } = setup(async () => ({ status: 'missing' }));
    const gone = vi.fn();
    saver.onGone(gone);
    saver.hold(base);
    saver.write(named('خطة جديدة'));
    await vi.advanceTimersByTimeAsync(SAVE_WAIT);
    expect(gone).toHaveBeenCalledExactlyOnceWith(named('خطة جديدة'));
    // Nothing is left that could bring it back or hold the page.
    expect(saver.waiting()).toBe(false);
    expect(states.at(-1)).toBe('saved');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(port.send).toHaveBeenCalledTimes(1);
  });
});

describe('same', () => {
  it('ignores the order of keys and keys without a value', () => {
    expect(
      same(
        { a: 1, b: { x: [1, 2], y: undefined } },
        { b: { x: [1, 2] }, a: 1 },
      ),
    ).toBe(true);
    expect(same([1, 2], [2, 1])).toBe(false);
    expect(same({ a: null }, {})).toBe(false);
    expect(same([], {})).toBe(false);
  });
});
