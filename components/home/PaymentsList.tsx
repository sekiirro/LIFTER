'use client';

import Link from 'next/link';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from 'lucide-react';
import { readHomePaymentsPageAction } from '../../app/(app)/home-actions';
import { formatMinorUnits } from '../../lib/packages/money';
import type { WorkspacePaymentQueueItem } from '../../lib/registration-approval/read';
import {
  mapPaymentStatus,
  type PaymentStatus,
} from '../../lib/owner-operations/payment-status';
import type { Locale } from '../../lib/design/preferences';
import { cn } from '../../lib/utils';
import { Card } from '../ui/Card';
import { StatusPill, type Tone } from '../ds/StatusPill';
import { fill, formatCount } from './home-format';
import type { HomeCopy } from './home-copy';
import { comparePaymentRows, type PaymentSortKey } from './payments-sort';
import './home.css';

const PAGE_SIZE = 8;

const statusTone: Record<PaymentStatus, Tone> = {
  paid: 'green',
  installment: 'orange',
  refunded: 'gray',
  notApproved: 'red',
};

export function PaymentsList({
  items,
  totalCount,
  workspaceId,
  locale,
  copy,
}: {
  items: WorkspacePaymentQueueItem[] | null;
  /** Full-workspace payment row count; enables server-backed search/sort/pagination when > items.length. */
  totalCount?: number;
  workspaceId: string;
  locale: Locale;
  copy: HomeCopy;
}) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<{
    key: PaymentSortKey;
    dir: 'asc' | 'desc';
  } | null>(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const serverBacked =
    items !== null &&
    typeof totalCount === 'number' &&
    totalCount > items.length;
  const initialRequestKey = JSON.stringify({
    workspaceId,
    q: '',
    sort: null,
    page: 0,
  });
  const [serverState, setServerState] = useState<{
    items: WorkspacePaymentQueueItem[];
    totalMatched: number;
    page: number;
    key: string;
  } | null>(() =>
    serverBacked && items
      ? {
          items,
          totalMatched: totalCount,
          page: 0,
          key: initialRequestKey,
        }
      : null,
  );
  const [loadError, setLoadError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [pending, startTransition] = useTransition();
  const reqSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const requestKey = JSON.stringify({
    workspaceId,
    q: debouncedQuery.trim(),
    sort,
    page,
  });

  useEffect(() => {
    if (!serverBacked) return;
    // Initial default state is already hydrated from SSR; skip redundant mount fetch unless retrying.
    if (serverState?.key === requestKey && retryNonce === 0) return;
    const id = ++reqSeq.current;
    startTransition(() => {
      void readHomePaymentsPageAction({
        workspaceId,
        search: debouncedQuery.trim() || null,
        sortKey: sort?.key ?? null,
        sortDir: sort?.dir ?? 'asc',
        page: page + 1,
        pageSize: PAGE_SIZE,
      })
        .then((res) => {
          if (reqSeq.current !== id) return;
          if (!res) {
            setLoadError(true);
            return;
          }
          setLoadError(false);
          setServerState({
            items: res.items,
            totalMatched: res.totalMatched,
            page: Math.max(0, res.page - 1),
            key: requestKey,
          });
        })
        .catch(() => {
          if (reqSeq.current === id) setLoadError(true);
        });
    });
  }, [
    serverBacked,
    workspaceId,
    debouncedQuery,
    sort,
    page,
    requestKey,
    retryNonce,
    serverState?.key,
  ]);

  const statusLabel: Record<PaymentStatus, string> = useMemo(
    () => ({
      paid: copy.t['s90.dash.payments.paid'],
      installment: copy.t['s90.dash.payments.installment'],
      refunded: copy.t['s90.dash.payments.refunded'],
      notApproved: copy.t['s90.dash.payments.notApproved'],
    }),
    [copy],
  );

  const isStale = serverBacked && serverState?.key !== requestKey;
  const sourceItems = useMemo(
    () =>
      serverBacked
        ? loadError && isStale
          ? []
          : (serverState?.items ?? items ?? [])
        : (items ?? []),
    [serverBacked, loadError, isStale, serverState?.items, items],
  );

  const rows = useMemo(
    () =>
      sourceItems.map((item, originalIndex) => {
        const status = mapPaymentStatus(item);
        return {
          id: item.subscription_id ?? `client:${item.client_id}`,
          originalIndex,
          client: item.name,
          packageName: item.package_name,
          currency: item.currency,
          minor: BigInt(item.price_minor),
          amount: formatMinorUnits(
            item.price_minor,
            item.currency,
            locale,
            true,
          ),
          outstanding: item.unpaid_by_currency.length
            ? item.unpaid_by_currency
                .map((a) =>
                  formatMinorUnits(a.unpaid_minor, a.currency, locale, true),
                )
                .join(' + ')
            : copy.t['s90.dash.payments.none'],
          status,
          href: item.subscription_id
            ? `/payments/${encodeURIComponent(item.subscription_id)}?workspace=${encodeURIComponent(workspaceId)}&client=${encodeURIComponent(item.client_id)}`
            : null,
        };
      }),
    [sourceItems, locale, workspaceId, copy],
  );

  const visible = useMemo(() => {
    if (serverBacked) return rows;
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? rows.filter((r) => r.client.toLowerCase().includes(needle))
      : rows;
    if (!sort) return filtered;
    return [...filtered].sort((a, b) =>
      comparePaymentRows(a, b, sort, locale, statusLabel),
    );
  }, [serverBacked, rows, query, sort, locale, statusLabel]);

  const totalMatched = serverBacked
    ? loadError && isStale
      ? 0
      : (serverState?.totalMatched ?? totalCount ?? visible.length)
    : visible.length;
  const pages = Math.max(1, Math.ceil(totalMatched / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const pageRows = serverBacked
    ? visible
    : visible.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const selectedOnPage = pageRows.filter((r) => selected.has(r.id)).length;
  const allOnPage = pageRows.length > 0 && selectedOnPage === pageRows.length;
  const someOnPage = selectedOnPage > 0 && !allOnPage;

  // P03-14: indeterminate checkbox state when some rows on the page are selected
  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someOnPage;
    }
  }, [someOnPage]);

  function toggleSort(key: PaymentSortKey) {
    setSort((prev) =>
      prev?.key !== key
        ? { key, dir: 'asc' }
        : prev.dir === 'asc'
          ? { key, dir: 'desc' }
          : null,
    );
    setPage(0);
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const sortHead = (key: PaymentSortKey, label: string, className?: string) => {
    const active = sort?.key === key ? sort.dir : null;
    return (
      <th
        scope="col"
        aria-sort={
          active === 'asc'
            ? 'ascending'
            : active === 'desc'
              ? 'descending'
              : 'none'
        }
        className={cn(
          'home-note px-3 py-1 text-start font-medium text-label-secondary',
          className,
        )}
      >
        <button
          type="button"
          onClick={() => toggleSort(key)}
          aria-label={fill(copy.s.sortBy, { column: label })}
          className="-mx-2 inline-flex min-h-[var(--control-lg)] cursor-pointer items-center gap-1 rounded-full px-2 transition-colors hover:bg-fill-tertiary hover:text-label pointer-coarse:min-h-[var(--hit-min)]"
        >
          {label}
          {active === 'asc' ? (
            <ArrowUp aria-hidden className="size-3.5 shrink-0" />
          ) : active === 'desc' ? (
            <ArrowDown aria-hidden className="size-3.5 shrink-0" />
          ) : (
            <ArrowUpDown
              aria-hidden
              className="size-3.5 shrink-0 text-label-tertiary opacity-60"
            />
          )}
        </button>
      </th>
    );
  };

  const Prev = locale === 'ar' ? ChevronRight : ChevronLeft;
  const Next = locale === 'ar' ? ChevronLeft : ChevronRight;
  const hasRows = items !== null && items.length > 0;

  const pill = (status: PaymentStatus) => (
    <StatusPill tone={statusTone[status]} dot className="h-6 px-2.5">
      {statusLabel[status]}
    </StatusPill>
  );

  return (
    <Card
      as="section"
      aria-labelledby="home-payments"
      aria-busy={pending}
      data-tour="wo-home-payments"
      className="home-dashboard-card min-w-0"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-h-[var(--control-lg)] flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id="home-payments" className="home-section m-0">
            {copy.t['s90.dash.payments.title']}
          </h2>
          {/* P03-14: Reserved inline toolbar slot for selection feedback so toggling selection never shifts table rows */}
          <span
            aria-live="polite"
            className="home-note inline-flex items-center gap-2 text-label-secondary"
          >
            {selected.size > 0 ? (
              <>
                <span>
                  {fill(copy.s.selectedCount, {
                    count: formatCount(selected.size, locale),
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="home-press inline-flex min-h-[var(--control-sm)] cursor-pointer items-center rounded-full px-2 font-medium text-tint-text hover:bg-fill-quaternary pointer-coarse:min-h-[var(--hit-min)]"
                >
                  {copy.s.clearSelection}
                </button>
              </>
            ) : sort?.key === 'amount' ? (
              <span className="home-cap text-label-secondary">
                {copy.s.sortByCurrency}
              </span>
            ) : null}
          </span>
        </div>

        {/* P03-18: Show search only when the workspace actually has payment rows */}
        {hasRows ? (
          <label className="relative block w-full sm:w-72">
            <span className="sr-only">
              {copy.t['s90.dash.payments.search']}
            </span>
            <Search
              aria-hidden
              className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-label-secondary"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
              placeholder={copy.t['s90.dash.payments.search']}
              className="home-field min-h-[var(--hit-min)] w-full rounded-full border-0 bg-fill-tertiary ps-9 pe-4 text-label placeholder:text-label-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tint"
            />
          </label>
        ) : null}
      </header>

      {loadError ? (
        <div
          role="alert"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-fill-tertiary px-3 py-2 text-label"
        >
          <span className="home-body text-label-secondary">
            {copy.t['s90.dash.payments.unavailable']}
          </span>
          <button
            type="button"
            onClick={() => setRetryNonce((n) => n + 1)}
            className="home-press inline-flex min-h-[var(--control-sm)] cursor-pointer items-center rounded-full bg-fill-secondary px-3 font-medium text-tint-text hover:bg-fill-primary pointer-coarse:min-h-[var(--hit-min)]"
          >
            {locale === 'ar' ? 'إعادة المحاولة' : 'Retry'}
          </button>
        </div>
      ) : null}

      {items === null ? (
        <p className="home-body m-0 mt-3 text-label-secondary">
          {copy.t['s90.dash.payments.unavailable']}
        </p>
      ) : items.length === 0 ? (
        /* P03-18: Truthful standalone empty-workspace state without search/sort/select-all chrome */
        <p className="home-body m-0 mt-3 text-label-secondary">
          {copy.t['s90.dash.payments.empty']}
        </p>
      ) : (
        <>
          <div className="-mx-2 mt-3 overflow-x-auto">
            <table className="home-pay-table w-full">
              <caption className="sr-only">
                {copy.t['s90.dash.payments.title']}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="w-11 px-0.5 py-1 @2xl:px-2">
                    {/* P03-08 & P03-14 & P03-18: 44px hit label, page-scope aria-label, disabled on 0 matches */}
                    <label className="inline-flex size-[var(--hit-min)] cursor-pointer items-center justify-center sm:min-h-[var(--hit-min)] sm:min-w-[var(--hit-min)] sm:size-[var(--hit-min)]">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        aria-label={copy.s.selectPageAll}
                        checked={allOnPage}
                        disabled={pageRows.length === 0}
                        onChange={() =>
                          setSelected((prev) => {
                            const next = new Set(prev);
                            for (const r of pageRows) {
                              if (allOnPage) next.delete(r.id);
                              else next.add(r.id);
                            }
                            return next;
                          })
                        }
                        className="home-payments-select cursor-pointer disabled:cursor-default disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint"
                      />
                    </label>
                  </th>
                  <th
                    scope="col"
                    className="w-11 px-0.5 py-1 @2xl:px-2"
                    aria-label={copy.t['s90.dash.payments.expandRow']}
                  />
                  {sortHead(
                    'client',
                    copy.t['s90.dash.payments.client'],
                    '@2xl:w-[40%]',
                  )}
                  {sortHead(
                    'amount',
                    copy.t['s90.dash.payments.amount'],
                    'w-[32%] @2xl:w-[18%]',
                  )}
                  <th
                    scope="col"
                    className="home-note hidden px-3 py-1 text-start font-medium text-label-secondary @2xl:table-cell"
                  >
                    {copy.t['s90.dash.payments.outstanding']}
                  </th>
                  {sortHead(
                    'status',
                    copy.t['s90.dash.payments.status'],
                    'hidden @2xl:table-cell',
                  )}
                </tr>
              </thead>
              <tbody>
                {pageRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="home-body break-words [overflow-wrap:anywhere] px-2 py-6 text-label-secondary"
                    >
                      {fill(copy.s.noMatch, { query: query.trim() })}
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row) => (
                    <Fragment key={row.id}>
                      <tr
                        className="home-payments-row align-top @2xl:align-middle"
                        data-selected={selected.has(row.id)}
                        data-open={expanded === row.id}
                      >
                        <td className="w-11 px-0.5 py-1 @2xl:px-2">
                          <label className="inline-flex size-[var(--hit-min)] cursor-pointer items-center justify-center sm:min-h-[var(--hit-min)] sm:min-w-[var(--hit-min)] sm:size-[var(--hit-min)]">
                            <input
                              type="checkbox"
                              checked={selected.has(row.id)}
                              onChange={() => toggle(row.id)}
                              aria-label={fill(
                                copy.t['s90.dash.payments.selectRow'],
                                { name: row.client },
                              )}
                              className="home-payments-select cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint"
                            />
                          </label>
                        </td>
                        <td className="w-11 px-0.5 py-1 @2xl:px-2">
                          <button
                            type="button"
                            aria-label={copy.t['s90.dash.payments.expandRow']}
                            aria-expanded={expanded === row.id}
                            onClick={() =>
                              setExpanded((current) =>
                                current === row.id ? null : row.id,
                              )
                            }
                            className="home-press inline-flex size-8 max-lg:size-[var(--hit-min)] cursor-pointer items-center justify-center rounded-full text-label-secondary transition-colors hover:bg-fill-tertiary hover:text-label focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-tint pointer-coarse:size-[var(--hit-min)]"
                          >
                            <ChevronDown
                              aria-hidden
                              className={cn(
                                'size-4 transition-transform duration-200',
                                expanded === row.id && 'rotate-180',
                              )}
                            />
                          </button>
                        </td>
                        {/* P03-06 & P03-07: Wrapping client line + labeled outstanding detail on compact widths */}
                        <td className="home-row-name px-3 py-1 font-medium">
                          {row.href ? (
                            <Link
                              href={row.href}
                              className="block break-words [overflow-wrap:anywhere] rounded-[var(--radius-xs)] text-label no-underline transition-colors hover:text-tint-text"
                            >
                              <bdi>{row.client}</bdi>
                            </Link>
                          ) : (
                            <span className="block break-words [overflow-wrap:anywhere] text-label">
                              <bdi>{row.client}</bdi>
                            </span>
                          )}
                          <div className="home-cap mt-1 space-y-0.5 text-label-secondary @2xl:hidden">
                            <span className="block break-words">
                              <span>
                                {copy.t['s90.dash.payments.outstanding']}:{' '}
                              </span>
                              <bdi className="home-num">{row.outstanding}</bdi>
                            </span>
                          </div>
                        </td>
                        {/* P03-07: Compact amount wraps cleanly instead of clipping off-screen */}
                        <td className="home-body home-num px-3 py-1 @2xl:whitespace-nowrap">
                          <span className="block break-words">
                            <bdi>{row.amount}</bdi>
                          </span>
                          <span className="mt-0.5 block @2xl:hidden">
                            {pill(row.status)}
                          </span>
                        </td>
                        <td className="home-body home-num hidden whitespace-nowrap px-3 py-1 text-label-secondary @2xl:table-cell">
                          <bdi>{row.outstanding}</bdi>
                        </td>
                        <td className="hidden whitespace-nowrap px-3 py-1 @2xl:table-cell">
                          {pill(row.status)}
                        </td>
                      </tr>
                      {expanded === row.id ? (
                        <tr className="home-pay-detail">
                          <td colSpan={6}>
                            <div className="home-pay-reveal">
                              <div>
                                <div className="flex flex-wrap items-end gap-x-12 gap-y-4 px-4 pb-4 pt-1 ps-[7.25rem]">
                                  <dl className="m-0 flex min-w-0 flex-1 flex-wrap gap-x-12 gap-y-4">
                                    {(
                                      [
                                        [copy.s.packageName, row.packageName],
                                        [
                                          copy.t['s90.dash.payments.amount'],
                                          row.amount,
                                        ],
                                        [
                                          copy.t[
                                            's90.dash.payments.outstanding'
                                          ],
                                          row.outstanding,
                                        ],
                                      ] as const
                                    ).map(([term, detailValue]) =>
                                      detailValue ? (
                                        <div key={term} className="min-w-0">
                                          <dt className="home-cap text-label-secondary">
                                            {term}
                                          </dt>
                                          <dd className="home-section home-num m-0 mt-0.5 break-words text-label">
                                            <bdi>{detailValue}</bdi>
                                          </dd>
                                        </div>
                                      ) : null,
                                    )}
                                    <div>
                                      <dt className="home-cap text-label-secondary">
                                        {copy.t['s90.dash.payments.status']}
                                      </dt>
                                      <dd className="m-0 mt-1">
                                        {pill(row.status)}
                                      </dd>
                                    </div>
                                  </dl>
                                  {row.href ? (
                                    <Link
                                      href={row.href}
                                      className="home-body home-press inline-flex min-h-[var(--control-lg)] items-center gap-1 rounded-full bg-fill-tertiary px-4 font-medium text-tint-text no-underline transition-colors hover:bg-fill-secondary pointer-coarse:min-h-[var(--hit-min)]"
                                    >
                                      {copy.s.openPayment}
                                      <Next aria-hidden className="size-4" />
                                    </Link>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {totalMatched > PAGE_SIZE ? (
            <nav
              aria-label={copy.t['s90.dash.payments.pagination']}
              className="home-payments-pagination home-body mt-3 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-2 text-label-secondary"
            >
              <span className="home-num">
                {fill(copy.s.showingRange, {
                  from: formatCount(current * PAGE_SIZE + 1, locale),
                  to: formatCount(
                    Math.min((current + 1) * PAGE_SIZE, totalMatched),
                    locale,
                  ),
                  total: formatCount(totalMatched, locale),
                })}
              </span>
              <span className="home-payments-page-controls flex min-w-0 flex-wrap items-center justify-end gap-1">
                <button
                  type="button"
                  aria-label={copy.t['s90.dash.payments.previous']}
                  disabled={current === 0}
                  onClick={() => setPage(current - 1)}
                  className="inline-flex size-[var(--control-lg)] cursor-pointer items-center justify-center rounded-full hover:bg-fill-tertiary disabled:cursor-default disabled:opacity-40 pointer-coarse:size-[var(--hit-min)]"
                >
                  <Prev aria-hidden className="size-4" />
                </button>
                {Array.from({ length: pages }, (_, index) => index)
                  .filter(
                    (index) =>
                      Math.abs(index - current) <= 1 ||
                      index === 0 ||
                      index === pages - 1,
                  )
                  .map((index, position, shownPages) => (
                    <span key={index} className="contents">
                      {position > 0 && index - shownPages[position - 1]! > 1 ? (
                        <span aria-hidden className="px-1">
                          …
                        </span>
                      ) : null}
                      <button
                        type="button"
                        aria-label={fill(copy.s.pageNumber, {
                          page: formatCount(index + 1, locale),
                        })}
                        aria-current={index === current ? 'page' : undefined}
                        onClick={() => setPage(index)}
                        className={cn(
                          'inline-flex size-[var(--control-lg)] items-center justify-center rounded-full text-label transition-colors hover:bg-fill-tertiary cursor-pointer pointer-coarse:size-[var(--hit-min)]',
                          index === current &&
                            'bg-fill-secondary font-semibold',
                        )}
                      >
                        {formatCount(index + 1, locale)}
                      </button>
                    </span>
                  ))}
                <button
                  type="button"
                  aria-label={copy.t['s90.dash.payments.next']}
                  disabled={current >= pages - 1}
                  onClick={() => setPage(current + 1)}
                  className="inline-flex size-[var(--control-lg)] cursor-pointer items-center justify-center rounded-full hover:bg-fill-tertiary disabled:cursor-default disabled:opacity-40 pointer-coarse:size-[var(--hit-min)]"
                >
                  <Next aria-hidden className="size-4" />
                </button>
              </span>
            </nav>
          ) : null}
        </>
      )}
    </Card>
  );
}
