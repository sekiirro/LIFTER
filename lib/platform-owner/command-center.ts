/**
 * Command center model (P4-1, prompt3 §10). Pure: turns `po_reporting_aggregate` payloads into the
 * dashboard view model. Money rules (D-PO-MONEY):
 *  - amounts stay in minor units (bigint strings); different currencies are never summed;
 *  - net collections = collections + correction reversals + refunds (reversals/refunds are stored
 *    negative), per currency;
 *  - the only cross-currency figure is the EGP conversion from approved reporting FX snapshots,
 *    which excludes payments still waiting for a snapshot (pendingFx) — it is never "profit";
 *  - commissions are shown separately and never subtracted from collections here.
 */
import type {
  BackendAggregateCurrencyTotal,
  BackendAggregateResponse,
} from '../packages/reporting';

export type CommandCenterPeriod = 'this' | 'last' | 'all';

export function parsePeriod(value: unknown): CommandCenterPeriod {
  return value === 'last' || value === 'all' ? value : 'this';
}

export type MoneyPartition = {
  currency: string;
  collected: string;
  reversals: string;
  refunds: string;
  net: string;
  commissions: string;
  convertedEgp: string | null;
  pendingFx: number;
};

export type TrendPoint = {
  month: string;
  /** Net per currency, minor units. */
  byCurrency: Record<string, string>;
  convertedEgp: string;
  pendingFx: number;
};

export type RankedWorkspace = {
  id: string;
  name: string;
  convertedEgp: string;
  pendingFx: number;
  net: { currency: string; amount: string }[];
  newClients: number;
  newSubscriptions: number;
};

export type RankedPackage = {
  id: string;
  label: string;
  convertedEgp: string;
  /** 0..1 of the period's converted EGP total (only when that total is positive). */
  share: number | null;
  newClients: number;
};

export type AttentionItem =
  | {
      kind: 'fx';
      status: 'ready';
      count: number;
      href: string;
    }
  | {
      kind: 'approvals' | 'capacity' | 'payroll' | 'overdue';
      status: 'ready';
      count: number;
      href: string;
    }
  | {
      kind: 'approvals' | 'capacity' | 'payroll' | 'overdue';
      status: 'waiting_backend';
      gap: string;
      href: string;
    };

export type CommandCenterModel = {
  /** 'YYYY-MM' or null for all time. */
  month: string | null;
  previousMonth: string | null;
  currencies: MoneyPartition[];
  converted: { egpMinor: string; pendingFx: number };
  previous: { egpMinor: string; pendingFx: number } | null;
  trend: TrendPoint[];
  workspaces: RankedWorkspace[];
  activeWorkspaceCount: number;
  workspaceTotal: number | null;
  packages: RankedPackage[];
  counts: { newClients: number; newSubscriptions: number };
  allTimeCounts: { clients: number; subscriptions: number };
  platformReads?: {
    clients: {
      totals: {
        clients: number;
        active: number;
        frozen: number;
        expiring: number;
        expired: number;
        awaiting_activation: number;
        pending_approvals: number;
        new_clients: number;
      };
      workspaceTotal: number;
      workspaces: {
        id: string;
        name: string;
        clients: number;
        active: number;
        frozen: number;
        expiring: number;
        expired: number;
        awaitingActivation: number;
        pendingApprovals: number;
        newClients: number;
      }[];
    };
    workforce: {
      trainers: number;
      sales: number;
      clients: number;
      assignedClients: number;
      unassignedClients: number;
      avgClientsPerTrainer: number | null;
      medianClientsPerTrainer: number | null;
      maxClientsPerTrainer: number | null;
      distribution: {
        label: string;
        min: number;
        max: number | null;
        trainers: number;
      }[];
      capacity: { rule: string | null; overCapacityTrainers: number | null };
    };
    payments: {
      overdue: number;
      overdueByCurrency: {
        currency: string;
        count: number;
        amountMinor: string;
      }[];
      upcoming: number;
      upcomingByCurrency: {
        currency: string;
        count: number;
        amountMinor: string;
      }[];
    };
  } | null;
  attention: AttentionItem[];
};

const big = (value: string | null | undefined) => {
  if (!value || !/^-?[0-9]+$/.test(value)) return 0n;
  return BigInt(value);
};

export function partitionOf(
  row: BackendAggregateCurrencyTotal,
): MoneyPartition {
  const collected = big(row.collection_minor);
  const reversals = big(row.reversal_minor);
  const refunds = big(row.refund_minor);
  return {
    currency: row.currency,
    collected: collected.toString(),
    reversals: reversals.toString(),
    refunds: refunds.toString(),
    net: (collected + reversals + refunds).toString(),
    commissions: big(row.commission_minor).toString(),
    convertedEgp: row.converted_egp_minor ?? null,
    pendingFx: Number(row.pending_fx_count ?? 0),
  };
}

/** EGP first, then by absolute net (desc), then code — a stable, explainable order. */
export function sortPartitions(rows: MoneyPartition[]): MoneyPartition[] {
  return [...rows].sort((a, b) => {
    if (a.currency === 'EGP' && b.currency !== 'EGP') return -1;
    if (b.currency === 'EGP' && a.currency !== 'EGP') return 1;
    const an = big(a.net) < 0n ? -big(a.net) : big(a.net);
    const bn = big(b.net) < 0n ? -big(b.net) : big(b.net);
    if (an !== bn) return an > bn ? -1 : 1;
    return a.currency.localeCompare(b.currency);
  });
}

function convertedTotal(rows: readonly BackendAggregateCurrencyTotal[]) {
  let egp = 0n;
  let pending = 0;
  for (const row of rows) {
    egp += big(row.converted_egp_minor);
    pending += Number(row.pending_fx_count ?? 0);
  }
  return { egpMinor: egp.toString(), pendingFx: pending };
}

