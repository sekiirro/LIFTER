import {
  buildFxReport,
  type FxCurrency,
  type FxReportLine,
  type FxSnapshot,
} from '../packages/fx-core';

/** The pinned FX snapshot that package_monthly_collections already attaches to a row. */
export type EgpFact = {
  event_id: string;
  amount_minor: string;
  currency: string;
  fx?: {
    status: 'ready' | 'pending';
    provider?: string | null;
    rate?: string;
    publication_date?: string | null;
  } | null;
};

export type EgpAggregate = {
  /** EGP minor units per group, converted with the existing spec 009 FX rules. */
  totals: Map<string, bigint>;
  /** Lines whose pinned snapshot is still pending; never converted with a guess. */
  pendingCount: number;
};

function isFxCurrency(currency: string): currency is FxCurrency {
  return currency === 'EGP' || currency === 'USD' || currency === 'SAR';
}

function snapshotOf(row: EgpFact): FxSnapshot {
  if (row.currency === 'EGP')
    return {
      status: 'ready',
      rate: '1',
      publicationDate: null,
      provider: null,
    };
  const fx = row.fx;
  if (!fx || fx.status !== 'ready' || typeof fx.rate !== 'string')
    return { status: 'pending' };
  return {
    status: 'ready',
    rate: fx.rate,
    publicationDate: fx.publication_date ?? null,
    provider:
      fx.provider === 'CBE' || fx.provider === 'SAMA' || fx.provider === 'TYPED'
        ? fx.provider
        : null,
  };
}

/**
 * Aggregates collection rows into EGP with fx-core's buildFxReport (exact
 * conversion, one half-up rounding per group). Pending and flagged lines are
 * excluded and counted; unsupported currencies are treated as pending.
 */
export function aggregateEgp<T extends EgpFact>(
  rows: readonly T[],
  groupKey: (row: T) => string,
): EgpAggregate {
  const lines: FxReportLine[] = rows.map((row) => ({
    id: row.event_id,
    groupKey: groupKey(row),
    amountMinor: BigInt(row.amount_minor),
    currency: isFxCurrency(row.currency) ? row.currency : 'USD',
    snapshot: isFxCurrency(row.currency)
      ? snapshotOf(row)
      : { status: 'pending' },
  }));
  const report = buildFxReport({ lines, settlements: [] });
  return {
    totals: new Map(Object.entries(report.aggregates)),
    pendingCount: report.excludedLineIds.length + report.flaggedLineIds.length,
  };
}

export function sumEgp(aggregate: EgpAggregate): bigint {
  let sum = 0n;
  for (const value of aggregate.totals.values()) sum += value;
  return sum;
}
