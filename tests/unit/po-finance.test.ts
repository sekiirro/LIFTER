import { describe, expect, it } from 'vitest';
import {
  before,
  daysOf,
  history,
  inOrder,
  owedIn,
  pointsMonthOf,
  read,
  round,
  shiftMonth,
  type Book,
  type Payment,
} from '../../components/po/finance/model';
import { aggregateEgp } from '../../lib/owner-operations/egp';
import { emptyBook, lay } from '../../components/po/finance/port';
import { sample, TODAY } from '../../components/po/finance/sample/money';
import { sayFor } from '../../components/po/finance/words';
import {
  cairoDay,
  duesFrom,
  linesFrom,
  purchaseFrom,
} from '../../lib/platform-owner/finance';

const EGP = 100;
const pay = (more: Partial<Payment>): Payment => ({
  id: 'p-1',
  client: 'c',
  ws: 'w',
  why: 'new',
  seq: 1,
  of: 1,
  minor: 1000 * EGP,
  cur: 'EGP',
  share: 300 * EGP,
  rate: 10_000,
  on: '2026-12-10',
  ...more,
});
const book = (more: Partial<Book>): Book => ({
  ...emptyBook('2026-12-25'),
  first: '2026-10',
  months: ['2026-11', '2026-12'],
  workspaces: [{ id: 'w', name: 'W', finish: 0, share: 3000 }],
  ...more,
});

describe('the money of one month', () => {
  it('has the numbers of the accepted design', () => {
    const v = read(sample('full'), '2026-12');
    expect(round(v.share / EGP)).toBe(157_116);
    expect(v.salaries.total / EGP).toBe(128_500);
    expect(round(v.left / EGP)).toBe(28_616);
    const owed = v.dues
      .filter((d) => d.cur === 'EGP')
      .reduce((n, d) => n + d.minor, 0);
    expect(owed / EGP).toBe(315_900);
    expect(TODAY).toBe('2026-12-25');
  });
  it('adds up exactly and rounds once for each currency, half away from zero', () => {
    const usd = (id: string, mine: number) =>
      pay({ id, cur: 'USD', rate: 487_351, egp: mine, mine });
    const v = read(
      book({ payments: [usd('a', 10.3), usd('b', 10.3)] }),
      '2026-12',
    );
    expect([v.net, v.share]).toEqual([21, 21]);
    expect([round(0.5), round(-0.5), round(2.5), round(-2.5)]).toEqual([
      1, -1, 3, -3,
    ]);
  });
  it('leaves out what was taken back and takes off what went back', () => {
    const v = read(
      book({
        payments: [pay({}), pay({ id: 'p-2', undone: '2026-12-11' })],
        refunds: [
          {
            id: 'r',
            pay: 'x',
            client: 'c',
            ws: 'w',
            minor: 200 * EGP,
            cur: 'EGP',
            rate: 10_000,
            share: 60 * EGP,
            on: '2026-12-12',
          },
        ],
      }),
      '2026-12',
    );
    expect([v.net / EGP, v.share / EGP, v.count]).toEqual([800, 240, 1]);
    expect(daysOf(v).at(-1)!.sum).toBe(v.share);
  });
  it('keeps money without a rate apart, once for each currency', () => {
    const wait = (id: string, cur: 'USD' | 'SAR', day: string) =>
      pay({ id, cur, rate: null, share: 50 * EGP, day, on: day });
    const v = read(
      book({
        payments: [
          wait('a', 'USD', '2026-12-22'),
          wait('b', 'USD', '2026-12-23'),
          wait('c', 'SAR', '2026-12-23'),
        ],
      }),
      '2026-12',
    );
    expect([v.net, v.share, v.count]).toEqual([0, 0, 0]);
    expect(v.waiting).toHaveLength(3);
    expect(owedIn(v.waiting)).toEqual([
      { cur: 'SAR', share: 50 * EGP },
      { cur: 'USD', share: 100 * EGP },
    ]);
  });
  it('compares a running month with the same day of the last one', () => {
    const b = book({
      payments: [
        pay({ id: 'a', on: '2026-11-20' }),
        pay({ id: 'b', on: '2026-11-28' }),
      ],
    });
    expect(before(b, '2026-12', null)!.share / EGP).toBe(300);
    expect(read(b, '2026-11').share / EGP).toBe(600);
  });
  it('reads a month that is not here from the year, and says the same', () => {
    const b = sample('full');
    const far: Book = { ...b, months: ['2026-12'], pastMoney: [], pastPay: [] };
    for (const m of ['2026-10', '2026-11'])
      for (const w of read(b, m).byWs)
        far.pastMoney!.push({
          month: m,
          ws: w.ws.id,
          net: w.net,
          share: w.share,
          count: w.count,
        });
    const near = history(b, null).find((m) => m.month === '2026-11')!;
    const short = history(far, null).find((m) => m.month === '2026-11')!;
    // Each workspace is rounded once in the short answer, so together they can be a few piasters apart.
    expect(Math.abs(short.share - near.share)).toBeLessThanOrEqual(
      b.workspaces.length,
    );
    expect(short.count).toBe(near.count);
  });
});

