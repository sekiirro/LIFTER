'use client';

/*
 * WO Revenue (P13W, W9 rebuild from scratch): flat page. Header, C35 section tabs (Overview / Commissions), then either
 * the overview (C42 period select, C28 two-value strip, C56 chart, C55 package rows, C55 unpaid installment rows + C33 due badge,
 * C42 dots) or the monthly commission report (C42 month select + prev/next, C55 rows). Data, windows and rules are unchanged.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  Layers,
  Receipt,
} from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import {
  cairoDayEnd,
  formatDay,
} from '../../lib/registration-approval/cairo-date';
import type {
  CurrencySeries,
  InstallmentRow,
  Money,
  PackageBreakdownRow,
} from '../../lib/revenue/model';
import { monthOptions, shiftMonth } from '../../lib/revenue/model';
import { StatsCardAdapter } from '../home/StatsCardAdapter';
import { HomeHoverSurface } from '../home/HomeHoverSurface';
import '../home/home.css';
import { Alert } from '../ui/Alert';
import { AnimatedNavTabs } from '../ui/AnimatedNavTabs';
import { ExpiringBadge } from '../ui/ExpiringBadge';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '../ui/Item';
import { Select } from '../ui/Select';
import { CollectionsChart } from './CollectionsChart';
import { PackageDistribution } from './PackageDistribution';
import './revenue-view.css';
import {
  MoneyList,
  PageHeader,
  Pager,
  SectionTitle,
  fillText,
  moneyText,
  usePaged,
} from './common';

export type RevenuePeriodId = 'month' | '7' | '30' | '90';

export type RevenueViewData = {
  workspaceId: string;
  tab: 'overview' | 'commissions';
  period: RevenuePeriodId;
  month: string;
  currentMonth: string;
  /** null = the collections reader failed (retry), never partial totals. */
  collections: null | {
    totals: Money[];
    series: CurrencySeries[];
    packages: (PackageBreakdownRow & { label: string })[];
  };
  /** null = the installments reader failed. */
  installments: null | {
    totals: Money[];
    count: number;
    rows: InstallmentRow[];
  };
  commissions: null | {
    totals: Money[];
    rows: { id: string; label: string; amounts: Money[]; pending: number }[];
  };
};

const STRIP =
  'grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-x-4 gap-y-4';

/** One C28 stat card per currency (settled server value immediately per AR-P13W-7), or a single static card when empty or unavailable. */
function MoneyCards({
  title,
  note,
  noteOf,
  amounts,
  failed,
  href,
  onSelectCurrency,
  locale,
}: {
  title: string;
  note?: string;
  noteOf?: (amount: Money) => string;
  amounts: readonly Money[];
  failed: boolean;
  href?: string;
  onSelectCurrency?: (currency: string) => void;
  locale: Locale;
}) {
  const m = getMessages(locale);
  if (failed || amounts.length === 0)
    return (
      <StatsCardAdapter
        as="static"
        title={title}
        finalDisplay={failed ? m['s93.rev.unavailable'] : m['s93.rev.none']}
        valueIsText
        description={note}
      />
    );
  return (
    <>
      {amounts.map((amount) => {
        const cardTitle =
          amounts.length > 1 ? `${title} · ${amount.currency}` : title;
        const display = moneyText(amount.amountMinor, amount.currency, locale);
        const desc = noteOf ? noteOf(amount) : note;
        if (onSelectCurrency) {
          return (
            <StatsCardAdapter
              key={amount.currency}
              as="button"
              onClick={() => onSelectCurrency(amount.currency)}
              title={cardTitle}
              finalDisplay={display}
              description={desc}
            />
          );
        }
        if (href) {
          return (
            <StatsCardAdapter
              key={amount.currency}
              as="link"
              href={href}
              title={cardTitle}
              finalDisplay={display}
              description={desc}
            />
          );
        }
        return (
          <StatsCardAdapter
            key={amount.currency}
            as="static"
            title={cardTitle}
            finalDisplay={display}
            description={desc}
          />
        );
      })}
    </>
  );
}

