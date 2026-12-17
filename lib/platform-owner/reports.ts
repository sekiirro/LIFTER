/*
 * PO reports model (P9-3). Pure: shapes the F29 platform aggregate (po_reporting_aggregate)
 * into the month report. All money stays in exact EGP minor-unit strings (BigInt only).
 */
import type {
  PlatformAggregateReportResult,
  PlatformMetricTotals,
} from '../packages/reporting';

type Ok = Extract<PlatformAggregateReportResult, { status: 'ok' }>;

export type ReportWorkspaceRow = {
  id: string;
  name: string;
  revenueMinor: string;
  clients: number;
  subscriptions: number;
  pendingFx: number;
};

export type ReportCategoryRow = {
  market: string;
  type: string;
  revenueMinor: string;
  subscriptions: number;
  pendingFx: number;
};

export type PlatformReport = {
  month: string;
  current: string;
  totals: PlatformMetricTotals;
  /** Workspaces with any activity this month, highest revenue first. */
  workspaces: ReportWorkspaceRow[];
  /** Workspaces the report lists with no activity this month. */
  quietCount: number;
  /** Defensive remainder when an aggregate payload omits activity rows. */
  unlistedMinor: string;
  categories: ReportCategoryRow[];
};

export function buildPlatformReport(
  result: Ok,
  month: string,
  current: string,
): PlatformReport {
  const active = result.workspaceAggregates
    .filter(
      (w) =>
        w.revenueConvertedEgpMinor !== '0' ||
        w.subscriptionCount > 0 ||
        w.clientCount > 0 ||
        (w.pendingFxCount ?? 0) > 0,
    )
    .map((w) => ({
      id: w.workspaceId,
      name: w.workspaceName,
      revenueMinor: w.revenueConvertedEgpMinor,
      clients: w.clientCount,
      subscriptions: w.subscriptionCount,
      pendingFx: w.pendingFxCount ?? 0,
    }))
    .sort((a, b) => {
      const d = BigInt(b.revenueMinor) - BigInt(a.revenueMinor);
      return d > 0n ? 1 : d < 0n ? -1 : b.subscriptions - a.subscriptions;
    });
  const listed = active.reduce((sum, w) => sum + BigInt(w.revenueMinor), 0n);
  const unlisted = BigInt(result.totals.revenueConvertedEgpMinor) - listed;

  const byCategory = new Map<string, ReportCategoryRow & { minor: bigint }>();
  for (const row of result.breakdowns) {
    const market = row.package?.market ?? '—';
    const type = row.package?.type ?? '—';
    const key = `${market}:${type}`;
    const entry = byCategory.get(key) ?? {
      market,
      type,
      revenueMinor: '0',
      subscriptions: 0,
      pendingFx: 0,
      minor: 0n,
    };
    entry.minor += BigInt(row.revenueConvertedEgpMinor || '0');
    entry.subscriptions += row.subscriptionCount;
    entry.pendingFx += row.pendingFxCount ?? 0;
    byCategory.set(key, entry);
  }
  const categories = [...byCategory.values()]
    .filter((c) => c.minor !== 0n || c.subscriptions > 0 || c.pendingFx > 0)
    // Rows whose package the name query did not return (PO-BG-20) go last.
    .sort((a, b) =>
      (a.market === '—') !== (b.market === '—')
        ? a.market === '—'
          ? 1
          : -1
        : b.minor > a.minor
          ? 1
          : b.minor < a.minor
            ? -1
            : 0,
    )
    .map(({ minor, ...rest }) => ({ ...rest, revenueMinor: minor.toString() }));

  return {
    month,
    current,
    totals: result.totals,
    workspaces: active,
    quietCount: Math.max(
      (result.workspaceTotal ?? result.workspaceAggregates.length) -
        active.length,
      0,
    ),
    unlistedMinor: (unlisted > 0n ? unlisted : 0n).toString(),
    categories,
  };
}

/** Share of the total, 0–1, for inline bars (display only). */
export function shareOf(part: string, total: string): number {
  const t = BigInt(total);
  if (t <= 0n) return 0;
  return Number((BigInt(part) * 10000n) / t) / 10000;
}

/** RFC 4180 CSV; cells that a spreadsheet would run as a formula are quoted with a leading '. */
export function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          let text = String(cell);
          if (/^[=+\-@\t\r]/.test(text) && typeof cell === 'string')
            text = `'${text}`;
          return /[",\n\r]/.test(text) || text.startsWith("'")
            ? `"${text.replace(/"/g, '""')}"`
            : text;
        })
        .join(','),
    )
    .join('\r\n');
}
