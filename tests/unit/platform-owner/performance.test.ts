import { describe, expect, it } from 'vitest';
import {
  DAY,
  ENOUGH,
  HOUR,
  STEPS,
  START,
  closesItself,
  countOf,
  daysOf,
  fairOf,
  fromOld,
  hrefFor,
  middle,
  openMonth,
  phaseOf,
  pointsOf,
  rateIn,
  rateOf,
  readBook,
  repliesOf,
  resultsOf,
  spotFrom,
  stateOf,
  stepOf,
  waitingOf,
  worthOf,
  type CheckIn,
} from '../../../lib/platform-owner/performance';

const NOW = Date.parse('2026-12-27T10:00:00Z');
const sent = NOW - 5 * DAY;
let n = 0;
const checkin = (more: Partial<CheckIn> = {}): CheckIn => ({
  id: `c${n++}`,
  clientId: 'client',
  client: 'Omar',
  coach: 'karim',
  planned: sent,
  sent,
  done: null,
  answer: 'none',
  ...more,
});
const done = (hours: number, more: Partial<CheckIn> = {}) =>
  checkin({
    done: { at: sent + hours * HOUR, by: 'karim' },
    answer: 'waiting',
    ...more,
  });
const valid = {
  id: 'd',
  why: 'client_unreachable',
  at: sent,
  state: 'valid',
} as CheckIn['dispute'];

const raw = (more: Record<string, unknown> = {}) => ({
  status: 'ok',
  now: '2026-12-27T10:00:00Z',
  ws: 'w',
  month: '2026-12',
  this_month: '2026-12',
  trend_from: '2026-10',
  trend_until: '2026-12',
  workspaces: { w: { first: '2026-10', open: 1 } },
  checkins: [],
  trend: [],
  strikes: [],
  results: [],
  weights: [],
  points: [],
  parts: [],
  funnel: [],
  closed: {},
  refunds: [],
  ...more,
});

describe('one check-in', () => {
  it('is judged by its own 24 hours', () => {
    expect(stateOf(checkin({ sent: null }), NOW)).toBe('unsent');
    expect(stateOf(checkin({ sent: NOW - 23 * HOUR }), NOW)).toBe('on');
    expect(stateOf(checkin(), NOW)).toBe('open');
    expect(stateOf(done(24), NOW)).toBe('in');
    expect(stateOf(done(24.01), NOW)).toBe('late');
  });
  it('that was not accepted is late, however fast the reply was', () => {
    expect(stateOf(done(1, { answer: 'rejected' }), NOW)).toBe('late');
  });
  it('stands on the step of the reply time it took', () => {
    expect([0.5, 23.9, 30, 60, 90].map((h) => stepOf(done(h), NOW))).toEqual([
      0, 11, 12, 13, 14,
    ]);
    expect(stepOf(checkin(), NOW)).toBe(STEPS - 1);
    expect(stepOf(checkin({ sent: NOW - HOUR }), NOW)).toBeNull();
    // A follow-up the owner refused is no answer.
    expect(stepOf(done(3, { answer: 'rejected' }), NOW)).toBe(STEPS - 1);
  });
});

describe('the share in time', () => {
  it('leaves out what a coach did not cause, and what is not over', () => {
    const c = countOf(
      [
        done(2),
        done(3),
        done(40),
        checkin({ dispute: valid }),
        checkin({ sent: null }),
        checkin({ sent: NOW - HOUR }),
      ],
      NOW,
    );
    expect(c).toMatchObject({ due: 4, fair: 3, behind: 2, on: 1, unsent: 1 });
    expect(rateOf(c)).toBeCloseTo(2 / 3);
  });
  it('is nothing, not zero, when nothing was due', () => {
    expect(rateOf(countOf([checkin({ sent: null })], NOW))).toBeNull();
    expect(rateIn(undefined)).toBeNull();
    expect(rateOf(countOf([checkin()], NOW))).toBe(0);
  });
  it('of a month before uses the same rule', () => {
    const m = {
      in: 3,
      late: 1,
      open: 1,
      back: 1,
      replies: 4,
      middle: 90,
      average: 400,
    };
    expect(fairOf(m)).toBe(4);
    expect(rateIn(m)).toBe(0.75);
    expect(ENOUGH).toBe(5);
  });
});

describe('the reply time', () => {
  it('is the middle one, and counts only follow-ups that stand', () => {
    const list = repliesOf([
      done(1),
      done(2),
      done(90),
      done(0.1, { answer: 'rejected' }),
      checkin(),
    ]);
    expect(middle(list)).toBe(2 * HOUR);
    expect(middle([HOUR, 3 * HOUR])).toBe(2 * HOUR);
    expect(middle([])).toBeNull();
  });
});

