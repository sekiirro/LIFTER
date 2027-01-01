/** @vitest-environment happy-dom */
/* T02-C-frame on tp-lab-32: the coach frame asks T02-B's R1 itself, once for all gyms, in the bell's rhythm; Today's
   handed-over summary saves the question; a failed read is no number; "at least" carries a "+". */
import { act, createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deckCopies } from '../../../components/po/deck/copy';
import { tpPlan } from '../../../components/po/deck/tpPlan';
import { trainerNews } from '../../../components/po/deck/trainerNews';
import type { DeckKey } from '../../../components/po/deck/core';
import type { WaitingTally } from '../../../lib/priorities/waiting';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse('2027-01-01T08:00:00Z');
const gym = (ws: string, over: Record<string, unknown> = {}) => ({
  ws,
  unread: 3,
  open: 16,
  late: 2,
  checkin: 11,
  plan: 2,
  food: 3,
  sources: { checkin: 'ok', plan: 'ok', food: 'ok' },
  ...over,
});
const r1 = (gyms: unknown[], at_least = false, ms = Date.now()) => ({
  status: 'ok',
  as_of: new Date(ms).toISOString(),
  at_least,
  gyms,
});
const ONE = [{ id: 'a', label: 'A' }];
const TWO = [...ONE, { id: 'b', label: 'B' }];