const PERIODS: RevenuePeriodId[] = ['month', '7', '30', '90'];
const PAGE_SIZE = 8;

function url(
  workspaceId: string,
  params: Record<string, string | undefined>,
): string {
  const query = new URLSearchParams({ workspace: workspaceId });
  for (const [key, value] of Object.entries(params))
    if (value !== undefined) query.set(key, value);
  return `/revenue?${query.toString()}`;
}

function RetryNotice({
  href,
  label,
  retry,
}: {
  href: string;
  label: string;
  retry: string;
}) {
  return (
    <div className="grid justify-items-start gap-2">
      <Alert tone="error" title={label} />
      <Link
        href={href}
        className="inline-flex min-h-11 items-center text-subheadline font-medium text-[var(--tint-text)]"
      >
        {retry}
      </Link>
    </div>
  );
}

export function RevenueView({
  data,
  locale,
  workspaceName,
}: {
  data: RevenueViewData;
  locale: Locale;
  workspaceName: string | null;
}) {
  const { locale: activeLocale } = useLocaleMessages(locale);
  const m = getMessages(activeLocale);
  const router = useRouter();
  const dir = activeLocale === 'ar' ? 'rtl' : 'ltr';
  const go = (href: string) => router.push(href, { scroll: false });
  const body =
    data.tab === 'overview' ? (
      <Overview data={data} locale={activeLocale} />
    ) : (
      <Commissions data={data} locale={activeLocale} />
    );
  return (
    <main className="mx-auto flex w-full min-w-0 max-w-[var(--content-width)] flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
      <PageHeader
        icon={<ChartNoAxesCombined />}
        title={m['wo.revenue']}
        subtitle={
          <>
            {workspaceName ? (
              <>
                <bdi className="font-medium text-label">{workspaceName}</bdi>
                {' · '}
              </>
            ) : null}
            {m['s93.rev.subtitle']}
          </>
        }
        actions={
          data.tab === 'overview' ? (
            <div className="min-w-[11rem]">
              <Select
                label={m['s93.rev.period']}
                closeLabel={m['auth.close']}
                dir={dir}
                value={data.period}
                onChange={(value) =>
                  go(url(data.workspaceId, { period: value }))
                }
                data={PERIODS.map((value) => ({
                  value,
                  label:
                    m[
                      value === 'month'
                        ? 's93.rev.periodMonth'
                        : (`s93.rev.period${value}` as const)
                    ],
                }))}
              />
            </div>
          ) : null
        }
      />
      <AnimatedNavTabs
        dir={dir}
        label={m['s93.rev.sections']}
        value={data.tab}
        onValueChange={(value) =>
          go(
            value === 'commissions'
              ? url(data.workspaceId, { tab: 'reports', month: data.month })
              : url(data.workspaceId, { period: data.period }),
          )
        }
        items={[
          { id: 'overview', label: m['s93.rev.tabOverview'] },
          { id: 'commissions', label: m['s93.rev.tabCommissions'] },
        ]}
        panelContent={body}
        panelClassName="pt-6"
      />
    </main>
  );
}

