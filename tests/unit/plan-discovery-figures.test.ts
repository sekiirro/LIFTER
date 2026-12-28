import { describe, expect, it } from 'vitest';
import {
  apart,
  longestShown,
  shownPlates,
  split,
} from '../../components/plan-discovery/figures';
import { diffOf, spansOf } from '../../components/plan-discovery/diff';
import { firstName, wayOf } from '../../components/plan-discovery/kit';
import { tonesOf } from '../../components/plan-discovery/hours';
import { sampleLibrary } from '../fixtures/plan-discovery/samples';

const plans = [
  ...sampleLibrary('templates', 'full').entries,
  ...sampleLibrary('clients', 'full').entries,
]
  .map((e) => e.versions[0]!)
  .filter((v) => !v.unreadable);

describe('figures as they are shown', () => {
  it('rounds the parts so that they add up to the whole', () => {
    expect(
      split(3000.4, [878.6, 372.9, 936.2, 587.8, 224.9]).reduce(
        (a, b) => a + b,
        0,
      ),
    ).toBe(3000);
    expect(split(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(split(0, [0, 0])).toEqual([0, 0]);
  });
  it('keeps every meal of every sample plan adding up to the figure beside its name', () => {
    for (const v of plans)
      v.days.forEach((day, i) =>
        expect(shownPlates(v, i).reduce((sum, p) => sum + p.kcal, 0)).toBe(
          Math.round(day.all.kcal),
        ),
      );
  });
  it('takes a difference between the two figures on screen, never between hidden decimals', () => {
    expect(apart(1781.6, 1800.4)).toBe(18);
    expect(apart(1781.6, 3000.4)).toBe(1218);
  });
  it('makes the meal differences add up to the difference between any two plans', () => {
    for (const a of plans)
      for (const b of plans) {
        const diff = diffOf(a, b, null, null);
        expect(diff.meals.reduce((sum, m) => sum + m.delta, 0)).toBe(
          apart(a.days[0]!.all.kcal, b.days[0]!.all.kcal),
        );
        for (const m of diff.meals)
          if (!m.a || !m.b)
            expect(Math.abs(m.delta)).toBe((m.a ?? m.b)!.plate.kcal);
        for (const s of spansOf(diff))
          for (const [from, to] of [s.a, s.b]) {
            expect(from).toBeLessThanOrEqual(to);
            expect(to).toBeLessThanOrEqual(1.000001);
          }
      }
  });
});

describe('the light of a day', () => {
  const day = (...slots: Parameters<typeof tonesOf>[0][number]['slot'][]) =>
    tonesOf(slots.map((slot) => ({ slot })));
  it('puts flexible meals between the meals around them', () => {
    expect(
      day('breakfast', 'snack', 'lunch', 'snack', 'dinner', 'snack'),
    ).toEqual([1, 2, 3, 4, 5, 6]);
    expect(
      day('breakfast', 'snack', 'lunch', 'training', 'dinner', 'snack'),
    ).toEqual([1, 2, 3, 4, 5, 6]);
    expect(day('suhoor', 'breakfast', 'dinner')[0]).toBe(1);
  });
  it('never goes back, in any sample plan', () => {
    for (const v of plans)
      v.days.forEach((_, i) => {
        const tones = tonesOf(shownPlates(v, i));
        tones.forEach((t, k) => {
          expect(t).toBeGreaterThanOrEqual(tones[k - 1] ?? 1);
          expect(t).toBeLessThanOrEqual(6);
        });
      });
  });
});

describe('the common scale', () => {
  it('ends at the longest plan in every ordinary library', () => {
    for (const source of ['templates', 'clients'] as const)
      for (const size of ['small', 'full', 'huge'] as const) {
        const kcals = sampleLibrary(source, size).entries.map(
          (e) => e.versions[0]!.days[0]!.all.kcal,
        );
        expect(longestShown(kcals)).toBe(Math.max(...kcals));
      }
  });
  it('does not let one plan with a slip of the finger flatten the others', () => {
    const usual = Array.from({ length: 20 }, (_, i) => 1400 + i * 80);
    expect(longestShown([...usual, 22100])).toBe(2920);
    expect(longestShown([22100])).toBe(22100);
    expect(longestShown([1400, 3500])).toBe(3500);
    expect(longestShown([])).toBe(0);
  });
});
describe('what a person is called for short', () => {
  it('skips a sign or a space in front of the name', () => {
    expect(firstName('  سام   لي ')).toBe('سام');
    expect(firstName('🦊 Fox')).toBe('Fox');
    expect(firstName('منى السيد')).toBe('منى');
    expect(firstName('J')).toBe('J');
  });
});
describe('the way a name is written', () => {
  it('follows its first letter, not the page', () => {
    expect(wayOf('🦊 خطة Fox')).toBe('rtl');
    expect(wayOf('Plan (تنشيف)')).toBe('ltr');
    expect(wayOf('1800')).toBeUndefined();
  });
});
