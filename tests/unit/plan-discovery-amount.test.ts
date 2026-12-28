import { describe, expect, it } from 'vitest';
import { servings } from '../../lib/plan-discovery/amount';

describe('amounts', () => {
  it('count the way an Egyptian coach says it', () => {
    const say = (n: number, label: string) => servings(n, label, 'ar');
    expect([
      say(0.5, 'رغيف'),
      say(1, 'رغيف'),
      say(1.5, 'رغيف'),
      say(2, 'رغيف'),
      say(3, 'شريحة'),
      say(5, 'بياضة'),
      say(12, 'تمرة'),
    ]).toEqual([
      'نص رغيف',
      'رغيف',
      'رغيف ونص',
      'رغيفين',
      '3 شرايح',
      '5 بياضات',
      '12 تمرة',
    ]);
    expect([
      say(2, 'معلقة صغيرة'),
      say(2.5, 'رغيف'),
      say(1.25, 'رغيف'),
      say(2, 'سكوب'),
    ]).toEqual(['معلقتين صغيرين', 'رغيفين ونص', '1.25 رغيف', '2 سكوب']);
  });
  it('and in English', () => {
    expect([
      servings(1, 'loaf', 'en'),
      servings(1.5, 'loaf', 'en'),
      servings(3, 'slice', 'en'),
      servings(2, 'tsp', 'en'),
      servings(0.5, 'loaf', 'en'),
    ]).toEqual(['1 loaf', '1.5 loaves', '3 slices', '2 tsp', '½ loaf']);
    expect([
      servings(2, 'glass', 'en'),
      servings(2, 'chips', 'en'),
      servings(1.5, 'piece the size of a palm', 'en'),
    ]).toEqual(['2 glasses', '2 chips', '1.5 piece the size of a palm']);
    // A portion that is called "one of something" does not say its one twice.
    expect([
      servings(2, '1 large egg', 'en'),
      servings(2, '1 بيضة كبيرة', 'ar'),
    ]).toEqual(['2 large eggs', '2 بيضة كبيرة']);
  });
});