function Overview({ data, locale }: { data: RevenueViewData; locale: Locale }) {
  const m = getMessages(locale);
  const retryHref = url(data.workspaceId, { period: data.period });
  const collected = data.collections?.totals ?? [];
  const series = data.collections?.series ?? [];
  const [selectedCurrency, setSelectedCurrency] = useState(
    series[0]?.currency ?? '',
  );
  const countNote = (count: number) =>
    count === 0
      ? m['s93.rev.outstandingNone']
      : count === 1
        ? m['s93.rev.outstandingNoteOne']
        : fillText(m['s93.rev.outstandingNote'], { count });
  const outstandingNote = data.installments
    ? countNote(data.installments.count)
    : m['s93.rev.unavailable'];
  const longest = series[0]?.days.length ?? 0;
  const hasChart = series.length > 0 && longest >= 2;
  const selectChartCurrency = (currency: string) => {
    setSelectedCurrency(currency);
    document
      .getElementById('collections-chart')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section
        aria-label={m['s93.rev.collected']}
        className={`${STRIP} items-stretch`}
      >
        <MoneyCards
          title={m['s93.rev.collected']}
          note={m['s93.rev.collectedNote']}
          amounts={collected}
          failed={data.collections === null}
          onSelectCurrency={hasChart ? selectChartCurrency : undefined}
          locale={locale}
        />
        <MoneyCards
          title={m['s93.rev.outstanding']}
          note={outstandingNote}
          noteOf={(amount) => countNote(amount.count ?? 0)}
          amounts={data.installments?.totals ?? []}
          failed={data.installments === null}
          href={
            data.installments && data.installments.totals.length > 0
              ? `/payments?workspace=${data.workspaceId}`
              : undefined
          }
          locale={locale}
        />
      </section>

      <div className="rev-analysis-grid">
        <HomeHoverSurface>
          <section
            aria-label={m['s93.rev.chartTitle']}
            className="min-w-0 rounded-2xl border border-separator bg-grouped-secondary p-4 sm:p-6"
          >
            {data.collections === null ? (
              <RetryNotice
                href={retryHref}
                label={m['s93.rev.retry']}
                retry={m['packages.retry']}
              />
            ) : (
              <CollectionsChart
                series={series}
                locale={locale}
                empty={!hasChart}
                currency={selectedCurrency}
                onCurrencyChange={setSelectedCurrency}
                emptyLabel={
                  series.length === 0
                    ? m['s93.rev.chartEmpty']
                    : m['s93.rev.chartShort']
                }
              />
            )}
          </section>
        </HomeHoverSurface>

        {data.collections && data.collections.packages.length > 0 ? (
          <HomeHoverSurface>
            <PackageDistribution
              rows={data.collections.packages}
              totals={collected}
              locale={locale}
            />
          </HomeHoverSurface>
        ) : null}
      </div>

      <UnpaidRows data={data} locale={locale} retryHref={retryHref} />
    </div>
  );
}

