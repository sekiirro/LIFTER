import { beforeEach, describe, expect, it, vi } from 'vitest';

const read = vi.fn();
const setRead = vi.fn();
const markAll = vi.fn();
vi.mock('../../lib/priorities/actions', () => ({
  readPrioritiesAction: (input: unknown) => read(input),
  setPriorityReadStateAction: (input: unknown) => setRead(input),
  markAllPrioritiesReadAction: (input: unknown) => markAll(input),
}));

import {
  dueInfo,
  formatDueDays,
  formatPriorityAnnouncement,
  groupOf,
  itemHref,
  relativeTime,
  stageLabel,
} from '../../lib/priorities/present';
import {
  invalidatePriorities,
  loadMorePriorities,
  loadPriorities,
  markAllPrioritiesRead,
  peekPriorities,
  setPriorityRead,
} from '../../lib/priorities/store';
import { p08wPrioritiesEn } from '../../lib/i18n/messages/p08w-priorities.en';
import { p08wPrioritiesAr } from '../../lib/i18n/messages/p08w-priorities.ar';
import {
  PRIORITY_STAGE_KEYS,
  type PriorityItem,
} from '../../lib/priorities/contract';

const WS = '11111111-1111-4111-8111-111111111111';
const item = (key: string, over: Partial<PriorityItem> = {}): PriorityItem => ({
  key,
  workspaceId: WS,
  kind: 'approval',
  sourceRef: key,
  createdAt: '2026-12-01T10:00:00Z',
  dueAt: null,
  readAt: null,
  readState: 'unread',
  workState: 'open',
  activities: [],
  display: { name: 'Mona', href: '/clients/abc' },
  ...over,
});
const page = (
  items: PriorityItem[],
  unread: number,
  next: string | null = null,
  total = items.length,
) => ({
  status: 'ok',
  page: { items, nextCursor: next, totalCount: total, unreadCount: unread },
});

describe('Priorities presentation (FR-009: derived from existing signals only)', () => {
  const now = new Date('2026-12-10T09:00:00Z'); // Cairo 2026-12-10 11:00
  it('groups by due_at against the Cairo date, undated = needs action', () => {
    expect(dueInfo(null, now).state).toBe('none');
    expect(dueInfo('2026-12-08T22:00:00Z', now).state).toBe('overdue');
    expect(dueInfo('2026-12-10T00:00:00Z', now).state).toBe('today');
    expect(dueInfo('2026-12-13T00:00:00Z', now).state).toBe('upcoming');
    expect(groupOf(item('a'), now)).toBe('open');
    expect(groupOf(item('b', { dueAt: '2026-12-01T00:00:00Z' }), now)).toBe(
      'overdue',
    );
  });
  it('counts overdue and upcoming days', () => {
    const over = dueInfo('2026-12-05T00:00:00Z', now);
    expect(over.state === 'overdue' && over.days).toBe(5);
    const up = dueInfo('2026-12-13T00:00:00Z', now);
    expect(up.state === 'upcoming' && up.days).toBe(3);
  });
  it('uses the authorized payment detail href with workspace and client lineage (P08W-03)', () => {
    expect(itemHref(item('a'), WS)).toBe(`/clients/abc?workspace=${WS}`);
    const sub = '22222222-2222-4222-8222-222222222222';
    expect(
      itemHref(
        item('p', {
          kind: 'payment',
          display: { href: `/payments/${sub}?workspace=${WS}&client=c1` },
        }),
        WS,
      ),
    ).toBe(`/payments/${sub}?workspace=${WS}&client=c1`);
    expect(
      itemHref(
        item('legacy-payment', {
          kind: 'payment',
          display: { href: `/subscriptions/${sub}` },
        }),
        WS,
      ),
    ).toBeNull();
    expect(
      itemHref(item('x', { display: { href: '//evil.example' } }), WS),
    ).toBeNull();
    expect(
      itemHref(item('y', { display: { href: 'https://evil.example' } }), WS),
    ).toBeNull();
    expect(itemHref(item('z', { display: undefined }), WS)).toBeNull();
  });

  it('formats Egyptian AR due days, relative time, safe stage fallback, and announcements (P08W-08/14)', () => {
    expect(formatDueDays(1, 'overdue', 'ar')).toBe('متأخرة يوم');
    expect(formatDueDays(2, 'overdue', 'ar')).toBe('متأخرة يومين');
    expect(formatDueDays(5, 'overdue', 'ar')).toBe('متأخرة 5 أيام');
    expect(formatDueDays(12, 'overdue', 'ar')).toBe('متأخرة 12 يوم');
    expect(formatDueDays(1, 'upcoming', 'ar')).toBe('ميعادها بكره');
    expect(formatDueDays(3, 'upcoming', 'ar')).toBe('باقي 3 أيام');
    expect(relativeTime('2026-12-09T09:00:00Z', 'ar', now.getTime())).toBe(
      'امبارح',
    );
    expect(stageLabel('client_owners_immediate', p08wPrioritiesAr)).toBe(
      p08wPrioritiesAr['priorities.stage.fallback'],
    );
    expect(stageLabel('client_owners_immediate', p08wPrioritiesEn)).toBe(
      p08wPrioritiesEn['priorities.stage.fallback'],
    );
    for (const stage of PRIORITY_STAGE_KEYS) {
      for (const messages of [p08wPrioritiesAr, p08wPrioritiesEn]) {
        const label = stageLabel(stage, messages);
        expect(label).not.toBe('');
        expect(label).not.toBe(stage);
      }
    }
    expect(stageLabel('new_stage_example', p08wPrioritiesAr)).toBe(
      p08wPrioritiesAr['priorities.stage.fallback'],
    );
    const byKey = new Map([['approval:1', item('approval:1')]]);
    expect(
      formatPriorityAnnouncement(
        { seq: 1, kind: 'read', key: 'approval:1' },
        byKey,
        p08wPrioritiesEn,
      ),
    ).toBe('Mona marked as read');
    expect(
      formatPriorityAnnouncement(
        { seq: 2, kind: 'all-partial', failedCount: 3 },
        byKey,
        p08wPrioritiesEn,
      ),
    ).toBe('3 priorities couldn’t be marked as read. Try again.');
  });
});

