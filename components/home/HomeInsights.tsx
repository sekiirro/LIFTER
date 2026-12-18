'use client';

import { useMemo, useState } from 'react';
import { ChartNoAxesCombined, ClipboardCheck, Users } from 'lucide-react';
import { formatMoneyMinor } from '../../lib/owner-operations/collection-series';
import type { RevenueYear } from '../../lib/owner-operations/dashboard-data';
import type { Locale } from '../../lib/design/preferences';
import { fill, formatCount } from './home-format';
import type { HomeCopy } from './home-copy';
import { StatsCardAdapter, type StatsCardBarItem } from './StatsCardAdapter';
import { MiniChartAdapter, type MiniChartBar } from './MiniChartAdapter';
import { ByPackageDonut } from './ByPackageDonut';
import { PendingApprovalsCard } from './PendingApprovalsCard';
import './home.css';
import { Card } from '../ui/Card';
import { HomeHoverSurface } from './HomeHoverSurface';

export type PackageRow = {
  id: string;
  label: string;
  /** Optional Latin-only package name when a real package name exists separately from market/type words (BIZ-03). */
  latinName?: string | null;
  value: number;
};
type Props = {
  locale: Locale;
  copy: HomeCopy;
  workspace: string;
  activeClients: number | null;
  /** This-month collections as one EGP value; null = unavailable. */
  monthly: {
    amountMinor: string;
    pendingCount: number;
    hasCollections: boolean;
  } | null;
  years: RevenueYear[] | null;
  packages: PackageRow[];
  packagesAvailable: boolean;
  allTimeTotalMinor: string | null;
  allTimePending: number;
  followUps: number;
  followUpsUnavailable: boolean;
  approvals: number | null;
  canApproveRegistrations: boolean;
};

const ownerUrl = (path: string, workspace: string) =>
  `${path}?workspace=${encodeURIComponent(workspace)}`;

function monthName(
  locale: Locale,
  year: number,
  index: number,
  style: 'short' | 'long',
) {
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US',
    {
      month: style,
      timeZone: 'UTC',
    },
  ).format(new Date(Date.UTC(year, index, 1)));
}

