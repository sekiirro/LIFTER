import { describe, expect, it } from 'vitest';
import {
  pointLinesFrom,
  pointsMonthsFrom,
} from '../../../lib/trainer-portal/points-totals';

const month = {
  month: '2026-12',
  net: '1.50',
  up: '2.00',
  down: '-0.50',
  count: 3,
  ups: 2,
  downs: 1,
  closed: false,
  salary_month: null,
  gyms: [{ ws: 'g', name: 'G', left: false, up: '2.00', down: '-0.50', n: 3 }],
  reasons: [{ key: 'delay', up: '0.00', down: '-0.50', n: 1 }],
  days: [{ d: 31, net: '1.50', n: 3 }],
  pending: [],
};
const line = {
  id: 'a',
  ws: 'g',
  kind: 'checkin_delay',
  points: '-0.50',
  at: '2026-12-09T22:00:00+00:00',
  month: '2026-12',
  original: null,
  of: null,
  client: null,
  week: null,
  dispute: null,
  cause: null,
};

describe('My Work totals', () => {
  it('reads a whole answer', () => {
    expect(
      pointsMonthsFrom({ status: 'ok', months: [month] })!.months[0],
    ).toMatchObject({ net: '1.50', salaryMonth: null });
    expect(
      pointLinesFrom({ status: 'ok', lines: [line], next: null })!.lines,
    ).toEqual([line]);
  });
  it('is null when anything is missing, never a smaller sum or a shorter list', () => {
    for (const bad of [
      { ...month, net: undefined },
      { ...month, gyms: [{}] },
      { ...month, reasons: [{ ...month.reasons[0], key: 'other' }] },
    ])
      expect(pointsMonthsFrom({ status: 'ok', months: [bad] })).toBeNull();
    for (const bad of [
      { ...line, points: -0.5 },
      { ...line, client: {} },
    ])
      expect(
        pointLinesFrom({ status: 'ok', lines: [line, bad], next: null }),
      ).toBeNull();
  });
});
