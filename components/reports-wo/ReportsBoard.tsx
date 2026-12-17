'use client';

import { PageHeader } from '../ds/PageHeader';
import {
  ChartNoAxesCombined,
  Coins,
  Percent,
  CalendarClock,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import { categoryLabel } from '../../lib/packages/category-label';
import type { PackageMarket, PackageType } from '../../lib/packages/validation';
import { Select } from '../ui/Select';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import { Skeleton } from '../ds/Skeleton';
import { Bands } from './Bands';
import { copy, date } from './format';
import {
  daysInMonth,
  defaultFilters,
  filterCollections,
  filterCommissions,
  filterInstallments,
  pageOf,
  PAGE_SIZE,
  type Collection,
  type Commission,
  type Filters,
  type Installment,
  type ReportKind,
} from './model';
import { MonthPicker, monthLabel } from './MonthPicker';
import { Panel } from './Panel';
import { Records } from './Records';
import styles from './board.module.css';

export type BoardData = {
  workspaceId: string;
  month: string;
  /** Today in Cairo, YYYY-MM-DD. */
  today: string;
  /** null: that report did not load. */
  collections: Collection[] | null;
  reversals: number;
  commissions: Commission[] | null;
  installments: Installment[] | null;
  packages: Record<string, { market: PackageMarket; type: PackageType }>;
};

const KINDS = ['collections', 'commissions', 'installments'] as const;
const ICONS = {
  collections: Coins,
  commissions: Percent,
  installments: CalendarClock,
};

const freshState = () => ({
  collections: defaultFilters('collections'),
  commissions: defaultFilters('commissions'),
  installments: defaultFilters('installments'),
});
type Selection = Record<ReportKind, string | null>;
const noSelection: Selection = {
  collections: null,
  commissions: null,
  installments: null,
};

export function ReportsBoard({
  data,
  workspaces,
  locale: initialLocale,
}: {
  data: BoardData;
  workspaces: { id: string; name: string }[];
  locale: Locale;
}) {
  // The header switch changes language on the client, without a server pass.
  const { locale, messages } = useLocaleMessages(initialLocale);
  const t = useMemo(() => copy(messages), [messages]);
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [report, setReport] = useState<ReportKind>('collections');
  const [filters, setFilters] = useState(freshState);
  const [selection, setSelection] = useState<Selection>(noSelection);
  const dataKey = `${data.workspaceId}:${data.month}`;
  const [seenKey, setSeenKey] = useState(dataKey);
  // A new month or workspace never keeps a record, a day or a page from the old one.
  if (seenKey !== dataKey) {
    const sameWorkspace = seenKey.startsWith(`${data.workspaceId}:`);
    setSeenKey(dataKey);
    setSelection(noSelection);
    setFilters((current) =>
      sameWorkspace
        ? {
            collections: { ...current.collections, day: null, page: 0 },
            commissions: { ...current.commissions, page: 0 },
            installments: { ...current.installments, day: null, page: 0 },
          }
        : freshState(),
    );
  }

  const root = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const node = root.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) =>
      setWide((entry?.contentRect.width ?? 0) >= 1100),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const labels = useMemo(
    () =>
      new Map(
        Object.entries(data.packages).map(([id, item]) => [
          id,
          categoryLabel(item.market, item.type, locale),
        ]),
      ),
    [data.packages, locale],
  );
  const view = filters[report];
  const rows = useMemo((): (Collection | Commission | Installment)[] => {
    if (report === 'collections')
      return filterCollections(
        data.collections ?? [],
        filters.collections,
        labels,
      );
    if (report === 'commissions')
      return filterCommissions(
        data.commissions ?? [],
        filters.commissions,
        labels,
      );
    return filterInstallments(
      data.installments ?? [],
      filters.installments,
      labels,
      data.today,
    );
  }, [report, filters, labels, data]);
  const idOf = (row: Collection | Commission | Installment) =>
    'id' in row ? row.id : row.packageId;
  const page = pageOf<Collection | Commission | Installment>(rows, view.page);
  const selectedId = selection[report];
  const selected = rows.find((row) => idOf(row) === selectedId) ?? null;

  const update = (change: Partial<Filters>, kind: ReportKind = report) =>
    setFilters((current) => ({
      ...current,
      [kind]: { ...current[kind], page: 0, ...change },
    }));
  const select = (id: string | null) => {
    setSelection((current) => ({ ...current, [report]: id }));
    const index = rows.findIndex((row) => idOf(row) === id);
    // Stepping past the page edge turns the table to the record's page.
    if (index >= 0) {
      const target = Math.floor(index / PAGE_SIZE);
      if (target !== page.index)
        setFilters((current) => ({
          ...current,
          [report]: { ...current[report], page: target },
        }));
    }
  };
  const showCollections = (change: Partial<Filters>) => {
    setFilters((current) => ({
      ...current,
      collections: { ...defaultFilters('collections'), ...change },
    }));
    setReport('collections');
  };
  const go = (workspace: string, month: string) =>
    startTransition(() => {
      router.push(`${pathname}?workspace=${workspace}&month=${month}`, {
        scroll: false,
      });
    });

  const available =
    report === 'collections'
      ? data.collections
      : report === 'commissions'
        ? data.commissions
        : data.installments;
  const counts = {
    collections: data.collections?.length,
    commissions: data.commissions?.length,
    installments: data.installments?.length,
  };
  const current = data.today.slice(0, 7);
  const lastDay =
    data.month === current
      ? Number(data.today.slice(8, 10))
      : daysInMonth(data.month);
  const range = `${date(`${data.month}-01`, locale)} – ${date(
    `${data.month}-${String(lastDay).padStart(2, '0')}`,
    locale,
  )}`;

  const panel = (
    <Panel
      report={report}
      row={selected}
      rows={rows}
      data={data}
      labels={labels}
      locale={locale}
      t={t}
      onSelect={select}
      onShowCollections={showCollections}
    />
  );

  return (
    <div
      ref={root}
      className={styles.page}
      data-tour="wo-reports-table"
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <div data-tour="wo-reports-title">
        <PageHeader
          icon={<ChartNoAxesCombined />}
          title={t('title')}
          subtitle={
            <>
              {t('sub')} <b>{monthLabel(data.month, locale)}</b> ·{' '}
              <bdi>{range}</bdi>
              {data.month === current ? ` · ${t('toDate')}` : ''} · {t('cairo')}
            </>
          }
          actions={
            <div className={styles.controls}>
              {workspaces.length > 1 ? (
                <div className={styles.workspaceBox}>
                  <Select
                    label={t('workspace')}
                    closeLabel={t('closeLabel')}
                    data={workspaces.map((item) => ({
                      value: item.id,
                      label: item.name,
                    }))}
                    value={data.workspaceId}
                    onChange={(id) => go(id, data.month)}
                    dir={locale === 'ar' ? 'rtl' : 'ltr'}
                  />
                </div>
              ) : (
                <span className={styles.workspaceName}>
                  {workspaces[0]?.name}
                </span>
              )}
              <MonthPicker
                value={data.month}
                current={current}
                locale={locale}
                labels={{
                  previous: t('month.previous'),
                  next: t('month.next'),
                  previousYear: t('month.previousYear'),
                  nextYear: t('month.nextYear'),
                  choose: t('month.choose'),
                  thisMonth: t('month.current'),
                }}
                onChange={(month) => go(data.workspaceId, month)}
              />
            </div>
          }
        />
      </div>

      <div
        role="tablist"
        data-tour="wo-reports-tabs"
        aria-label={t('report')}
        className={styles.reports}
        style={{ '--index': KINDS.indexOf(report) } as React.CSSProperties}
        onKeyDown={(event) => {
          const forward = locale === 'ar' ? 'ArrowLeft' : 'ArrowRight';
          const back = locale === 'ar' ? 'ArrowRight' : 'ArrowLeft';
          if (event.key !== forward && event.key !== back) return;
          event.preventDefault();
          const next =
            KINDS[
              (KINDS.indexOf(report) + (event.key === forward ? 1 : 2)) % 3
            ]!;
          setReport(next);
          document.getElementById(`report-${next}`)?.focus();
        }}
      >
        <span className={styles.indicator} aria-hidden />
        {KINDS.map((kind) => {
          const Icon = ICONS[kind];
          return (
            <button
              key={kind}
              id={`report-${kind}`}
              type="button"
              role="tab"
              aria-selected={report === kind}
              aria-controls="report-panel"
              tabIndex={report === kind ? 0 : -1}
              onClick={() => setReport(kind)}
            >
              <Icon aria-hidden />
              <span>{t(kind)}</span>
              <small>{pending ? '…' : (counts[kind] ?? '—')}</small>
            </button>
          );
        })}
      </div>

      <div
        id="report-panel"
        role="tabpanel"
        aria-labelledby={`report-${report}`}
        aria-busy={pending}
        className={styles.report}
      >
        {pending ? (
          <div className={styles.loading}>
            <span className={styles.srOnly} role="status">
              {t('loading')}
            </span>
            <Skeleton className={styles.bandSkeleton} />
            <Skeleton className={styles.tableSkeleton} />
          </div>
        ) : !available ? (
          <div className={styles.errorState} role="alert">
            <p>{t('error')}</p>
            <button type="button" onClick={() => router.refresh()}>
              {t('retry')}
            </button>
          </div>
        ) : (
          <div key={`${report}:${dataKey}`} className={styles.enter}>
            <Bands
              report={report}
              data={data}
              filters={view}
              labels={labels}
              locale={locale}
              t={t}
              lastDay={lastDay}
              onFilter={update}
            />
            <div className={styles.workArea} data-wide={wide || undefined}>
              <Records
                report={report}
                data={data}
                rows={rows}
                page={page}
                filters={view}
                labels={labels}
                locale={locale}
                t={t}
                selectedId={selectedId}
                onSelect={select}
                onFilter={update}
                onClear={() => update(defaultFilters(report))}
              />
              {wide && (
                <aside className={styles.aside} aria-label={t('details')}>
                  {panel}
                </aside>
              )}
            </div>
          </div>
        )}
      </div>

      {!wide && (
        <ResponsiveDialog
          open={selected !== null && !pending}
          onOpenChange={(open) => !open && select(null)}
          title={t('details')}
          closeLabel={t('closeDetails')}
          mobileBottom
          className={styles.sheet}
        >
          <div lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
            {panel}
          </div>
        </ResponsiveDialog>
      )}
    </div>
  );
}
