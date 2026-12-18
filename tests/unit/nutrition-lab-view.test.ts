import { describe, expect, it } from 'vitest';
import {
  entrySearchText,
  filterFoodOptions,
  macroSplit,
} from '../../lib/plans/nutrition/lab-view';

describe('macroSplit', () => {
  it('splits energy 4/4/9 and always sums to 100', () => {
    const split = macroSplit({ protein: '30', carbs: '50', fat: '20' });
    expect(split).toEqual({ protein: 24, carbs: 40, fat: 36 });
    expect(split.protein + split.carbs + split.fat).toBe(100);
  });
  it('returns zeros for empty or invalid input', () => {
    expect(macroSplit({ protein: '0', carbs: '0', fat: '0' })).toEqual({
      protein: 0,
      carbs: 0,
      fat: 0,
    });
    expect(macroSplit({ protein: 'x', carbs: '-3', fat: '' })).toEqual({
      protein: 0,
      carbs: 0,
      fat: 0,
    });
  });
  it('allocates by largest remainder with zero-share invariant on ties and tiny values (S06-13)', () => {
    const tieZeroFat = macroSplit({ protein: '2.5', carbs: '97.5', fat: '0' });
    expect(tieZeroFat.fat).toBe(0);
    expect(tieZeroFat.protein + tieZeroFat.carbs + tieZeroFat.fat).toBe(100);

    const equalThree = macroSplit({ protein: '9', carbs: '9', fat: '4' });
    expect(equalThree.protein + equalThree.carbs + equalThree.fat).toBe(100);
    expect(equalThree).toEqual({ protein: 34, carbs: 33, fat: 33 });

    const tiny = macroSplit({ protein: '0.1', carbs: '100', fat: '0' });
    expect(tiny.fat).toBe(0);
    expect(tiny.protein + tiny.carbs).toBe(100);
  });
});

describe('filterFoodOptions', () => {
  const options = [
    { names: 'Chicken breast دجاج', id: 1 },
    { names: 'Rice أرز', id: 2 },
  ];
  it('keeps all for an empty query', () => {
    expect(filterFoodOptions(options, '  ')).toHaveLength(2);
  });
  it('matches either language, case-insensitively', () => {
    expect(filterFoodOptions(options, 'CHICK').map((o) => o.id)).toEqual([1]);
    expect(filterFoodOptions(options, 'أرز').map((o) => o.id)).toEqual([2]);
    expect(filterFoodOptions(options, 'zzz')).toEqual([]);
  });
});

describe('entrySearchText', () => {
  it('joins en and ar names for basis entries', () => {
    expect(
      entrySearchText({
        kind: 'basis',
        names: { en: 'Oats', ar: 'شوفان' },
      } as never),
    ).toBe('Oats شوفان');
  });
});
