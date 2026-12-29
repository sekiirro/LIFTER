import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../app/(app)/wo-money', () => ({}));

import { reachable, scaleOf } from '../../components/money/LiveMoney';
import {
  byDay,
  byPack,
  openOthers,
  openTotal,
  sumsOf,
  type Month,
} from '../../components/money/model';
import {
  linesFrom,
  monthFrom,
  monthsFrom,
  openFrom,
  openPageFrom,
  planFrom,
  unbroken,
  upgradeFrom,
} from '../../lib/owner-money/shape';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const month = () => ({
  status: 'ok',
  today: '2026-12-29',
  month: '2026-12',
  up_to: 29,
  length: 31,
  packs: [
    { id: A, name: 'Level 1 · 60 days' },
    { id: B, name: 'Level 2 · 90 days' },
  ],
  cells: [
    [1, A, '100000', '10000'],
    [1, B, '250001', '37500'],
    [28, B, '50000', '7500'],
  ],
  backs: [[28, B, '20000', '3000']],
  unrated: [{ currency: 'USD', amount_minor: '168000', count: 1 }],
  before: {
    month: '2026-11',
    total: '900000',
    paid: '910000',
    packs: { [A]: '900000' },
    days: ['900000', '0'],
  },
});
const drawn = () => monthFrom(month())!.month;

describe('the month', () => {
  it('adds up the same way whichever way it is cut', () => {
    const m = drawn();
    const all = sumsOf(m);
    expect(all).toEqual({
      paid: 400001,
      back: 20000,
      net: 380001,
      fee: 52000,
      gym: 328001,
    });
    for (const cut of [byPack(m), byDay(m)])
      for (const k of ['paid', 'back', 'net', 'fee', 'gym'] as const)
        expect(cut.reduce((a, x) => a + x.sums[k], 0)).toBe(all[k]);
    expect(byDay(m)).toHaveLength(31);
  });
  it('keeps money without a rate outside every total', () => {
    const m = drawn();
    expect(m.unrated).toEqual([{ currency: 'USD', minor: 168000, count: 1 }]);
    expect(sumsOf(m).paid).toBe(400001);
  });
  it('is drawn against the larger of the two months it knows', () => {
    expect(drawn().scale).toBe(910000);
    expect(monthFrom({ ...month(), before: null })!.month.scale).toBe(400001);
  });
  it.each([
    ['no answer', null],
    ['another status', { ...month(), status: 'unavailable' }],
    ['an amount as a number', { ...month(), cells: [[1, A, 5, '1']] }],
    ['an amount with a fraction', { ...month(), cells: [[1, A, '5.5', '1']] }],
    ['an empty amount', { ...month(), cells: [[1, A, '', '1']] }],
    [
      'an amount too large to be exact',
      { ...month(), cells: [[1, A, '9007199254740993', '1']] },
    ],
    ['a missing list', { ...month(), backs: undefined }],
    ['a package without a name', { ...month(), packs: [{ id: A }] }],
  ])('fails as a whole instead of showing a wrong sum: %s', (_, x) => {
    expect(monthFrom(x)).toBeNull();
  });
  it('reads the other months, and none of them when one is broken', () => {
    expect(
      monthsFrom({ status: 'ok', months: [['2026-12', '-5', '10']] }),
    ).toEqual([{ month: '2026-12', net: -5, paid: 10 }]);
    expect(
      monthsFrom({
        status: 'ok',
        months: [
          ['2026-12', '1', '1'],
          ['2026-11', null, '1'],
        ],
      }),
    ).toBeNull();
  });
});