export function monthKey(date: Date): string {
  // Africa/Cairo months, matching the reporting RPC.
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + delta;
  const year = Math.floor(index / 12);
  const mon = (index % 12) + 1;
  return `${year}-${String(mon).padStart(2, '0')}`;
}

/** Last `span` months ending at `end`, gaps filled with zero points. */
export function buildTrend(
  rows: BackendAggregateResponse['months'],
  end: string,
  span = 12,
): TrendPoint[] {
  const points = new Map<string, TrendPoint>();
  for (let i = span - 1; i >= 0; i -= 1) {
    const month = shiftMonth(end, -i);
    points.set(month, {
      month,
      byCurrency: {},
      convertedEgp: '0',
      pendingFx: 0,
    });
  }
  for (const row of rows ?? []) {
    const point = points.get(row.month);
    if (!point) continue;
    const net = partitionOf(row).net;
    point.byCurrency[row.currency] = (
      big(point.byCurrency[row.currency]) + big(net)
    ).toString();
    point.convertedEgp = (
      big(point.convertedEgp) + big(row.converted_egp_minor)
    ).toString();
    point.pendingFx += Number(row.pending_fx_count ?? 0);
  }
  return [...points.values()];
}

export function buildCommandCenter(input: {
  period: BackendAggregateResponse;
  allTime: BackendAggregateResponse;
  month: string | null;
  currentMonth: string;
  workspaceNames: ReadonlyMap<string, string>;
  packageLabels: ReadonlyMap<string, string>;
  workspaceTotal: number | null;
  attention: AttentionItem[];
  platformReads?: NonNullable<CommandCenterModel['platformReads']> | null;
  activeWorkspaceIds?: ReadonlySet<string>;
  limit?: number;
}): CommandCenterModel {
  const { period, allTime, month } = input;
  const limit = input.limit ?? 6;
  const currencies = sortPartitions(
    (period.currency_totals ?? []).map(partitionOf),
  );
  const converted = convertedTotal(period.currency_totals ?? []);

  const previousMonth = month ? shiftMonth(month, -1) : null;
  const previousRows = previousMonth
    ? (allTime.months ?? []).filter((row) => row.month === previousMonth)
    : [];
  const previous = previousRows.length ? convertedTotal(previousRows) : null;

  const counts = new Map(
    (period.workspace_counts ?? []).map((row) => [row.workspace_id, row]),
  );
  const byWorkspace = new Map<string, RankedWorkspace>();
  for (const row of period.workspaces ?? []) {
    if (
      input.activeWorkspaceIds &&
      !input.activeWorkspaceIds.has(row.workspace_id)
    )
      continue;
    const entry =
      byWorkspace.get(row.workspace_id) ??
      ({
        id: row.workspace_id,
        name: input.workspaceNames.get(row.workspace_id) ?? '—',
        convertedEgp: '0',
        pendingFx: 0,
        net: [],
        newClients: Number(counts.get(row.workspace_id)?.distinct_clients ?? 0),
        newSubscriptions: Number(
          counts.get(row.workspace_id)?.distinct_subscriptions ?? 0,
        ),
      } satisfies RankedWorkspace);
    entry.convertedEgp = (
      big(entry.convertedEgp) + big(row.converted_egp_minor)
    ).toString();
    entry.pendingFx += Number(row.pending_fx_count ?? 0);
    entry.net.push({ currency: row.currency, amount: partitionOf(row).net });
    byWorkspace.set(row.workspace_id, entry);
  }
  const workspaces = [...byWorkspace.values()].sort((a, b) => {
    const d = big(b.convertedEgp) - big(a.convertedEgp);
    return d === 0n ? a.name.localeCompare(b.name) : d > 0n ? 1 : -1;
  });

  const packageCounts = new Map(
    (period.package_counts ?? []).map((row) => [row.package_id, row]),
  );
  const byPackage = new Map<string, bigint>();
  for (const row of period.packages ?? []) {
    byPackage.set(
      row.package_id,
      (byPackage.get(row.package_id) ?? 0n) + big(row.converted_egp_minor),
    );
  }
  const total = big(converted.egpMinor);
  const packages: RankedPackage[] = [...byPackage.entries()]
    .map(([id, egp]) => ({
      id,
      label: input.packageLabels.get(id) ?? '—',
      convertedEgp: egp.toString(),
      share: total > 0n ? Number((egp * 10000n) / total) / 10000 : null,
      newClients: Number(packageCounts.get(id)?.distinct_clients ?? 0),
    }))
    .sort((a, b) => {
      const d = big(b.convertedEgp) - big(a.convertedEgp);
      return d === 0n ? a.label.localeCompare(b.label) : d > 0n ? 1 : -1;
    });

  return {
    month,
    previousMonth,
    currencies,
    converted,
    previous,
    trend: buildTrend(allTime.months, month ?? input.currentMonth),
    workspaces: workspaces.slice(0, limit),
    activeWorkspaceCount: workspaces.length,
    workspaceTotal: input.workspaceTotal,
    packages: packages.slice(0, limit),
    counts: {
      newClients: Number(period.counts?.distinct_clients ?? 0),
      newSubscriptions: Number(period.counts?.distinct_subscriptions ?? 0),
    },
    allTimeCounts: {
      clients: Number(allTime.counts?.distinct_clients ?? 0),
      subscriptions: Number(allTime.counts?.distinct_subscriptions ?? 0),
    },
    platformReads: input.platformReads ?? null,
    attention: input.attention,
  };
}

/** Number of items that need a PO decision (ready items with a positive count). */
export function decisionCount(items: readonly AttentionItem[]): number {
  return items.filter((item) => item.status === 'ready' && item.count > 0)
    .length;
}
