import { describe, expect, it } from 'vitest';
import {
  classifyExpiry,
  EXPIRING_WINDOW_MS,
} from '../../components/home/expiring/classification';

describe('F28 expiring-card classification', () => {
  const now = Date.parse('2026-12-04T12:00:00.000Z');
  const candidate = (id: string, offset: number, currentStatus = 'active') => ({
    effectiveExpiry: now + offset,
    currentStatus,
    value: id,
  });

  it('includes expiry exactly at now and excludes one millisecond before', () => {
    const result = classifyExpiry(
      [candidate('now', 0), candidate('past', -1)],
      now,
    );
    expect(result.expiring.map(({ value }) => value)).toEqual(['now']);
    expect(result.expired).toEqual([]);
  });

  it('includes just under 72 hours and excludes the exact 72-hour boundary', () => {
    const result = classifyExpiry(
      [
        candidate('inside', EXPIRING_WINDOW_MS - 1),
        candidate('edge', EXPIRING_WINDOW_MS),
      ],
      now,
    );
    expect(result.expiring.map(({ value }) => value)).toEqual(['inside']);
  });

  it('classifies only current F13 expired status as expired, without a future countdown', () => {
    const result = classifyExpiry(
      [
        candidate('expired-status', now + EXPIRING_WINDOW_MS * 5, 'expired'),
        candidate('future-active', now + EXPIRING_WINDOW_MS * 5, 'active'),
      ],
      now,
    );
    expect(result.expired.map(({ value }) => value)).toEqual([
      'expired-status',
    ]);
    expect(result.expiring).toEqual([]);
  });
});