describe('Priorities shared store (spec 033 T010-T012)', () => {
  beforeEach(() => {
    read.mockReset();
    setRead.mockReset();
    markAll.mockReset();
  });

  it('loads one workspace-keyed feed with the exact unread count', async () => {
    read.mockResolvedValueOnce(
      page(
        [
          item('approval:1'),
          item('approval:2', { readState: 'read', readAt: 'x' }),
        ],
        7,
        null,
        9,
      ),
    );
    await loadPriorities(WS);
    const s = peekPriorities(WS);
    expect(s.status).toBe('ready');
    expect(s.items).toHaveLength(2);
    expect(s.unreadCount).toBe(7);
    expect(s.totalCount).toBe(9);
    expect(read).toHaveBeenCalledWith({
      workspaceId: WS,
      cursor: null,
      pageSize: 50,
    });
  });

  it('does not show an empty list as a failure, and a failed read is an error', async () => {
    const ws = '33333333-3333-4333-8333-333333333333';
    read.mockResolvedValueOnce(page([], 0));
    await loadPriorities(ws);
    expect(peekPriorities(ws).status).toBe('ready');
    expect(peekPriorities(ws).stale).toBe(false);
    const ws2 = '44444444-4444-4444-8444-444444444444';
    read.mockResolvedValueOnce({ status: 'unavailable' });
    await loadPriorities(ws2);
    expect(peekPriorities(ws2).status).toBe('error');
  });

  it('marks read optimistically, keeps the item listed, and adjusts the unread count', async () => {
    read.mockResolvedValueOnce(
      page([item('approval:1'), item('approval:2')], 2),
    );
    await loadPriorities(WS);
    setRead.mockResolvedValueOnce({ status: 'ok' });
    await expect(setPriorityRead(WS, 'approval:1', true)).resolves.toBe(true);
    const s = peekPriorities(WS);
    expect(s.items).toHaveLength(2);
    expect(s.items[0]!.readState).toBe('read');
    expect(s.unreadCount).toBe(1);
    expect(setRead).toHaveBeenCalledWith({
      workspaceId: WS,
      eventKey: 'approval:1',
      isRead: true,
    });
  });

  it('rolls back and revalidates when the mutation fails', async () => {
    read.mockResolvedValueOnce(page([item('approval:1')], 1));
    await loadPriorities(WS);
    setRead.mockResolvedValueOnce({ status: 'unavailable' });
    read.mockResolvedValueOnce(page([item('approval:1')], 1));
    await expect(setPriorityRead(WS, 'approval:1', true)).resolves.toBe(false);
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    const s = peekPriorities(WS);
    expect(s.items[0]!.readState).toBe('unread');
    expect(s.unreadCount).toBe(1);
  });

  it('calls the bulk RPC once and reconciles exact server totals (P08W-01/02)', async () => {
    read.mockResolvedValueOnce(
      page([item('approval:1'), item('payment:2')], 2, null, 8),
    );
    await loadPriorities(WS);
    markAll.mockResolvedValueOnce({ status: 'ok', affectedCount: 2 });
    read.mockResolvedValueOnce(
      page(
        [
          item('approval:1', { readState: 'read', readAt: 'x' }),
          item('payment:2', { readState: 'read', readAt: 'x' }),
        ],
        0,
        null,
        8,
      ),
    );
    await expect(markAllPrioritiesRead(WS)).resolves.toBe(true);
    expect(markAll).toHaveBeenCalledTimes(1);
    expect(markAll).toHaveBeenCalledWith({ workspaceId: WS });
    expect(setRead).not.toHaveBeenCalled();
    expect(peekPriorities(WS).unreadCount).toBe(0);
    expect(peekPriorities(WS).totalCount).toBe(8);
    expect(peekPriorities(WS).announcement.kind).toBe('all');
  });

  it('keeps a failed bulk mutation honest and does not announce all-done (P08W-01)', async () => {
    const W4 = '77777777-7777-4777-8777-777777777777';
    read.mockResolvedValueOnce(
      page([item('approval:1'), item('payment:2')], 2),
    );
    await loadPriorities(W4);
    markAll.mockResolvedValueOnce({ status: 'unavailable' });
    read.mockResolvedValueOnce(
      page([item('approval:1'), item('payment:2')], 2),
    );
    await expect(markAllPrioritiesRead(W4)).resolves.toBe(false);
    expect(markAll).toHaveBeenCalledTimes(1);
    expect(setRead).not.toHaveBeenCalled();
    expect(peekPriorities(W4).announcement.kind).toBe('all-partial');
    expect(peekPriorities(W4).announcement.failedCount).toBe(2);
    expect(peekPriorities(W4).unreadCount).toBe(2);
  });

  it('invalidatePriorities silently refreshes mounted workspace store (P08W-05)', async () => {
    const W5 = '88888888-8888-4888-8888-888888888888';
    read.mockResolvedValueOnce(page([item('approval:1')], 1));
    await loadPriorities(W5);
    read.mockResolvedValueOnce(page([], 0));
    invalidatePriorities(W5);
    await vi.waitFor(() => expect(peekPriorities(W5).items).toHaveLength(0));
    expect(peekPriorities(W5).unreadCount).toBe(0);
  });

  it('appends the next cursor page without duplicates', async () => {
    const W2 = '55555555-5555-4555-8555-555555555555';
    read.mockResolvedValueOnce(page([item('approval:1')], 3, 'c1'));
    await loadPriorities(W2);
    read.mockResolvedValueOnce(
      page([item('approval:1'), item('approval:2')], 3, null),
    );
    await loadMorePriorities(W2);
    const s = peekPriorities(W2);
    expect(s.items.map((i) => i.key)).toEqual(['approval:1', 'approval:2']);
    expect(s.nextCursor).toBeNull();
    expect(read).toHaveBeenLastCalledWith({
      workspaceId: W2,
      cursor: 'c1',
      pageSize: 50,
    });
  });

  it('never lets an older read overwrite an optimistic mutation (revalidation race)', async () => {
    const W3 = '66666666-6666-4666-8666-666666666666';
    read.mockResolvedValueOnce(
      page([item('approval:1'), item('approval:2')], 2),
    );
    await loadPriorities(W3);
    let resolveOld!: (value: unknown) => void;
    read.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    );
    const old = loadPriorities(W3, { silent: true }); // started before the mutation
    setRead.mockResolvedValueOnce({ status: 'ok' });
    read.mockResolvedValueOnce(
      page(
        [
          item('approval:1', { readState: 'read', readAt: 'x' }),
          item('approval:2'),
        ],
        1,
      ),
    );
    const mutation = setPriorityRead(W3, 'approval:1', true);
    resolveOld(page([item('approval:1'), item('approval:2')], 2)); // stale snapshot lands late
    await old;
    await mutation;
    await vi.waitFor(() => expect(peekPriorities(W3).unreadCount).toBe(1));
    expect(peekPriorities(W3).items[0]!.readState).toBe('read');
  });
});
