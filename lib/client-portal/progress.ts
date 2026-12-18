import type {
  MeasurementEntryType,
  ProgressMeasurement,
} from '../progress-coaching/types';

/**
 * P7-5 — pure client view of the client's own measurements, grouped by
 * measurement type into trends. No goal direction exists in any client
 * projection (CP-BG-11), so a change is reported neutrally, never as good/bad.
 */

export type TrendPoint = { id: string; date: string; value: number };

export type MeasurementTrend = {
  type: string;
  label: { en: string; ar: string } | null;
  unitEn: string | null;
  unitAr: string | null;
  /** Oldest first. */
  points: TrendPoint[];
  /** Newest first, as rendered in the history list. */
  rows: ProgressMeasurement[];
  latest: TrendPoint | null;
  first: TrendPoint | null;
  /** latest − first, rounded to the entry precision; null with < 2 points. */
  change: number | null;
  entryType: MeasurementEntryType | null;
};

const decimals = (n: number) => {
  const s = String(n);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
};

function sortKey(m: ProgressMeasurement) {
  return `${m.recordedOn}|${m.updatedAt}`;
}

export function measurementTrends(
  measurements: readonly ProgressMeasurement[],
  entryTypes: readonly MeasurementEntryType[],
): MeasurementTrend[] {
  const groups = new Map<string, ProgressMeasurement[]>();
  for (const m of measurements) {
    const list = groups.get(m.measurementType) ?? [];
    list.push(m);
    groups.set(m.measurementType, list);
  }
  const order = [
    ...entryTypes.map((e) => e.id),
    ...[...groups.keys()].filter((k) => !entryTypes.some((e) => e.id === k)),
  ];
  return order.map((type) => {
    const rows = (groups.get(type) ?? [])
      .slice()
      .sort((a, b) => (sortKey(a) < sortKey(b) ? 1 : -1));
    const entryType = entryTypes.find((e) => e.id === type) ?? null;
    const sample = rows[0];
    const points = rows
      .slice()
      .reverse()
      .map((m) => ({ id: m.id, date: m.recordedOn, value: m.value }));
    const latest = points.at(-1) ?? null;
    const first = points[0] ?? null;
    let change: number | null = null;
    if (latest && first && points.length > 1) {
      const p = Math.max(decimals(latest.value), decimals(first.value));
      change = Number((latest.value - first.value).toFixed(p));
    }
    return {
      type,
      label: sample?.label ?? entryType?.label ?? null,
      unitEn: sample?.unitEn ?? entryType?.unitEn ?? null,
      unitAr: sample?.unitAr ?? entryType?.unitAr ?? null,
      points,
      rows,
      latest,
      first,
      change,
      entryType,
    };
  });
}
