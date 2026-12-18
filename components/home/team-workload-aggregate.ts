import type { CoachWorkloadRow } from '../../lib/owner-operations/team-workload';

export type WorkloadMetricKey = 'plans' | 'followUps' | 'late';

export type MetricAggregate = {
  /** Known sum across rows with data, or null when no row has data for this metric. */
  total: number | null;
  /** True when some rows had null for this metric while others had values. */
  partial: boolean;
};

export type TeamWorkloadAggregate = {
  metrics: Record<WorkloadMetricKey, MetricAggregate>;
  /** Sum of available metrics, or null if every metric is unavailable. */
  total: number | null;
  /** True when at least one metric is unavailable or partially unavailable. */
  isPartial: boolean;
};

function foldMetric(
  rows: readonly CoachWorkloadRow[],
  pick: (row: CoachWorkloadRow) => number | null,
): MetricAggregate {
  let sum = 0;
  let known = 0;
  for (const row of rows) {
    const value = pick(row);
    if (value !== null) {
      sum += value;
      known += 1;
    }
  }
  if (known === 0) return { total: null, partial: false };
  return { total: sum, partial: known < rows.length };
}

/**
 * Aggregates coach workload without coercing unavailable (null) RPC counts to zero (P03-16 / ERR-02).
 */
export function aggregateTeamWorkload(
  rows: readonly CoachWorkloadRow[],
): TeamWorkloadAggregate {
  const plans = foldMetric(rows, (r) => r.completedPlans);
  const followUps = foldMetric(rows, (r) => r.completedFollowUps);
  const late = foldMetric(rows, (r) =>
    r.latePlans === null || r.lateFollowUps === null
      ? null
      : r.latePlans + r.lateFollowUps,
  );
  const entries = [plans, followUps, late];
  const knownTotals = entries
    .map((m) => m.total)
    .filter((v): v is number => v !== null);
  const total =
    knownTotals.length === 0
      ? null
      : knownTotals.reduce((acc, value) => acc + value, 0);
  const isPartial =
    rows.length > 0 && entries.some((m) => m.total === null || m.partial);
  return {
    metrics: { plans, followUps, late },
    total,
    isPartial,
  };
}
