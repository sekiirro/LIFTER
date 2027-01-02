/** @vitest-environment happy-dom */
/* T02-C-frame, Lab 5 patch: the frame takes Today's numbers (COORDINATION 23) through `takeSummary`. */
import { act, createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { trainerNews } from '../../../components/po/deck/trainerNews';
import { tpPlan } from '../../../components/po/deck/tpPlan';
import { deckCopies } from '../../../components/po/deck/copy';
import { summaryIn, tallyOf } from '../../../lib/trainer-portal/summary';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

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
const summary = (as_of: string, gyms: unknown[], at_least = false) => ({
  status: 'ok',
  as_of,
  at_least,
  gyms,
});
const FAILED_CHECKINS = {
  open: null,
  checkin: null,
  sources: { checkin: 'failed', plan: 'ok', food: 'ok' },
};

describe('summaryIn', () => {
  it('reads R1 and gives each part its own kind', () => {
    const s = summaryIn(summary('2027-01-01T08:00:00Z', [gym('a')]));
    expect(s?.at).toBe(Date.parse('2027-01-01T08:00:00Z'));
    expect(tallyOf(s!.gyms.a!)).toEqual({
      unread: 3,
      kinds: { review: 11, plan: 2, replacement: 3 },
    });
  });
  it('a failed part has no number and makes the total "at least"', () => {
    const s = summaryIn(
      summary('2027-01-01T08:00:00Z', [gym('a', FAILED_CHECKINS)], true),
    );
    expect(tallyOf(s!.gyms.a!)).toEqual({
      unread: 3,
      kinds: { plan: 2, replacement: 3 },
      atLeast: true,
    });
  });
  it.each([
    ['null', null],
    ['a refusal', { status: 'not_permitted' }],
    ['no time', { ...summary('x', [gym('a')]) }],
    [
      'a negative count',
      summary('2027-01-01T08:00:00Z', [gym('a', { unread: -1 })]),
    ],
    [
      'a zero where a part failed',
      summary('2027-01-01T08:00:00Z', [
        gym('a', { ...FAILED_CHECKINS, checkin: 0 }),
      ]),
    ],
    [
      'a number where a part failed',
      summary('2027-01-01T08:00:00Z', [
        gym('a', { sources: { checkin: 'failed', plan: 'ok', food: 'ok' } }),
      ]),
    ],
    [
      'the same gym twice',
      summary('2027-01-01T08:00:00Z', [gym('a'), gym('a')]),
    ],
    ['a damaged id', summary('2027-01-01T08:00:00Z', [gym('a b')])],
  ])('%s is no summary', (_, raw) => {
    expect(summaryIn(raw)).toBeNull();
  });
});

describe('takeSummary in the coach frame', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  function setup(unread = 1) {
    const useNews = trainerNews({
      count: async () => ({ unread, kinds: {} }),
      list: async () => [],
      markRead: async () => true,
    });
    const box: { now?: ReturnType<typeof useNews> } = {};
    const plan = tpPlan('today');
    const boot = {
      workspaces: [
        { id: 'a', label: 'A' },
        { id: 'b', label: 'B' },
        { id: 'c', label: 'C', status: 'suspended' },
      ],
      userId: 'u',
    } as never;
    const Frame = () => {
      box.now = useNews({
        open: false,
        boot,
        place: '/',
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
    const take = (raw: unknown, askedAt?: number) =>
      act(async () => {
        box.now!.takeSummary!(raw, askedAt);
        await vi.advanceTimersByTimeAsync(10);
      });
    return { box, draw, take, plan, root };
  }

  it('card, menu and bell take one summary together; a newer one wins, an older one is ignored', async () => {
    vi.useFakeTimers({ now: Date.parse('2027-01-01T08:00:00Z') });
    const { box, draw, take, plan, root } = setup();
    await draw();
    expect(box.now!.tally!.a!.kinds).toEqual({});
    await take(
      summary('2027-01-01T08:00:05Z', [
        gym('a'),
        gym('b', { checkin: 4, plan: 0, food: 0 }),
      ]),
    );
    const t = box.now!.tally!;
    expect(plan.count('followups', [], 'a', t)).toBe(11);
    expect(plan.count('requests', [], 'a', t)).toBe(3);
    expect(box.now!.waits.get('a')?.n).toBe(16);
    expect(box.now!.waits.get('b')?.n).toBe(4);
    expect(box.now!.unread).toBe(3);
    /* Older: nothing changes. */
    await take(summary('2027-01-01T08:00:01Z', [gym('a', { checkin: 1 })]));
    expect(plan.count('followups', [], 'a', box.now!.tally)).toBe(11);
    /* Newer: it replaces. */
    await take(
      summary('2027-01-01T08:00:09Z', [gym('a', { checkin: 10, open: 15 })]),
    );
    expect(plan.count('followups', [], 'a', box.now!.tally)).toBe(10);
    /* summary: null and damaged answers change nothing. */
    await take(null);
    await take({ status: 'ok' });
    expect(plan.count('followups', [], 'a', box.now!.tally)).toBe(10);
    await act(async () => root.unmount());
  });

  it('a failed part draws no number beside its page; the card total says "at least"', async () => {
    vi.useFakeTimers({ now: Date.parse('2027-01-01T08:00:00Z') });
    const { box, draw, take, plan, root } = setup();
    await draw();
    await take(
      summary('2027-01-01T08:00:05Z', [gym('a', FAILED_CHECKINS)], true),
    );
    expect(plan.count('followups', [], 'a', box.now!.tally)).toBe(0);
    expect(plan.count('requests', [], 'a', box.now!.tally)).toBe(3);
    /* Plans 2 and food 3 are whole; the check-ins are not: 5+, never 5 as if whole, never 0. */
    expect(box.now!.waits.get('a')).toEqual({ n: 5, more: true });
    const w = { id: 'a', label: 'A' } as never;
    const en = renderToStaticMarkup(
      createElement(
        Fragment,
        null,
        plan.line(w, box.now!.waits.get('a'), deckCopies.en, 'en'),
      ),
    );
    expect(en).toContain('<span class="sr-only">at least 5</span>');
    await act(async () => root.unmount());
  });

  it.each([
    ['says more, it stands', 7, 7],
    ['says less, the summary stands', 1, 3],
  ])(
    "the open gym's own bell count %s, beside the summary's work",
    async (_, own, shown) => {
      vi.useFakeTimers({ now: Date.parse('2027-01-01T08:00:00Z') });
      const { box, draw, take, plan, root } = setup(own);
      await draw();
      await take(summary('2027-01-01T08:00:05Z', [gym('a')]));
      expect(box.now!.unread).toBe(shown);
      expect(plan.count('followups', [], 'a', box.now!.tally)).toBe(11);
      await act(async () => root.unmount());
    },
  );

  it('what was marked read after the summary was read does not come back with it', async () => {
    vi.useFakeTimers({ now: Date.parse('2027-01-01T08:00:00Z') });
    const { box, draw, take, root } = setup();
    await draw();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
      await box.now!.markRead(['n1']);
    });
    /* Read at 08:00:05, before the mark at 08:00:10: the server still counted it. */
    await take(
      summary('2027-01-01T08:00:05Z', [gym('a', { unread: 3 })]),
      Date.parse('2027-01-01T08:00:05Z'),
    );
    expect(box.now!.unread).toBe(2);
    /* Read after the mark: the server's number stands. */
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    await take(summary('2027-01-01T08:00:20Z', [gym('a', { unread: 2 })]));
    expect(box.now!.unread).toBe(2);
    await act(async () => root.unmount());
  });

  it.each([
    ['five minutes ahead', 5],
    ['five minutes behind', -5],
  ])(
    'a device clock %s: marks and counts are compared on the device’s own clock',
    async (_, skew) => {
      vi.useFakeTimers({ now: Date.parse('2027-01-01T08:00:00Z') });
      const { box, draw, take, root } = setup(1);
      await draw();
      /* The server's clock differs from the device's by `skew` minutes. */
      const server = (deviceMs: number) =>
        new Date(deviceMs - skew * 60_000).toISOString();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
        await box.now!.markRead(['n1']);
      });
      /* Asked after the mark: the server already left it out (2), nothing more is taken away. */
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000);
      });
      const askedAfter = Date.now();
      await take(
        summary(server(askedAfter), [gym('a', { unread: 2 })]),
        askedAfter,
      );
      expect(box.now!.unread).toBe(2);
      /* Asked before the mark (on the device's clock) and landing now: the mark is taken away. */
      await take(
        summary(server(askedAfter + 1_000), [gym('a', { unread: 3 })]),
        Date.parse('2027-01-01T08:00:05Z'),
      );
      expect(box.now!.unread).toBe(2);
      await act(async () => root.unmount());
    },
  );

  it('without askedAt the moment of handing over counts', async () => {
    vi.useFakeTimers({ now: Date.parse('2027-01-01T08:00:00Z') });
    const { box, draw, take, root } = setup(1);
    await draw();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
      await box.now!.markRead(['n1']);
      await vi.advanceTimersByTimeAsync(1_000);
    });
    /* A server clock far ahead changes nothing: handed over after the mark, the server's number stands. */
    await take(summary('2027-01-01T09:00:00Z', [gym('a', { unread: 2 })]));
    expect(box.now!.unread).toBe(2);
    await act(async () => root.unmount());
  });

  it('a gym that is not one of the coach’s live gyms gets nothing from a summary', async () => {
    vi.useFakeTimers({ now: Date.parse('2027-01-01T08:00:00Z') });
    const { box, draw, take, root } = setup();
    await draw();
    await take(
      summary('2027-01-01T08:00:05Z', [gym('a'), gym('c'), gym('zz')]),
    );
    /* b is live but not in this summary: no number, never a zero; c is stopped and zz not the coach's. */
    expect(Object.keys(box.now!.tally!).sort()).toEqual(['a']);
    await act(async () => root.unmount());
  });
});
