'use client';

import { PageHeader } from '../ds/PageHeader';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDownUp,
  ChevronRight,
  Link2,
  LockKeyhole,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { listRegistrationLinksAction } from '../../app/(app)/registration-links/actions';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import {
  SORTS,
  STATUS_TABS,
  emptyQuery,
  remainingShare,
  type LinkListData,
  type LinkOffer,
  type LinkSort,
  type ListQuery,
  type ListedLink,
  type StatusTab,
} from '../../lib/registration-links/list-model';
import { IssueDialog } from './IssueDialog';
import {
  Amount,
  marketName,
  PackageIdentity,
  PaymentSchedule,
  rateText,
} from './parts';
import styles from './links.module.css';

const active = (link: ListedLink) =>
  link.status === 'valid' || link.status === 'opened';
const statusPaths = {
  valid:
    'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  opened: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  consumed: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  expired: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
};

function StudioDialog({
  title,
  close,
  closeLabel,
  children,
}: {
  title: string;
  close: () => void;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (node && !node.open) node.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby="rl-studio-title"
      onClose={close}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < box.left ||
          event.clientX > box.right ||
          event.clientY < box.top ||
          event.clientY > box.bottom
        )
          ref.current?.close();
      }}
    >
      <div className={styles.stack}>
        <div className={styles.pair}>
          <h2 id="rl-studio-title">{title}</h2>
          <button
            type="button"
            className={styles.iconClose}
            aria-label={closeLabel}
            onClick={() => ref.current?.close()}
          >
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function RegistrationLinksManager({
  workspaceId,
  workspaces,
  offers,
  initial,
  canSchedule,
  canSeeCommission,
  locale,
  preview = false,
  useShellWorkspace = false,
}: {
  workspaceId: string;
  workspaces: { id: string; name: string }[];
  offers: LinkOffer[];
  initial: LinkListData;
  canSchedule: boolean;
  canSeeCommission: boolean;
  locale: Locale;
  /** Synthetic tour sample. Suppresses server actions and navigation. */
  preview?: boolean;
  useShellWorkspace?: boolean;
}) {
  const m = getMessages(locale);
  const t = (key: string) => m[`s93.rl.${key}` as keyof typeof m];
  const router = useRouter();
  const rtl = locale === 'ar';
  const [dialog, setDialog] = useState(false);
  const [newLink, setNewLink] = useState<string>();
  const [highlight, setHighlight] = useState(0);
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState<ListQuery>(() => emptyQuery(workspaceId));
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<ListQuery | null>(null);
  const [selected, setSelected] = useState<ListedLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.parse(initial.now));
  const sequence = useRef(0);
  const clock = useRef(0);
  const createRef = useRef<HTMLButtonElement>(null);
  const filterRef = useRef<HTMLButtonElement>(null);
  const rowRef = useRef<HTMLButtonElement>(null);
  const tabRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<HTMLSpanElement>(null);

  const load = useCallback(
    async (next: ListQuery) => {
      if (preview) return;
      const turn = ++sequence.current;
      setBusy(true);
      try {
        const result = await listRegistrationLinksAction(next);
        if (turn !== sequence.current) return;
        if (result.status === 'ok') {
          const authoritativeNow = Date.parse(result.data.now);
          clock.current = authoritativeNow - Date.now();
          setNow(authoritativeNow);
          setData(result.data);
          setFailed(false);
        } else setFailed(true);
      } catch {
        if (turn === sequence.current) setFailed(true);
      } finally {
        if (turn === sequence.current) setBusy(false);
      }
    },
    [preview],
  );

  const change = useCallback(
    (patch: Partial<ListQuery>) => {
      const next = { ...query, page: 1, ...patch };
      setQuery(next);
      void load(next);
    },
    [query, load],
  );

  useEffect(() => {
    if (preview) return;
    clock.current = Date.parse(initial.now) - Date.now();
  }, [initial.now, preview]);
  useEffect(() => {
    if (preview) return;
    if (search === query.search) return;
    const timer = setTimeout(() => change({ search }), 250);
    return () => clearTimeout(timer);
  }, [preview, search, query.search, change]);

  useEffect(() => {
    if (preview) return;
    const update = () => {
      if (document.hidden) return;
      setNow(Date.now() + clock.current);
    };
    const refresh = () => {
      if (!document.hidden) void load(query);
    };
    const timer = setInterval(update, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [load, preview, query]);

  useEffect(() => {
    if (preview) return;
    const synced = Date.parse(data.now);
    const deadlines = data.items
      .filter(active)
      .flatMap((item) => [
        Date.parse(item.expires_at),
        Date.parse(item.valid_until),
      ]);
    const next = Math.min(...deadlines.filter((deadline) => deadline > synced));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => {
        if (document.hidden) return;
        setNow(Date.now() + clock.current);
        void load(query);
      },
      Math.max(200, next - (Date.now() + clock.current)),
    );
    return () => clearTimeout(timer);
  }, [data, load, preview, query]);

  useEffect(() => {
    const tabs = tabRef.current;
    const indicator = selectionRef.current;
    if (!tabs || !indicator) return;
    const move = () => {
      const tab = tabs.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!tab) return;
      const width = `${tab.offsetWidth}px`;
      const transform = `translateX(${tab.offsetLeft}px)`;
      if (
        !indicator.hidden &&
        indicator.style.width === width &&
        indicator.style.transform === transform
      )
        return;
      const previous = indicator.hidden
        ? null
        : indicator.getBoundingClientRect();
      indicator.getAnimations?.().forEach((animation) => animation.cancel());
      indicator.style.width = width;
      indicator.style.transform = transform;
      indicator.hidden = false;
      if (
        !previous?.width ||
        !tab.offsetWidth ||
        !indicator.animate ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return;
      const next = indicator.getBoundingClientRect();
      indicator.animate(
        [
          {
            transform: `translateX(${tab.offsetLeft + previous.left - next.left}px) scaleX(${previous.width / next.width})`,
          },
          { transform },
        ],
        { duration: 230, easing: 'cubic-bezier(.22,1,.36,1)' },
      );
    };
    move();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(move);
    observer.observe(tabs);
    for (const child of tabs.querySelectorAll('button'))
      observer.observe(child);
    return () => observer.disconnect();
  }, [query.status]);

  const formats = useMemo(() => {
    const tag = rtl ? 'ar-EG-u-nu-latn' : 'en-GB';
    return {
      day: new Intl.DateTimeFormat(tag, {
        timeZone: 'Africa/Cairo',
        day: 'numeric',
        month: 'short',
      }),
      time: new Intl.DateTimeFormat(tag, {
        timeZone: 'Africa/Cairo',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      }),
      exact: new Intl.DateTimeFormat(tag, {
        timeZone: 'Africa/Cairo',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }),
    };
  }, [rtl]);
  const stamp = (iso: string) =>
    Number.isFinite(Date.parse(iso))
      ? `${formats.day.format(new Date(iso))} · ${formats.time.format(new Date(iso))}`
      : t('missingMeta');
  const exactStamp = (iso: string) =>
    Number.isFinite(Date.parse(iso))
      ? formats.exact.format(new Date(iso))
      : t('missingMeta');
  const statusName = (status: StatusTab) =>
    status === 'all' ? t('all') : t(`status.${status}`);
  const tabKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = STATUS_TABS.indexOf(query.status);
    let next: number;
    switch (event.key) {
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = STATUS_TABS.length - 1;
        break;
      case 'ArrowRight':
        next = index + (rtl ? -1 : 1);
        break;
      case 'ArrowLeft':
        next = index + (rtl ? 1 : -1);
        break;
      default:
        return;
    }
    event.preventDefault();
    const status =
      STATUS_TABS[(next + STATUS_TABS.length) % STATUS_TABS.length]!;
    event.currentTarget
      .querySelector<HTMLButtonElement>(`#rl-tab-${status}`)
      ?.focus();
    if (status !== query.status) change({ status });
  };

  const filterCount = [query.currency, query.market, query.payment].filter(
    Boolean,
  ).length;
  const hasFilters = Boolean(filterCount || search || query.status !== 'all');
  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));
  const from = data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const to = from ? from + data.items.length - 1 : 0;
  const pageNumbers = [
    ...new Set([1, data.page - 1, data.page, data.page + 1, pageCount]),
  ]
    .filter((n) => n > 0 && n <= pageCount)
    .sort((a, b) => a - b);
  const goto = (page: number) => {
    change({ page });
    tabRef.current
      ?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.focus({ preventScroll: true });
    tabRef.current?.scrollIntoView({ block: 'start' });
  };
  const onIssued = (id: string) => {
    setNewLink(id);
    setHighlight((n) => n + 1);
    setSearch('');
    const next = emptyQuery(workspaceId);
    setQuery(next);
    void load(next);
  };
  const packageName = (link: ListedLink) =>
    (rtl ? link.name_ar || link.name_en : link.name_en || link.name_ar) ||
    t('archived');
  const identity = (link: ListedLink) => (
    <PackageIdentity
      name={packageName(link)}
      rank={link.tier_rank}
      meta={`${marketName(link.market, locale) ?? t('missingMeta')} · ${link.duration_days} ${m['registration.days']}`}
    />
  );
  const badge = (link: ListedLink) => {
    return (
      <span className={styles.badge} data-status={link.status}>
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={statusPaths[link.status]} />
        </svg>
        {statusName(link.status)}
      </span>
    );
  };
  const money = (link: ListedLink) => (
    <Amount minor={link.price_minor} currency={link.currency} locale={locale} />
  );
  const validity = (link: ListedLink) => {
    if (link.status === 'consumed')
      return <small className={styles.validity}>{t('registered')}</small>;
    const expiry = Date.parse(link.expires_at);
    const displayUntil = Date.parse(link.valid_until);
    if (
      link.status === 'expired' ||
      !Number.isFinite(expiry) ||
      !Number.isFinite(displayUntil) ||
      now >= displayUntil
    ) {
      return (
        <small className={styles.validity}>
          <time dateTime={link.expires_at}>{stamp(link.expires_at)}</time>
        </small>
      );
    }
    if (now >= expiry)
      return <small className={styles.validity}>{t('viewOnly')}</small>;
    const minutes = Math.ceil((expiry - now) / 60_000);
    const share = remainingShare(expiry - 86_400_000, expiry, now);
    const remaining =
      minutes >= 60
        ? t('hoursMinutes')
            .replace('{h}', String(Math.floor(minutes / 60)))
            .replace('{m}', String(minutes % 60))
        : t('minutes').replace('{m}', String(minutes));
    return (
      <span
        className={styles.validity}
        data-near={minutes <= 60}
        title={`${t('timeLeft')}: ${remaining} · ${stamp(link.expires_at)}`}
      >
        <svg
          viewBox="0 0 24 24"
          width="24"
          height="24"
          fill="none"
          strokeWidth="3"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" className={styles.ringTrack} />
          <circle
            cx="12"
            cy="12"
            r="9"
            stroke="currentColor"
            pathLength="100"
            strokeDasharray={`${share} 100`}
            transform="rotate(-90 12 12)"
          />
        </svg>
        <bdi>{remaining}</bdi>
      </span>
    );
  };
  const selectedLink =
    selected &&
    (data.items.find((link) => link.id === selected.id) ?? selected);
  const restoreFilter = () => {
    setFilters(null);
    requestAnimationFrame(() => filterRef.current?.focus());
  };

  return (
    <div className={styles.page} data-tour="sales-links-list">
      <div data-tour="sales-links-title">
        <PageHeader
          icon={<Link2 />}
          title={m['registration.title']}
          subtitle={t('subtitle')}
          actions={
            <>
              {!preview && !useShellWorkspace && workspaces.length > 1 && (
                <label className={styles.field}>
                  <small>{m['registration.workspace']}</small>
                  <select
                    value={workspaceId}
                    onChange={(event) => {
                      setDialog(false);
                      setNewLink(undefined);
                      router.push(
                        `/registration-links?workspace=${encodeURIComponent(event.target.value)}`,
                      );
                    }}
                  >
                    {workspaces.map((workspace) => (
                      <option key={workspace.id} value={workspace.id}>
                        {workspace.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                ref={createRef}
                type="button"
                className={styles.primary}
                disabled={preview}
                onClick={() => setDialog(true)}
              >
                <Plus size={19} />
                {t('new')}
              </button>
            </>
          }
        />
      </div>

      <div className={styles.toolbar}>
        <div
          ref={tabRef}
          className={styles.segments}
          role="tablist"
          data-tour="sales-links-filter"
          aria-label={t('filter')}
          onKeyDown={tabKeys}
        >
          <span
            ref={selectionRef}
            className={styles.selection}
            hidden
            aria-hidden="true"
          />
          {STATUS_TABS.map((status) => (
            <button
              type="button"
              key={status}
              role="tab"
              id={`rl-tab-${status}`}
              aria-controls="rl-panel"
              aria-selected={query.status === status}
              tabIndex={query.status === status ? 0 : -1}
              onClick={() => query.status !== status && change({ status })}
            >
              <span>{statusName(status)}</span>
              <bdi key={data.counts[status]} className={styles.count}>
                {data.counts[status]}
              </bdi>
            </button>
          ))}
        </div>
        <div className={styles.controls}>
          <label className={styles.search}>
            <Search size={19} aria-hidden="true" />
            <input
              type="search"
              value={search}
              maxLength={100}
              autoComplete="off"
              placeholder={t('searchPlaceholder')}
              aria-label={t('search')}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <button
            type="button"
            ref={filterRef}
            className={styles.outline}
            aria-label={t('filters')}
            aria-haspopup="dialog"
            onClick={() => setFilters(query)}
          >
            <SlidersHorizontal size={19} aria-hidden="true" />
            <span className={styles.controlLabel}>{t('filters')}</span>
            {filterCount > 0 && <bdi>{filterCount}</bdi>}
          </button>
          <label className={`${styles.sort} ${styles.outline}`}>
            <ArrowDownUp size={19} aria-hidden="true" />
            <span className={styles.controlLabel}>
              {t(`sort.${query.sort}`)}
            </span>
            <select
              value={query.sort}
              aria-label={t('sort')}
              onChange={(event) =>
                change({ sort: event.target.value as LinkSort })
              }
            >
              {SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {t(`sort.${sort}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <section
        id="rl-panel"
        role="tabpanel"
        aria-labelledby={`rl-tab-${query.status}`}
        aria-busy={busy}
      >
        {failed ? (
          <div className={styles.empty} role="alert">
            <p>{m['registration.unavailable']}</p>
            <button
              type="button"
              className={styles.tint}
              onClick={() => load(query)}
            >
              {m['registration.reload']}
            </button>
          </div>
        ) : data.items.length ? (
          <>
            <div
              className={`${styles.grid} ${styles.columnHead}`}
              aria-hidden="true"
            >
              <span>{t('col.package')}</span>
              <span>{t('priceAndPayment')}</span>
              <span>{t('created')}</span>
              <span>{t('col.status')}</span>
              <span>{t('validity')}</span>
              <span />
            </div>
            <div aria-label={t('listTitle')}>
              {data.items.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  data-link-id={link.id}
                  data-status={link.status}
                  aria-haspopup="dialog"
                  className={`${styles.grid} ${styles.row}`}
                  onClick={(event) => {
                    rowRef.current = event.currentTarget;
                    setSelected(link);
                  }}
                >
                  {newLink === link.id && (
                    <span
                      key={highlight}
                      className={styles.fresh}
                      aria-hidden="true"
                    />
                  )}
                  {identity(link)}
                  <span className={styles.rowPrice}>
                    {money(link)}
                    <small>
                      {link.installments.length < 2
                        ? t('mode.full')
                        : link.installments.length === 2
                          ? t('twoPayments')
                          : t('paymentsCount').replace(
                              '{n}',
                              String(link.installments.length),
                            )}
                    </small>
                  </span>
                  <small className={styles.rowDate}>
                    <time dateTime={link.created_at}>
                      {stamp(link.created_at)}
                    </time>
                  </small>
                  {badge(link)}
                  {validity(link)}
                  <ChevronRight
                    className={styles.chevron}
                    size={17}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className={styles.empty}>
            <span className={styles.emptyIcon}>
              <Link2 size={25} />
            </span>
            <h3>{hasFilters ? t('noMatch') : m['registration.empty']}</h3>
            <p>{t(hasFilters ? 'noMatchHint' : 'emptyHint')}</p>
            <button
              type="button"
              className={styles.tint}
              disabled={preview}
              onClick={() => {
                if (hasFilters) {
                  setSearch('');
                  change(emptyQuery(workspaceId));
                } else setDialog(true);
              }}
            >
              {t(hasFilters ? 'clear' : 'new')}
            </button>
          </div>
        )}
        {!failed && data.total > 0 && (
          <footer className={styles.footer}>
            <small aria-live="polite">
              {t('range')
                .replace('{from}', String(from))
                .replace('{to}', String(to))
                .replace('{total}', String(data.total))}{' '}
              · {t('cairo')}
            </small>
            <nav className={styles.pages} aria-label={t('pages')}>
              <button
                type="button"
                disabled={data.page <= 1 || busy}
                onClick={() => goto(data.page - 1)}
              >
                {m['staff.clientDirectory.previousPage']}
              </button>
              {pageNumbers.map((page, index) => (
                <span key={page}>
                  {index > 0 && page - pageNumbers[index - 1]! > 1 && (
                    <small aria-hidden="true">…</small>
                  )}
                  <button
                    type="button"
                    aria-label={`${m['wo.page']} ${page}`}
                    aria-current={page === data.page ? 'page' : undefined}
                    onClick={() => page !== data.page && goto(page)}
                  >
                    {page}
                  </button>
                </span>
              ))}
              <button
                type="button"
                disabled={data.page >= pageCount || busy}
                onClick={() => goto(data.page + 1)}
              >
                {m['staff.clientDirectory.nextPage']}
              </button>
            </nav>
            <small>{t('total').replace('{n}', String(data.total))}</small>
          </footer>
        )}
      </section>

      {filters && (
        <StudioDialog
          title={t('filterTitle')}
          close={restoreFilter}
          closeLabel={m['registration.close']}
        >
          <label className={styles.field}>
            <small>{t('marketFilter')}</small>
            <select
              value={filters.market ?? ''}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  market: event.target.value as ListQuery['market'],
                })
              }
            >
              <option value="">{t('all')}</option>
              <option value="Egypt">{marketName('Egypt', locale)}</option>
              <option value="International">
                {marketName('International', locale)}
              </option>
            </select>
          </label>
          <label className={styles.field}>
            <small>{t('currency')}</small>
            <select
              value={filters.currency}
              onChange={(event) =>
                setFilters({ ...filters, currency: event.target.value })
              }
            >
              <option value="">{t('all')}</option>
              {data.currencies.map((currency) => (
                <option key={currency}>{currency}</option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            <small>{t('paymentFilter')}</small>
            <select
              value={filters.payment ?? ''}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  payment: event.target.value as ListQuery['payment'],
                })
              }
            >
              <option value="">{t('all')}</option>
              <option value="single">{t('mode.full')}</option>
              <option value="installments">{t('installmentsFilter')}</option>
            </select>
          </label>
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              change({
                currency: filters.currency,
                market: filters.market,
                payment: filters.payment,
              });
              restoreFilter();
            }}
          >
            {t('filterApply')}
          </button>
          <button
            type="button"
            onClick={() => {
              change({ currency: '', market: '', payment: '' });
              restoreFilter();
            }}
          >
            {t('clear')}
          </button>
        </StudioDialog>
      )}
      {selectedLink && (
        <StudioDialog
          title={t('details')}
          close={() => {
            setSelected(null);
            requestAnimationFrame(() =>
              (rowRef.current?.isConnected
                ? rowRef.current
                : createRef.current
              )?.focus(),
            );
          }}
          closeLabel={m['registration.close']}
        >
          <div className={styles.pair}>
            {identity(selectedLink)}
            {badge(selectedLink)}
          </div>
          <div className={`${styles.panel} ${styles.stack}`}>
            <div className={styles.pair}>
              <span className={styles.big}>{money(selectedLink)}</span>
              {canSeeCommission && selectedLink.commission_rate_bp != null && (
                <div>
                  <small>{m['registration.rate']}</small>
                  <bdi dir="ltr">
                    {rateText(selectedLink.commission_rate_bp)}
                  </bdi>
                </div>
              )}
            </div>
            <PaymentSchedule
              rows={selectedLink.installments.map((row) => ({
                amountMinor: row.amount_minor,
                dueOffsetDays: row.due_offset_days,
              }))}
              price={selectedLink.price_minor}
              currency={selectedLink.currency}
              locale={locale}
            />
          </div>
          <div className={styles.pair}>
            <h3>{t('history')}</h3>
            <small>{t('cairo')}</small>
          </div>
          <ol className={styles.events}>
            {[
              { key: 'created', time: selectedLink.created_at },
              { key: 'firstOpened', time: selectedLink.opened_at },
              { key: 'completed', time: selectedLink.consumed_at },
              {
                key: selectedLink.consumed_at ? 'originalExpiry' : 'deadline',
                time: selectedLink.expires_at,
                scheduled:
                  Boolean(selectedLink.consumed_at) ||
                  Date.parse(selectedLink.expires_at) > now,
              },
              {
                key: 'graceEnds',
                time:
                  !selectedLink.consumed_at &&
                  Date.parse(selectedLink.valid_until) >
                    Date.parse(selectedLink.expires_at)
                    ? selectedLink.valid_until
                    : null,
                scheduled: Date.parse(selectedLink.valid_until) > now,
              },
            ].map(
              ({ key, time, scheduled }) =>
                time && (
                  <li
                    key={key}
                    className={styles.event}
                    data-scheduled={scheduled}
                  >
                    <div className={styles.pair}>
                      <small>{t(key)}</small>
                      <time dateTime={time}>
                        <bdi>{exactStamp(time)}</bdi>
                      </time>
                    </div>
                  </li>
                ),
            )}
          </ol>
          <p className={styles.note}>
            <LockKeyhole size={17} />
            {t('noAddress')}
          </p>
          <button
            type="button"
            className={styles.tint}
            onClick={(event) => event.currentTarget.closest('dialog')?.close()}
          >
            {t('done')}
          </button>
        </StudioDialog>
      )}
      {dialog && !preview && (
        <IssueDialog
          workspaceId={workspaceId}
          offers={offers}
          canSchedule={canSchedule}
          locale={locale}
          onClose={() => {
            setDialog(false);
            if (newLink) setHighlight((n) => n + 1);
            requestAnimationFrame(() => createRef.current?.focus());
          }}
          onIssued={onIssued}
          onOutdated={() => {
            router.refresh();
            void load(query);
          }}
          onExpired={() => {
            const details = data.items.find((link) => link.id === newLink);
            if (details) {
              rowRef.current = null;
              setSelected(details);
            }
          }}
          issuedRow={data.items.find((link) => link.id === newLink)}
          now={now}
          stamp={exactStamp}
        />
      )}
    </div>
  );
}
