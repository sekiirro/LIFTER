import { aggregateEgp, sumEgp, type EgpFact } from './egp';
import type { DailyCollectionPoint } from './collection-series';

/** One recorded collection with its pinned FX snapshot (package_monthly_collections). */
export type RevenueFact = EgpFact & {
  day: string;
  recorded_at: string;
  package_id: string | null;
  client_id: string;
};

export type RevenueYearData = {
  year: number;
  months: { month: string; amountMinor: string }[];
  pendingCount: number;
};

export type RevenueYear = RevenueYearData;

const pad = (n: number) => String(n).padStart(2, '0');

/** Every year that has at least one recorded collection, newest data kept exact in EGP minor units. */
export function revenueYears(facts: readonly RevenueFact[]): RevenueYearData[] {
  const years = [...new Set(facts.map((fact) => Number(fact.day.slice(0, 4))))]
    .filter((year) => Number.isInteger(year))
    .sort((a, b) => a - b);
  return years.map((year) => {
    const inYear = facts.filter((fact) => fact.day.startsWith(`${year}-`));
    const aggregate = aggregateEgp(inYear, (fact) => fact.day.slice(0, 7));
    return {
      year,
      months: Array.from({ length: 12 }, (_, index) => {
        const month = `${year}-${pad(index + 1)}`;
        return {
          month,
          amountMinor: (aggregate.totals.get(month) ?? 0n).toString(),
        };
      }),
      pendingCount: aggregate.pendingCount,
    };
  });
}

/** One EGP value for a day window, plus the lines still waiting for an FX snapshot. */
export function windowTotal(
  facts: readonly RevenueFact[],
  start: string,
  end: string,
) {
  const inWindow = facts.filter((fact) => fact.day >= start && fact.day <= end);
  const aggregate = aggregateEgp(inWindow, () => 'all');
  return {
    amountMinor: sumEgp(aggregate),
    pendingCount: aggregate.pendingCount,
    count: inWindow.length,
  };
}

function nextIsoDay(day: string): string {
  const date = new Date(`${day}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** A point for every Cairo day of the window; amounts are EGP-converted observed collections. */
export function dailyEgpSeries(
  facts: readonly RevenueFact[],
  start: string,
  end: string,
): DailyCollectionPoint[] {
  const inWindow = facts.filter((fact) => fact.day >= start && fact.day <= end);
  const aggregate = aggregateEgp(inWindow, (fact) => fact.day);
  if (aggregate.totals.size === 0) return [];
  const max = [...aggregate.totals.values()].reduce(
    (largest, amount) => (amount > largest ? amount : largest),
    0n,
  );
  const result: DailyCollectionPoint[] = [];
  for (let day = start; day <= end; day = nextIsoDay(day)) {
    const amount = aggregate.totals.get(day) ?? 0n;
    result.push({
      day,
      value: max === 0n ? 0 : Number((amount * 1_000_000n) / max) / 1_000_000,
      amountMinor: amount.toString(),
    });
  }
  return result;
}

/**
 * Active clients per package (S90-PO-1 basis). A client's package is the one on
 * its most recent recorded collection; clients without a collection stay
 * unattributed and are only counted in the "all active clients" denominator.
 */
export function activeClientsByPackage(
  facts: readonly RevenueFact[],
  activeClientIds: ReadonlySet<string>,
): Map<string, number> {
  const latest = new Map<string, RevenueFact>();
  for (const fact of facts) {
    if (!fact.package_id || !activeClientIds.has(fact.client_id)) continue;
    const current = latest.get(fact.client_id);
    if (!current || fact.recorded_at > current.recorded_at)
      latest.set(fact.client_id, fact);
  }
  const counts = new Map<string, number>();
  for (const fact of latest.values())
    counts.set(fact.package_id!, (counts.get(fact.package_id!) ?? 0) + 1);
  return counts;
}
