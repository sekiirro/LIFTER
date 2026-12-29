import { describe, expect, it } from 'vitest';
import { countOf, waited } from '../../../components/po/approvals/waited';

const MINUTE = 6e4;
const HOUR = 36e5;
const DAY = 864e5;

describe('how long somebody has been waiting', () => {
  it('names the largest whole unit and never less than a minute', () => {
    expect(waited(-5, 'en')).toBe('1 minute');
    expect(waited(59 * MINUTE, 'en')).toBe('59 minutes');
    expect(waited(HOUR, 'en')).toBe('1 hour');
    expect(waited(DAY - 1, 'en')).toBe('23 hours');
    expect(waited(8 * DAY + HOUR, 'en')).toBe('8 days');
  });
  it('counts the way Arabic does, in Western digits', () => {
    expect([1, 2, 3, 10, 11, 1200].map((n) => countOf(n, 'day', 'ar'))).toEqual(
      ['يوم', 'يومين', '3 أيام', '10 أيام', '11 يوم', '1,200 يوم'],
    );
  });
});
