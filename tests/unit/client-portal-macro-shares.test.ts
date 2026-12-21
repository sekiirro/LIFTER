import { describe, expect, it } from 'vitest';
import { macroShares } from '../../components/cp/core/macro-shares';

describe('client macro energy display', () => {
  it('allocates rounding remainders consistently on Today and Nutrition', () => {
    const shares = macroShares({ protein: 97, carbs: 97, fat: 28 });
    expect(shares?.labels).toEqual({ protein: 38, carbs: 38, fat: 24 });
    expect(shares?.fat).toBeCloseTo(252 / 1028);
    expect(macroShares({ protein: '97', carbs: '97', fat: '28' })).toEqual(
      shares,
    );
  });

  it('handles ties and empty targets without inventing a percentage', () => {
    expect(macroShares({ protein: 9, carbs: 9, fat: 4 })?.labels).toEqual({
      protein: 34,
      carbs: 33,
      fat: 33,
    });
    expect(macroShares({ protein: 0, carbs: 0, fat: 0 })).toBeNull();
    expect(macroShares({ protein: 'unknown', carbs: 3, fat: 1 })).toBeNull();
  });
});