describe('months', () => {
  it('put a check-in on the Cairo day its 24 hours end', () => {
    // Answered on 30 November at 23:30 in Cairo: it is over in December.
    const c = checkin({ sent: Date.parse('2026-11-30T21:30:00Z') });
    expect(daysOf([c], '2026-12', NOW)[0]).toMatchObject({ open: 1, n: 1 });
  });
  it('close themselves on the first, two months later', () => {
    expect(closesItself('2026-11')).toBe('2027-01-01');
    expect(closesItself('2026-12')).toBe('2027-02-01');
  });
  it('that are closed push a new deduction to the running one, not to an earlier one that is still open', () => {
    const b = readBook(
      raw({
        closed: {
          '2026-10': { at: '2026-12-01T00:00:00Z', by: null },
          '2026-11': { at: '2026-12-05T00:00:00Z', by: 'po' },
        },
      }),
    )!;
    expect(openMonth(b, '2026-10')).toBe('2026-12');
    expect(openMonth(b, '2026-12')).toBe('2026-12');
    expect(phaseOf(b, '2026-11')).toBe('closed');
    expect(phaseOf(b)).toBe('running');
    const gap = readBook(
      raw({ closed: { '2026-10': { at: '2026-12-01T00:00:00Z', by: null } } }),
    )!;
    expect(openMonth(gap, '2026-10')).toBe('2026-12');
    expect(openMonth(gap, '2026-11')).toBe('2026-11');
    expect(b.closed['2026-10']!.by).toBeNull();
  });
});

describe('results', () => {
  const b = readBook(
    raw({
      results: [
        {
          coach: 'karim',
          of: 'feedback',
          n: 1,
          good: 4,
          bad: 1,
          plus: 100,
          minus: -100,
          at: '2026-12-02T10:00:00Z',
        },
        {
          coach: 'karim',
          of: 'feedback',
          n: 2,
          good: 0,
          bad: 0,
          plus: 100,
          minus: -100,
          at: '2026-12-03T10:00:00Z',
        },
      ],
      weights: [{ coach: 'karim', of: 'transformation', plus: 250, minus: 0 }],
    }),
  )!;
  it('that are zero are not results that were never written', () => {
    const r = resultsOf(b, 'karim');
    expect(r.feedback).toHaveLength(2);
    expect(worthOf(r.feedback[1])).toBe(0);
    expect(r.transformation).toEqual([]);
    expect(resultsOf(b, 'nobody')).toEqual({
      transformation: [],
      feedback: [],
    });
  });
  it('keep what one is worth to this coach', () => {
    expect(b.worth.karim).toEqual({ change: 250, good: 100, bad: -100 });
    expect(worthOf(resultsOf(b, 'karim').feedback[0])).toBe(300);
  });
});

describe('the reading', () => {
  it('is nothing when the database answered something else', () => {
    expect(readBook(null)).toBeNull();
    expect(readBook({ status: 'not_found' })).toBeNull();
  });
  it('separates what waits for the platform owner from the rest', () => {
    const at = '2026-12-20T08:00:00Z';
    const b = readBook(
      raw({
        checkins: [
          {
            id: 'a',
            client_id: 'x',
            client: 'Omar',
            coach: 'k',
            planned: '2026-12-20',
            sent: at,
            done: at,
            by: 'k',
            answer: 'waiting',
          },
          {
            id: 'b',
            client_id: 'x',
            planned: '2026-12-20',
            sent: at,
            answer: 'none',
            cost: '2027-01',
            dispute: { id: 'd', why: 'client_unreachable', at, state: 'open' },
          },
        ],
        points: [{ person: 'k', month: '2026-12', c: -50 }],
        refunds: [{ id: 'r', purchase: 'p', client_id: 'x', at }],
      }),
    )!;
    const w = waitingOf(b, '2026-12');
    expect(w.follow.map((c) => c.id)).toEqual(['a']);
    expect(w.disputes.map((c) => c.id)).toEqual(['b']);
    expect(w.refunds).toEqual([]);
    expect(waitingOf(b).refunds).toHaveLength(1);
    expect(b.checkins[1]).toMatchObject({
      coach: null,
      done: null,
      cost: '2027-01',
    });
    expect(pointsOf(b, 'k')).toBe(-50);
    expect(b.months).toEqual(['2026-10', '2026-11', '2026-12']);
  });
});

describe('addresses', () => {
  const read = (href: string) =>
    spotFrom(new URL(href, 'http://x').searchParams)!;
  it('come back as they were', () => {
    const s = {
      ...START,
      ws: 'w',
      month: '2026-11',
      lens: 'reply' as const,
      sort: 'rate' as const,
      waiting: true,
      who: 'karim',
      vs: 'before',
      tab: 'results' as const,
      step: 0,
      only: 'late' as const,
      sheet: 'close' as const,
    };
    expect(read(hrefFor(s))).toEqual(s);
    expect(read(hrefFor({ ws: 'w' }))).toEqual({ ...START, ws: 'w' });
  });
  it('that make no sense fall back quietly', () => {
    expect(
      read('/team?view=performance&month=2026-13&day=40&lens=x&only=zz&vs=a'),
    ).toEqual(START);
    expect(spotFrom(new URLSearchParams('view=people'))).toBeNull();
  });
  it('of the five pages before this one still lead somewhere', () => {
    const old = (path: string, q = 'workspace=w&month=2026-11') =>
      fromOld(path, new URLSearchParams(q));
    const base = '/team?view=performance&workspace=w&month=2026-11';
    expect(old('/workforce')).toBe(base);
    expect(old('/workforce/report')).toBe(base);
    expect(old('/workforce/finalize')).toBe(`${base}&sheet=close`);
    expect(old('/workforce/quality', 'workspace=w&trainer=k')).toBe(
      '/team?view=performance&workspace=w&who=k&show=results',
    );
    expect(
      old('/workforce/check-ins', 'workspace=w&from=2026-10-01&to=2026-11-30'),
    ).toBe(`${base}&sheet=you`);
    expect(old('/workforce/report/more')).toBeNull();
  });
});
