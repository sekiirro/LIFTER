'use client';

/*
 * P19W /reports (WO + PO, inside the WO shell). W9 from-scratch rebuild: header + one filter row, then reports grouped by
 * category (Platform, Payments, Data) as flat list rows (C55 Item rows, not cards). Empty sections keep their header and say
 * "No data for this range". Selects = C42, errors = C16 alert, export = ExportSection (C41 / beUI badge / C09).
 * Functionality is unchanged: filters navigate via the URL, drill-down is PO-only, money stays exact minor units.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type ReactNode } from 'react';
import { Button } from '../../../components/ds/Button';
import { AlertNotification } from '../../../components/ui/AlertNotification';
import { Bidi } from '../../../components/ui/Bidi';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemGroup,
  ItemTitle,
} from '../../../components/ui/Item';
import { LoadMore } from '../../../components/priorities/LoadMore';
import { Select } from '../../../components/ui/Select';
import { cairoDate } from '../../../lib/time/cairo-calendar';
import { formatMinorUnits } from '../../../lib/packages/money';
import type { Messages } from '../../../lib/i18n';
import { ExportSection } from './ExportSection';

export type ReportPackage = {
  id: string;
  market: string | null;
  type: string | null;
};
type Collection = {
  id: string;
  package: ReportPackage | null;
  clientName: string | null;
  recordedAt: string;
  amountMinor: string;
  currency: string;
  convertedEgpExact: string | null;
};
type Commission = {
  package: ReportPackage | null;
  byCurrency: Record<string, string>;
  convertedEgpExact: string | null;
  pendingRateCount: number;
};
type Installment = {
  id: string;
  package: ReportPackage | null;
  clientName: string | null;
  dueOn: string | null;
  amountMinor: string;
  paidMinor: string;
  remainingMinor: string;
  currency: string;
  isInstallmentClient: boolean;
};

export type ReportsData = {
  collections:
    | {
        status: 'ok';
        rows: Collection[];
        totalConvertedEgpMinor: string;
        pendingEventIds: string[];
      }
    | { status: 'error' };
  commissions: { status: 'ok'; rows: Commission[] } | { status: 'error' };
  installments: { status: 'ok'; rows: Installment[] } | { status: 'error' };
};

export type DrilldownSourceRow = {
  id: string;
  recordedAt: string;
  package: ReportPackage | null;
  clientName: string | null;
  kind:
    | 'collection'
    | 'correction_reversal'
    | 'refund'
    | 'client_count'
    | 'subscription_count'
    | 'commission'
    | 'installment';
  status: string;
  amountMinor?: string | null;
  currency?: string | null;
  convertedEgpExact: string | null;
  commissionMinor?: string | null;
  dueOn?: string | null;
  paidMinor?: string | null;
  remainingMinor?: string | null;
  pendingRates?: number;
};

export type PlatformData = {
  status: 'ok' | 'empty' | 'error';
  period: string;
  breakdown: 'month' | 'package';
  totals: {
    revenueConvertedEgpMinor: string;
    subscriptionCount: number;
    clientCount: number;
    pendingFxCount?: number;
  };
  workspaceAggregates: {
    workspaceId: string;
    workspaceName: string;
    revenueConvertedEgpMinor: string;
    subscriptionCount: number;
    clientCount: number;
    pendingFxCount?: number;
  }[];
  breakdowns: {
    key: string;
    label: string;
    package?: ReportPackage | null;
    revenueConvertedEgpMinor: string;
    subscriptionCount: number;
    clientCount: number;
    pendingFxCount?: number;
  }[];
};

export type DrilldownData = {
  status: 'ok' | 'empty' | 'error';
  workspaceId: string;
  workspaceName: string;
  rows: DrilldownSourceRow[];
  totals: {
    revenueConvertedEgpMinor: string;
    subscriptionCount: number;
    clientCount: number;
    pendingFxCount?: number;
  };
  hasMore?: boolean;
  nextCursor?: { recorded_at: string; event_id: string } | null;
  currentCursor?: { recorded_at: string; event_id: string } | null;
  cursorHistory?: ({ recorded_at: string; event_id: string } | null)[];
};

export function packageLabel(item: ReportPackage | null, locale: 'ar' | 'en') {
  if (!item) return '—';
  const markets: Record<string, { en: string; ar: string }> = {
    Egypt: { en: 'Egypt', ar: 'مصر' },
    International: { en: 'International', ar: 'دولي' },
  };
  const types: Record<string, { en: string; ar: string }> = {
    Promotional: { en: 'Promotional', ar: 'وقت العـروض' },
    'Year-Round': { en: 'Year-Round', ar: 'طول السنـة' },
    'Year-round': { en: 'Year-Round', ar: 'طول السنـة' },
  };
  const market = item.market ? markets[item.market]?.[locale] : undefined;
  const type = item.type ? types[item.type]?.[locale] : undefined;
  return market && type ? `${market} · ${type}` : '—';
}

function formatCount(value: number, locale: 'ar' | 'en'): string {
  return new Intl.NumberFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
  ).format(value);
}

export function kindLabel(kind: string, m: Messages): string {
  switch (kind) {
    case 'collection':
      return m['reports.section.collections'];
    case 'correction_reversal':
      return m['workforce.payroll.input.category.correction'];
    case 'refund':
      return m['staff.clientDirectory.subscriptionStatus.refunded'];
    case 'client_count':
      return m['reports.metric.clients'];
    case 'subscription_count':
      return m['reports.metric.subscriptions'];
    default:
      return '—';
  }
}

const drilldownStatusKeys: Partial<Record<string, keyof Messages>> = {
  completed: 'reports.drilldown.status.completed',
};

function drilldownStatusLabel(status: string, m: Messages) {
  if (!Object.hasOwn(drilldownStatusKeys, status)) return null;
  const key = drilldownStatusKeys[status];
  return key ? m[key] : null;
}

function exactAmount(value: string, currency: string, locale: 'ar' | 'en') {
  if (value === '0') {
    const numberLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en';
    const places =
      new Intl.NumberFormat('en', {
        style: 'currency',
        currency,
      }).resolvedOptions().maximumFractionDigits ?? 2;
    const integer = new Intl.NumberFormat(numberLocale, {
      maximumFractionDigits: 0,
    }).format(0n);
    const separator =
      new Intl.NumberFormat(numberLocale)
        .formatToParts(1.1)
        .find((part) => part.type === 'decimal')?.value ?? '.';
    const zeros = '0'.repeat(places);
    const amount = `${integer}${places ? `${separator}${zeros}` : ''} ${currency}`;
    return locale === 'ar' ? `⁨${amount}⁩` : amount;
  }
  const isNegative = value.startsWith('-');
  const absValue = isNegative ? value.slice(1) : value;
  const formatted = formatMinorUnits(absValue, currency, locale);
  if (isNegative) {
    return locale === 'ar'
      ? `⁨−${formatted.replace(/^[⁨⁩]/g, '')}⁩`
      : `−${formatted}`;
  }
  return formatted;
}

function exactConvertedAmount(value: string, locale: 'ar' | 'en') {
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) return '—';
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const [whole = '0', fraction = ''] = unsigned.split('.');
  const digitsOnly = `${whole}${fraction}`.replace(/^0+(?=\d)/, '');
  const decimalPlaces = fraction.length + 2;
  const padded = digitsOnly.padStart(decimalPlaces + 1, '0');
  const majorWhole = padded.slice(0, -decimalPlaces) || '0';
  const majorFraction = padded
    .slice(-decimalPlaces)
    .replace(/0+$/, '')
    .padEnd(2, '0');
  const numberLocale = locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en';
  const integer = new Intl.NumberFormat(numberLocale, {
    maximumFractionDigits: 0,
  }).format(BigInt(majorWhole));
  const decimal =
    new Intl.NumberFormat(numberLocale)
      .formatToParts(1.1)
      .find((part) => part.type === 'decimal')?.value ?? '.';
  return `${negative ? '−' : ''}${integer}${decimal}${majorFraction} EGP`;
}

function Pending({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-orange-tinted px-2 py-0.5 text-footnote font-medium text-orange-text">
      {children}
    </span>
  );
}

function AmountOrPending({
  amountMinor,
  pendingFxCount,
  locale,
  pendingLabel,
}: {
  amountMinor: string | null | undefined;
  pendingFxCount?: number;
  locale: 'ar' | 'en';
  pendingLabel: string;
}) {
  const pending = pendingFxCount ?? 0;
  if (pending > 0 && (amountMinor === '0' || amountMinor == null)) {
    return <Pending>{pendingLabel}</Pending>;
  }
  return (
    <>
      <Bidi>{exactConvertedAmount(amountMinor ?? '0', locale)}</Bidi>
      {pending > 0 && (
        <>
          {' '}
          <Pending>{pendingLabel}</Pending>
        </>
      )}
    </>
  );
}

function nextMonth(month: string, offset: number) {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year!, number! - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** One labelled value inside a report row: small label above, value below. Real <dt>/<dd> so labels are announced. */
function Fact({
  label,
  children,
  strong = false,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-0.5">
      <dt className="text-footnote text-label-secondary">{label}</dt>
      <dd
        className={
          strong
            ? 'm-0 min-w-0 break-words text-body font-semibold tabular-nums text-label'
            : 'm-0 min-w-0 break-words text-subheadline tabular-nums text-label'
        }
      >
        {children}
      </dd>
    </div>
  );
}

