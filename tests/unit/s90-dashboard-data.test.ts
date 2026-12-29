import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({}));
vi.mock('../../lib/workforce/checkins', () => ({}));
vi.mock('../../lib/owner-operations/read', () => ({}));

import { aggregateEgp, sumEgp } from '../../lib/owner-operations/egp';
import {
  countFollowUps,
  scaleCounts,
} from '../../lib/owner-operations/team-workload';
import { mapPaymentStatus } from '../../lib/owner-operations/payment-status';

describe('S90 dashboard data', () => {
  it('aggregates to EGP with the pinned snapshot and never guesses a pending rate', () => {
    const rows = [
      { event_id: 'a', amount_minor: '10000', currency: 'EGP' },
      {
        event_id: 'b',
        amount_minor: '1000',
        currency: 'USD',
        fx: { status: 'ready' as const, rate: '50', provider: 'CBE' },
      },
      {
        event_id: 'c',
        amount_minor: '5000',
        currency: 'USD',
        fx: { status: 'pending' as const },
      },
    ];
    const result = aggregateEgp(rows, () => '2026-12');
    expect(result.pendingCount).toBe(1);
    expect(sumEgp(result)).toBe(60000n);
  });

  it('counts completed and late follow-ups per trainer, including history', () => {
    const map = countFollowUps([
      {
        responsible_trainer_id: 't1',
        followup_status: 'Followed Up',
        followup_history: [{ status: 'Late' }],
      },
      {
        responsible_trainer_id: 't1',
        followup_status: 'Late',
        followup_history: [],
      },
      {
        responsible_trainer_id: null,
        followup_status: 'Late',
        followup_history: [],
      },
    ] as never);
    expect(map.get('t1')).toEqual({ completed: 1, late: 2 });
    expect(map.size).toBe(1);
  });

  it('scales counts on one shared zero-based scale', () => {
    expect(scaleCounts([4, 2, 0])).toEqual([100, 50, 0]);
    expect(scaleCounts([0, 0, 0])).toEqual([0, 0, 0]);
    expect(scaleCounts([null, 3, 6])).toEqual([0, 50, 100]);
  });

  it('maps payment lifecycle to paid, installment and not approved', () => {
    expect(
      mapPaymentStatus({ approval_state: 'approved', unpaid_by_currency: [] }),
    ).toBe('paid');
    expect(
      mapPaymentStatus({
        approval_state: 'approved',
        unpaid_by_currency: [{ currency: 'EGP', amount_minor: '1' }] as never,
      }),
    ).toBe('installment');
    expect(
      mapPaymentStatus({ approval_state: 'pending', unpaid_by_currency: [] }),
    ).toBe('notApproved');
  });
});