function UnpaidRows({
  data,
  locale,
  retryHref,
}: {
  data: RevenueViewData;
  locale: Locale;
  retryHref: string;
}) {
  const m = getMessages(locale);
  const rows = useMemo(
    () => data.installments?.rows ?? [],
    [data.installments],
  );
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'overdue' | 'upcoming' | 'no-date'
  >('all');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const currencies = [...new Set(rows.map((row) => row.currency))].sort();
  const filtered = rows.filter((row) => {
    const matchesCurrency =
      currencyFilter === 'all' || row.currency === currencyFilter;
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'no-date' && row.due_on === null) ||
      (statusFilter === 'overdue' &&
        row.due_on !== null &&
        row.due_on < today) ||
      (statusFilter === 'upcoming' &&
        row.due_on !== null &&
        row.due_on >= today);
    return matchesCurrency && matchesStatus;
  });
  const paged = usePaged(filtered, PAGE_SIZE);
  return (
    <section
      aria-labelledby="rev-unpaid"
      className="grid min-w-0 gap-4 rounded-2xl border border-separator bg-grouped-secondary p-4 sm:p-6"
    >
      <SectionTitle
        id="rev-unpaid"
        aside={
          <Link
            href={`/payments?workspace=${data.workspaceId}`}
            className="inline-flex min-h-11 items-center text-subheadline font-medium text-[var(--tint-text)]"
          >
            {m['s93.rev.openPayments']}
          </Link>
        }
      >
        {m['s93.rev.unpaidTitle']}
      </SectionTitle>
      {data.installments === null ? (
        <RetryNotice
          href={retryHref}
          label={m['s93.rev.retry']}
          retry={m['packages.retry']}
        />
      ) : rows.length === 0 ? (
        <p className="m-0 py-2 text-subheadline text-label-secondary">
          {m['s93.rev.unpaidEmpty']}
        </p>
      ) : (
        <>
          <div className="rev-installment-filters">
            <Select
              label={m['s93.rev.statusFilter']}
              closeLabel={m['auth.close']}
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
              value={statusFilter}
              onChange={(value) =>
                setStatusFilter(value as typeof statusFilter)
              }
              data={[
                { value: 'all', label: m['s93.rev.filterAll'] },
                { value: 'overdue', label: m['s93.rev.filterOverdue'] },
                { value: 'upcoming', label: m['s93.rev.filterUpcoming'] },
                { value: 'no-date', label: m['s93.rev.filterNoDate'] },
              ]}
            />
            <Select
              label={m['s93.rev.currencyFilter']}
              closeLabel={m['auth.close']}
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
              value={currencyFilter}
              onChange={setCurrencyFilter}
              data={[
                { value: 'all', label: m['s93.rev.filterAllCurrencies'] },
                ...currencies.map((currency) => ({
                  value: currency,
                  label: currency,
                })),
              ]}
            />
            <span className="text-footnote text-label-secondary" role="status">
              {filtered.length === 1
                ? m['s93.rev.filterCountOne']
                : fillText(m['s93.rev.filterCount'], {
                    count: filtered.length,
                  })}
            </span>
          </div>
          {filtered.length === 0 ? (
            <p className="m-0 py-2 text-subheadline text-label-secondary">
              {m['s93.rev.filterEmpty']}
            </p>
          ) : (
            <>
              <ItemGroup aria-labelledby="rev-unpaid">
                {paged.visible.map((row) => (
                  <li key={row.installment_id} className="list-none">
                    <Item
                      asChild
                      className="justify-between hover:bg-fill-quaternary"
                    >
                      <Link
                        href={`/payments/${row.subscription_id}?workspace=${data.workspaceId}&client=${row.client_id}`}
                        data-installment-id={row.installment_id}
                        className="text-inherit no-underline"
                      >
                        <ItemMedia variant="icon" aria-hidden>
                          <Receipt />
                        </ItemMedia>
                        <ItemContent>
                          <ItemTitle>
                            <bdi className="[overflow-wrap:anywhere]">
                              {row.client_name ?? m['reports.column.client']}
                            </bdi>
                          </ItemTitle>
                          <ItemDescription>
                            {row.due_on ? (
                              <ExpiringBadge
                                expiresAt={cairoDayEnd(row.due_on)}
                                label={fillText(m['s93.rev.dueOn'], {
                                  date: formatDay(row.due_on, locale),
                                })}
                                expiredLabel={m['s93.rev.pastDue']}
                                locale={locale}
                              />
                            ) : (
                              m['s93.rev.noDue']
                            )}
                          </ItemDescription>
                        </ItemContent>
                        <ItemActions className="shrink-0 text-body font-semibold text-label">
                          <bdi className="tabular-nums">
                            {moneyText(
                              row.remaining_minor,
                              row.currency,
                              locale,
                            )}
                          </bdi>
                          <ChevronRight
                            aria-hidden
                            className="size-4 text-label-tertiary rtl:-scale-x-100"
                          />
                        </ItemActions>
                      </Link>
                    </Item>
                  </li>
                ))}
              </ItemGroup>
              <Pager
                total={paged.total}
                page={paged.page}
                onPageChange={paged.setPage}
                label={m['s93.rev.unpaidTitle']}
                locale={locale}
                m={m}
              />
            </>
          )}
        </>
      )}
    </section>
  );
}