export function HomeInsights(props: Props) {
  const { locale, copy, workspace, monthly } = props;
  const allPending =
    monthly !== null &&
    monthly.pendingCount > 0 &&
    BigInt(monthly.amountMinor) === 0n;
  const collections =
    monthly === null || allPending
      ? allPending
        ? copy.t['s90.dash.collections.conversionPending']
        : copy.t['s89.kpi.value.unavailable']
      : monthly.hasCollections
        ? formatMoneyMinor(monthly.amountMinor, 'EGP', locale)
        : copy.t['s89.kpi.value.empty'];
  const collectionsIsText =
    monthly === null || allPending || !monthly.hasCollections;
  const collectionsNumeric =
    !collectionsIsText && monthly
      ? (() => {
          const big = BigInt(monthly.amountMinor);
          return big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : null;
        })()
      : null;
  const collectionsNote =
    monthly && monthly.pendingCount > 0
      ? `${copy.t['s89.kpi.period.thisMonth']}${locale === 'ar' ? '، ' : ', '}${fill(copy.t['s90.dash.pending'], { count: formatCount(monthly.pendingCount, locale) })}`
      : copy.t['s89.kpi.period.thisMonth'];

  // Real, observed 6-month collections only; other KPI histories are not available.
  const collectionsSparkline = useMemo<StatsCardBarItem[] | undefined>(() => {
    const latest = props.years?.at(-1);
    if (!latest) return undefined;
    const slice = latest.months.slice(-6);
    const values = slice.map((m) => BigInt(m.amountMinor));
    const max = values.reduce((a, b) => (b > a ? b : a), 0n);
    if (max === 0n) return undefined;
    return slice.map((m, idx) => ({
      name: m.month,
      value: Number(((values[idx] ?? 0n) * 100n) / max),
      displayValue: formatMoneyMinor(m.amountMinor, 'EGP', locale),
    }));
  }, [props.years, locale]);

  return (
    <section
      aria-label={copy.s.summary}
      className="space-y-6"
      data-tour="wo-home-insights"
    >
      <div className="home-kpi-grid grid gap-4">
        <StatsCardAdapter
          as="static"
          title={copy.t['s89.kpi.collections']}
          icon={ChartNoAxesCombined}
          finalDisplay={collections}
          numericValue={collectionsNumeric}
          formatNumeric={(minor) =>
            formatMoneyMinor(String(minor), 'EGP', locale)
          }
          valueIsText={collectionsIsText}
          description={collectionsNote}
          chartData={collectionsSparkline}
          chartEmptyLabel={copy.s.noHistory}
          chartAriaLabel={copy.t['s90.dash.collections.trend']}
          className="col-span-2 @sm:col-span-6 @2xl:col-span-1"
        />
        <StatsCardAdapter
          as="static"
          title={copy.t['s89.kpi.clients']}
          icon={Users}
          finalDisplay={
            props.activeClients === null
              ? copy.t['s89.kpi.value.unavailable']
              : formatCount(props.activeClients, locale)
          }
          numericValue={props.activeClients}
          formatNumeric={(n) => formatCount(n, locale)}
          valueIsText={props.activeClients === null}
          description={copy.s.tabClients}
          chartEmptyLabel={copy.s.noHistory}
          className="col-span-1 @sm:col-span-2 @2xl:col-span-1"
        />
        <StatsCardAdapter
          as="link"
          href={ownerUrl('/workforce/check-ins', workspace)}
          title={copy.t['s89.kpi.checkinsReady']}
          icon={ClipboardCheck}
          finalDisplay={
            props.followUpsUnavailable
              ? copy.t['s89.kpi.value.unavailable']
              : formatCount(props.followUps, locale)
          }
          numericValue={props.followUpsUnavailable ? null : props.followUps}
          formatNumeric={(n) => formatCount(n, locale)}
          valueIsText={props.followUpsUnavailable}
          description={copy.t['s89.kpi.period.last30Days']}
          chartEmptyLabel={copy.s.noHistory}
          className="col-span-1 @sm:col-span-2 @2xl:col-span-1"
        />
        <PendingApprovalsCard
          count={props.approvals}
          workspace={workspace}
          locale={locale}
          copy={copy}
          canApprove={props.canApproveRegistrations}
        />
      </div>

      <div className="grid min-w-0 grid-cols-1 items-stretch gap-x-6 gap-y-6 @2xl:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]">
        <HomeHoverSurface className="h-full">
          <Card className="home-dashboard-card home-revenue-card h-full min-w-0">
            <CollectionsChart {...props} />
          </Card>
        </HomeHoverSurface>
        <HomeHoverSurface className="h-full">
          <Card className="home-dashboard-card h-full min-w-0">
            <ByPackageDonut
              locale={locale}
              title={copy.t['s90.dash.donut.title']}
              totalLabel={copy.t['s90.dash.donut.total']}
              amountLabel={copy.s.allTimeTotal}
              activeClients={props.activeClients}
              totalMinor={props.allTimeTotalMinor}
              pendingCount={props.allTimePending}
              available={props.packagesAvailable}
              emptyLabel={copy.s.chartEmptyPackages}
              unavailableLabel={copy.t['s90.dash.donut.unavailable']}
              conversionPendingLabel={fill(copy.t['s90.dash.donut.pending'], {
                count: formatCount(props.allTimePending, locale),
              })}
              segments={props.packages.map(({ id, label, value }) => ({
                id,
                label,
                value,
              }))}
              totalValue={props.activeClients ?? 0}
            />
          </Card>
        </HomeHoverSurface>
      </div>
    </section>
  );
}

