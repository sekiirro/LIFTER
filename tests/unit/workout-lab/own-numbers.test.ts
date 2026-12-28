import { describe, expect, it } from 'vitest';
import { columnsFor, modeAt } from '../../../components/workout-lab/Week';
import { netOf, type Dataset } from '../../../lib/workout-lab/engine';

/* What the public calculator answered on 2026-12-25 (evidence/wns-compare.json): times a week, sets, dataset, sets that
   maintain, hours, then the stimulus of one session, of the week, the fading, and the net. */
const PUBLIC: [
  number,
  number,
  Dataset,
  3 | 4,
  number,
  number,
  number,
  number,
  number,
][] = [
  [3, 10, 'schoenfeld', 3, 48, 2.29, 6.87, 0.32, 6.55],
  [2, 5, 'schoenfeld', 3, 48, 1.9, 3.8, 0.96, 2.84],
  [1, 12, 'schoenfeld', 3, 48, 2.39, 2.39, 1.6, 0.79],
  [2, 8, 'pelland', 3, 48, 4.78, 9.56, 1.5, 8.06],
  [4, 3, 'schoenfeld', 4, 36, 1.61, 6.44, 0.32, 6.12],
  [3, 4, 'pelland', 4, 24, 3.07, 9.21, 2.04, 7.17],
  [1, 1, 'schoenfeld', 3, 72, 1, 1, 1.6, -0.6],
  [2, 15, 'pelland', 3, 36, 7.02, 14.04, 1.8, 12.24],
  [5, 2, 'schoenfeld', 3, 24, 1.39, 6.95, 0.54, 6.41],
  [7, 3, 'schoenfeld', 3, 48, 1.61, 11.27, 0, 11.27],
  [6, 4, 'pelland', 3, 12, 3.07, 18.42, 1.52, 16.9],
  [2, 20, 'schoenfeld', 3, 48, 2.62, 5.24, 0.96, 4.28],
];
describe('net stimulus from the coach’s own numbers', () => {
  for (const [
    times,
    sets,
    dataset,
    maintenance,
    hours,
    each,
    gross,
    loss,
    net,
  ] of PUBLIC)
    it(`${times}x a week, ${sets} sets, ${dataset}, ${maintenance}, ${hours} h`, () => {
      const r = netOf(sets, times, {
        dataset,
        maintenance: Math.min(4, Math.max(3, maintenance)) as 3 | 4,
        hours,
      });
      expect(r.each).toBeCloseTo(each, 1);
      expect(r.gross).toBeCloseTo(gross, 1);
      expect(Math.abs(r.loss)).toBeCloseTo(Math.abs(loss), 1);
      expect(r.net).toBeCloseTo(net, 1);
    });
  /* 3 times 60 hours is more than a week, so no day is open. The public page still takes half a day off here and nowhere
     else (SCIENCE-SPEC.md, defect 3), so this one is meant to differ. */
  it('3x a week, 60 h leaves no day open', () =>
    expect(
      netOf(6, 3, { dataset: 'schoenfeld', maintenance: 4, hours: 60 }).loss,
    ).toBe(0));
});

describe('the week, wider and wider', () => {
  it('says more a step at a time', () =>
    expect([260, 360, 500, 700].map(modeAt)).toEqual([
      'marks',
      'numbers',
      'shapes',
      'board',
    ]));
  it('takes one-line cards when the whole week then fits', () => {
    expect(columnsFor(960, 720, [7, 5, 7, 6])).toBe(2);
    expect(columnsFor(1130, 860, [7, 5, 7, 6])).toBe(2);
  });
  it('takes narrower cards when that is what makes the week short', () =>
    expect(columnsFor(1130, 420, [7, 5, 7, 6])).toBe(4));
  it('never leaves a column out of use for nothing', () => {
    expect(columnsFor(800, 500, [6])).toBe(1);
    expect(columnsFor(300, 500, [6, 6, 6])).toBe(1);
  });
});
