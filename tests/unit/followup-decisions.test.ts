import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));
import {
  confirmCheckinFollowups,
  markRejected,
  rejectCheckinFollowup,
} from '../../lib/workforce/checkins';
import { finalizeMonthRpc } from '../../lib/workforce/finalize';
import { waitingFollowupsHref } from '../../lib/workforce/waiting-followups';
import type { TrainerCheckinRow } from '../../lib/workforce/types';

const row = (id: string, more: Partial<TrainerCheckinRow> = {}) =>
  ({
    assignment_id: id,
    followup_status: 'Followed Up',
    followup_at: '2026-12-01T10:00:00Z',
    followup_due_at: '2026-12-02T08:00:00Z',
    followup_history: [
      {
        status: 'Late',
        actor_user_id: null,
        occurred_at: '2026-12-02T08:00:00Z',
      },
    ],
    ...more,
  }) as TrainerCheckinRow;
const answer = (data: unknown, code?: string) =>
  rpc.mockResolvedValueOnce({
    data,
    error: code ? { code, message: 'x' } : null,
  });
beforeEach(() => rpc.mockReset());

describe('the platform owner answers a follow-up', () => {
  it('reads what the database decided, and never calls a refusal a success', async () => {
    answer({
      status: 'ok',
      deduction: 'deducted',
      counts_in: '2027-01-01',
      belongs_to: '2026-12-01',
    });
    expect(await rejectCheckinFollowup('w', 'a', 'No call')).toEqual({
      status: 'ok',
      deduction: 'deducted',
      month: '2027-01-01',
    });
    for (const [said, means] of [
      ['too_early', 'too_early'],
      ['invalid_input', 'invalid_input'],
      ['already_confirmed', 'stale'],
      ['already_rejected', 'stale'],
      ['not_recorded', 'stale'],
      ['something_new', 'error'],
    ]) {
      answer({ status: said });
      expect(await rejectCheckinFollowup('w', 'a', 'x')).toEqual({
        status: means,
      });
    }
    answer(null, '42501');
    expect(await rejectCheckinFollowup('w', 'a', 'x')).toEqual({
      status: 'denied',
    });
    answer(null, '40001');
    expect(await rejectCheckinFollowup('w', 'a', 'x')).toEqual({
      status: 'error',
    });
  });

  it('confirming what was rejected elsewhere is not a success', async () => {
    answer({ status: 'ok', confirmed: 0, rejected: 1 });
    expect(await confirmCheckinFollowups('w', ['a'])).toEqual({
      status: 'stale',
    });
    answer({ status: 'ok', confirmed: 4, rejected: 1 });
    expect(await confirmCheckinFollowups('w', ['a'])).toMatchObject({
      status: 'ok',
    });
    // Pressed twice: confirmed the first time.
    answer({ status: 'ok', confirmed: 0, rejected: 0 });
    expect(await confirmCheckinFollowups('w', ['a'])).toMatchObject({
      status: 'ok',
    });
  });

  it('asks about rejections only where one is possible, and gives up rather than hide one', async () => {
    const client = { rpc } as unknown as Parameters<typeof markRejected>[0];
    const fine = [
      row('a', { followup_history: [] }),
      row('b', { followup_at: null }),
    ];
    expect(await markRejected(client, 'w', fine)).toBe(fine);
    expect(rpc).not.toHaveBeenCalled();
    answer([{ assignment_id: 'c', reason: 'No call' }]);
    const marked = await markRejected(client, 'w', [row('c'), row('d')]);
    expect(marked!.map((r) => r.rejected_reason)).toEqual([
      'No call',
      undefined,
    ]);
    expect(rpc).toHaveBeenLastCalledWith('rejected_checkin_followups', {
      p_workspace_id: 'w',
      p_assignment_ids: ['c', 'd'],
    });
    answer(null, '57014');
    expect(await markRejected(client, 'w', [row('c')])).toBeNull();
  });
});

describe('closing a month with follow-ups still waiting', () => {
  it('closes, and says how many wait and where they are', async () => {
    answer({
      status: 'finalized',
      snapshot_id: 's',
      effective_month: '2026-11-01',
      waiting: 3,
    });
    expect(await finalizeMonthRpc('w', '2026-11')).toMatchObject({
      status: 'finalized',
      waiting: 3,
      unsettled: 0,
    });
    expect(waitingFollowupsHref('w', '2026-11')).toBe(
      '/team?view=performance&workspace=w&month=2026-11&sheet=you',
    );
    expect(waitingFollowupsHref('w', '2027-01')).toContain('month=2027-01');
  });
});