describe('which months, and how long', () => {
  const at = (name: string, before: string | null, paid = 100): Month => ({
    month: name,
    upTo: 28,
    length: 30,
    packs: [{ id: A, name: 'x' }],
    cells: paid ? [{ day: 1, pack: A, paid, fee: 0 }] : [],
    backs: [],
    unrated: [],
    scale: paid,
    before: before ? { month: before, total: 0, packs: {}, days: [] } : null,
  });
  it('offers what is known: up to today, and one before', () => {
    expect(reachable('2027-01', at('2026-11', '2026-10'), null)).toEqual([
      '2027-01',
      '2026-12',
      '2026-11',
      '2026-10',
    ]);
    expect(reachable('2026-12', at('2026-12', null), null)).toEqual([
      '2026-12',
    ]);
  });
  it('offers every month once they were read, the newest first', () => {
    const t = { net: 0, paid: 0 };
    expect(
      reachable('2027-01', at('2026-11', null), {
        '2026-11': t,
        '2027-01': t,
        '2026-12': t,
      }),
    ).toEqual(['2027-01', '2026-12', '2026-11']);
  });
  it('draws a smaller month shorter, but never under two fifths', () => {
    expect(scaleOf(at('2026-11', null, 80), [at('2026-12', null, 100)])).toBe(
      100,
    );
    expect(scaleOf(at('2026-11', null, 1), [at('2026-12', null, 100)])).toBe(
      2.5,
    );
    expect(scaleOf(at('2026-11', null, 0), [at('2026-12', null, 100)])).toBe(
      100,
    );
  });
});

describe('what is open', () => {
  const row = (kind: string, more = {}) => ({
    id: A,
    kind,
    client: 'Omar',
    username: 'omar',
    minor: '42000',
    currency: 'EGP',
    pack_name: 'Level 1 · 60 days',
    part: [2, 3],
    due: '2026-12-20',
    ...more,
  });
  const open = () => ({
    status: 'ok',
    today: '2026-12-29',
    kinds: {
      late: { count: 1, today: 0, sums: { EGP: '42000' } },
      undated: { count: 2, today: 0, sums: { USD: '100', SAR: '7', EGP: '1' } },
    },
    week: [['2026-12-30', '0']],
    rows: [row('late'), row('undated', { due: null, currency: 'USD' })],
  });
  it('never adds another currency to the pounds', () => {
    const o = openFrom(open())!;
    expect(openTotal(o)).toBe(42001);
    expect(openOthers(o)).toEqual([
      { cur: 'SAR', minor: 7 },
      { cur: 'USD', minor: 100 },
    ]);
    expect(o.coming).toMatchObject({ count: 0, minor: 0, list: [] });
  });
  it('counts the days of who is late, and gives no days without a date', () => {
    const o = openFrom(open())!;
    expect(o.late.list[0]).toMatchObject({ late: 9, part: [2, 3] });
    expect(o.late.list[0]).not.toHaveProperty('cur');
    expect(o.undated.list[0]).toMatchObject({ late: 0, due: null, cur: 'USD' });
  });
  it('fails instead of reading as nobody', () => {
    expect(openFrom({ ...open(), rows: undefined })).toBeNull();
    expect(
      openFrom({ ...open(), rows: [row('late', { minor: null })] }),
    ).toBeNull();
    expect(openPageFrom({ status: 'ok', rows: [] }, '2026-12-29')).toBeNull();
    expect(
      openPageFrom(
        { status: 'ok', rows: [], count: 0, sums: {} },
        '2026-12-29',
      ),
    ).toEqual({ rows: [], count: 0, minor: 0, others: [] });
  });
});

