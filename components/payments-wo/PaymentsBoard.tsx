'use client';

import { PageHeader } from '../ds/PageHeader';
import { Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import type { Locale } from '../../lib/design/preferences';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import type { LedgerRow } from '../../lib/registration-approval/ledger';
import type {
  PaymentsLedgerSummaryWire,
  WorkspacePaymentsLedgerPageResult,
} from '../../lib/registration-approval/read';
import { readPaymentsPageAction } from '../../app/(app)/(gated)/(finance)/payments/actions';
import { RegistrationModal } from '../approvals/inbox/RegistrationModal';
import { createApprovalRequestKeyStore } from '../registration-approval/approval-request-keys';
import { createPaymentRequestKeyStore } from '../registration-approval/payment-request-keys';
import { ResponsiveDialog } from '../ui/ResponsiveDialog';
import { Select } from '../ui/Select';
import { DayBars } from '../reports-wo/DayBars';
import { Digits } from '../reports-wo/Digits';
import { PartitionBar } from '../reports-wo/PartitionBar';
import { amount, copy, date, money, tone } from './format';
import {
  addDays,
  applyFilters,
  HORIZON_DAYS,
  noFilters,
  PAGE_SIZE,
  paginate,
  summarize,
  toItem,
  type Filters,
  type Item,
  type Summary,
  type Tab,
} from './model';
import { Panel } from './Panel';
import { Records } from './Records';
import { RecordDialog } from './RecordDialog';
import { Ring } from './Ring';
import styles from './board.module.css';

const SIDE_BY_SIDE = 1180;

function hydrateSummary(wire: PaymentsLedgerSummaryWire): Summary {
  return {
    ...wire,
    currencies: wire.currencies.map((c) => ({
      ...c,
      outstanding: BigInt(c.outstanding),
      overdue: BigInt(c.overdue),
      collected: BigInt(c.collected),
    })),
  };
}

export function PaymentsBoard({
  today,
  rows,
  initialPage,
  workspaces,
  workspaceId,
  initialTab,
  overdueOnly = false,
  preview = false,
  locale: initialLocale,
}: {
  today: string;
  rows: LedgerRow[];
  /** Server-paginated initial slice (<30 KiB). When omitted (tests/previews), filters run client-side on `rows`. */
  initialPage?: WorkspacePaymentsLedgerPageResult;
  workspaces: { id: string; name: string }[];
  workspaceId: string;
  initialTab: Tab;
  /** Opens on late installments, as the "overdue" quick filter does. */
  overdueOnly?: boolean;
  /** Synthetic tour sample. Keeps controls inert and prevents navigation or action dialogs. */
  preview?: boolean;
  locale: Locale;
}) {
  const live = useLocaleMessages(initialLocale);
  const locale = live.locale;
  const messages = live.messages;
  const t = useMemo(() => copy(messages), [messages]);
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [serverPage, setServerPage] =
    useState<WorkspacePaymentsLedgerPageResult | null>(initialPage ?? null);
  const [loadError, setLoadError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const reqSeq = useRef(0);
  const pendingSelectionRef = useRef<'first' | 'last' | null>(null);
  const serverBacked = serverPage !== null && !preview;

  const initialFilters: Filters = {
    ...noFilters,
    tab: initialTab,
    ...(overdueOnly ? { quick: 'overdue' as const } : {}),
  };
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [debouncedQuery, setDebouncedQuery] = useState(initialFilters.query);
  const initialRequestKey = JSON.stringify({
    workspaceId,
    filters: initialFilters,
  });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string>(initialRequestKey);
  const [prevInitial, setPrevInitial] = useState<{
    page: WorkspacePaymentsLedgerPageResult | undefined;
    ws: string;
  }>({ page: initialPage, ws: workspaceId });
  if (prevInitial.page !== initialPage || prevInitial.ws !== workspaceId) {
    setPrevInitial({ page: initialPage, ws: workspaceId });
    if (initialPage) {
      const nextFilters: Filters = {
        ...noFilters,
        tab: initialTab,
        ...(overdueOnly ? { quick: 'overdue' as const } : {}),
      };
      setServerPage(initialPage);
      setFilters(nextFilters);
      setDebouncedQuery(nextFilters.query);
      setLoadedKey(JSON.stringify({ workspaceId, filters: nextFilters }));
      setLoadError(false);
      setSelectedKey(null);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(filters.query), 250);
    return () => clearTimeout(timer);
  }, [filters.query]);

  const effectiveFilters = useMemo<Filters>(
    () => ({ ...filters, query: debouncedQuery }),
    [filters, debouncedQuery],
  );
  const requestKey = useMemo(
    () => JSON.stringify({ workspaceId, filters: effectiveFilters }),
    [workspaceId, effectiveFilters],
  );
  const isStale = serverBacked && loadedKey !== requestKey;

  const activeRows = useMemo(
    () => (serverBacked ? (loadError && isStale ? [] : serverPage.rows) : rows),
    [serverBacked, loadError, isStale, serverPage, rows],
  );
  const items = useMemo(
    () => activeRows.map((row) => toItem(row, today)),
    [activeRows, today],
  );
  const summary = useMemo(
    () =>
      serverBacked
        ? hydrateSummary(serverPage.summary)
        : summarize(items, today),
    [serverBacked, serverPage, items, today],
  );
  const packages = useMemo(
    () =>
      serverBacked
        ? serverPage.packages
        : [
            ...new Set(
              rows.flatMap((r) => (r.package_name ? [r.package_name] : [])),
            ),
          ].sort(),
    [serverBacked, serverPage, rows],
  );
  const currencies = useMemo(
    () =>
      serverBacked
        ? serverPage.currencies
        : [...new Set(rows.map((r) => r.currency))].sort(),
    [serverBacked, serverPage, rows],
  );

  const view = useMemo(
    () => (serverBacked ? items : applyFilters(items, filters)),
    [serverBacked, items, filters],
  );
  const page = useMemo(
    () =>
      serverBacked
        ? loadError && isStale
          ? { index: filters.page, pages: 1, rows: [] }
          : {
              index: serverPage.page,
              pages: serverPage.totalPages,
              rows: items,
            }
        : paginate(view, filters.page),
    [serverBacked, serverPage, loadError, isStale, items, view, filters.page],
  );
  const filteredOutstanding = useMemo<[string, bigint][] | undefined>(
    () =>
      serverBacked
        ? loadError && isStale
          ? []
          : serverPage.filteredOutstanding.map((entry) => [
              entry.currency,
              BigInt(entry.amount_minor),
            ])
        : undefined,
    [serverBacked, serverPage, loadError, isStale],
  );
  // Pure effect-driven server fetch (never called inside React state updaters).
  useEffect(() => {
    if (!serverBacked) return;
    if (requestKey === loadedKey && retryNonce === 0) return;
    const id = ++reqSeq.current;
    startTransition(() => {
      void readPaymentsPageAction({
        workspaceId,
        tab: effectiveFilters.tab,
        quick: effectiveFilters.quick,
        search: effectiveFilters.query || null,
        packageName: effectiveFilters.pack || null,
        currency: effectiveFilters.currency || null,
        balance: effectiveFilters.balance || null,
        day: effectiveFilters.day,
        sort: effectiveFilters.sort,
        page: effectiveFilters.page,
        pageSize: PAGE_SIZE,
      })
        .then((result) => {
          if (reqSeq.current !== id) return;
          if (!result) {
            setLoadError(true);
            pendingSelectionRef.current = null;
            return;
          }
          setLoadError(false);
          setServerPage(result);
          setLoadedKey(requestKey);
          const target = pendingSelectionRef.current;
          if (target) {
            pendingSelectionRef.current = null;
            const nextRows = result.rows.map((r) => toItem(r, today));
            const picked =
              target === 'first' ? nextRows[0] : nextRows[nextRows.length - 1];
            setSelectedKey(picked ? picked.key : null);
          }
        })
        .catch(() => {
          if (reqSeq.current === id) {
            setLoadError(true);
            pendingSelectionRef.current = null;
          }
        });
    });
  }, [
    serverBacked,
    workspaceId,
    today,
    requestKey,
    loadedKey,
    retryNonce,
    effectiveFilters,
  ]);

  const onFilter = useCallback((change: Partial<Filters>) => {
    setFilters((prev) => ({ ...prev, page: 1, ...change }));
  }, []);

  const [recording, setRecording] = useState<Item | null>(null);
  const [reviewing, setReviewing] = useState<Item | null>(null);
  const [wide, setWide] = useState(false);
  const [paymentKeys] = useState(() => createPaymentRequestKeyStore());
  const [approvalKeys] = useState(() => createApprovalRequestKeyStore());
  const opener = useRef<HTMLElement | null>(null);
  const openReview = useCallback(
    (item: Item) => {
      if (preview) return;
      opener.current = document.activeElement as HTMLElement | null;
      setReviewing(item);
    },
    [preview],
  );
  const selected = items.find((i) => i.key === selectedKey) ?? null;
  const localIndex = selected
    ? view.findIndex((i) => i.key === selected.key)
    : -1;
  const totalCount = serverBacked
    ? loadError && isStale
      ? 0
      : serverPage.totalMatched
    : view.length;
  const position =
    localIndex >= 0
      ? (serverBacked ? (serverPage.page - 1) * PAGE_SIZE : 0) + localIndex + 1
      : 0;

  const measure = useCallback((node: HTMLElement | null) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWide(entry.contentRect.width >= SIDE_BY_SIDE);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const refresh = () => {
    if (serverBacked) setRetryNonce((n) => n + 1);
    startTransition(() => router.refresh());
  };
  const step = (delta: number) => {
    if (localIndex < 0) return;
    if (!serverBacked) {
      const next = view[localIndex + delta];
      if (!next) return;
      setSelectedKey(next.key);
      setFilters((f) => ({
        ...f,
        page: Math.floor((localIndex + delta) / PAGE_SIZE) + 1,
      }));
      return;
    }
    const nextLocal = localIndex + delta;
    if (nextLocal >= 0 && nextLocal < view.length) {
      setSelectedKey(view[nextLocal]!.key);
      return;
    }
    if (delta > 0 && serverPage.page < serverPage.totalPages) {
      pendingSelectionRef.current = 'first';
      setFilters((f) => ({ ...f, page: serverPage.page + 1 }));
    } else if (delta < 0 && serverPage.page > 1) {
      pendingSelectionRef.current = 'last';
      setFilters((f) => ({ ...f, page: serverPage.page - 1 }));
    }
  };

  const panel = (onClose?: () => void) =>
    selected && (
      <Panel
        item={selected}
        today={today}
        locale={locale}
        t={t}
        position={position}
        total={totalCount}
        onStep={step}
        onRecord={preview ? () => undefined : () => setRecording(selected)}
        onReview={() => openReview(selected)}
        onClose={onClose}
        preview={preview}
      />
    );

  const shortDate = (value: string) =>
    date(value, locale, { day: 'numeric', month: 'short' });
  const query = `?workspace=${encodeURIComponent(workspaceId)}`;

  return (
    <main
      ref={measure}
      className={styles.page}
      lang={locale}
      dir={dir}
      aria-busy={pending}
      data-tour="wo-payments-ledger"
    >
      <div data-tour="wo-payments-title">
        <PageHeader
          icon={<Wallet />}
          title={t('title')}
          subtitle={
            <>
              {t('sub')}{' '}
              <bdi>
                {date(today, locale, {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </bdi>{' '}
              · {t('cairo')}
            </>
          }
          actions={
            <div className={styles.controls}>
              {workspaces.length > 1 && !preview ? (
                <div className={styles.workspaceBox}>
                  <Select
                    appearance="menu"
                    label={t('workspace')}
                    closeLabel={t('close')}
                    dir={dir}
                    data={workspaces.map((w) => ({
                      value: w.id,
                      label: w.name,
                    }))}
                    value={workspaceId}
                    onChange={(id) =>
                      startTransition(() =>
                        router.push(
                          `${pathname}?workspace=${encodeURIComponent(id)}`,
                        ),
                      )
                    }
                  />
                </div>
              ) : (
                <span className={styles.workspaceName}>
                  {workspaces[0]?.name}
                </span>
              )}
              <nav
                className={styles.nav}
                aria-label={t('sections')}
                data-tour="wo-payments-filter"
              >
                {preview ? (
                  <span>{t('nav.revenue')}</span>
                ) : (
                  <Link href={`/revenue${query}`}>{t('nav.revenue')}</Link>
                )}
                <span aria-current="page">{t('title')}</span>
                {preview ? (
                  <span>{t('nav.reports')}</span>
                ) : (
                  <Link href={`/reports${query}`}>{t('nav.reports')}</Link>
                )}
              </nav>
            </div>
          }
        />
      </div>

      <div className={styles.band} key={workspaceId}>
        {summary.currencies.map((c) => (
          <section
            key={c.currency}
            className={styles.zone}
            aria-label={t('outstandingIn', { currency: c.currency })}
          >
            <h2>{t('outstandingIn', { currency: c.currency })}</h2>
            <p className={styles.figure} dir="ltr">
              <Digits value={amount(c.outstanding, c.currency)} />
              <small>{c.currency}</small>
            </p>
            <PartitionBar
              label={t('progressLabel', { currency: c.currency })}
              segments={[
                {
                  key: 'collected',
                  value: c.collected,
                  tone: tone(c.currency),
                  title: `${t('collected')} ${money(c.collected, c.currency)}`,
                },
                {
                  key: 'open',
                  value: c.outstanding - c.overdue,
                  tone: 'empty',
                  title: `${t('outstanding')} ${money(c.outstanding - c.overdue, c.currency)}`,
                },
                {
                  key: 'overdue',
                  value: c.overdue,
                  tone: 'overdue',
                  title: `${t('state.overdue')} ${money(c.overdue, c.currency)}`,
                },
              ]}
            />
            <dl className={styles.facts}>
              <div>
                <dt>
                  {t('collected')}
                  {c.percent !== null && ` · ${c.percent}%`}
                </dt>
                <dd dir="ltr">{amount(c.collected, c.currency)}</dd>
              </div>
              <div data-alert={c.overdue > 0n || undefined}>
                <dt>{t('state.overdue')}</dt>
                <dd dir="ltr">{amount(c.overdue, c.currency)}</dd>
              </div>
              <div>
                <dt>{t('withBalance')}</dt>
                <dd>{c.clients}</dd>
              </div>
            </dl>
          </section>
        ))}

        <section className={styles.zone} aria-label={t('confirmed')}>
          <h2>{t('confirmed')}</h2>
          <div className={styles.ringRow}>
            <Ring
              percent={summary.paidShare}
              label={t('paidShare', {
                n: summary.fullyPaid,
                total: summary.approved,
              })}
            >
              {summary.paidShare === null ? '—' : `${summary.paidShare}%`}
            </Ring>
            <p className={styles.figure}>
              <Digits value={String(summary.approved)} />
            </p>
          </div>
          <div className={styles.rowButtons}>
            <button
              type="button"
              onClick={() => onFilter({ ...noFilters, tab: 'paid' })}
            >
              <span>{t('fullyPaid')}</span>
              <b>{summary.fullyPaid}</b>
            </button>
            <button
              type="button"
              onClick={() => onFilter({ ...noFilters, tab: 'installment' })}
            >
              <span>{t('inInstallments')}</span>
              <b>{summary.installments}</b>
            </button>
          </div>
        </section>

        <section
          className={`${styles.zone} ${styles.attention}`}
          aria-label={t('attention')}
        >
          <h2>{t('attention')}</h2>
          <div className={styles.rowButtons}>
            <button
              type="button"
              data-alert={summary.overdueCount > 0 || undefined}
              aria-pressed={filters.quick === 'overdue'}
              onClick={() => onFilter({ ...noFilters, quick: 'overdue' })}
            >
              <span>{t('overdueInstallments')}</span>
              <b>{summary.overdueCount}</b>
            </button>
            <button
              type="button"
              aria-pressed={filters.quick === 'soon'}
              onClick={() => onFilter({ ...noFilters, quick: 'soon' })}
            >
              <span>{t('dueSoonInstallments')}</span>
              <b>{summary.soonCount}</b>
            </button>
          </div>
          <DayBars
            values={summary.timeline}
            lastDay={HORIZON_DAYS + 1}
            tone="egp"
            label={t('timelineLabel')}
            selected={
              filters.day
                ? Math.round(
                    (Date.parse(filters.day) - Date.parse(today)) / 86_400_000,
                  ) + 1
                : null
            }
            describe={(day) =>
              t('timelineDay', {
                date: shortDate(addDays(today, day - 1)),
                n: summary.timeline[day - 1] ?? 0,
              })
            }
            onSelect={(day) =>
              onFilter({
                ...noFilters,
                day: day === null ? null : addDays(today, day - 1),
              })
            }
          />
          <div className={styles.axis} dir="ltr">
            <span>{t('today')}</span>
            <span>{shortDate(addDays(today, 15))}</span>
            <span>{shortDate(addDays(today, HORIZON_DAYS))}</span>
          </div>
        </section>

        <section className={styles.zone} aria-label={t('notApproved')}>
          <h2>{t('notApproved')}</h2>
          <p className={styles.figure}>
            <Digits value={String(summary.tabs.notApproved)} />
          </p>
          <div className={styles.rowButtons}>
            <button
              type="button"
              onClick={() => onFilter({ ...noFilters, quick: 'pending' })}
            >
              <span>{t('quick.pending')}</span>
              <b>{summary.quick.pending}</b>
            </button>
            <button
              type="button"
              onClick={() => onFilter({ ...noFilters, quick: 'rejected' })}
            >
              <span>{t('quick.rejected')}</span>
              <b>{summary.quick.rejected}</b>
            </button>
          </div>
          <p className={styles.quiet}>{t('notOwed')}</p>
          {preview ? (
            <span className={styles.link}>{t('openApprovals')}</span>
          ) : (
            <Link className={styles.link} href="/registration-approvals">
              {t('openApprovals')}
            </Link>
          )}
        </section>
      </div>

      {loadError ? (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            padding: '0.625rem 1rem',
            marginBottom: '0.75rem',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-fill-tertiary, rgba(255,59,48,0.1))',
          }}
        >
          <span>
            {locale === 'ar'
              ? 'تعذر تحميل النتائج المطابقة. حاول مرة أخرى.'
              : 'Could not load matching payments. Please try again.'}
          </span>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            style={{
              cursor: 'pointer',
              fontWeight: 600,
              padding: '0.25rem 0.75rem',
              borderRadius: '999px',
            }}
          >
            {locale === 'ar' ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      ) : null}

      <div
        className={styles.workArea}
        data-wide={(wide && selected !== null) || undefined}
      >
        <Records
          items={items}
          view={view}
          page={page}
          totalMatched={serverBacked ? totalCount : undefined}
          totalWorkspaceCount={
            serverBacked ? serverPage.summary.tabs.all : undefined
          }
          filteredOutstanding={filteredOutstanding}
          filters={filters}
          summary={summary}
          packages={packages}
          currencies={currencies}
          selectedKey={selectedKey}
          today={today}
          locale={locale}
          t={t}
          closeLabel={t('close')}
          onFilter={onFilter}
          onSelect={setSelectedKey}
          onRecord={preview ? () => undefined : setRecording}
          onReview={preview ? () => undefined : openReview}
        />
        {wide && selected && (
          <aside className={styles.aside} aria-label={t('details')}>
            {panel(() => setSelectedKey(null))}
          </aside>
        )}
      </div>

      {!preview && !wide && (
        <ResponsiveDialog
          open={selected !== null && !recording && !reviewing}
          onOpenChange={(open) => !open && setSelectedKey(null)}
          title={t('details')}
          closeLabel={t('close')}
          mobileBottom
          className={styles.sheet}
        >
          <div lang={locale} dir={dir}>
            {panel()}
          </div>
        </ResponsiveDialog>
      )}

      {!preview && recording && (
        <RecordDialog
          item={recording}
          workspaceId={workspaceId}
          today={today}
          locale={locale}
          messages={messages}
          t={t}
          keyFor={paymentKeys}
          onRecorded={refresh}
          onStale={refresh}
          onClose={() => setRecording(null)}
        />
      )}
      {!preview && reviewing && (
        <RegistrationModal
          key={reviewing.row.client_id}
          target={{
            clientId: reviewing.row.client_id,
            name: reviewing.row.name,
          }}
          workspaceId={workspaceId}
          locale={locale}
          messages={messages}
          keyFor={approvalKeys}
          onDecided={refresh}
          onStale={refresh}
          onClose={() => setReviewing(null)}
          restoreFocus={() => opener.current?.focus()}
        />
      )}
    </main>
  );
}