function Commissions({
  data,
  locale,
}: {
  data: RevenueViewData;
  locale: Locale;
}) {
  const m = getMessages(locale);
  const router = useRouter();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const href = (month: string) =>
    url(data.workspaceId, { tab: 'reports', month });
  const months = monthOptions(data.currentMonth, data.month);
  const fmt = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
    {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    },
  );
  const label = (month: string) =>
    fmt.format(new Date(`${month}-01T12:00:00Z`));
  const canNext = data.month < data.currentMonth;
  const paged = usePaged(data.commissions?.rows ?? [], PAGE_SIZE);
  const pendingTotal = (data.commissions?.rows ?? []).reduce(
    (sum, row) => sum + row.pending,
    0,
  );
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={href(shiftMonth(data.month, -1))}
          scroll={false}
          aria-label={m['reports.previousMonth']}
          className="inline-flex size-11 items-center justify-center rounded-lg text-label hover:bg-fill-tertiary"
        >
          <ChevronLeft aria-hidden className="size-5 rtl:-scale-x-100" />
        </Link>
        <div className="min-w-[13rem]">
          <Select
            label={m['s93.rev.month']}
            closeLabel={m['auth.close']}
            dir={dir}
            value={data.month}
            onChange={(value) => router.push(href(value), { scroll: false })}
            data={months.map((month) => ({
              value: month,
              label: label(month),
            }))}
          />
        </div>
        {canNext ? (
          <Link
            href={href(shiftMonth(data.month, 1))}
            scroll={false}
            aria-label={m['reports.nextMonth']}
            className="inline-flex size-11 items-center justify-center rounded-lg text-label hover:bg-fill-tertiary"
          >
            <ChevronRight aria-hidden className="size-5 rtl:-scale-x-100" />
          </Link>
        ) : (
          <span aria-hidden className="size-11" />
        )}
      </div>
      {data.commissions === null ? (
        <RetryNotice
          href={href(data.month)}
          label={m['s93.rev.retry']}
          retry={m['packages.retry']}
        />
      ) : (
        <>
          <section
            aria-label={fillText(m['s93.rev.commissionTotal'], {
              month: label(data.month),
            })}
            className={STRIP}
          >
            <MoneyCards
              title={fillText(m['s93.rev.commissionTotal'], {
                month: label(data.month),
              })}
              note={
                data.commissions.totals.length > 0
                  ? m['s93.rev.commissionNote']
                  : undefined
              }
              amounts={data.commissions.totals}
              failed={false}
              locale={locale}
            />
          </section>
          {pendingTotal > 0 ? (
            <p className="m-0 text-footnote text-label-secondary">
              {fillText(m['s93.rev.pendingRatesBanner'], {
                count: pendingTotal,
              })}
            </p>
          ) : null}
          {data.commissions.rows.length === 0 ? (
            <p className="m-0 py-2 text-subheadline text-label-secondary">
              {fillText(m['s93.rev.commissionEmpty'], {
                month: label(data.month),
              })}
            </p>
          ) : (
            <section aria-labelledby="rev-commissions" className="grid gap-2">
              <SectionTitle id="rev-commissions">
                {m['s93.rev.breakdownTitle']}
              </SectionTitle>
              <ItemGroup aria-labelledby="rev-commissions">
                {paged.visible.map((row) => (
                  <Item key={row.id} className="justify-between">
                    <ItemMedia variant="icon" aria-hidden>
                      <Layers />
                    </ItemMedia>
                    <ItemContent>
                      <ItemTitle>
                        <bdi>{row.label}</bdi>
                      </ItemTitle>
                      {row.pending > 0 ? (
                        <ItemDescription>
                          {fillText(m['s93.rev.pendingRates'], {
                            count: row.pending,
                          })}
                        </ItemDescription>
                      ) : null}
                    </ItemContent>
                    <ItemActions className="shrink-0 text-body font-semibold text-label">
                      <MoneyList amounts={row.amounts} locale={locale} />
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
              <Pager
                total={paged.total}
                page={paged.page}
                onPageChange={paged.setPage}
                label={m['s93.rev.breakdownTitle']}
                locale={locale}
                m={m}
              />
            </section>
          )}
        </>
      )}
    </div>
  );
}