function CollectionsChart({ locale, copy, years, monthly }: Props) {
  const available = years !== null;
  const list = years ?? [];
  const current = new Date().getFullYear();
  const defaultYear =
    list.find((entry) => entry.year === current)?.year ??
    list.at(-1)?.year ??
    current;
  const [year, setYear] = useState(defaultYear);
  const entry =
    list.find((candidate) => candidate.year === year) ?? list.at(-1);

  const months = useMemo(
    () => (entry?.months ?? []).map((m) => BigInt(m.amountMinor)),
    [entry],
  );
  const max = months.reduce((a, b) => (b > a ? b : a), 0n);
  const total = months.reduce((a, b) => a + b, 0n);
  const money = (minor: bigint) =>
    formatMoneyMinor(minor.toString(), 'EGP', locale);

  if (!available)
    return (
      <section aria-labelledby="home-revenue-title" className="min-w-0">
        <h2 id="home-revenue-title" className="home-section m-0">
          {copy.t['s89.kpi.collections']}
        </h2>
        <p className="home-body m-0 py-6 text-label-secondary">
          {copy.t['s90.dash.revenue.unavailable']}
        </p>
      </section>
    );
  if (!entry || (total === 0n && !monthly?.hasCollections && list.length === 0))
    return (
      <section aria-labelledby="home-revenue-title" className="min-w-0">
        <h2 id="home-revenue-title" className="home-section m-0">
          {copy.t['s89.kpi.collections']}
        </h2>
        <p className="home-body m-0 py-6 text-label-secondary">
          {copy.t['s90.dash.revenue.empty']}
        </p>
      </section>
    );

  const bars: MiniChartBar[] = months.map((value, index) => ({
    key: `${year}-${index}`,
    shortLabel: monthName(locale, year, index, 'short'),
    fullLabel: `${monthName(locale, year, index, 'long')} ${year}`,
    amountMinor: value,
    formattedValue: money(value),
  }));

  const yearControl =
    list.length <= 1 ? (
      <span className="home-body home-num rounded-full bg-fill-tertiary px-4 py-1.5 font-medium text-label">
        {entry.year}
      </span>
    ) : (
      <label className="home-body flex items-center gap-2 text-label-secondary">
        <span className="sr-only">{copy.t['s90.dash.revenue.selectYear']}</span>
        <select
          value={year}
          onChange={(event) => setYear(Number(event.target.value))}
          className="home-field min-h-[var(--control-lg)] cursor-pointer rounded-[var(--radius-lg)] border-0 bg-fill-tertiary px-3 text-label pointer-coarse:min-h-[var(--hit-min)]"
        >
          {list.map((candidate) => (
            <option key={candidate.year} value={candidate.year}>
              {candidate.year}
            </option>
          ))}
        </select>
      </label>
    );

  return (
    <section
      aria-labelledby="home-revenue-title"
      className="flex h-full min-w-0 flex-col"
    >
      <h2 id="home-revenue-title" className="home-chart-title m-0">
        {copy.t['s89.kpi.collections']}
      </h2>
      <div className="mt-4 flex flex-1 flex-col">
        <MiniChartAdapter
          key={year}
          totalLabel={fill(copy.s.monthlyTotal, { year: String(year) })}
          totalFormatted={money(total)}
          peakLabel={fill(copy.s.chartPeak, { amount: money(max) })}
          minHeightNote={copy.s.chartMinHeightNote}
          chartAriaLabel={copy.t['s90.dash.revenue.chart']}
          tableCaption={copy.s.chartTable}
          monthColLabel={copy.s.month}
          valueColLabel={copy.s.collected}
          bars={bars}
          headerRight={yearControl}
          footerNote={
            entry.pendingCount > 0 ? (
              <p className="home-body m-0 text-label-secondary">
                {fill(copy.t['s90.dash.revenue.pending'], {
                  count: formatCount(entry.pendingCount, locale),
                })}
              </p>
            ) : null
          }
        />
      </div>
    </section>
  );
}
