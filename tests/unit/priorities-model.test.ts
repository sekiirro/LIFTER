import { describe, expect, it } from 'vitest';
import type { PriorityItem } from '../../lib/priorities/contract';
import {
  normalize,
  plural,
  summarize,
  toRow,
} from '../../lib/priorities/model';

const NOW = Date.parse('2026-12-12T10:00:00Z');
const ID = '361bb676-478a-48f8-ba14-53acde52efa0';

const item = (over: Partial<PriorityItem>): PriorityItem => ({
  key: 'k',
  workspaceId: 'w',
  kind: 'review',
  sourceRef: 's',
  createdAt: '2026-12-10T10:00:00Z',
  dueAt: null,
  readAt: null,
  readState: 'unread',
  workState: 'open',
  activities: [],
  display: { name: 'Sara', href: `/clients/${ID}` },
  ...over,
});
const row = (over: Partial<PriorityItem>) =>
  toRow(item(over), 'en', NOW, 'w', {
    [ID]: { trainer: 'Hady', packageName: 'Egypt' },
  });

describe('priorities view model', () => {
  it('is Late only once an existing due date has passed', () => {
    expect(row({ dueAt: '2026-12-10T10:00:00Z' }).group).toBe('late');
    expect(row({ dueAt: '2026-12-12T12:00:00Z' }).group).toBe('decide');
    expect(row({ dueAt: null }).group).toBe('decide');
    expect(row({ kind: 'approval', dueAt: null }).group).toBe('decide');
  });

  it('splits notices into ending soon and ended on the exclusive end date', () => {
    /* Cairo's midnight: the first moment of the 14th is the end of the 13th. */
    const soon = row({ kind: 'notice', dueAt: '2026-12-13T22:00:00Z' });
    const ended = row({ kind: 'notice', dueAt: '2026-12-12T00:00:00Z' });
    expect([soon.kind, soon.group, soon.status.label]).toEqual([
      'exp_soon',
      'subs',
      'Ends tomorrow',
    ]);
    expect([ended.kind, ended.status.label]).toEqual([
      'expired',
      'Ended today',
    ]);
  });

  it('names the last day they still have, and marks the last 72 hours', () => {
    const at = (dueAt: string) => {
      const r = row({ kind: 'notice', dueAt });
      return [r.status.label, r.status.tone, r.status.icon, r.group];
    };
    expect(at('2026-12-12T22:00:00Z')).toEqual([
      'Ends today',
      'urgent',
      'alarm',
      'subs',
    ]);
    expect(at('2026-12-14T22:00:00Z').slice(0, 2)).toEqual([
      'Ends in 2 days',
      'urgent',
    ]);
    /* 84 hours away: announced, not urgent yet. */
    expect(at('2026-12-15T22:00:00Z')).toEqual([
      'Ends in 3 days',
      'soon',
      'calc',
      'subs',
    ]);
  });

  it('resolves client facts by id and never presents a due date as arrival', () => {
    const r = row({ dueAt: '2026-12-10T10:00:00Z' });
    expect([r.clientId, r.trainer, r.packageName]).toEqual([
      ID,
      'Hady',
      'Egypt',
    ]);
    expect(r.hasArrival).toBe(false);
    expect(row({ kind: 'approval' }).hasArrival).toBe(true);
  });

  it('counts per kind and group over the whole feed', () => {
    const s = summarize([
      row({ dueAt: '2026-12-10T10:00:00Z' }),
      row({ kind: 'approval', readState: 'read' }),
    ]);
    expect(s.group.late).toEqual({ all: 1, unread: 1 });
    expect(s.kind.approval).toEqual({ all: 1, unread: 0 });
  });

  it('counts in Egyptian Arabic and folds search spelling', () => {
    expect([1, 2, 3, 11].map((n) => plural(n, 'day', 'ar'))).toEqual([
      'يوم',
      'يومين',
      '3 أيام',
      '11 يوم',
    ]);
    expect(normalize('  أحمد   سارة ')).toBe('احمد ساره');
  });
});
