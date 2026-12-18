import { describe, expect, it } from 'vitest';
import {
  arCount,
  compact,
  iStatus,
  moneyStr,
  niceMax,
  openAgg,
  pct,
  periodAgg,
  shiftMonthStr,
  sortRail,
  type RevCollection,
  type RevInstallment,
} from '../../lib/revenue/overview';

const col = (
  id: string,
  day: string,
  amount: number,
  currency = 'EGP',
  pkg = 'a',
): RevCollection => ({
  id,
  day,
  amount,
  currency,
  pkg,
  client: 'c',
  fxReady: true,
});
const inst = (
  id: string,
  due: string | null,
  remaining: number,
  currency = 'EGP',
): RevInstallment => ({
  id,
  subscriptionId: 's',
  clientId: 'c',
  client: id,
  pkg: 'a',
  currency,
  seq: 2,
  count: 2,
  due,
  amount: remaining,
  remaining,
  plan: remaining * 2,
  planPaid: remaining,
  why: due ? null : 'activation',
});
const collator = new Intl.Collator('en');

describe('periodAgg', () => {
  const rows = [
    col('1', '2026-12-07', 84000),
    col('2', '2026-12-07', 84000, 'EGP', 'b'),
    col('3', '2026-12-10', 42000),
    col('4', '2026-12-07', 99900, 'USD'),
  ];
  const A = periodAgg(
    rows,
    [],
    'EGP',
    '2026-12',
    '2026-12-12',
    (id) => id,
    collator,
  );
  it('sums per currency only and counts elapsed days including zero days', () => {
    expect(A.total).toBe(210000);
    expect(A.el).toBe(12);
    expect(A.avg).toBe(17500); // 210000 / 12, zero days included
    expect(A.active).toBe(2);
    expect(A.peak?.d).toBe(7);
    expect(A.days[11]?.run).toBe(210000);
  });
  it('ranks packages within the currency', () => {
    expect(A.pks.map((p) => p.id)).toEqual(['a', 'b']);
  });
  it('treats past months as fully elapsed', () => {
    expect(
      periodAgg([], [], 'EGP', '2026-11', '2026-12-12', (i) => i, collator).el,
    ).toBe(30);
  });
});

describe('open balances', () => {
  const today = '2026-12-12';
  it('null due date is never overdue; due today is upcoming', () => {
    expect(iStatus(inst('a', null, 1), today)).toBe('nod');
    expect(iStatus(inst('a', '2026-12-11', 1), today)).toBe('over');
    expect(iStatus(inst('a', '2026-12-12', 1), today)).toBe('up');
  });
  it('totals per currency, never mixed', () => {
    const list = [
      inst('a', '2026-12-01', 100),
      inst('b', null, 50),
      inst('c', '2027-01-01', 70, 'USD'),
    ];
    const e = openAgg(list, 'EGP', today);
    expect([e.total, e.over, e.nod, e.n]).toEqual([150, 100, 50, 2]);
    expect(openAgg(list, 'USD', today).up).toBe(70);
  });
  it('sorts by amount within each currency, not across', () => {
    const list = [
      inst('u', null, 9000, 'USD'),
      inst('e1', null, 100),
      inst('e2', null, 500),
    ];
    expect(sortRail(list, 'amt', collator).map((i) => i.id)).toEqual([
      'e2',
      'e1',
      'u',
    ]);
  });
});

describe('formatting helpers', () => {
  it('formats exact minor units', () => {
    expect(moneyStr(1554000)).toBe('15,540.00');
    expect(moneyStr(-84000)).toBe('−840.00');
    expect(moneyStr(5)).toBe('0.05');
  });
  it('compacts axis labels and shares', () => {
    expect(compact(1500000)).toBe('15k');
    expect(pct(1, 1000)).toBe('<1%');
    expect(pct(996, 1000)).toBe('>99%');
    expect(pct(500, 1000)).toBe('50%');
  });
  it('picks nice axis maxima', () => {
    expect(niceMax(1554000).max).toBeGreaterThanOrEqual(1554000);
    expect(niceMax(1554000).max % niceMax(1554000).step).toBe(0);
    expect(niceMax(0).max).toBe(1);
  });
  it('shifts months across years', () => {
    expect(shiftMonthStr('2026-01', -1)).toBe('2025-12');
    expect(shiftMonthStr('2026-12', 1)).toBe('2027-01');
  });
  it('uses Egyptian Arabic counting forms', () => {
    expect(arCount('2 أقساط')).toBe('قسطين');
    expect(arCount('5 أقساط')).toBe('5 أقساط');
    expect(arCount('11 أقساط')).toBe('11 قسط');
  });
});