function setup({
  gyms = TWO,
  at = 'clients' as DeckKey,
  place = '/clients',
  answer = (): unknown =>
    r1([gym('a'), gym('b', { unread: 5, checkin: 4, plan: 0, food: 0 })]),
  own = 1,
} = {}) {
  const summary = vi.fn(async () => answer());
  const count = vi.fn<(ws: string) => Promise<WaitingTally>>(async () => ({
    unread: own,
    kinds: {},
  }));
  const useNews = trainerNews({
    count,
    list: async () => [],
    markRead: async () => true,
    summary,
  });
  const plan = tpPlan('today');
  const boot = { workspaces: gyms, userId: 'u' } as never;
  const box: { now?: ReturnType<typeof useNews>; at: DeckKey; place: string } =
    { at, place };
  const Frame = () => {
    box.now = useNews({
      open: false,
      boot,
      place: box.place,
      at: box.at,
      plan,
      ws: 'a',
      port: {} as never,
    });
    return null;
  };
  const root = createRoot(document.createElement('div'));
  const draw = () =>
    act(async () => {
      root.render(createElement(Frame));
      await vi.advanceTimersByTimeAsync(10);
    });
  const wait = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  return { box, draw, wait, plan, root, summary, count };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the coach frame reads R1 itself', () => {
  it.each([
    ['/clients', 'clients'],
    ['/me', 'me'],
    ['/requests', 'requests'],
  ] as const)(
    'opened directly at %s with two gyms: one question for both, the other gym asked nothing of its own',
    async (place, at) => {
      vi.useFakeTimers({ now: NOW });
      const { box, draw, plan, root, summary, count } = setup({ place, at });
      await draw();
      expect(summary).toHaveBeenCalledTimes(1);
      expect(count.mock.calls.map((c) => c)).toEqual([['a']]);
      const t = box.now!.tally!;
      /* Card, menu and phone bar take the same numbers Today shows. */
      expect(box.now!.waits.get('a')).toEqual({ n: 16 });
      expect(box.now!.waits.get('b')).toEqual({ n: 4 });
      expect(plan.count('followups', [], 'a', t)).toBe(11);
      expect(plan.count('requests', [], 'a', t)).toBe(3);
      /* Unread of the other gym from R1; the open gym's bell keeps the larger of the two. */
      expect(t.b!.unread).toBe(5);
      expect(box.now!.unread).toBe(3);
      await act(async () => root.unmount());
    },
  );

  it('with one gym: one question, its card and menu', async () => {
    vi.useFakeTimers({ now: NOW });
    const { box, draw, root, summary } = setup({
      gyms: ONE,
      answer: () => r1([gym('a')]),
    });
    await draw();
    expect(summary).toHaveBeenCalledTimes(1);
    expect(Object.keys(box.now!.tally!)).toEqual(['a']);
    expect(box.now!.waits.get('a')?.n).toBe(16);
    await act(async () => root.unmount());
  });

  it('once a minute while seen, not while hidden, at once when the tab comes back after 15 s', async () => {
    vi.useFakeTimers({ now: NOW });
    const { draw, wait, root, summary } = setup();
    await draw();
    await wait(60_000);
    expect(summary).toHaveBeenCalledTimes(2);
    const hidden = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden');
    await wait(120_000);
    expect(summary).toHaveBeenCalledTimes(2);
    hidden.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(summary).toHaveBeenCalledTimes(3);
    /* Within 15 s nothing more is asked. */
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(summary).toHaveBeenCalledTimes(3);
    hidden.mockRestore();
    await act(async () => root.unmount());
  });

  it("arriving on Today, the frame waits for Today's summary and asks nothing itself", async () => {
    vi.useFakeTimers({ now: NOW });
    const { box, draw, wait, root, summary } = setup({
      at: 'home',
      place: '/',
    });
    await draw();
    expect(summary).not.toHaveBeenCalled();
    await act(async () => {
      box.now!.takeSummary!(r1([gym('a', { checkin: 9, open: 14 })]), NOW);
      await vi.advanceTimersByTimeAsync(10);
    });
    await wait(10_000);
    expect(summary).not.toHaveBeenCalled();
    expect(box.now!.waits.get('a')?.n).toBe(14);
    /* The minute after: the frame's own rhythm. */
    await wait(50_000);
    expect(summary).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it('arriving on Today without a summary handed over, the frame asks after 5 s', async () => {
    vi.useFakeTimers({ now: NOW });
    const { draw, wait, root, summary } = setup({ at: 'home', place: '/' });
    await draw();
    await wait(4_000);
    expect(summary).not.toHaveBeenCalled();
    await wait(1_100);
    expect(summary).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it('a failed read shows no number, never 0; the open gym keeps its own bell', async () => {
    vi.useFakeTimers({ now: NOW });
    const { box, draw, plan, root } = setup({ answer: () => null, own: 2 });
    await draw();
    expect(box.now!.waits.size).toBe(0);
    expect(Object.keys(box.now!.tally!)).toEqual(['a']);
    expect(plan.count('followups', [], 'a', box.now!.tally)).toBe(0);
    expect(box.now!.unread).toBe(2);
    await act(async () => root.unmount());
  });

  it('a failed read after a good one leaves the last good numbers', async () => {
    vi.useFakeTimers({ now: NOW });
    let good = true;
    const { box, draw, wait, root, summary } = setup({
      answer: () => (good ? r1([gym('a'), gym('b')]) : null),
    });
    await draw();
    good = false;
    await wait(60_000);
    expect(summary).toHaveBeenCalledTimes(2);
    expect(box.now!.waits.get('b')?.n).toBe(16);
    await act(async () => root.unmount());
  });

  it('an ended session asks nothing again', async () => {
    vi.useFakeTimers({ now: NOW });
    const { draw, wait, root, summary } = setup({ answer: () => 'signed_out' });
    await draw();
    await wait(180_000);
    expect(summary).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });

  it('a mark counts against R1 too: an older R1, and one asked before the press, never bring the dot back', async () => {
    vi.useFakeTimers({ now: NOW });
    const { box, draw, wait, root } = setup({ own: 0 });
    await draw();
    expect(box.now!.unread).toBe(3);
    await wait(1_000);
    const pressed = Date.now();
    await act(async () => {
      await box.now!.markRead(['n1']);
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(box.now!.unread).toBe(2);
    const hand = (unread: number, asOf: number, askedAt: number) =>
      act(async () => {
        box.now!.takeSummary!(r1([gym('a', { unread })], false, asOf), askedAt);
        await vi.advanceTimersByTimeAsync(10);
      });
    /* Older than the one held: ignored. */
    await hand(3, NOW - 5_000, NOW - 5_000);
    expect(box.now!.unread).toBe(2);
    /* Newer, but asked before the press: the press is taken away from it. */
    await hand(3, pressed + 500, pressed - 500);
    expect(box.now!.unread).toBe(2);
    /* Asked after the press: the server's number stands. */
    await wait(1_000);
    await hand(2, Date.now(), Date.now());
    expect(box.now!.unread).toBe(2);
    await act(async () => root.unmount());
  });

  it('once per page change, never while hidden, nothing after a 401', async () => {
    vi.useFakeTimers({ now: NOW });
    const { box, draw, wait, root, summary } = setup();
    await draw();
    expect(summary).toHaveBeenCalledTimes(1);
    /* Another page after 15 s: one question; the same page drawn again: none. */
    await wait(20_000);
    box.place = '/me';
    box.at = 'me';
    await draw();
    await draw();
    expect(summary).toHaveBeenCalledTimes(2);
    /* A page changed within 15 s asks nothing more. */
    box.place = '/requests';
    box.at = 'requests';
    await draw();
    expect(summary).toHaveBeenCalledTimes(2);
    const hidden = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden');
    await wait(5 * 60_000);
    expect(summary).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
    await act(async () => root.unmount());

    const ended = setup({ answer: () => 'signed_out' });
    await ended.draw();
    await ended.wait(20_000);
    ended.box.place = '/me';
    ended.box.at = 'me';
    await ended.draw();
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(10);
    });
    await ended.wait(3 * 60_000);
    expect(ended.summary).toHaveBeenCalledTimes(1);
    await act(async () => ended.root.unmount());
  });

  it("on /clients one summary replaces the other gyms' single counts", async () => {
    vi.useFakeTimers({ now: NOW });
    const two = setup();
    await two.draw();
    await two.wait(60_000);
    /* Arrival and one minute: the open gym's bell asks its own count each time; nothing per other gym. */
    expect(two.summary).toHaveBeenCalledTimes(2);
    expect(two.count.mock.calls.map(([ws]) => ws)).toEqual(['a', 'a']);
    await act(async () => two.root.unmount());
    /* Five gyms: still one question, where before up to four single ones went out for the other gyms. */
    const gyms = [
      ...TWO,
      { id: 'c', label: 'C' },
      { id: 'd', label: 'D' },
      { id: 'e', label: 'E' },
    ];
    const five = setup({ gyms, answer: () => r1(gyms.map((g) => gym(g.id))) });
    await five.draw();
    expect(five.summary).toHaveBeenCalledTimes(1);
    expect(five.count.mock.calls.map(([ws]) => ws)).toEqual(['a']);
    expect(Object.keys(five.box.now!.tally!).sort()).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ]);
    await act(async () => five.root.unmount());
  });

  it('0 with "at least" shows no number, never "0+"', async () => {
    vi.useFakeTimers({ now: NOW });
    const { box, draw, root } = setup({
      answer: () =>
        r1(
          [
            gym('a'),
            gym('b', {
              open: null,
              checkin: null,
              plan: 0,
              food: 0,
              sources: { checkin: 'failed', plan: 'ok', food: 'ok' },
            }),
          ],
          true,
        ),
    });
    await draw();
    expect(box.now!.tally!.b).toBeDefined();
    expect(box.now!.waits.has('b')).toBe(false);
    await act(async () => root.unmount());
  });

  it('"at least" is drawn with a "+" on card, switcher and phone row, in both languages', async () => {
    vi.useFakeTimers({ now: NOW });
    const { box, draw, plan, root } = setup({
      answer: () =>
        r1(
          [
            gym('a', {
              open: null,
              checkin: null,
              sources: { checkin: 'failed', plan: 'ok', food: 'ok' },
            }),
            gym('b'),
          ],
          true,
        ),
    });
    await draw();
    const a = box.now!.waits.get('a');
    expect(a).toEqual({ n: 5, more: true });
    expect(box.now!.waits.get('b')).toEqual({ n: 16 });
    const w = { id: 'a', label: 'A' } as never;
    const html = (locale: 'en' | 'ar') =>
      renderToStaticMarkup(
        createElement(
          Fragment,
          null,
          plan.line(w, a, deckCopies[locale], locale),
        ),
      );
    /* Seen "5+" (kept with its number in Arabic), heard "at least 5". */
    expect(html('en')).toBe(
      '<span aria-hidden="true">\u20665+\u2069</span><span class="sr-only">at least 5</span> waiting for you',
    );
    expect(html('ar')).toBe(
      '<span aria-hidden="true">\u20665+\u2069</span><span class="sr-only">5 على الأقل</span> مستنيينك',
    );
    /* The check-ins themselves have no number, never 0. */
    expect(plan.count('followups', [], 'a', box.now!.tally)).toBe(0);
    await act(async () => root.unmount());
  });
});
