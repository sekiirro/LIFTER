import { describe, expect, it } from 'vitest';
import {
  defaultFilters,
  dueInMonth,
  filterCollections,
  installmentStatus,
  pageOf,
  shiftMonth,
  summarizeCollections,
  summarizeCommissions,
  summarizeInstallments,
  type Collection,
  type Installment,
} from '../../components/reports-wo/model';

const collection = (over: Partial<Collection>): Collection => ({
  id: 'a',
  clientId: 'c',
  clientName: 'Client',
  packageId: 'p',
  amountMinor: '100',
  currency: 'EGP',
  recordedAt: '2026-12-01T10:00:00Z',
  day: 1,
  rate: null,
  provider: null,
  rateDate: null,
  egpExact: '100',
  commissionMinor: null,
  commissionEgpExact: null,
  ...over,
});

const installment = (over: Partial<Installment>): Installment => ({
  id: 'i',
  clientId: 'c',
  clientName: 'Client',
  packageId: 'p',
  seq: 1,
  dueOn: '2026-12-10',
  amountMinor: '1000',
  paidMinor: '0',
  remainingMinor: '1000',
  currency: 'EGP',
  isPlanClient: true,
  ...over,
});

describe('collections summary', () => {
  it('leaves a missing rate out of EGP and never counts it as zero', () => {
    const summary = summarizeCollections([
      collection({ id: 'a' }),
      collection({
        id: 'b',
        currency: 'USD',
        amountMinor: '500',
        egpExact: null,
      }),
    ]);
    expect(summary.convertedMinor).toBe(100n);
    expect(summary.convertedCount).toBe(1);
    expect(summary.missingCount).toBe(1);
    expect(summary.missing).toEqual([{ currency: 'USD', count: 1, sum: 500n }]);
    expect(summary.byCurrency.map((item) => [item.currency, item.sum])).toEqual(
      [
        ['EGP', 100n],
        ['USD', 500n],
      ],
    );
  });

  it('sums exact fractions before rounding once', () => {
    const summary = summarizeCollections([
      collection({ egpExact: '0.4' }),
      collection({ egpExact: '0.4' }),
    ]);
    expect(summary.convertedMinor).toBe(1n);
  });

  it('keeps currencies apart when sorting by amount', () => {
    const rows = [
      collection({ id: 'usd', currency: 'USD', amountMinor: '1' }),
      collection({ id: 'egp', amountMinor: '999' }),
    ];
    for (const direction of ['asc', 'desc'] as const)
      expect(
        filterCollections(
          rows,
          {
            ...defaultFilters('collections'),
            sort: { key: 'amount', direction },
          },
          new Map(),
        ).map((row) => row.id),
      ).toEqual(['egp', 'usd']);
  });

  it('filters to records without a rate', () => {
    const rows = [
      collection({ id: 'egp', egpExact: null }),
      collection({ id: 'usd', currency: 'USD', egpExact: null }),
    ];
    expect(
      filterCollections(
        rows,
        { ...defaultFilters('collections'), missing: true },
        new Map(),
      ).map((row) => row.id),
    ).toEqual(['usd']);
  });
});

describe('commissions summary', () => {
  it('totals per currency and reports pending payments', () => {
    const summary = summarizeCommissions([
      {
        packageId: 'a',
        byCurrency: { USD: '100' },
        egpMinor: null,
        pending: 2,
      },
      { packageId: 'b', byCurrency: { EGP: '50' }, egpMinor: '50', pending: 0 },
    ]);
    expect(summary.convertedMinor).toBe(50n);
    expect(summary.convertedRows).toBe(1);
    expect(summary.pending).toBe(2);
    expect(summary.byCurrency.map((item) => item.currency)).toEqual([
      'EGP',
      'USD',
    ]);
  });
});

describe('installments', () => {
  const today = '2026-12-11';

  it('applies paid, no due date, overdue, partial, unpaid in that order', () => {
    expect(installmentStatus(installment({ remainingMinor: '0' }), today)).toBe(
      'paid',
    );
    expect(installmentStatus(installment({ dueOn: null }), today)).toBe(
      'nodue',
    );
    expect(installmentStatus(installment({ paidMinor: '1' }), today)).toBe(
      'overdue',
    );
    expect(
      installmentStatus(
        installment({ dueOn: '2026-12-11', paidMinor: '1' }),
        today,
      ),
    ).toBe('partial');
    expect(installmentStatus(installment({ dueOn: '2026-12-12' }), today)).toBe(
      'unpaid',
    );
  });

  it('counts only the overdue balance as overdue', () => {
    const summary = summarizeInstallments(
      [
        installment({ paidMinor: '400', remainingMinor: '600' }),
        installment({ dueOn: null }),
      ],
      today,
    );
    expect(summary.totals[0]).toMatchObject({
      total: 2000n,
      paid: 400n,
      remaining: 1600n,
      overdue: 600n,
    });
  });

  it('puts only unsettled dated installments on the month timeline', () => {
    const due = dueInMonth(
      [
        installment({}),
        installment({ dueOn: '2026-12-20' }),
        installment({ dueOn: '2027-01-10' }),
        installment({ dueOn: null }),
        installment({ remainingMinor: '0' }),
      ],
      '2026-12',
      today,
    );
    expect([...due]).toEqual([
      [10, { overdue: 1, upcoming: 0 }],
      [20, { overdue: 0, upcoming: 1 }],
    ]);
  });
});

describe('paging and months', () => {
  it('clamps the page and crosses year boundaries', () => {
    const rows = Array.from({ length: 21 }, (_, index) => index);
    expect(pageOf(rows, 9)).toMatchObject({ index: 1, pages: 2 });
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});
