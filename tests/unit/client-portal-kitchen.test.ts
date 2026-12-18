import { describe, expect, it } from 'vitest';
import { calculateCairoD03Deadline } from '../../lib/forms/cairo-deadline';
import { cookingDay, kitchenScene } from '../../lib/client-portal/kitchen';

// December 2026: Cairo = UTC+2. 2026-12-13 is a Sunday; 12-11 / 12-18 are Fridays.
const sundayMorning = calculateCairoD03Deadline('2026-12-13T08:00:00Z');
const thursdayAfterCutoff = calculateCairoD03Deadline('2026-12-10T17:30:00Z');
const wednesday = calculateCairoD03Deadline('2026-12-09T08:00:00Z');

describe('cookingDay (consumes the authoritative D-03 projection only)', () => {
  it('counts working days 1–5 from the projection start date', () => {
    for (let n = 1; n <= 5; n += 1) {
      const now = new Date(
        `2026-12-${String(12 + n).padStart(2, '0')}T10:00:00Z`,
      );
      expect(cookingDay(sundayMorning, now)).toEqual({
        phase: 'day',
        day: n,
        friday: false,
      });
    }
  });

  it('is "before" until the first counted day (after-cutoff submission)', () => {
    expect(thursdayAfterCutoff.startDate).toBe('2026-12-12');
    expect(
      cookingDay(thursdayAfterCutoff, new Date('2026-12-10T18:00:00Z')),
    ).toEqual({
      phase: 'before',
      startDate: '2026-12-12',
    });
  });

  it('keeps the last counted day on Friday and flags the rest day', () => {
    expect(cookingDay(wednesday, new Date('2026-12-11T10:00:00Z'))).toEqual({
      phase: 'day',
      day: 2,
      friday: true,
    });
    expect(cookingDay(wednesday, new Date('2026-12-12T10:00:00Z'))).toEqual({
      phase: 'day',
      day: 3,
      friday: false,
    });
  });

  it('uses the Cairo date, not UTC (23:30 UTC is already the next Cairo day)', () => {
    expect(cookingDay(sundayMorning, new Date('2026-12-13T23:30:00Z'))).toEqual(
      { phase: 'day', day: 2, friday: false },
    );
  });

  it('is "due" at or after the projection deadline', () => {
    expect(
      cookingDay(sundayMorning, new Date(sundayMorning.deadlineAt)),
    ).toEqual({ phase: 'due' });
  });
});

describe('kitchenScene', () => {
  const now = new Date('2026-12-15T10:00:00Z');
  it('maps statuses to scenes without inventing progress', () => {
    expect(
      kitchenScene({ kind: 'cooking', projection: sundayMorning }, now),
    ).toBe('d3');
    expect(kitchenScene({ kind: 'cooking' }, now)).toBe('d2');
    expect(kitchenScene({ kind: 'partial', ready: 'workout' }, now)).toBe('d5');
    expect(kitchenScene({ kind: 'ready' }, now)).toBe('ready');
    expect(kitchenScene({ kind: 'overdue' }, now)).toBe('burnt');
    expect(kitchenScene({ kind: 'error' }, now)).toBe('d1');
  });

  it('never shows the burnt scene from the clock alone', () => {
    const late = new Date('2026-12-25T10:00:00Z');
    expect(
      kitchenScene({ kind: 'cooking', projection: sundayMorning }, late),
    ).toBe('d5');
  });
});
