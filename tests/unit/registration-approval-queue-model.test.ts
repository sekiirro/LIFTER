import { describe, expect, it } from 'vitest';
import {
  ageParts,
  applyOverrides,
  countByTab,
  fill,
  formatAge,
  tabOf,
  visibleItems,
  waitingMinutes,
  type QueueItem,
} from '../../lib/registration-approval/queue-model';

const base = {
  offer_version_label: 'Strength / 2026',
  price_minor: '120000',
  currency: 'EGP',
};
const item = (id: string, state: string, time: string): QueueItem => ({
  client_id: id,
  name: id,
  signup_time: time,
  approval_state: state,
  ...base,
});

describe('registration approval queue model', () => {
  it('maps server states to tabs and ignores unknown states', () => {
    expect(tabOf('pending-approval')).toBe('pending');
    expect(tabOf('approved')).toBe('approved');
    expect(tabOf('rejected')).toBe('rejected');
    expect(tabOf('draft')).toBeNull();
  });
  it('counts per tab and shows the longest waiting first', () => {
    const items = [
      item('b', 'pending-approval', '2026-10-02T10:00:00Z'),
      item('a', 'pending-approval', '2026-10-01T10:00:00Z'),
      item('x', 'rejected', '2026-10-01T09:00:00Z'),
      item('bad', 'pending-approval', 'not-a-date'),
      item('z', 'draft', '2026-10-01T09:00:00Z'),
    ];
    expect(countByTab(items)).toEqual({ pending: 3, approved: 0, rejected: 1 });
    expect(visibleItems(items, 'pending').map((i) => i.client_id)).toEqual([
      'a',
      'b',
      'bad',
    ]);
  });
  it('applies confirmed-state overrides without mutating the source', () => {
    const items = [item('a', 'pending-approval', '2026-10-01T10:00:00Z')];
    const next = applyOverrides(items, { a: 'rejected' });
    expect(next[0]!.approval_state).toBe('rejected');
    expect(items[0]!.approval_state).toBe('pending-approval');
    expect(countByTab(next).rejected).toBe(1);
  });
  it('formats waiting time with Western digits in Arabic and English', () => {
    const now = Date.parse('2026-10-03T10:00:00Z');
    expect(waitingMinutes('2026-10-03T09:48:00Z', now)).toBe(12);
    expect(waitingMinutes('garbage', now)).toBeNull();
    expect(ageParts(12)).toEqual({ value: 12, unit: 'minute' });
    expect(ageParts(180)).toEqual({ value: 3, unit: 'hour' });
    expect(ageParts(60 * 24 * 2)).toEqual({ value: 2, unit: 'day' });
    expect(formatAge(180, 'ar')).toMatch(/3/);
    expect(formatAge(180, 'ar')).not.toMatch(/[٠-٩]/);
    expect(formatAge(180, 'en')).toMatch(/3/);
  });
  it('fills placeholders and leaves unknown ones visible', () => {
    expect(fill('Rejected {name} ({n})', { name: 'Mina' })).toBe(
      'Rejected Mina ({n})',
    );
  });
});
