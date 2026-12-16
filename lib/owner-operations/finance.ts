import 'server-only';

import { getPackageMonthlyCollections } from '../packages/reporting';
import { addCairoDays, cairoDateAt } from '../time/cairo-calendar';

export const revenuePeriods = ['month', '7', '30', '90'] as const;
export type RevenuePeriod = (typeof revenuePeriods)[number];

export function revenuePeriod(value: unknown): RevenuePeriod {
  return revenuePeriods.find((period) => period === value) ?? 'month';
}

export async function loadCollections(
  workspace: string,
  period: RevenuePeriod,
) {
  const today = cairoDateAt(new Date());
  const start =
    period === 'month'
      ? today.slice(0, 7) + '-01'
      : addCairoDays(today, 1 - Number(period));
  return collectionWindow(workspace, start, today);
}

async function collectionWindow(workspace: string, start: string, end: string) {
  const months = new Set<string>();
  for (let day = start; day <= end; day = addCairoDays(day, 1)) {
    months.add(day.slice(0, 7) + '-01');
  }
  const reports = await Promise.all(
    [...months].map((month) => getPackageMonthlyCollections(workspace, month)),
  );
  if (reports.some((r) => r?.status !== 'ok')) return null;
  return reports
    .flatMap((r) => {
      if (r?.status !== 'ok') return [];
      return r.collections.flatMap((row) => {
        const day = cairoDateAt(row.recorded_at);
        return day >= start && day <= end ? [{ ...row, day }] : [];
      });
    })
    .sort(
      (a, b) =>
        Date.parse(b.recorded_at) - Date.parse(a.recorded_at) ||
        a.event_id.localeCompare(b.event_id),
    );
}

export function collectionGroups<T>(
  rows: readonly T[],
  getKey: (row: T) => string,
  getValue: (row: T) => { amount_minor: string; currency: string },
) {
  const groups = new Map<string, Map<string, bigint>>();
  for (const row of rows) {
    const key = getKey(row);
    const value = getValue(row);
    const amounts = groups.get(key) ?? new Map<string, bigint>();
    amounts.set(
      value.currency,
      (amounts.get(value.currency) ?? 0n) + BigInt(value.amount_minor),
    );
    groups.set(key, amounts);
  }
  return groups;
}