function FactList({ children }: { children: ReactNode }) {
  return (
    <dl className="m-0 grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-x-4 gap-y-2.5">
      {children}
    </dl>
  );
}

function ReportRow({
  title,
  badge,
  action,
  children,
}: {
  title: ReactNode;
  badge?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Item
      className="items-start gap-x-4 gap-y-2.5 border-0 border-b border-separator-opaque px-0 py-4 last:border-b-0"
      data-report-row=""
    >
      <ItemContent className="basis-full gap-2.5">
        <ItemTitle>
          <span className="min-w-0 break-words">{title}</span>
          {badge}
        </ItemTitle>
        {children}
      </ItemContent>
      {action ? <ItemActions className="w-full">{action}</ItemActions> : null}
    </Item>
  );
}

const REVEAL_PAGE = 10;

/** Flat list that reveals REVEAL_PAGE rows at a time (C52 Load More). All rows stay in the data; this only limits the DOM/scroll. */
function Revealed<T>({
  items,
  render,
  labels,
}: {
  items: readonly T[];
  render: (item: T, index: number) => ReactNode;
  labels: { idle: string; loading: string; error: string; end: string };
}) {
  const [visible, setVisible] = useState(REVEAL_PAGE);
  const hasMore = visible < items.length;
  return (
    <>
      <ItemGroup>{items.slice(0, visible).map(render)}</ItemGroup>
      {hasMore ? (
        <div className="border-t border-separator-opaque py-2">
          <LoadMore
            auto={false}
            hasMore={hasMore}
            labels={{
              ...labels,
              idle: `${labels.idle} (${items.length - visible})`,
            }}
            onLoad={() => {
              setVisible((count) => count + REVEAL_PAGE);
              return visible + REVEAL_PAGE < items.length;
            }}
          />
        </div>
      ) : null}
    </>
  );
}

