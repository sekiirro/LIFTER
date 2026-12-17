import { describe, expect, it } from 'vitest';
import {
  buildCommandCenter,
  buildTrend,
  decisionCount,
  parsePeriod,
  partitionOf,
  shiftMonth,
  sortPartitions,
} from '../../../lib/platform-owner/command-center';
import type {
  BackendAggregateCurrencyTotal,
  BackendAggregateResponse,
} from '../../../lib/packages/reporting';

const row = (
  currency: string,
  collected: string,
  extra: Partial<BackendAggregateCurrencyTotal> = {},
): BackendAggregateCurrencyTotal => ({
  currency,
  collection_minor: collected,
  reversal_minor: '0',
  refund_minor: '0',
  commission_minor: '0',
  converted_egp_exact: null,
  converted_egp_minor: currency === 'EGP' ? collected : null,
  converted_commission_egp_exact: null,
  converted_commission_egp_minor: null,
  pending_fx_count: 0,
  ...extra,
});

const payload = (
  over: Partial<BackendAggregateResponse> = {},
): BackendAggregateResponse => ({
  status: 'ok',
  workspace_id: null,
  month: null,
  counts: { distinct_clients: 0, distinct_subscriptions: 0 },
  currency_totals: [],
  workspaces: [],
  months: [],
  packages: [],
  ...over,
});

describe('platform owner command center model', () => {
  it('nets reversals and refunds per currency without mixing currencies', () => {
    const p = partitionOf(
      row('USD', '10000', { reversal_minor: '-500', refund_minor: '-1500' }),
    );
    expect(p.net).toBe('8000');
    expect(p.convertedEgp).toBeNull();
  });

  it('orders EGP first, then by absolute net', () => {
    const sorted = sortPartitions(
      [row('SAR', '5'), row('USD', '900'), row('EGP', '1')].map(partitionOf),
    );
    expect(sorted.map((r) => r.currency)).toEqual(['EGP', 'USD', 'SAR']);
  });

  it('only sums EGP conversions and reports pending FX separately', () => {
    const period = payload({
      currency_totals: [
        row('EGP', '1000'),
        row('USD', '500', { converted_egp_minor: '2400', pending_fx_count: 3 }),
      ],
    });
    const model = buildCommandCenter({
      period,
      allTime: period,
      month: null,
      currentMonth: '2026-12',
      workspaceNames: new Map(),
      packageLabels: new Map(),
      workspaceTotal: 10,
      attention: [],
    });
    expect(model.converted).toEqual({ egpMinor: '3400', pendingFx: 3 });
    expect(model.currencies).toHaveLength(2);
  });

  it('builds a gap-filled 12-month trend ending at the period month', () => {
    const trend = buildTrend(
      [
        { ...row('EGP', '100'), month: '2026-11' },
        {
          ...row('USD', '7', { converted_egp_minor: '350' }),
          month: '2026-11',
        },
      ],
      '2026-12',
    );
    expect(trend).toHaveLength(12);
    expect(trend[0]!.month).toBe('2026-01');
    expect(trend[10]).toMatchObject({
      month: '2026-11',
      convertedEgp: '450',
      byCurrency: { EGP: '100', USD: '7' },
    });
    expect(trend[11]!.convertedEgp).toBe('0');
  });

  it('compares with the previous month from the all-time months', () => {
    const allTime = payload({
      months: [{ ...row('EGP', '800'), month: '2026-11' }],
    });
    const model = buildCommandCenter({
      period: payload({ currency_totals: [row('EGP', '1000')] }),
      allTime,
      month: '2026-12',
      currentMonth: '2026-12',
      workspaceNames: new Map(),
      packageLabels: new Map(),
      workspaceTotal: null,
      attention: [],
    });
    expect(model.previousMonth).toBe('2026-11');
    expect(model.previous?.egpMinor).toBe('800');
  });

  it('keeps platform read summaries separate from reporting money totals', () => {
    const platformReads = {
      clients: {
        totals: {
          clients: 4,
          active: 2,
          frozen: 1,
          expiring: 0,
          expired: 1,
          awaiting_activation: 0,
          pending_approvals: 0,
          new_clients: 1,
        },
        workspaceTotal: 2,
        workspaces: [],
      },
      workforce: {
        trainers: 1,
        sales: 1,
        clients: 4,
        assignedClients: 3,
        unassignedClients: 1,
        avgClientsPerTrainer: 3,
        medianClientsPerTrainer: 3,
        maxClientsPerTrainer: 3,
        distribution: [],
        capacity: { rule: null, overCapacityTrainers: null },
      },
      payments: {
        overdue: 2,
        overdueByCurrency: [{ currency: 'USD', count: 2, amountMinor: '1200' }],
        upcoming: 1,
        upcomingByCurrency: [{ currency: 'EGP', count: 1, amountMinor: '900' }],
      },
    };
    const model = buildCommandCenter({
      period: payload(),
      allTime: payload(),
      month: null,
      currentMonth: '2026-12',
      workspaceNames: new Map(),
      packageLabels: new Map(),
      workspaceTotal: 2,
      platformReads,
      attention: [],
    });
    expect(model.platformReads).toEqual(platformReads);
  });

  it('ranks workspaces by converted EGP and keeps per-currency nets', () => {
    const period = payload({
      workspaces: [
        { ...row('EGP', '100'), workspace_id: 'a' },
        { ...row('EGP', '900'), workspace_id: 'b' },
        { ...row('USD', '5'), workspace_id: 'a' },
      ],
    });
    const model = buildCommandCenter({
      period,
      allTime: period,
      month: null,
      currentMonth: '2026-12',
      workspaceNames: new Map([['b', 'Beta']]),
      packageLabels: new Map(),
      workspaceTotal: 2,
      attention: [],
    });
    expect(model.workspaces.map((w) => w.id)).toEqual(['b', 'a']);
    expect(model.workspaces[0]!.name).toBe('Beta');
    expect(model.workspaces[1]!.net).toEqual([
      { currency: 'EGP', amount: '100' },
      { currency: 'USD', amount: '5' },
    ]);
  });

  it('excludes archived workspaces from ranking when active IDs are supplied', () => {
    const period = payload({
      workspaces: [
        { ...row('EGP', '900'), workspace_id: 'archived' },
        { ...row('EGP', '100'), workspace_id: 'active' },
      ],
    });
    const model = buildCommandCenter({
      period,
      allTime: period,
      month: null,
      currentMonth: '2026-12',
      workspaceNames: new Map([
        ['archived', 'Archived'],
        ['active', 'Active'],
      ]),
      activeWorkspaceIds: new Set(['active']),
      packageLabels: new Map(),
      workspaceTotal: 1,
      attention: [],
    });
    expect(model.workspaces.map((workspace) => workspace.id)).toEqual([
      'active',
    ]);
    expect(model.activeWorkspaceCount).toBe(1);
  });

  it('counts only ready attention items with a positive count as decisions', () => {
    expect(
      decisionCount([
        { kind: 'fx', status: 'ready', count: 2, href: '/reports' },
        { kind: 'approvals', status: 'ready', count: 0, href: '/x' },
        {
          kind: 'payroll',
          status: 'waiting_backend',
          gap: 'PO-BG-10',
          href: '/payroll',
        },
      ]),
    ).toBe(1);
  });

  it('parses periods and shifts months across years', () => {
    expect(parsePeriod('all')).toBe('all');
    expect(parsePeriod('nope')).toBe('this');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });
});
