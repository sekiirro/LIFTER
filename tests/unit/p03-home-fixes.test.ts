import { describe, expect, it } from 'vitest';
import {
  comparePaymentRows,
  type SortablePaymentRow,
} from '../../components/home/payments-sort';
import { aggregateTeamWorkload } from '../../components/home/team-workload-aggregate';

describe('P03 payment currency-aware sort (P03-03)', () => {
  const statusLabel = {
    paid: 'Paid',
    refunded: 'Refunded',
    installment: 'Installment',
    notApproved: 'Not approved',
  };

  it('groups by currency (EGP first) before comparing amounts and preserves stable tie order', () => {
    const rows: SortablePaymentRow[] = [
      {
        id: 'usd-1',
        client: 'A',
        currency: 'USD',
        minor: 126000n,
        status: 'paid',
        originalIndex: 0,
      },
      {
        id: 'egp-hi',
        client: 'B',
        currency: 'EGP',
        minor: 500000n,
        status: 'paid',
        originalIndex: 1,
      },
      {
        id: 'egp-lo-1',
        client: 'C',
        currency: 'EGP',
        minor: 168000n,
        status: 'paid',
        originalIndex: 2,
      },
      {
        id: 'egp-lo-2',
        client: 'D',
        currency: 'EGP',
        minor: 168000n,
        status: 'paid',
        originalIndex: 3,
      },
      {
        id: 'eur-1',
        client: 'E',
        currency: 'EUR',
        minor: 10000n,
        status: 'paid',
        originalIndex: 4,
      },
    ];

    const asc = [...rows].sort((a, b) =>
      comparePaymentRows(
        a,
        b,
        { key: 'amount', dir: 'asc' },
        'en',
        statusLabel,
      ),
    );
    expect(asc.map((r) => r.id)).toEqual([
      'egp-lo-1',
      'egp-lo-2',
      'egp-hi',
      'eur-1',
      'usd-1',
    ]);

    const desc = [...rows].sort((a, b) =>
      comparePaymentRows(
        a,
        b,
        { key: 'amount', dir: 'desc' },
        'en',
        statusLabel,
      ),
    );
    expect(desc.map((r) => r.id)).toEqual([
      'egp-hi',
      'egp-lo-1',
      'egp-lo-2',
      'eur-1',
      'usd-1',
    ]);
  });
});

describe('P03 team workload partial aggregate honesty (P03-16)', () => {
  it('keeps unavailable metrics null and marks partial totals instead of coercing null to zero', () => {
    const partial = aggregateTeamWorkload([
      {
        id: 'c1',
        name: 'Coach A',
        assignedClients: 5,
        completedPlans: 4,
        completedFollowUps: null,
        latePlans: null,
        lateFollowUps: null,
      },
      {
        id: 'c2',
        name: 'Coach B',
        assignedClients: 3,
        completedPlans: 6,
        completedFollowUps: null,
        latePlans: null,
        lateFollowUps: null,
      },
    ]);
    expect(partial.metrics.plans).toEqual({ total: 10, partial: false });
    expect(partial.metrics.followUps).toEqual({ total: null, partial: false });
    expect(partial.metrics.late).toEqual({ total: null, partial: false });
    expect(partial.total).toBe(10);
    expect(partial.isPartial).toBe(true);

    const allUnavailable = aggregateTeamWorkload([
      {
        id: 'c1',
        name: 'Coach A',
        assignedClients: 5,
        completedPlans: null,
        completedFollowUps: null,
        latePlans: null,
        lateFollowUps: null,
      },
    ]);
    expect(allUnavailable.total).toBeNull();
    expect(allUnavailable.isPartial).toBe(true);
  });
});
