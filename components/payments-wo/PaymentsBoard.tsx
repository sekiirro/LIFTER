'use client';

import { PageHeader } from '../ds/PageHeader';
import { Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useMemo, useRef, useState, useTransition } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { useLocaleMessages } from '../../lib/i18n/LocaleProvider';
import type { LedgerRow } from '../../lib/registration-approval/ledger';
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
  type Tab,
} from './model';
import { Panel } from './Panel';
import { Records } from './Records';
import { RecordDialog } from './RecordDialog';
import { Ring } from './Ring';
import styles from './board.module.css';

const SIDE_BY_SIDE = 1180;

export function PaymentsBoard({
  today,
  rows,
  workspaces,
  workspaceId,
  initialTab,
  overdueOnly = false,
  preview = false,
  locale: initialLocale,
}: {
  today: string;
  rows: LedgerRow[];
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

  const items = useMemo(
    () => rows.map((row) => toItem(row, today)),
    [rows, today],
  );
  const summary = useMemo(() => summarize(items, today), [items, today]);
  const packages = useMemo(
    () =>
      [
        ...new Set(
          rows.flatMap((r) => (r.package_name ? [r.package_name] : [])),
        ),
      ].sort(),
    [rows],
  );
  const currencies = useMemo(
    () => [...new Set(rows.map((r) => r.currency))].sort(),
    [rows],
  );

  const [filters, setFilters] = useState<Filters>({
    ...noFilters,
    tab: initialTab,
    ...(overdueOnly ? { quick: 'overdue' as const } : {}),
  });
  const view = useMemo(() => applyFilters(items, filters), [items, filters]);
  const page = paginate(view, filters.page);
  const onFilter = useCallback(
    (change: Partial<Filters>) =>
      setFilters((f) => ({ ...f, page: 1, ...change })),
    [],
  );

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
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
  const position = selected
    ? view.findIndex((i) => i.key === selected.key) + 1
    : 0;

  const measure = useCallback((node: HTMLElement | null) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWide(entry.contentRect.width >= SIDE_BY_SIDE);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const refresh = () => startTransition(() => router.refresh());
  const step = (delta: number) => {
    const next = view[position - 1 + delta];
    if (!next) return;
    setSelectedKey(next.key);
    setFilters((f) => ({
      ...f,
      page: Math.floor((position - 1 + delta) / PAGE_SIZE) + 1,
    }));
  };

  const panel = (onClose?: () => void) =>
    selected && (
      <Panel
        item={selected}
        today={today}
        locale={locale}
        t={t}
        position={position}
        total={view.length}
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

      <div
        className={styles.workArea}
        data-wide={(wide && selected !== null) || undefined}
      >
        <Records
          items={items}
          view={view}
          page={page}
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