describe('the salaries', () => {
  const b = sample('full');
  it('pay the points of the month before', () => {
    expect(pointsMonthOf('2026-12')).toBe('2026-11');
    expect(pointsMonthOf('2027-01')).toBe('2026-12');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
  it('are what their parts come to, and points never take from the base', () => {
    for (const r of read(b, '2026-12').salaries.rows) {
      if (r.net === null) continue;
      expect(r.part?.minor ?? 0).toBeGreaterThanOrEqual(0);
      expect(r.net).toBe(r.pay.base! + (r.part?.minor ?? 0) + r.extra - r.cut);
    }
  });
  it('stay as they are when another point value is only being tried', () => {
    const now = read(b, '2026-12').salaries.rows;
    const tried = read(b, '2026-12', null, undefined, {
      who: 'all',
      minor: 500 * EGP,
      cur: 'EGP',
      from: '2026-11',
    }).salaries.rows;
    for (const r of now.filter((q) => q.pay.paid))
      expect(tried.find((q) => q.staff.id === r.staff.id)!.net).toBe(r.net);
    expect(read(b, '2026-12').salaries.rows).toEqual(now);
  });
  it('stand on the steps with whoever is paid first', () => {
    const paid = inOrder(read(b, '2026-12')).map((r) => !!r.pay.paid);
    expect(paid).toEqual([...paid].sort((x, y) => Number(y) - Number(x)));
  });
});

describe('what the server says', () => {
  const line = {
    id: 'e1',
    k: 'in',
    ws: 'w',
    client: 'c',
    sub: 's',
    ob: 'o1',
    raw: 1,
    seq: 1,
    of: 2,
    rev: 1,
    why: 'new',
    minor: 1000,
    share: 300,
    cur: 'USD',
    on: '2026-12-10',
    last: true,
    can: true,
  };
  it('is kept to the piaster, with the day the client paid', () => {
    const { payments } = linesFrom([
      {
        ...line,
        paid: '2026-12-08',
        rate: '48.7351',
        egp: '48735.1',
        mine: '14620.53',
      },
    ]);
    expect(payments[0]).toMatchObject({
      id: 'p-o1',
      on: '2026-12-10',
      paidOn: '2026-12-08',
      egp: 48735.1,
      mine: 14620.53,
    });
    expect(payments[0]!.rate).toBeCloseTo(487_351);
  });
  it('never gets a rate that is not there', () => {
    const { payments } = linesFrom([line]);
    expect(payments[0]).toMatchObject({ rate: null, day: '2026-12-10' });
    expect(payments[0]).not.toHaveProperty('egp');
  });
  it('turns what went back into a positive amount that is taken off', () => {
    const { payments, refunds } = linesFrom([
      {
        ...line,
        k: 'back',
        minor: -400,
        share: -120,
        cur: 'EGP',
        rate: '1',
        egp: '-400',
        mine: '-120',
      },
      {
        ...line,
        k: 'undo',
        minor: -1000,
        share: -300,
        cur: 'EGP',
        rate: '1',
        egp: '-1000',
        mine: '-300',
      },
    ]);
    expect(payments).toEqual([]);
    expect(refunds.map((r) => [r.minor, r.share, !!r.undo])).toEqual([
      [400, 120, false],
      [1000, 300, true],
    ]);
    expect(read(book({ refunds }), '2026-12')).toMatchObject({
      net: -1400,
      share: -420,
    });
  });
  it('knows whose rate it is, and whether the bank can still send one', () => {
    const { payments, refunds } = linesFrom([
      {
        ...line,
        id: 'a',
        ob: 'a',
        rate: '50.5',
        egp: '50500',
        mine: '15150',
        typed: '2026-12-14',
      },
      { ...line, id: 'b', ob: 'b', type: true },
      { ...line, id: 'c', ob: 'c' },
      {
        ...line,
        id: 'd',
        ob: 'd',
        k: 'undo',
        minor: -400,
        share: -120,
        type: true,
      },
    ]);
    expect(payments.map((p) => [p.typed, p.bankMay])).toEqual([
      ['2026-12-14', undefined],
      [undefined, undefined],
      [undefined, true],
    ]);
    const v = read(book({ payments: [payments[1]!], refunds }), '2026-12');
    // What was undone that day needs the same rate, and takes its part off.
    expect(v.waiting).toMatchObject([
      { id: 'USD-2026-12-10', minor: 600, share: 180, bankMay: false },
    ]);
    expect(v.waiting[0]!.undone).toHaveLength(1);
    expect(
      read(book({ payments: payments.slice(1) }), '2026-12').waiting[0]!
        .bankMay,
    ).toBe(true);
  });
  it('says why a payment cannot be recorded', () => {
    const due = { ...line, on: '2026-12-29' };
    expect(
      duesFrom([
        due,
        { ...due, can: undefined },
        { ...due, can: undefined, back: true },
      ]).map((d) => d.waits),
    ).toEqual([undefined, 'plan', 'back']);
  });
  it('puts midnight in Cairo in the right day', () => {
    expect(cairoDay('2026-11-30T21:59:59Z')).toBe('2026-11-30');
    expect(cairoDay('2026-11-30T22:00:00Z')).toBe('2026-12-01');
    expect(cairoDay('2026-07-31T21:00:00Z')).toBe('2026-08-01');
  });
  it('replaces only the months that were read again', () => {
    const b = book({
      payments: [pay({ id: 'nov', on: '2026-11-03' }), pay({ id: 'dec' })],
    });
    const next = lay(b, {
      today: '2026-12-25',
      clients: {},
      plans: {},
      people: [],
      prices: [],
      months: {
        '2026-12': {
          payments: [pay({ id: 'other' })],
          refunds: [],
          pay: {},
          points: {},
          reviews: {},
        },
      },
    });
    expect(next.payments.map((p) => p.id).sort()).toEqual(['nov', 'other']);
  });
});

describe('the words', () => {
  it('say the same things in both languages', () => {
    const en = sayFor('en') as unknown as Record<string, unknown>;
    const ar = sayFor('ar') as unknown as Record<string, unknown>;
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
    const holes = (s: unknown) =>
      typeof s === 'string'
        ? [...new Set(s.match(/\{\w+\}/g) ?? [])].sort()
        : [];
    for (const k of Object.keys(en))
      expect({ k, holes: holes(ar[k]) }).toEqual({ k, holes: holes(en[k]) });
  });
  it('use Western digits in Arabic', () => {
    expect(JSON.stringify(sayFor('ar'))).not.toMatch(/[٠-٩]/);
  });
});

describe('a typed rate in the workspace owner’s report', () => {
  const row = (provider: string, rate = '50.5') => ({
    event_id: provider,
    amount_minor: '1000',
    currency: 'USD',
    fx: { status: 'ready' as const, provider, rate, publication_date: null },
  });
  it('counts like a bank’s, and an unknown source never does', () => {
    expect(aggregateEgp([row('TYPED')], () => 'x')).toEqual({
      totals: new Map([['x', 50_500n]]),
      pendingCount: 0,
    });
    expect(aggregateEgp([row('SOMEBODY')], () => 'x').pendingCount).toBe(1);
  });
});

describe('what Payments shows about a plan', () => {
  it('keeps what went back from a renewal apart from the first purchase', () => {
    const p = purchaseFrom({
      cur: 'EGP',
      refund: { left: 140_000, back: 0 },
      upgrade: { back: 65_000, offers: [{ id: 'o', price: 140_000, add: 0 }] },
    });
    expect(p.refund).toMatchObject({ left: 140_000, back: 0 });
    expect(p.upgrade).toMatchObject({ back: 65_000, why: null });
    expect(p.upgrade.offers[0]).toMatchObject({ add: 0, share: 0 });
    expect(purchaseFrom({}).upgrade.back).toBe(0);
  });
});
