import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireActor = vi.fn();
const rpc = vi.fn();

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({
  requireActor: () => requireActor(),
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => ({
    rpc: (...args: unknown[]) => rpc(...args),
  }),
}));

import { loadCheckinDetailAction } from '../../app/(app)/workforce/check-ins/detail-actions';
import {
  HOUR,
  TAB_BUCKETS,
  bucketOf,
  countBuckets,
  matchesSearch,
  slotOf,
  sortRows,
  trainerLoads,
  type BoardRow,
} from '../../lib/workforce/checkin-board-model';

const NOW = Date.parse('2026-12-11T12:00:00Z');
const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString();
const row = (id: string, over: Partial<BoardRow> = {}): BoardRow => ({
  assignmentId: id,
  clientId: id,
  name: id,
  username: null,
  telegram: null,
  phone: null,
  trainerId: null,
  trainerName: null,
  scheduledAt: at(-48),
  submittedAt: at(-23),
  dueAt: at(1),
  reviewedAt: null,
  reviewerName: null,
  formStatus: 'submitted' as BoardRow['formStatus'],
  rejected: null,
  ...over,
});

describe('check-in board model', () => {
  it('derives mutually exclusive states from stored timestamps', () => {
    const rows = [
      row('missing', { submittedAt: null, dueAt: null }),
      row('onTime', { reviewedAt: at(1) }),
      row('late', { dueAt: at(-2), reviewedAt: at(-1) }),
      row('late', { reviewedAt: at(1), rejected: 'No call' }),
      row('overdue', { dueAt: at(-1) }),
      row('awaiting', { dueAt: at(0) }),
    ];
    expect(rows.map((r) => bucketOf(r, NOW))).toEqual(rows.map((r) => r.name));
    const counts = countBuckets(rows, NOW);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(rows.length);
    // A review after the deadline stays on the overdue record but leaves the queue.
    expect(TAB_BUCKETS.overdue).toContain('late');
    expect(TAB_BUCKETS.review).not.toContain('late');
  });

  it('places only open check-ins in time-left slots', () => {
    const slot = (due: number) => slotOf(row('a', { dueAt: at(due) }), NOW);
    expect([-73, -72, -24, -1, 6, 12, 24].map(slot)).toEqual([
      'o72',
      'o72',
      'o24',
      'o0',
      'h6',
      'h12',
      'h24',
    ]);
    expect(slotOf(row('a', { reviewedAt: at(0) }), NOW)).toBeNull();
  });

  it('sorts urgent work first and keeps unassigned trainers last', () => {
    const rows = [
      row('missing', { submittedAt: null, dueAt: null }),
      row('soon', { dueAt: at(2) }),
      row('oldest', { dueAt: at(-30), trainerId: 't1' }),
    ];
    expect(sortRows(rows, 'urgent', NOW).map((r) => r.name)).toEqual([
      'oldest',
      'soon',
      'missing',
    ]);
    expect(trainerLoads(rows, NOW).map((l) => l.id)).toEqual(['t1', null]);
  });

  it('searches name, username, Telegram and phone', () => {
    const r = row('منى Adel', {
      username: 'mona',
      telegram: 'mona_tg',
      phone: '+201190000022',
    });
    for (const q of ['adel', 'منى', 'mona', '@mona_tg', '0000022'])
      expect(matchesSearch(r, q)).toBe(true);
    expect(matchesSearch(r, 'zzz')).toBe(false);
  });
});

const WS = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const CLIENT = '00000000-0000-4000-8000-000000000001';
const ASSIGNMENT = '00000000-0000-4000-8000-000000000002';
const input = {
  workspaceId: WS,
  clientId: CLIENT,
  assignmentId: ASSIGNMENT,
  locale: 'ar' as const,
};
const owner = { role: 'workspace_owner', activeWorkspaceIds: [WS] };

describe('check-in detail action', () => {
  beforeEach(() => {
    rpc.mockReset();
    requireActor.mockReset().mockResolvedValue(owner);
  });

  it.each([
    ['a trainer', { ...owner, role: 'trainer' }, input],
    ['another workspace', { ...owner, activeWorkspaceIds: [] }, input],
    ['a malformed id', owner, { ...input, clientId: 'nope' }],
  ])('denies %s without reading anything', async (_, actor, request) => {
    requireActor.mockResolvedValue(actor);
    await expect(loadCheckinDetailAction(request)).resolves.toEqual({
      status: 'denied',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('labels answers from the version the client answered', async () => {
    rpc.mockImplementation(async (name: string) =>
      name === 'get_client_checkins'
        ? {
            data: [
              {
                assignment_id: ASSIGNMENT,
                answer_history: [{ answers: { q1: 82 } }],
              },
            ],
            error: null,
          }
        : {
            data: [
              {
                assignment_id: ASSIGNMENT,
                version_snapshot: {
                  questions: [
                    { id: 'q1', label: { en: 'Weight', ar: 'الوزن' } },
                  ],
                },
              },
            ],
            error: null,
          },
    );
    await expect(loadCheckinDetailAction(input)).resolves.toEqual({
      status: 'ok',
      answers: [{ label: 'الوزن', value: '82' }],
      history: [],
    });
  });

  it('reports a failed read instead of showing partial answers', async () => {
    rpc.mockImplementation(async (name: string) =>
      name === 'get_client_checkins'
        ? { data: [], error: null }
        : { data: null, error: { code: 'XX000' } },
    );
    await expect(loadCheckinDetailAction(input)).resolves.toEqual({
      status: 'error',
    });
  });
});