function ReportSection({
  id,
  title,
  help,
  count,
  action,
  children,
}: {
  id: string;
  title: string;
  help?: string;
  count?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="grid gap-1"
      data-report-section={id}
    >
      <header className="flex items-end justify-between gap-4 pb-2">
        <div className="grid min-w-0 gap-0.5">
          <h2 id={id} className="m-0 text-title-3 font-semibold text-label">
            {title}
          </h2>
          {help ? (
            <p className="m-0 text-subheadline text-label-secondary">{help}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {count ? (
            <span className="text-footnote text-label-secondary tabular-nums">
              {count}
            </span>
          ) : null}
          {action}
        </div>
      </header>
      <div className="border-t border-separator-opaque">{children}</div>
    </section>
  );
}

function NoData({ children }: { children: ReactNode }) {
  return (
    <p
      className="m-0 py-6 text-subheadline text-label-secondary"
      data-no-data=""
    >
      {children}
    </p>
  );
}

function CategoryHeading({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 text-footnote font-semibold uppercase tracking-wide text-label-secondary">
      {children}
    </p>
  );
}

function SectionError({
  title,
  description,
  retryLabel,
  onRetry,
}: {
  title: string;
  description?: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <div className="grid justify-items-start gap-3 py-4">
      <AlertNotification tone="error" title={title} dismissible={false}>
        {description}
      </AlertNotification>
      <Button variant="gray" onClick={onRetry} data-testid="retry-button">
        {retryLabel}
      </Button>
    </div>
  );
}

export function ReportsView({
  locale,
  month,
  workspaceId,
  workspaces,
  data,
  totalConvertedEgp,
  role = 'platform_owner',
  messages: m,
  breakdown = 'month',
  platformData,
  drilldownData,
}: {
  locale: 'ar' | 'en';
  month: string;
  workspaceId: string;
  workspaces: { id: string; name: string }[];
  data: ReportsData;
  totalConvertedEgp: string | null;
  role?: string | null;
  messages: Messages;
  breakdown?: 'month' | 'package';
  platformData?: PlatformData | null;
  drilldownData?: DrilldownData | null;
}) {
  const router = useRouter();
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const isPlatformOwner = role === 'platform_owner';
  const pendingCount =
    data.collections.status === 'ok'
      ? data.collections.pendingEventIds.length
      : 0;
  const packageNames = useMemo(
    () => (item: ReportPackage | null) => packageLabel(item, locale),
    [locale],
  );
  const monthOptions = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
      { month: 'long', year: 'numeric', timeZone: 'UTC' },
    );
    return Array.from({ length: 25 }, (_, index) => {
      const value = nextMonth(month, index - 12);
      const [year, number] = value.split('-').map(Number);
      return {
        value,
        label: formatter.format(new Date(Date.UTC(year!, number! - 1, 1))),
      };
    });
  }, [locale, month]);

  function navigate(next: {
    month?: string;
    workspace?: string;
    breakdown?: string;
    drilldown?: string;
    cursor?: { recorded_at: string; event_id: string } | null;
    cursorHistory?: ({ recorded_at: string; event_id: string } | null)[];
  }) {
    const query = new URLSearchParams();
    query.set('month', next.month !== undefined ? next.month : month);
    const ws = next.workspace !== undefined ? next.workspace : workspaceId;
    if (ws) query.set('workspace', ws);
    const bd =
      next.breakdown !== undefined ? next.breakdown : (breakdown ?? 'month');
    if (bd && bd !== 'month') query.set('breakdown', bd);
    if (next.drilldown !== undefined) {
      if (next.drilldown) query.set('drilldown', next.drilldown);
    } else if (drilldownData?.workspaceId) {
      query.set('drilldown', drilldownData.workspaceId);
    }
    if (next.cursor !== undefined) {
      if (next.cursor) {
        query.set('cursor_recorded_at', next.cursor.recorded_at);
        query.set('cursor_event_id', next.cursor.event_id);
      }
    } else if (drilldownData?.currentCursor && next.drilldown === undefined) {
      query.set('cursor_recorded_at', drilldownData.currentCursor.recorded_at);
      query.set('cursor_event_id', drilldownData.currentCursor.event_id);
    }
    if (next.cursorHistory !== undefined) {
      if (next.cursorHistory.length > 0) {
        query.set('cursor_history', JSON.stringify(next.cursorHistory));
      }
    } else if (
      drilldownData?.cursorHistory &&
      drilldownData.cursorHistory.length > 0 &&
      next.drilldown === undefined
    ) {
      query.set('cursor_history', JSON.stringify(drilldownData.cursorHistory));
    }
    router.push(`/reports?${query.toString()}`);
  }

  const currentCursor = drilldownData?.currentCursor ?? null;
  const cursorHistory = drilldownData?.cursorHistory ?? [];
  const hasPrevious = cursorHistory.length > 0;
  const hasNext = Boolean(drilldownData?.hasMore && drilldownData?.nextCursor);

  function handleNextPage() {
    if (!drilldownData?.nextCursor || !drilldownData.hasMore) return;
    navigate({
      cursor: drilldownData.nextCursor,
      cursorHistory: [...cursorHistory, currentCursor],
    });
  }

  function handlePreviousPage() {
    if (cursorHistory.length === 0) return;
    navigate({
      cursor: cursorHistory[cursorHistory.length - 1],
      cursorHistory: cursorHistory.slice(0, -1),
    });
  }

  const columns = {
    date: m['reports.column.date'],
    package: m['reports.column.package'],
    client: m['reports.column.client'],
    amount: m['reports.column.amount'],
    currency: m['reports.column.currency'],
    converted: m['reports.column.convertedEgp'],
    commission: m['reports.column.commission'],
    pending: m['reports.column.pendingRates'],
    due: m['reports.column.dueOn'],
    paid: m['reports.column.paid'],
    remaining: m['reports.column.remaining'],
    kind: m['reports.column.kind'],
    status: m['reports.column.status'],
  };
  const convertedOrPending = (value: string | null) =>
    value === null ? (
      <Pending>{m['reports.statusPendingRate']}</Pending>
    ) : (
      <Bidi>{exactConvertedAmount(value, locale)}</Bidi>
    );
  const revealLabels = {
    idle: m['s93.rep.showMore'],
    loading: m['button.loading'],
    error: m['states.retry'],
    end: m['s93.rep.allShown'],
  };
  const rowsLabel = (count: number) =>
    m['s93.rep.rows'].replace('{count}', formatCount(count, locale));
  const retryHere = () => navigate({});
  const retryDrilldown = () =>
    navigate({ drilldown: drilldownData?.workspaceId ?? '' });

  return (
    <main
      className="mx-auto grid w-full max-w-5xl min-w-0 gap-8 px-4 pt-6 pb-24 sm:px-6 md:pb-10"
      lang={locale}
      dir={dir}
      data-reports-page=""
    >
      <header className="grid gap-1">
        <h1 className="m-0 text-title-1 text-label">{m['reports.title']}</h1>
        <p className="m-0 text-subheadline text-label-secondary">
          {m['s93.rep.subtitle']}
        </p>
      </header>

      <section
        aria-label={m['s93.rep.filters']}
        className="flex flex-wrap items-end gap-x-3 gap-y-3 border-b border-separator-opaque pb-6"
        data-reports-filters=""
      >
        <div className="flex items-end gap-1.5">
          <Button
            variant="gray"
            size="lg"
            aria-label={m['reports.previousMonth']}
            onClick={() => navigate({ month: nextMonth(month, -1) })}
          >
            <ChevronLeft
              className={dir === 'rtl' ? 'size-5 rotate-180' : 'size-5'}
              aria-hidden
            />
          </Button>
          <div className="w-[min(14rem,calc(100vw-9rem))]">
            <Select
              triggerClassName="[&>span]:min-w-0 [&>span]:truncate"
              label={m['reports.month']}
              closeLabel={m['auth.close']}
              dir={dir}
              value={month}
              onChange={(next) => navigate({ month: next })}
              data={monthOptions}
            />
          </div>
          <Button
            variant="gray"
            size="lg"
            aria-label={m['reports.nextMonth']}
            onClick={() => navigate({ month: nextMonth(month, 1) })}
          >
            <ChevronRight
              className={dir === 'rtl' ? 'size-5 rotate-180' : 'size-5'}
              aria-hidden
            />
          </Button>
        </div>
        <div className="w-full min-w-[12rem] sm:w-56">
          <Select
            triggerClassName="[&>span]:min-w-0 [&>span]:truncate"
            label={m['packages.workspace']}
            closeLabel={m['auth.close']}
            dir={dir}
            value={workspaceId}
            onChange={(next) => navigate({ workspace: next })}
            data={[
              ...(isPlatformOwner
                ? [{ value: 'all', label: m['catalog.all'] }]
                : []),
              ...workspaces.map((workspace) => ({
                value: workspace.id,
                label: workspace.name,
              })),
            ]}
          />
        </div>
        {isPlatformOwner && !drilldownData && (
          <div className="w-full min-w-[12rem] sm:w-48">
            <Select
              triggerClassName="[&>span]:min-w-0 [&>span]:truncate"
              label={m['reports.breakdown.label']}
              closeLabel={m['auth.close']}
              dir={dir}
              value={breakdown}
              onChange={(next) => navigate({ breakdown: next })}
              data={[
                { value: 'month', label: m['reports.breakdown.byMonth'] },
                { value: 'package', label: m['reports.breakdown.byPackage'] },
              ]}
            />
          </div>
        )}
      </section>

      {/* Workspace drill-down source rows (PO only) */}
      {isPlatformOwner && drilldownData && (
        <div className="grid gap-3">
          <CategoryHeading>{m['s93.rep.cat.platform']}</CategoryHeading>
          <ReportSection
            id="drilldown-title"
            title={`${m['reports.drilldown.workspaceHeading']} · ${drilldownData.workspaceName}`}
            count={
              drilldownData.status === 'ok'
                ? rowsLabel(drilldownData.rows.length)
                : undefined
            }
            action={
              <Button
                variant="gray"
                onClick={() => navigate({ drilldown: '' })}
              >
                {m['s93.rep.back']}
              </Button>
            }
          >
            {drilldownData.status === 'error' ? (
              <SectionError
                title={m['states.error.title']}
                description={m['states.error.description']}
                retryLabel={m['states.retry']}
                onRetry={retryDrilldown}
              />
            ) : drilldownData.rows.length === 0 ? (
              <NoData>{m['reports.drilldown.sourceRows.empty']}</NoData>
            ) : (
              <>
                <ItemGroup>
                  {drilldownData.rows.map((row) => (
                    <ReportRow
                      key={row.id}
                      title={row.clientName ?? kindLabel(row.kind, m)}
                    >
                      <FactList>
                        <Fact label={columns.date}>
                          <Bidi>{cairoDate(row.recordedAt, locale)}</Bidi>
                        </Fact>
                        <Fact label={columns.package}>
                          {packageNames(row.package)}
                        </Fact>
                        <Fact label={columns.client}>
                          {row.clientName ?? '—'}
                        </Fact>
                        <Fact label={columns.kind}>
                          {kindLabel(row.kind, m)}
                        </Fact>
                        <Fact label={columns.status}>
                          {drilldownStatusLabel(row.status, m)}
                        </Fact>
                        {row.amountMinor !== null &&
                          row.amountMinor !== undefined &&
                          row.currency && (
                            <>
                              <Fact label={columns.amount} strong>
                                <Bidi>
                                  {exactAmount(
                                    row.amountMinor,
                                    row.currency,
                                    locale,
                                  )}
                                </Bidi>
                              </Fact>
                              <Fact label={columns.currency}>
                                {row.currency}
                              </Fact>
                              <Fact label={columns.converted}>
                                {convertedOrPending(row.convertedEgpExact)}
                              </Fact>
                            </>
                          )}
                        {row.commissionMinor && row.currency && (
                          <Fact label={columns.commission}>
                            <Bidi>
                              {exactAmount(
                                row.commissionMinor,
                                row.currency,
                                locale,
                              )}
                            </Bidi>
                          </Fact>
                        )}
                        {row.dueOn && (
                          <Fact label={columns.due}>
                            <Bidi>{cairoDate(row.dueOn, locale)}</Bidi>
                          </Fact>
                        )}
                        {row.paidMinor && row.currency && (
                          <Fact label={columns.paid}>
                            <Bidi>
                              {exactAmount(row.paidMinor, row.currency, locale)}
                            </Bidi>
                          </Fact>
                        )}
                        {row.remainingMinor && row.currency && (
                          <Fact label={columns.remaining}>
                            <Bidi>
                              {exactAmount(
                                row.remainingMinor,
                                row.currency,
                                locale,
                              )}
                            </Bidi>
                          </Fact>
                        )}
                      </FactList>
                    </ReportRow>
                  ))}
                </ItemGroup>
                <footer
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-separator-opaque py-4"
                  data-report-total=""
                >
                  <strong className="text-subheadline text-label-secondary">
                    {m['reports.totalConvertedEgp']}
                  </strong>
                  <span className="text-title-3 tabular-nums text-label">
                    <AmountOrPending
                      amountMinor={
                        drilldownData.totals.revenueConvertedEgpMinor
                      }
                      pendingFxCount={drilldownData.totals.pendingFxCount}
                      locale={locale}
                      pendingLabel={m['reports.statusPendingRate']}
                    />
                  </span>
                </footer>
                <nav
                  className="flex items-center justify-between gap-3 pt-1"
                  aria-label={m['reports.drilldown.paginationLabel']}
                >
                  <Button
                    variant="gray"
                    disabled={!hasPrevious}
                    onClick={handlePreviousPage}
                  >
                    {m['reports.drilldown.previousPage']}
                  </Button>
                  <Button
                    variant="gray"
                    disabled={!hasNext}
                    onClick={handleNextPage}
                  >
                    {m['reports.drilldown.nextPage']}
                  </Button>
                </nav>
              </>
            )}
          </ReportSection>
        </div>
      )}

      {/* Platform aggregate (PO only, overview) */}
      {isPlatformOwner && !drilldownData && platformData && (
        <div className="grid gap-3">
          <CategoryHeading>{m['s93.rep.cat.platform']}</CategoryHeading>
          <ReportSection
            id="platform-title"
            title={m['reports.platform.title']}
          >
            {platformData.status === 'error' ? (
              <SectionError
                title={m['reports.drilldown.error']}
                retryLabel={m['states.retry']}
                onRetry={retryHere}
              />
            ) : platformData.workspaceAggregates.length === 0 ? (
              <NoData>{m['reports.drilldown.empty']}</NoData>
            ) : (
              <>
                <dl
                  className="m-0 grid grid-cols-1 gap-x-8 gap-y-4 border-b border-separator-opaque py-5 min-[520px]:grid-cols-3"
                  data-platform-totals=""
                >
                  <div className="grid min-w-0 content-start gap-1">
                    <dt className="text-footnote text-label-secondary">
                      {m['reports.metric.revenue']}
                    </dt>
                    <dd className="m-0 break-words text-title-2 tabular-nums text-label">
                      <AmountOrPending
                        amountMinor={
                          platformData.totals.revenueConvertedEgpMinor
                        }
                        pendingFxCount={platformData.totals.pendingFxCount}
                        locale={locale}
                        pendingLabel={m['reports.statusPendingRate']}
                      />
                    </dd>
                    <dd className="m-0 text-footnote text-label-secondary">
                      {m['reports.totalConvertedEgp']}
                    </dd>
                  </div>
                  <div className="grid min-w-0 content-start gap-1">
                    <dt className="text-footnote text-label-secondary">
                      {m['reports.metric.subscriptions']}
                    </dt>
                    <dd className="m-0 text-title-2 tabular-nums text-label">
                      <Bidi>
                        {formatCount(
                          platformData.totals.subscriptionCount,
                          locale,
                        )}
                      </Bidi>
                    </dd>
                  </div>
                  <div className="grid min-w-0 content-start gap-1">
                    <dt className="text-footnote text-label-secondary">
                      {m['reports.metric.clients']}
                    </dt>
                    <dd className="m-0 text-title-2 tabular-nums text-label">
                      <Bidi>
                        {formatCount(platformData.totals.clientCount, locale)}
                      </Bidi>
                    </dd>
                  </div>
                </dl>

                <div className="grid gap-1 pt-5">
                  <h3 className="m-0 text-headline text-label">
                    {m['reports.breakdown.label']}:{' '}
                    {breakdown === 'package'
                      ? m['reports.breakdown.byPackage']
                      : m['reports.breakdown.byMonth']}
                  </h3>
                  <Revealed
                    labels={revealLabels}
                    items={platformData.breakdowns}
                    render={(item) => (
                      <ReportRow key={item.key} title={item.label}>
                        <FactList>
                          <Fact label={m['reports.metric.revenue']} strong>
                            <AmountOrPending
                              amountMinor={item.revenueConvertedEgpMinor}
                              pendingFxCount={item.pendingFxCount}
                              locale={locale}
                              pendingLabel={m['reports.statusPendingRate']}
                            />
                          </Fact>
                          <Fact label={m['reports.metric.subscriptions']}>
                            <Bidi>
                              {formatCount(item.subscriptionCount, locale)}
                            </Bidi>
                          </Fact>
                          <Fact label={m['reports.metric.clients']}>
                            <Bidi>{formatCount(item.clientCount, locale)}</Bidi>
                          </Fact>
                        </FactList>
                      </ReportRow>
                    )}
                  />
                </div>

                <div className="grid gap-1 pt-5">
                  <h3 className="m-0 text-headline text-label">
                    {m['packages.workspace']}
                  </h3>
                  <Revealed
                    labels={revealLabels}
                    items={platformData.workspaceAggregates}
                    render={(ws) => (
                      <ReportRow
                        key={ws.workspaceId}
                        title={<Bidi>{ws.workspaceName}</Bidi>}
                        action={
                          <Button
                            variant="gray"
                            onClick={() =>
                              navigate({ drilldown: ws.workspaceId })
                            }
                          >
                            {m['reports.drilldown.action']}
                            <span className="sr-only"> {ws.workspaceName}</span>
                          </Button>
                        }
                      >
                        <FactList>
                          <Fact label={m['reports.metric.revenue']} strong>
                            <AmountOrPending
                              amountMinor={ws.revenueConvertedEgpMinor}
                              pendingFxCount={ws.pendingFxCount}
                              locale={locale}
                              pendingLabel={m['reports.statusPendingRate']}
                            />
                          </Fact>
                          <Fact label={m['reports.metric.subscriptions']}>
                            <Bidi>
                              {formatCount(ws.subscriptionCount, locale)}
                            </Bidi>
                          </Fact>
                          <Fact label={m['reports.metric.clients']}>
                            <Bidi>{formatCount(ws.clientCount, locale)}</Bidi>
                          </Fact>
                        </FactList>
                      </ReportRow>
                    )}
                  />
                </div>
              </>
            )}
          </ReportSection>
        </div>
      )}

      {/* Workspace collections, commissions, installments */}
      {!drilldownData && workspaceId !== 'all' && (
        <div className="grid gap-8">
          <CategoryHeading>{m['s93.rep.cat.payments']}</CategoryHeading>
          <ReportSection
            id="collections-title"
            title={m['reports.section.collections']}
            help={m['reports.collections.help']}
            count={
              data.collections.status === 'ok'
                ? rowsLabel(data.collections.rows.length)
                : undefined
            }
          >
            {data.collections.status === 'error' ? (
              <SectionError
                title={m['reports.collections.loadError']}
                retryLabel={m['states.retry']}
                onRetry={retryHere}
              />
            ) : data.collections.rows.length === 0 ? (
              <NoData>{m['reports.collections.empty']}</NoData>
            ) : (
              <Revealed
                labels={revealLabels}
                items={data.collections.rows}
                render={(row) => (
                  <ReportRow key={row.id} title={row.clientName ?? '—'}>
                    <FactList>
                      <Fact label={columns.date}>
                        <Bidi>{cairoDate(row.recordedAt, locale)}</Bidi>
                      </Fact>
                      <Fact label={columns.package}>
                        {packageNames(row.package)}
                      </Fact>
                      <Fact label={columns.amount} strong>
                        <Bidi>
                          {exactAmount(row.amountMinor, row.currency, locale)}
                        </Bidi>
                      </Fact>
                      <Fact label={columns.currency}>{row.currency}</Fact>
                      <Fact label={columns.converted}>
                        {convertedOrPending(row.convertedEgpExact)}
                      </Fact>
                    </FactList>
                  </ReportRow>
                )}
              />
            )}
            {data.collections.status === 'ok' && (
              <footer
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-separator-opaque py-4"
                data-report-total=""
              >
                <strong className="text-subheadline text-label-secondary">
                  {m['reports.totalConvertedEgp']}
                </strong>
                <span className="text-title-3 tabular-nums text-label">
                  {totalConvertedEgp ? (
                    <Bidi>{totalConvertedEgp}</Bidi>
                  ) : (
                    <Pending>{m['reports.statusPendingRate']}</Pending>
                  )}
                </span>
                {pendingCount > 0 && (
                  <Pending>
                    {m['reports.column.pendingRates']}:{' '}
                    <Bidi>{formatCount(pendingCount, locale)}</Bidi>
                  </Pending>
                )}
              </footer>
            )}
          </ReportSection>

          <ReportSection
            id="commissions-title"
            title={m['reports.section.commissions']}
            help={m['reports.commissions.help']}
            count={
              data.commissions.status === 'ok'
                ? rowsLabel(data.commissions.rows.length)
                : undefined
            }
          >
            {data.commissions.status === 'error' ? (
              <SectionError
                title={m['reports.commissions.loadError']}
                retryLabel={m['states.retry']}
                onRetry={retryHere}
              />
            ) : data.commissions.rows.length === 0 ? (
              <NoData>{m['reports.commissions.empty']}</NoData>
            ) : (
              <Revealed
                labels={revealLabels}
                items={data.commissions.rows}
                render={(row, index) => (
                  <ReportRow
                    key={`${row.package?.id ?? 'unknown'}-${index}`}
                    title={packageNames(row.package)}
                  >
                    <FactList>
                      <Fact label={columns.commission} strong>
                        <span className="grid gap-0.5">
                          {Object.entries(row.byCurrency).map(
                            ([currency, amount]) => (
                              <Bidi key={currency}>
                                {exactAmount(amount, currency, locale)}
                              </Bidi>
                            ),
                          )}
                        </span>
                      </Fact>
                      <Fact label={columns.converted}>
                        {convertedOrPending(row.convertedEgpExact)}
                      </Fact>
                      <Fact label={columns.pending}>
                        <Bidi>{formatCount(row.pendingRateCount, locale)}</Bidi>
                      </Fact>
                    </FactList>
                  </ReportRow>
                )}
              />
            )}
          </ReportSection>

          <ReportSection
            id="installments-title"
            title={m['reports.section.installments']}
            help={m['reports.installments.help']}
            count={
              data.installments.status === 'ok'
                ? rowsLabel(data.installments.rows.length)
                : undefined
            }
          >
            {data.installments.status === 'error' ? (
              <SectionError
                title={m['reports.installments.loadError']}
                retryLabel={m['states.retry']}
                onRetry={retryHere}
              />
            ) : data.installments.rows.length === 0 ? (
              <NoData>{m['reports.installments.empty']}</NoData>
            ) : (
              <Revealed
                labels={revealLabels}
                items={data.installments.rows}
                render={(row) => (
                  <ReportRow
                    key={row.id}
                    title={row.clientName ?? '—'}
                    badge={
                      row.isInstallmentClient ? (
                        <span className="inline-flex items-center rounded-full bg-blue-tinted px-2 py-0.5 text-footnote font-medium text-blue-text">
                          {m['reports.installmentClient']}
                        </span>
                      ) : undefined
                    }
                  >
                    <FactList>
                      <Fact label={columns.package}>
                        {packageNames(row.package)}
                      </Fact>
                      <Fact label={columns.due}>
                        {row.dueOn ? (
                          <Bidi>{cairoDate(row.dueOn, locale)}</Bidi>
                        ) : (
                          '—'
                        )}
                      </Fact>
                      <Fact label={columns.amount} strong>
                        <Bidi>
                          {exactAmount(row.amountMinor, row.currency, locale)}
                        </Bidi>
                      </Fact>
                      <Fact label={columns.paid}>
                        <Bidi>
                          {exactAmount(row.paidMinor, row.currency, locale)}
                        </Bidi>
                      </Fact>
                      <Fact label={columns.remaining}>
                        <Bidi>
                          {exactAmount(
                            row.remainingMinor,
                            row.currency,
                            locale,
                          )}
                        </Bidi>
                      </Fact>
                      <Fact label={columns.currency}>{row.currency}</Fact>
                    </FactList>
                  </ReportRow>
                )}
              />
            )}
          </ReportSection>
        </div>
      )}

      {role === 'platform_owner' && (
        <ExportSection
          canExport
          locale={locale}
          workspaces={workspaces}
          messages={m}
        />
      )}
    </main>
  );
}
