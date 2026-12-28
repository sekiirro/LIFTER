import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import type { Actor } from '../../lib/auth/authorize';
import {
  loadWoHomeSummary,
  revenueYearsFromMonthly,
} from '../../lib/owner-operations/home-summary';

const WS = '99990000-0000-4000-8000-000000001200';
const WO_ACTOR: Actor = {
  userId: '87ead29a-4e7a-40f1-8d5e-940d4d593c8d',
  role: 'workspace_owner',
  activeWorkspaceIds: [WS],
  deleted: false,
};
const TRAINER_ACTOR: Actor = {
  userId: '25260f05-901b-4d34-8082-71faa7b00f9a',
  role: 'trainer',
  activeWorkspaceIds: [WS],
  deleted: false,
};

describe('F16 performance contracts — wo_home_summary loader', () => {
  it('denies trainers before calling the RPC', async () => {
    const rpc = vi.fn();
    const res = await loadWoHomeSummary({ rpc }, TRAINER_ACTOR, WS);
    expect(res).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('denies workspace owners outside their active workspace', async () => {
    const rpc = vi.fn();
    const res = await loadWoHomeSummary(
      { rpc },
      WO_ACTOR,
      '11111111-1111-4111-8111-111111111111',
    );
    expect(res).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('parses net revenue, commissions, approvals, followups, and bounded payment items', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        status: 'ok',
        today: '2026-12-28',
        active_clients_count: 1050,
        pending_approvals_count: 12,
        pending_followups_count: 7,
        active_by_package: [{ package_id: 'pkg-1', count: 800 }],
        client_work: [],
        expiring: [],
        monthly_revenue: {
          amount_minor: '900000',
          commission_minor: '135000',
          pending_count: 1,
          has_collections: true,
        },
        all_time_revenue: {
          amount_minor: '950000',
          commission_minor: '142500',
          pending_count: 1,
        },
        revenue_by_month: [
          {
            month: '2026-11',
            amount_minor: '50000',
            commission_minor: '7500',
            pending_count: 0,
          },
          {
            month: '2026-12',
            amount_minor: '900000',
            commission_minor: '135000',
            pending_count: 1,
          },
        ],
        payment_items: [
          {
            client_id: 'c-1',
            subscription_id: 's-1',
            name: 'Client 1',
            package_name: 'Std 90',
            approval_state: 'approved',
            payment_status: 'installment',
            price_minor: '100000',
            currency: 'EGP',
            unpaid_by_currency: [{ currency: 'EGP', unpaid_minor: '25000' }],
          },
        ],
        payment_summary: {
          installment_clients: 1,
          unpaid_totals: [{ currency: 'EGP', unpaid_minor: '25000' }],
        },
      },
      error: null,
    });
    const summary = await loadWoHomeSummary({ rpc }, WO_ACTOR, WS);
    expect(summary).not.toBeNull();
    expect(summary?.pendingApprovalsCount).toBe(12);
    expect(summary?.pendingFollowupsCount).toBe(7);
    expect(summary?.monthlyRevenue.amountMinor).toBe('900000');
    expect(summary?.monthlyRevenue.commissionMinor).toBe('135000');
    expect(summary?.paymentItems).toHaveLength(1);
    const years = revenueYearsFromMonthly(summary!.revenueByMonth);
    expect(years).toHaveLength(1);
    expect(years[0]?.months[10]?.amountMinor).toBe('50000');
    expect(years[0]?.months[11]?.amountMinor).toBe('900000');
    expect(years[0]?.pendingCount).toBe(1);
  });
});
