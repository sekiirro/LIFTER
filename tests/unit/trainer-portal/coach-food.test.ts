import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  draftFrom,
  foodQueueFrom,
  foodRequestFrom,
} from '../../../lib/trainer-portal/coach-food';
import { snapshotMapKey } from '../../../lib/plans/nutrition/macros';

const grams = (value: string) => ({
  value,
  unit: { kind: 'basis' as const, value: 'g' as const },
});
const food = (id: string, en: string, kcal: string) => ({
  [snapshotMapKey(id, 1, grams('1').unit)]: {
    kind: 'basis',
    names: { en, ar: `${en} ع` },
    per100: { kcal, protein: '10', carbs: '20', fat: '5' },
  },
});
const map = {
  ...food('rice', 'Rice', '130'),
  ...food('oats', 'Oats', '380'),
  ...food('bread', 'Bread', '250'),
};
const item = {
  id: 'item',
  foodId: 'rice',
  foodVersion: 1,
  quantity: grams('200'),
  note: null,
  alternatives: [
    { id: 'alt', foodId: 'oats', foodVersion: 1, quantity: grams('50') },
  ],
};

describe('food requests for a coach', () => {
  it('makes the row in the planner words and keeps the plan data out', () => {
    const got = foodQueueFrom({
      rows: [
        {
          ref: 'r',
          asked: {
            item,
            meal: { en: 'Lunch', ar: 'غدا' },
            day: { en: 'Training day', ar: 'يوم تمرين' },
            map,
          },
        },
        { ref: 'gone', asked: null },
      ],
    });
    expect(got.rows[0]).toEqual({
      ref: 'r',
      meal: { en: 'Lunch', ar: 'غدا' },
      day: { en: 'Training day', ar: 'يوم تمرين' },
      food: { en: 'Rice', ar: 'Rice ع' },
      amount: { en: '200 g', ar: '200 جم' },
      options_count: 1,
    });
    expect(got.rows[1]).toMatchObject({ food: null, options_count: null });
    expect(JSON.stringify(got)).not.toMatch(/snapshot|per100|foodId/);
  });

  it('tells a changed, unreadable, added and replaced draft apart', () => {
    expect(draftFrom(null)).toBeNull();
    expect(draftFrom('changed')).toBe('changed');
    expect(
      draftFrom({ kind: 'main', item: { ...item, foodId: 'none' }, map }),
    ).toBe('unreadable');
    expect(
      draftFrom({ kind: 'alternative', alternative: 'alt', item, map }),
    ).toMatchObject({
      kind: 'alternative',
      option: 'alt',
      day: null,
      values: { kcal: '260' },
      options: [{ id: 'alt', values: { kcal: '190' } }],
    });
    expect(
      draftFrom({
        kind: 'main',
        item,
        map,
        old_kept: true,
        outgoing: {
          id: 'left',
          foodId: 'bread',
          foodVersion: 1,
          quantity: grams('100'),
        },
      }),
    ).toMatchObject({
      kind: 'main',
      old_kept: true,
      outgoing: { food: { en: 'Bread' }, values: { kcal: '250' } },
    });
  });

  it('says gone when the latest plan no longer has the item', () => {
    expect(
      foodRequestFrom({
        asked_at: 't',
        asked: { item, meal: {}, map },
        now: null,
        draft: null,
      }),
    ).toMatchObject({ now: 'gone', draft: null });
    expect(foodRequestFrom({ state: 'gone' })).toEqual({ state: 'gone' });
  });
});
