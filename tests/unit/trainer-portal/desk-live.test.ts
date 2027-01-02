/** @vitest-environment happy-dom */
/** Check-ins and food requests on the coach's own records: what the routes say, turned into what the pages show. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { reviewed, decline } = vi.hoisted(() => ({
  reviewed: vi.fn(),
  decline: vi.fn(),
}));
vi.mock('../../../app/(app)/coach-file-actions', () => ({
  coachReviewedAction: reviewed,
}));
vi.mock('../../../app/(app)/coach-food-actions', () => ({
  declineFoodRequestAction: decline,
  readFoodsAction: vi.fn(),
}));
vi.mock(
  '../../../lib/progress-coaching/food-replacement/main-food-actions',
  () => ({ loadMainFoodAction: vi.fn(), prepareMainFoodAction: vi.fn() }),
);

import {
  liveCheckins,
  pageOf,
} from '../../../components/tp/desk/live-checkins';
import { liveFood } from '../../../components/tp/desk/live-food';
import { Denied } from '../../../components/tp/desk/port';
import { wordsIn } from '../../../components/tp/desk/say';

const AS_OF = '2026-12-31T11:40:00.000Z',
  at = (min: number) =>
    new Date(Date.parse(AS_OF) + min * 60_000).toISOString();
const row = (ref: string, over: object = {}) => ({
  kind: 'checkin',
  ref,
  client: 'p1',
  mine: true,
  assigned: true,
  band: 'today',
  week: 6,
  on: '2026-12-30',
  submitted_at: at(-600),
  window_started_at: at(-600),
  moved_at: null,
  due_at: at(840),
  cover_candidate: false,
  rejected: null,
  weeks: ['answered', 'missed', 'frozen'],
  first: false,
  missed_before: 1,
  others: {},
  ...over,
});
const four = (late = 0, today = 0, later = 0, undated = 0) => ({
  late,
  today,
  later,
  undated,
  disputed: 0,
});
const page = (rows: object[], over: object = {}) => ({
  status: 'ok',
  ws: 'w',
  as_of: AS_OF,
  totals: { gym: four(3, 4, 5, 1), mine: four(1, 2, 0, 0) },
  matched: rows.length,
  clients: {
    p1: { name: 'Mona Raafat', drawing: null, telegram: 'mona', own: true },
    p2: { name: 'Karim Adel', drawing: null, telegram: null, own: false },
  },
  rows,
  next: null,
  ...over,
});
const asked: string[] = [];
const server = (...replies: (object | number)[]) => {
  asked.length = 0;
  vi.stubGlobal('fetch', async (url: string, init?: { method?: string }) => {
    asked.push(`${init?.method ?? 'GET'} ${decodeURIComponent(url)}`);
    const next = replies.shift()!;
    return typeof next === 'number'
      ? new Response('null', { status: next })
      : Response.json(next);
  });
};
beforeEach(() => vi.resetAllMocks());

describe('the check-in queue', () => {
  it('a row says whose it is, whether it is a cover, and which week was the last', () => {
    const { rows, totals, total } = pageOf(
      [
        page([
          row('a'),
          row('b', {
            client: 'p2',
            mine: false,
            band: 'late',
            due_at: at(-30),
            cover_candidate: true,
            week: null,
            weeks: undefined,
          }),
          row('c', { client: 'p2', moved_at: at(-60) }),
        ]),
      ],
      false,
      '',
    );
    expect(rows[0]).toMatchObject({
      name: 'Mona Raafat',
      telegram: 'mona',
      phone: undefined,
      mine: true,
      left: false,
      cover: false,
      week: 6,
      /* The ice is no week, week 5 was missed. */
      last: 4,
      sent: -600,
      due: 840,
    });
    expect(rows[1]).toMatchObject({
      cover: true,
      week: null,
      last: null,
      due: -30,
    });
    /* Mine to answer, the client is somebody else's by now. */
    expect(rows[2]).toMatchObject({ left: true, began: -60 });
    expect(totals).toEqual({
      gym: 13,
      mine: 3,
      late: 3,
      today: 4,
      later: 5,
      none: 1,
    });
    expect(total).toBe(3);
  });
  it('while somebody is looked for, a band is counted only when all of it is here', () => {
    expect(
      pageOf([page([row('a')], { matched: 40 })], true, 'mo').totals,
    ).toMatchObject({
      today: null,
      gym: 13,
    });
    expect(pageOf([page([row('a')])], true, 'mo').totals).toMatchObject({
      today: 1,
      late: 0,
    });
  });
  it('reads on from where it was for more, and from the start after a change', async () => {
    const port = liveCheckins('w', vi.fn());
    server(
      page([row('a')], { next: 'k1', matched: 3 }),
      page([row('b')], { next: 'k2', matched: 3 }),
      page([row('c')], { matched: 3 }),
      page([row('c')]),
    );
    expect(
      (await port.read({ mine: false, find: '', take: 1 })).rows,
    ).toHaveLength(1);
    expect(
      (await port.read({ mine: false, find: '', take: 3 })).rows.map(
        (r) => r.id,
      ),
    ).toEqual(['a', 'b', 'c']);
    expect(asked[1]).toContain('after=k1');
    expect(
      (await port.read({ mine: false, find: '', take: 3 })).rows.map(
        (r) => r.id,
      ),
    ).toEqual(['c']);
    expect(asked[3]).not.toContain('after');
  });
  it('a refusal is not a failure, and an unreadable row is no empty list', async () => {
    const port = liveCheckins('w', vi.fn()),
      q = { mine: false, find: '', take: 16 };
    server(403);
    await expect(port.read(q)).rejects.toBeInstanceOf(Denied);
    server(503);
    await expect(port.read(q)).rejects.not.toBeInstanceOf(Denied);
    server(page([row('a', { band: 'someday' })]));
    await expect(port.read(q)).rejects.toThrow();
  });
  it('a link finds exactly its one, or says what became of it', async () => {
    const port = liveCheckins('w', vi.fn());
    server(page([row('z')]));
    expect(await port.one('z')).toMatchObject({ id: 'z' });
    server(page([row('other')]), {
      status: 'ok',
      state: 'taken',
      client: 'p1',
      mine: true,
    });
    expect(await port.one('z')).toEqual({ ended: 'taken', client: 'p1' });
  });
  it('opening is a POST, and only for the one that was pressed', async () => {
    const port = liveCheckins('w', vi.fn()),
      r = pageOf([page([row('a')])], false, '').rows[0]!,
      sent = {
        formId: 'f',
        version: 1,
        questions: [],
        answers: {},
        on: null,
        skipped: [],
      };
    server({ status: 'ok', ref: 'a', phone: '+20', now: sent, was: sent });
    expect(await port.open(r)).toMatchObject({
      phone: '+20',
      now: { week: 6 },
      was: { week: 4 },
    });
    expect(asked[0]).toBe('POST /api/coach-checkin?workspace=w&ref=a');
    server({ status: 'ok', ref: 'b', now: sent, was: null });
    await expect(port.open(r)).rejects.toThrow();
  });
  it('hands the new numbers over and says what the server said of the cover', async () => {
    const hand = vi.fn(),
      port = liveCheckins('w', hand),
      r = pageOf(
        [
          page([
            row('a', { client: 'p2', mine: false, cover_candidate: true }),
          ]),
        ],
        false,
        '',
      ).rows[0]!,
      summary = { status: 'ok' };
    reviewed.mockResolvedValue({
      ok: true,
      result: 'done',
      after: { summary },
      coverage: { status: 'held', points: 0 },
    });
    expect(await port.review(r)).toEqual({
      how: 'done',
      cover: { status: 'held', points: 0 },
    });
    expect(reviewed).toHaveBeenCalledWith({ ws: 'w', id: 'p2' }, 'a');
    expect(hand).toHaveBeenCalledWith(summary, expect.any(Number));
    reviewed.mockResolvedValue({ ok: true, result: 'done', after: null });
    expect(await port.review(r)).toEqual({ how: 'done', cover: null });
    reviewed.mockResolvedValue({
      ok: false,
      why: 'failed',
      result: 'lost',
      after: null,
    });
    await expect(port.review(r)).rejects.toThrow();
    /* Nothing had been written yet: it may simply be tried again. */
    reviewed.mockResolvedValue({ ok: false, why: 'failed' });
    expect(await port.review(r)).toEqual({ how: 'failed' });
    reviewed.mockResolvedValue({
      ok: false,
      why: 'denied',
      result: 'not_permitted',
      after: null,
    });
    expect(await port.review(r)).toEqual({ how: 'denied' });
  });
});

