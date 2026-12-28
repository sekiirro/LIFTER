// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  toursFor,
  type Scene,
} from '../../../components/po/tours-studio/fixtures';
import {
  isBlank,
  stored,
  useToursStore,
  type GivenTour,
  type SaveResult,
  type ToursPort,
  type Written,
} from '../../../components/po/tours-studio/store';
import { newTourStep, type Tour } from '../../../lib/platform-owner/releases';

const KEEP = 'test.tours';
const { tours, releases } = toursFor('day' as Scene);
const LIVE = tours.find((t) =>
  releases.some((r) => r.status === 'published' && r.tourIds.includes(t.id)),
)!;
const FREE = tours.find(
  (t) => !releases.some((r) => r.tourIds.includes(t.id)),
)!;
const said = (tour: Tour, title: string): Tour => ({
  ...tour,
  steps: tour.steps.map((s, i) =>
    i === 0 ? { ...s, title: { ...s.title, en: title } } : s,
  ),
});

type Save = ToursPort['save'];
const good = async (_: unknown, revision: number): Promise<Written> => ({
  ok: true,
  revision: revision + 1,
  updatedAt: '2026-12-25T12:00:00.000Z',
});
const no = (code: string) => async (): Promise<Written> => ({
  ok: false,
  code,
});

function open(save: Save = good, given: readonly GivenTour[] = tours) {
  const port = {
    save: vi.fn(save),
    draft: vi.fn<ToursPort['draft']>(good),
    discard: vi.fn<ToursPort['discard']>(good),
    read: vi.fn<ToursPort['read']>(async () => ({
      ok: false,
      code: 'unavailable',
    })),
    refresh: vi.fn(),
    remove: vi.fn(async (): Promise<SaveResult> => ({ ok: true })),
  };
  const view = renderHook(() =>
    useToursStore({ tours: given, releases, port, keep: KEEP }),
  );
  return { port, view, now: () => view.result.current };
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('saving tours', () => {
  it('saves a tour nobody has yet by itself, once per run of typing', async () => {
    const { port, now } = open();
    for (const word of ['a', 'ab', 'abc'])
      act(() => now().change(said(FREE, word), null, 'title'));
    expect(port.save).not.toHaveBeenCalled();
    await wait(800);
    expect(port.save).toHaveBeenCalledTimes(1);
    expect(port.save.mock.calls[0]![0].steps[0]!.title.en).toBe('abc');
    expect(now().state(FREE.id)).toBe('saved');
  });

  it('keeps a live tour as people see it until it is updated for everyone', async () => {
    const { port, now } = open();
    act(() => now().change(said(LIVE, 'New words'), null));
    await wait(5000);
    expect(port.save).not.toHaveBeenCalled();
    // Kept on the server meanwhile, as a draft that only the owner sees.
    expect(port.draft).toHaveBeenCalledTimes(1);
    expect(port.draft.mock.calls[0]![0].steps[0]!.title.en).toBe('New words');
    expect(window.localStorage.getItem(KEEP)).toBeNull();
    expect(now().waits(LIVE.id)).toBe(true);
    expect(now().sent(LIVE.id)).toEqual(LIVE);
    const before = now().sent(LIVE.id)!;
    await act(async () => void (await now().send(LIVE.id)));
    // Made from the revision the draft got, and said to be for everyone.
    expect(port.save.mock.calls[0]!.slice(1)).toEqual([2, true]);
    expect(now().waits(LIVE.id)).toBe(false);
    // And back again for everyone.
    await act(async () => void (await now().putBack(before)));
    expect(port.save.mock.calls[1]![0].steps[0]!.title).toEqual(
      LIVE.steps[0]!.title,
    );
  });

  it('never saves a step without words, and keeps it on screen', async () => {
    const { port, now } = open();
    const blank = newTourStep('/home', 'account');
    act(() =>
      now().change({ ...FREE, steps: [...FREE.steps, blank] }, blank.id),
    );
    await wait(800);
    expect(port.save.mock.calls[0]![0].steps).toHaveLength(FREE.steps.length);
    expect(now().get(FREE.id)!.steps.some(isBlank)).toBe(true);
    act(() => now().tidy(FREE.id));
    expect(stored(now().get(FREE.id)!).steps).toHaveLength(FREE.steps.length);
  });

  it('keeps refused words, tries again by itself, and says so', async () => {
    let refuse = 1;
    const { port, now } = open(async (t, revision) =>
      refuse-- > 0 ? no('unavailable')() : good(t, revision),
    );
    act(() => now().change(said(FREE, 'Kept'), null));
    await wait(800);
    expect(now().state(FREE.id)).toBe('failed');
    expect(now().get(FREE.id)!.steps[0]!.title.en).toBe('Kept');
    expect(window.localStorage.getItem(KEEP)).toContain('Kept');
    await wait(2600);
    expect(port.save).toHaveBeenCalledTimes(2);
    expect(now().state(FREE.id)).toBe('saved');
    expect(window.localStorage.getItem(KEEP)).toBeNull();
  });

  it('sends what a closed tab left behind, each to where it belongs', async () => {
    window.localStorage.setItem(
      KEEP,
      JSON.stringify({
        [FREE.id]: { tour: said(FREE, 'From last time'), revision: 1 },
        [LIVE.id]: { tour: said(LIVE, 'Still waiting'), revision: 1 },
      }),
    );
    const { port, now } = open();
    await wait(1000);
    expect(port.save).toHaveBeenCalledTimes(1);
    expect(port.save.mock.calls[0]![0].id).toBe(FREE.id);
    expect(port.draft).toHaveBeenCalledTimes(1);
    expect(port.draft.mock.calls[0]![0].id).toBe(LIVE.id);
    expect(now().waits(LIVE.id)).toBe(true);
    expect(now().restored).toHaveLength(2);
  });

  it('keeps words typed while an earlier save was on its way', async () => {
    let finish: (r: Written) => void = () => {};
    const { port, now } = open(() => new Promise((r) => (finish = r)));
    act(() => now().change(said(FREE, 'one'), null, 'title'));
    await wait(800);
    act(() => now().change(said(FREE, 'one two'), null, 'title'));
    await act(async () => finish(await good(null, 1)));
    expect(now().get(FREE.id)!.steps[0]!.title.en).toBe('one two');
    await wait(800);
    expect(port.save).toHaveBeenCalledTimes(2);
  });

  it('undoes a run of typing as one, and can bring it back', () => {
    const { now } = open();
    const was = FREE.steps[0]!.title.en;
    for (const word of ['a', 'ab', 'abc'])
      act(() => now().change(said(FREE, word), 'x', 'title'));
    act(() => void now().undo(FREE.id, 'x'));
    expect(now().get(FREE.id)!.steps[0]!.title.en).toBe(was);
    act(() => void now().redo(FREE.id, 'x'));
    expect(now().get(FREE.id)!.steps[0]!.title.en).toBe('abc');
  });

  it('opens with the draft another device left on the server', () => {
    const { now } = open(good, [
      { ...LIVE, revision: 7, draft: said(LIVE, 'From my phone') },
    ]);
    expect(now().get(LIVE.id)!.steps[0]!.title.en).toBe('From my phone');
    expect(now().sent(LIVE.id)!.steps[0]!.title).toEqual(LIVE.steps[0]!.title);
    expect(now().waits(LIVE.id)).toBe(true);
  });

  it('throws the draft away on the server too', async () => {
    const { port, now } = open(good, [
      { ...LIVE, revision: 7, draft: said(LIVE, 'Not this') },
    ]);
    await act(async () => void (await now().discard(LIVE.id)));
    expect(port.discard).toHaveBeenCalledWith(LIVE.id, 7);
    expect(now().waits(LIVE.id)).toBe(false);
  });

  it('brings the changes back when the server did not throw them away', async () => {
    const { port, now } = open(good, [
      { ...LIVE, revision: 7, draft: said(LIVE, 'Not this') },
    ]);
    port.discard.mockImplementation(no('unavailable'));
    let result: SaveResult = { ok: true };
    await act(async () => void (result = await now().discard(LIVE.id)));
    expect(result.ok).toBe(false);
    expect(now().get(LIVE.id)!.steps[0]!.title.en).toBe('Not this');
  });

  it('undoing every change takes the draft away', async () => {
    const { port, now } = open();
    act(() => now().change(said(LIVE, 'New words'), null));
    await wait(800);
    act(() => void now().undo(LIVE.id, null));
    await wait(800);
    expect(port.discard).toHaveBeenCalledWith(LIVE.id, 2);
    expect(now().waits(LIVE.id)).toBe(false);
  });

  it('writes one after the other, each from the revision before it', async () => {
    const waiting: ((r: Written) => void)[] = [];
    const { port, now } = open(() => new Promise((r) => waiting.push(r)));
    act(() => now().change(said(FREE, 'one'), null));
    await wait(800);
    act(() => now().change(said(FREE, 'two'), null));
    await wait(800);
    // The second waits for the first one's answer.
    expect(port.save).toHaveBeenCalledTimes(1);
    await act(async () => waiting[0]!(await good(null, 1)));
    await wait(0);
    expect(port.save).toHaveBeenCalledTimes(2);
    expect(port.save.mock.calls.map((c) => c[1])).toEqual([1, 2]);
  });

  it('never overwrites what was saved in another window', async () => {
    const { port, now } = open(no('conflict'));
    const theirs = { ...said(FREE, 'Theirs'), revision: 5, draft: null };
    port.read.mockResolvedValue({ ok: true, tour: theirs });
    act(() => now().change(said(FREE, 'Mine'), null));
    await wait(800);
    expect(now().state(FREE.id)).toBe('clash');
    expect(now().clash(FREE.id)).toEqual({ kind: 'newer', theirs });
    // Nothing more is sent before the owner has chosen.
    act(() => now().change(said(FREE, 'Mine, longer'), null));
    await wait(5000);
    expect(port.save).toHaveBeenCalledTimes(1);

    port.save.mockImplementation(good);
    await act(async () => void (await now().settle(FREE.id, 'mine')));
    expect(port.save.mock.calls[1]![0].steps[0]!.title.en).toBe('Mine, longer');
    expect(port.save.mock.calls[1]![1]).toBe(5);
    expect(now().clash(FREE.id)).toBeNull();
  });

  it('takes the newer one, and Undo brings mine back', async () => {
    const { port, now } = open(no('conflict'));
    port.read.mockResolvedValue({
      ok: true,
      tour: { ...said(FREE, 'Theirs'), revision: 5, draft: null },
    });
    act(() => now().change(said(FREE, 'Mine'), null));
    await wait(800);
    await act(async () => void (await now().settle(FREE.id, 'theirs')));
    expect(now().get(FREE.id)!.steps[0]!.title.en).toBe('Theirs');
    act(() => void now().undo(FREE.id, null));
    expect(now().get(FREE.id)!.steps[0]!.title.en).toBe('Mine');
  });

  it('knows its own words when only the answer was lost', async () => {
    const { port, now } = open(no('conflict'));
    port.read.mockResolvedValue({
      ok: true,
      tour: { ...said(FREE, 'Mine'), revision: 2, draft: null },
    });
    act(() => now().change(said(FREE, 'Mine'), null));
    await wait(800);
    expect(now().clash(FREE.id)).toBeNull();
    expect(now().state(FREE.id)).toBeNull();
    port.save.mockImplementation(good);
    act(() => now().change(said(FREE, 'More'), null));
    await wait(800);
    expect(port.save.mock.calls[1]![1]).toBe(2);
  });

  it('can keep a tour that was deleted in another window', async () => {
    const { port, now } = open(no('gone'));
    port.read.mockResolvedValue({ ok: false, code: 'gone' });
    act(() => now().change(said(FREE, 'Mine'), null));
    await wait(800);
    expect(now().clash(FREE.id)).toEqual({ kind: 'gone' });
    port.save.mockImplementation(good);
    await act(async () => void (await now().settle(FREE.id, 'mine')));
    // Made again, as a new one.
    expect(port.save.mock.calls[1]!.slice(1)).toEqual([0, false]);
    expect(now().sent(FREE.id)!.steps[0]!.title.en).toBe('Mine');
  });

  it('stops saving to people the moment a release took the tour out', async () => {
    const { port, now } = open(no('live'));
    act(() => now().change(said(FREE, 'Half a sent'), null));
    await wait(800);
    expect(port.refresh).toHaveBeenCalled();
    expect(now().heldBy(FREE.id).use).toBe('live');
    await wait(800);
    expect(port.save).toHaveBeenCalledTimes(1);
    expect(port.draft.mock.calls[0]![0].steps[0]!.title.en).toBe('Half a sent');
    expect(now().waits(FREE.id)).toBe(true);
  });

  it('does not wait for the pause in typing when the page is left', async () => {
    const { port, view, now } = open();
    act(() => now().change(said(FREE, 'Quick'), null));
    view.unmount();
    await wait(0);
    expect(port.save).toHaveBeenCalledTimes(1);
  });

  it('knows which releases hold a tour', () => {
    const { now } = open();
    expect(now().heldBy(LIVE.id).use).toBe('live');
    expect(now().heldBy(FREE.id).use).toBeNull();
  });
});
