import { describe, expect, it } from 'vitest';
import {
  axisIndexes,
  collectionTotals,
  currencySeries,
  currencySharePct,
  monthOptions,
  outstanding,
  packageBreakdown,
  scheduleSummary,
  shiftMonth,
  sortInstallments,
  type InstallmentRow,
} from '../../lib/revenue/model';
import { dayShort, fillText, moneyText } from '../../lib/revenue/format';

const row = (id: string, amount: string, currency: string, pkg = 'p1') => ({
  event_id: id,
  day: '2026-12-01',
  amount_minor: amount,
  currency,
  package_id: pkg,
});

describe('revenue model (integer minor units, per currency)', () => {
  it('never mixes currencies and stays exact beyond 2^53', () => {
    const totals = collectionTotals([
      row('a', '9007199254740993', 'EGP'),
      row('b', '1', 'EGP'),
      row('c', '250', 'USD'),
    ]);
    expect(totals).toEqual([
      { currency: 'EGP', amountMinor: '9007199254740994' },
      { currency: 'USD', amountMinor: '250' },
    ]);
  });
  it('groups packages by count then id', () => {
    const out = packageBreakdown([
      row('a', '100', 'EGP', 'p2'),
      row('b', '100', 'EGP', 'p1'),
      row('c', '50', 'EGP', 'p1'),
    ]);
    expect(out.map((r) => [r.id, r.count])).toEqual([
      ['p1', 2],
      ['p2', 1],
    ]);
    expect(out[0]!.amounts).toEqual([{ currency: 'EGP', amountMinor: '150' }]);
  });
  it('sums outstanding per currency and sorts earliest due first', () => {
    const mk = (
      id: string,
      due: string | null,
      rem: string,
      cur: string,
    ): InstallmentRow => ({
      installment_id: id,
      subscription_id: 's',
      client_id: 'c',
      client_name: null,
      due_on: due,
      remaining_minor: rem,
      currency: cur,
    });
    const rows = [
      mk('b', null, '5', 'EGP'),
      mk('a', '2026-12-03', '7', 'EGP'),
      mk('c', '2026-12-01', '9', 'USD'),
    ];
    expect(outstanding(rows)).toEqual({
      count: 3,
      totals: [
        { currency: 'EGP', amountMinor: '12', count: 2 },
        { currency: 'USD', amountMinor: '9', count: 1 },
      ],
    });
    expect(sortInstallments(rows).map((r) => r.installment_id)).toEqual([
      'c',
      'a',
      'b',
    ]);
  });
  it('axis indexes, month helpers and schedule summary', () => {
    expect(axisIndexes(3)).toEqual([0, 1, 2]);
    expect(axisIndexes(31)).toHaveLength(7);
    expect(axisIndexes(31).at(-1)).toBe(30);
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    const opts = monthOptions('2026-12', '2020-01');
    expect(opts[0]).toBe('2026-12');
    expect(opts).toContain('2020-01');
    const s = scheduleSummary([
      {
        seq: 1,
        amount_minor: '1000',
        currency: 'EGP',
        due_on: null,
        paid: true,
      },
      {
        seq: 2,
        amount_minor: '500',
        currency: 'EGP',
        due_on: null,
        paid: false,
      },
    ]);
    expect(JSON.stringify(s)).toContain('1500');
  });
  it('preserves exact daily minor-unit strings in currencySeries beyond 2^53 and computes per-currency shares', () => {
    const series = currencySeries(
      [
        row('a', '9007199254740993', 'EGP'),
        row('b', '1', 'EGP'),
        { ...row('c', '500', 'USD'), day: '2026-12-02' },
      ],
      ['2026-12-01', '2026-12-02'],
    );
    expect(series[0]!.exactPoints).toEqual(['9007199254740994', '0']);
    expect(series[1]!.exactPoints).toEqual(['0', '500']);
    expect(currencySharePct('1218000', '1806000')).toBe(67);
    expect(currencySharePct('588000', '1806000')).toBe(33);
    expect(currencySharePct('100', '0')).toBeNull();
  });
  it('excludes canceled obligations from remaining/next due and tracks refunds separately', () => {
    const s = scheduleSummary([
      {
        seq: 1,
        amount_minor: '42000',
        currency: 'EGP',
        due_on: '2026-12-01',
        paid: true,
        refund_state: 'partial',
        refunded_minor: '10000',
      },
      {
        seq: 2,
        amount_minor: '42000',
        currency: 'EGP',
        due_on: '2026-12-15',
        paid: false,
        canceled: true,
      },
      {
        seq: 3,
        amount_minor: '42000',
        currency: 'EGP',
        due_on: null,
        paid: false,
      },
    ]);
    expect(s.count).toBe(2);
    expect(s.canceledCount).toBe(1);
    expect(s.collected).toEqual([{ currency: 'EGP', amountMinor: '42000' }]);
    expect(s.refunded).toEqual([{ currency: 'EGP', amountMinor: '10000' }]);
    expect(s.remaining).toEqual([{ currency: 'EGP', amountMinor: '42000' }]);
    expect(s.next).toEqual({ seq: 3, due_on: null });
  });
});

describe('revenue format', () => {
  it('uses Western digits in Arabic and fills templates', () => {
    expect(moneyText('150000', 'EGP', 'ar')).toMatch(/1,500\.00|1٬500|1500/);
    expect(moneyText('150000', 'EGP', 'ar')).not.toMatch(/[\u0660-\u0669]/);
    expect(moneyText('150000', 'EGP', 'en')).toContain('1,500.00');
    expect(fillText('{a} of {b}', { a: 1, b: 2 })).toBe('1 of 2');
    expect(dayShort('2026-12-05', 'ar')).not.toMatch(/[\u0660-\u0669]/);
  });
});

describe('revenue format zero', () => {
  it('renders zero with two decimals in both locales', () => {
    expect(moneyText('0', 'USD', 'en')).toContain('0.00');
    expect(moneyText('0', 'EGP', 'ar')).toContain('0.00');
    expect(moneyText('0', 'EGP', 'ar')).not.toMatch(/[\u0660-\u0669]/);
  });
});