describe('the food queue', () => {
  const ask = (over: object = {}) => ({
    ref: 'q1',
    client: 'p1',
    mine: true,
    asked_at: at(-90),
    request_text: 'x',
    state: 'prepared',
    prepared_kind: 'main',
    changed_since: true,
    meal: { ar: 'الفطار', en: 'Breakfast' },
    day: null,
    food: { ar: 'عيش', en: 'Bread' },
    amount: { ar: '2 × رغيف', en: '2 × loaf' },
    options_count: 2,
    ...over,
  });
  it('shows the row in the words of the opened request', async () => {
    server(page([ask()], { totals: { gym: 4, mine: 1 } }));
    expect(
      await liveFood('w').read({ mine: false, find: '', take: 16 }),
    ).toMatchObject({
      gym: 4,
      mine: 1,
      rows: [
        {
          id: 'q1',
          client: 'p1',
          age: 90,
          day: { en: 'every day' },
          prepared: true,
          changed: 'other',
          options: 2,
          amount: { ar: '2 رغيف' },
        },
      ],
    });
  });
  it('a request without its food is still a request', async () => {
    server(
      page(
        [ask({ food: null, meal: null, amount: null, options_count: null })],
        { totals: { gym: 1, mine: 1 } },
      ),
    );
    const { rows } = await liveFood('w').read({
      mine: false,
      find: '',
      take: 16,
    });
    expect(rows[0]).toMatchObject({
      food: { en: 'Food not available' },
      options: 0,
    });
  });
  it('after the planner the server says what became of it, and the frame is told', async () => {
    const hand = vi.fn(),
      port = liveFood('w', hand),
      state = (s: string) => ({
        status: 'ok',
        state: s,
        client: 'p1',
        mine: true,
      });
    server(
      state('published'),
      { status: 'ok', n: 1 },
      {
        status: 'ok',
        now: {
          food: { ar: 'توست', en: 'Toast' },
          amount: { ar: '60 جم', en: '60 g' },
        },
      },
    );
    expect(await port.state('q1')).toMatchObject({
      closed: 'published',
      food: { name: { en: 'Toast' } },
    });
    expect(hand).toHaveBeenCalledWith(
      { status: 'ok', n: 1 },
      expect.any(Number),
    );
    for (const [said, closed] of [
      ['declined', 'declined'],
      ['withdrawn', 'withdrawn'],
      ['taken', 'taken'],
      ['gone', 'withdrawn'],
    ] as const) {
      server(state(said), {});
      expect((await port.state('q1')).closed).toBe(closed);
    }
    server(state('prepared'));
    expect(await port.state('q1')).toEqual({ closed: null, draft: true });
  });
  it('a second decline is the same decline, not an error', async () => {
    const port = liveFood('w');
    decline.mockResolvedValue({ result: 'already_declined', after: null });
    expect(await port.decline('q1')).toBe('done');
    decline.mockResolvedValue({ result: 'not_open', after: null });
    expect(await port.decline('q1')).toBe('taken');
    decline.mockResolvedValue({ result: 'lost', after: null });
    await expect(port.decline('q1')).rejects.toThrow();
  });
});

describe('times', () => {
  it('are said by the wall in Cairo, whatever the device', () => {
    const { moment, clock, ahead } = wordsIn(false, Date.parse(AS_OF));
    expect(clock).toBe('13:40');
    expect([0, -1440, 1220, -3 * 1440, -20 * 1440].map(moment)).toEqual([
      'Today 13:40',
      'Yesterday 13:40',
      'Tomorrow 10:00',
      'Mon 13:40',
      '11 Dec 13:40',
    ]);
    expect(ahead).toBe(1220);
  });
  it('over midnight and into summer time', () => {
    /* 23:50 in Cairo; twenty minutes later it is the next day. */
    expect(wordsIn(false, Date.parse('2026-12-31T21:50:00Z')).moment(20)).toBe(
      'Tomorrow 00:10',
    );
    /* The night of 29 April 2027 loses an hour: midnight becomes one o'clock. */
    expect(wordsIn(false, Date.parse('2027-04-29T21:30:00Z')).moment(60)).toBe(
      'Tomorrow 01:30',
    );
  });
});
