import { describe, expect, it } from 'vitest';
import {
  dailyCollectionSeries,
  formatMoneyMinor,
  totalsByCurrency,
  type CollectionFact,
} from '../../lib/owner-operations/collection-series';

describe('dashboard KPI collection series', () => {
  it('keeps currency totals separate', () => {
    const rows: CollectionFact[] = [
      { day: '2026-12-01', amount_minor: '1200', currency: 'USD' },
      { day: '2026-12-02', amount_minor: '800', currency: 'USD' },
      { day: '2026-12-02', amount_minor: '4500', currency: 'EGP' },
    ];

    expect(totalsByCurrency(rows)).toEqual([
      { currency: 'EGP', amountMinor: '4500' },
      { currency: 'USD', amountMinor: '2000' },
    ]);
  });

  it('fills days without collections with observed zeroes and preserves exact tooltip amounts', () => {
    const rows: CollectionFact[] = [
      { day: '2026-12-01', amount_minor: '1250', currency: 'USD' },
      { day: '2026-12-03', amount_minor: '3750', currency: 'USD' },
    ];

    const series = dailyCollectionSeries(
      rows,
      '2026-12-01',
      '2026-12-04',
      'USD',
    );
    expect(series).toEqual([
      { day: '2026-12-01', value: 0.333333, amountMinor: '1250' },
      { day: '2026-12-02', value: 0, amountMinor: '0' },
      { day: '2026-12-03', value: 1, amountMinor: '3750' },
      { day: '2026-12-04', value: 0, amountMinor: '0' },
    ]);
  });

  it('returns no history when no matching currency has observed rows', () => {
    expect(
      dailyCollectionSeries(
        [{ day: '2026-12-01', amount_minor: '500', currency: 'EGP' }],
        '2026-12-01',
        '2026-12-02',
        'USD',
      ),
    ).toEqual([]);
  });

  it('formats currency with western digits and its currency-specific minor unit', () => {
    expect(formatMoneyMinor('312500', 'USD', 'en')).toContain('3,125.00');
    expect(formatMoneyMinor('1250000', 'JPY', 'ar')).toContain('1,250,000');
  });
});