describe('one client', () => {
  const step = (seq: number, more = {}) => ({
    id: A,
    seq,
    n: seq - 3,
    of: 2,
    minor: '100',
    fee: '15',
    currency: 'EGP',
    revision: 0,
    payable: false,
    ...more,
  });
  const plan = (more = {}) => ({
    status: 'ok',
    sub: A,
    client_id: B,
    client: 'Omar',
    pack: 'Level 1 · 60 days',
    began: '2026-10-01',
    until: null,
    ups: [],
    steps: [
      step(4, { on: '2026-12-29', received: '2026-12-28' }),
      step(5, { payable: true, due: '2026-12-30', tail: B }),
    ],
    ...more,
  });
  it('keeps the number an instalment has beside its place in a renewal', () => {
    const p = planFrom(plan(), A)!;
    expect(p.steps.map((s) => [s.seq, s.n, s.of])).toEqual([
      [4, 1, 2],
      [5, 2, 2],
    ]);
    expect(p.steps[0]!.paid).toEqual({
      on: '2026-12-29',
      received: '2026-12-28',
    });
    expect(p.steps[1]).toMatchObject({ payable: true, tail: B });
  });
  it('is not payable unless the server says so', () => {
    const p = planFrom(plan({ steps: [step(4, { payable: 'yes' })] }), A)!;
    expect(p.steps[0]!.payable).toBe(false);
  });
  it('fails as a whole when one amount is broken', () => {
    expect(planFrom(plan({ steps: [step(4, { minor: null })] }), A)).toBeNull();
  });
  it('says why there is no upgrade, and never offers one then', () => {
    expect(
      upgradeFrom({ status: 'ok', rev: 3, why: 'owes', owes: '168000' }),
    ).toEqual({ rev: 3, why: 'owes', owes: 168000, offers: [] });
    expect(
      upgradeFrom({ status: 'ok', rev: 3, why: 'awaiting_activation' }),
    ).toMatchObject({ why: 'waiting', offers: [] });
    expect(
      upgradeFrom({ status: 'ok', rev: 3, why: 'something_new' }),
    ).toMatchObject({ why: 'closed', offers: [] });
  });
  it('offers the server’s price or nothing', () => {
    const offer = { id: B, name: 'Level 2 · 90 days', days: 90, price: '300' };
    expect(
      upgradeFrom({ status: 'ok', rev: 3, offers: [{ ...offer, add: '200' }] }),
    ).toMatchObject({
      why: null,
      offers: [{ price: 300, add: 200, until: null }],
    });
    expect(upgradeFrom({ status: 'ok', rev: 3, offers: [offer] })).toBeNull();
  });
});

describe('the records', () => {
  const line = (more = {}) => ({
    id: A,
    who: A,
    kind: 'in',
    day: 28,
    pack: A,
    pack_name: 'Level 1 · 60 days',
    minor: '100',
    fee: '15',
    currency: 'EGP',
    client: 'Omar',
    ...more,
  });
  const page = (rows: unknown[]) => ({
    status: 'ok',
    count: 3,
    paid_count: 2,
    paid_minor: '200',
    rows,
  });
  it('knows a refund, an upgrade and the day money really arrived', () => {
    const x = linesFrom(
      page([
        line({ part: [1, 2], received: '2026-11-30' }),
        line({ kind: 'back' }),
        line({ up: true, unrated: true, currency: 'USD' }),
      ]),
    )!;
    expect(x).toMatchObject({ count: 2, lines: 3, minor: 200 });
    expect(x.rows[0]).toMatchObject({ part: [1, 2], received: '2026-11-30' });
    expect(x.rows[0]).not.toHaveProperty('kind');
    expect(x.rows[1]).toMatchObject({ kind: 'back' });
    expect(x.rows[2]).toMatchObject({ up: true, unrated: true, cur: 'USD' });
  });
  it('fails instead of dropping a line', () => {
    expect(linesFrom(page([line(), line({ client: null })]))).toBeNull();
    expect(linesFrom(page([line(), 'x']))).toBeNull();
  });
});

it('never breaks a package name inside "Level 2" or "60 days"', () => {
  expect(unbroken('Egypt Level 2 · 60 days')).toBe(
    'Egypt Level\u00a02\u00a0·\u00a060\u00a0days',
  );
});

it('loads its stylesheets in one order, from one place', () => {
  const root = join(process.cwd(), 'components/money');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' });
  const own = files
    .filter((f) => /\.tsx?$/.test(f) && f !== 'css.ts')
    .filter((f) =>
      /import '[^']+\.css'/.test(readFileSync(join(root, f), 'utf8')),
    );
  expect(own).toEqual([]);
});
