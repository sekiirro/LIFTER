import { describe, expect, it } from 'vitest';
import { durationLabel } from '../../lib/packages/pricing-model';

describe('the length of a package', () => {
  it('labels durations in English and Egyptian Arabic with Western digits', () => {
    const m1 = { key: 'm1', days: 30, months: 1 };
    const m3 = { key: 'm3', days: 90, months: 3 };
    const m12 = { key: 'm12', days: 360, months: 12 };
    const d45 = { key: 'd45', days: 45, months: null };
    expect([m1, m3, d45].map((d) => durationLabel(d, 'en'))).toEqual([
      '1 month',
      '3 months',
      '45 days',
    ]);
    expect([m1, m3, m12, d45].map((d) => durationLabel(d, 'ar'))).toEqual([
      'شهر',
      '3 شهور',
      '12 شهر',
      '45 يوم',
    ]);
  });
});
