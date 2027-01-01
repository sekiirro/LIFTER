import { describe, expect, it } from 'vitest';
import { parseMyWork, shiftMonth } from '../../../lib/trainer-portal/me-load';

describe('My work', () => {
  it('shifts months across years', () => {
    expect(shiftMonth('2026-01-01', -1)).toBe('2025-12-01');
    expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01');
  });
  const whole = {
    status: 'ok',
    open: { checkin: 11, swap: 3, plan: 2, overdue: 3 },
    month: { sent: 92, done: 81, on_time: 70 },
  };
  it('reads what waits in a gym under that gym', () => {
    expect(parseMyWork('g', whole)).toEqual({
      ws: 'g',
      checkin: 11,
      food: 3,
      plan: 2,
      late: 3,
      month: { sent: 92, done: 81 },
    });
  });
  it('never guesses a number', () => {
    expect(parseMyWork('g', null)).toBeNull();
    expect(parseMyWork('g', { ...whole, status: 'no' })).toBeNull();
    expect(parseMyWork('g', { ...whole, month: null })).toBeNull();
    expect(
      parseMyWork('g', { ...whole, open: { ...whole.open, plan: '2' } }),
    ).toBeNull();
    expect(
      parseMyWork('g', { ...whole, open: { ...whole.open, overdue: -1 } }),
    ).toBeNull();
  });
});
