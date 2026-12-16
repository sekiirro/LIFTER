import { describe, expect, it } from 'vitest';
import {
  isCairoDate,
  projectedCairoDates,
} from '../../lib/forms/studio-delivery';

describe('Forms Studio delivery projections', () => {
  it('uses the calendar date in Cairo when UTC is still on the previous day', () => {
    expect(
      projectedCairoDates('2026-12-01', 3, new Date('2026-12-04T22:30:00Z')),
    ).toEqual(['2026-12-07', '2026-12-10', '2026-12-13']);
  });

  it('retains a future start date and rejects invalid dates and intervals', () => {
    expect(
      projectedCairoDates('2026-12-30', 2, new Date('2026-12-01T00:00:00Z')),
    ).toEqual(['2026-12-30', '2027-01-01', '2027-01-03']);
    expect(isCairoDate('2026-02-29')).toBe(false);
    expect(projectedCairoDates('2026-12-30', 0)).toEqual([]);
  });
});
