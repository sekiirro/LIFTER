'use client';

import { ArrowDown, ArrowUp, ChevronRight, Search, X } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import MorphingPageDots from '../ui/MorphingPageDots';
import { amount, date, daysBetween, rateText, tone, type Copy } from './format';
import {
  currencyOrder,
  egpMinor,
  hasActiveFilters,
  installmentStatus,
  INSTALLMENT_STATUSES,
  isMissingRate,
  type Collection,
  type Commission,
  type Filters,
  type Installment,
  type ReportKind,
  type SortKey,
} from './model';
import { monthLabel } from './MonthPicker';
import type { BoardData } from './ReportsBoard';
import styles from './board.module.css';

type Row = Collection | Commission | Installment;
type Column = {
  key: string;
  head: string;
  sort?: SortKey;
  end?: boolean;
  cell: (row: never) => ReactNode;
};

export const statusCopy = {
  overdue: 'overdue',
  partial: 'partialStatus',
  unpaid: 'unpaid',
  nodue: 'nodue',
  paid: 'fullyPaid',
} as const;

export function Money({
  minor,
  currency,
}: {
  minor: bigint | string;
  currency: string;
}) {
  return (
    <span className={styles.money} dir="ltr">
      {amount(minor, currency)} <small>{currency}</small>
    </span>
  );
}

export function NoRate({ label }: { label: string }) {
  return <span className={styles.missing}>{label}</span>;
}

export function Records({
  report,
  data,
  rows,
  page,
  filters,
  labels,
  locale,
  t,
  selectedId,
  onSelect,
  onFilter,
  onClear,
}: {
  report: ReportKind;
  data: BoardData;
  rows: Row[];
  page: { pages: number; index: number; start: number; rows: Row[] };
  filters: Filters;
  labels: Map<string, string>;
  locale: Locale;
  t: Copy;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onFilter: (change: Partial<Filters>) => void;
  onClear: () => void;
}) {
  const all: Row[] =
    (report === 'collections'
      ? data.collections
      : report === 'commissions'
        ? data.commissions
        : data.installments) ?? [];
  const label = (packageId: string) => labels.get(packageId) ?? t('package');
  const currencies = [
    ...new Set(
      all.flatMap((row) =>
        'byCurrency' in row ? Object.keys(row.byCurrency) : [row.currency],
      ),
    ),
  ].sort(currencyOrder);
  const packageIds = [...new Set(all.map((row) => row.packageId))].sort(
    (a, b) => label(a).localeCompare(label(b)),
  );
  const idOf = (row: Row) => ('id' in row ? row.id : row.packageId);
  const nameOf = (row: Row) =>
    'clientName' in row ? row.clientName || t('unnamed') : label(row.packageId);

  const client = (row: Collection | Installment) => (
    <span className={styles.client}>
      <bdi>{row.clientName || t('unnamed')}</bdi>
      {'isPlanClient' in row && row.isPlanClient && <em>{t('planClient')}</em>}
    </span>
  );
  const dueNote = (row: Installment) => {
    if (!row.dueOn || BigInt(row.remainingMinor) === 0n) return null;
    const days = daysBetween(data.today, row.dueOn);
    return (
      <small data-warn={days < 0 || undefined}>
        {days < 0
          ? t('daysOver', { n: -days })
          : days === 0
            ? t('dueToday')
            : t('daysIn', { n: days })}
      </small>
    );
  };

  const columns: Column[] =
    report === 'collections'
      ? [
          { key: 'client', head: t('c.client'), sort: 'client', cell: client },
          {
            key: 'date',
            head: t('c.date'),
            sort: 'date',
            cell: (row: Collection) => date(row.recordedAt, locale),
          },
          {
            key: 'package',
            head: t('c.package'),
            sort: 'package',
            cell: (row: Collection) => label(row.packageId),
          },
          {
            key: 'amount',
            head: t('c.amount'),
            sort: 'amount',
            end: true,
            cell: (row: Collection) => (
              <Money minor={row.amountMinor} currency={row.currency} />
            ),
          },
          {
            key: 'rate',
            head: t('c.rate'),
            end: true,
            cell: (row: Collection) =>
              row.currency === 'EGP' ? (
                <span className={styles.none}>—</span>
              ) : row.rate ? (
                <span dir="ltr">{rateText(row.rate)}</span>
              ) : (
                <NoRate label={t('noRateShort')} />
              ),
          },
          {
            key: 'egp',
            head: t('c.egp'),
            sort: 'egp',
            end: true,
            cell: (row: Collection) => {
              const minor = egpMinor(row.egpExact);
              return minor === null || isMissingRate(row) ? (
                <NoRate label={t('notConverted')} />
              ) : (
                <Money minor={minor} currency="EGP" />
              );
            },
          },
        ]
      : report === 'commissions'
        ? [
            {
              key: 'package',
              head: t('category'),
              sort: 'package',
              cell: (row: Commission) => label(row.packageId),
            },
            {
              key: 'amount',
              head: t('c.commission'),
              sort: 'amount',
              end: true,
              cell: (row: Commission) => (
                <span className={styles.stack}>
                  {Object.entries(row.byCurrency)
                    .sort(([a], [b]) => currencyOrder(a, b))
                    .map(([currency, value]) => (
                      <Money key={currency} minor={value} currency={currency} />
                    ))}
                </span>
              ),
            },
            {
              key: 'share',
              head: t('c.share'),
              end: true,
              cell: (row: Commission) => (
                <span className={styles.stack}>
                  {Object.entries(row.byCurrency)
                    .sort(([a], [b]) => currencyOrder(a, b))
                    .map(([currency, value]) => {
                      const total = (data.commissions ?? []).reduce(
                        (sum, item) =>
                          sum + BigInt(item.byCurrency[currency] ?? 0),
                        0n,
                      );
                      const percent =
                        total > 0n
                          ? Number((BigInt(value) * 1000n) / total) / 10
                          : 0;
                      return (
                        <span key={currency} className={styles.share}>
                          <span className={styles.shareTrack} aria-hidden>
                            <span
                              data-tone={tone(currency)}
                              style={{ inlineSize: `${percent}%` }}
                            />
                          </span>
                          <span dir="ltr">
                            {percent}% {currency}
                          </span>
                        </span>
                      );
                    })}
                </span>
              ),
            },
            {
              key: 'egp',
              head: t('commissionEgp'),
              sort: 'egp',
              end: true,
              cell: (row: Commission) =>
                row.egpMinor === null ? (
                  <NoRate label={t('notConverted')} />
                ) : (
                  <span className={styles.stack}>
                    <Money minor={row.egpMinor} currency="EGP" />
                    {row.pending > 0 && (
                      <NoRate label={t('missingCount', { n: row.pending })} />
                    )}
                  </span>
                ),
            },
          ]
        : [
            {
              key: 'client',
              head: t('c.client'),
              sort: 'client',
              cell: client,
            },
            {
              key: 'package',
              head: t('c.package'),
              sort: 'package',
              cell: (row: Installment) => label(row.packageId),
            },
            {
              key: 'date',
              head: t('c.due'),
              sort: 'date',
              cell: (row: Installment) =>
                row.dueOn ? (
                  <span className={styles.stack}>
                    {date(row.dueOn, locale)}
                    {dueNote(row)}
                  </span>
                ) : (
                  <span className={styles.none}>
                    {BigInt(row.remainingMinor) > 0n ? t('nodue') : '—'}
                  </span>
                ),
            },
            {
              key: 'amount',
              head: t('c.amount'),
              sort: 'amount',
              end: true,
              cell: (row: Installment) => (
                <Money minor={row.amountMinor} currency={row.currency} />
              ),
            },
            {
              key: 'paid',
              head: t('c.paid'),
              sort: 'paid',
              end: true,
              cell: (row: Installment) => {
                const percent =
                  Number(
                    (BigInt(row.paidMinor) * 100n) /
                      BigInt(row.amountMinor || 1),
                  ) || 0;
                return (
                  <span className={styles.stack}>
                    <Money minor={row.paidMinor} currency={row.currency} />
                    <span className={styles.shareTrack} aria-hidden>
                      <span
                        data-tone={tone(row.currency)}
                        style={{ inlineSize: `${percent}%` }}
                      />
                    </span>
                  </span>
                );
              },
            },
            {
              key: 'remaining',
              head: t('c.remaining'),
              sort: 'remaining',
              end: true,
              cell: (row: Installment) => (
                <Money minor={row.remainingMinor} currency={row.currency} />
              ),
            },
            {
              key: 'status',
              head: t('c.status'),
              cell: (row: Installment) => {
                const status = installmentStatus(row, data.today);
                return (
                  <span className={styles.status} data-status={status}>
                    {t(statusCopy[status])}
                  </span>
                );
              },
            },
          ];

  const grouped = filters.sort.key === 'amount' && currencies.length > 1;
  const currencyOfRow = (row: Row) =>
    'byCurrency' in row
      ? (Object.keys(row.byCurrency).sort(currencyOrder)[0] ?? '')
      : row.currency;

  const chips: { key: string; label: string; clear: Partial<Filters> }[] = [];
  if (filters.query)
    chips.push({ key: 'q', label: filters.query, clear: { query: '' } });
  if (filters.currency !== 'all')
    chips.push({
      key: 'c',
      label: filters.currency,
      clear: { currency: 'all', day: null },
    });
  if (filters.packageId !== 'all')
    chips.push({
      key: 'p',
      label: label(filters.packageId),
      clear: { packageId: 'all' },
    });
  if (filters.missing)
    chips.push({
      key: 'm',
      label: t('missingRate'),
      clear: { missing: false },
    });
  if (filters.day !== null)
    chips.push({
      key: 'd',
      label: date(
        `${data.month}-${String(filters.day).padStart(2, '0')}`,
        locale,
      ),
      clear: { day: null },
    });
  if (filters.status !== 'all')
    chips.push({
      key: 's',
      label: t(statusCopy[filters.status]),
      clear: { status: 'all' },
    });

  const hasMissing =
    report !== 'installments' &&
    all.some((row) =>
      'pending' in row ? row.pending > 0 : isMissingRate(row as Collection),
    );

  return (
    <section className={styles.records} aria-label={t(report)}>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Search aria-hidden />
          <input
            type="search"
            value={filters.query}
            aria-label={t(
              report === 'commissions' ? 'searchPackage' : 'search',
            )}
            placeholder={t(
              report === 'commissions' ? 'searchPackage' : 'search',
            )}
            onChange={(event) => onFilter({ query: event.target.value })}
          />
        </label>
        {currencies.length > 1 && (
          <div
            className={styles.segmented}
            role="group"
            aria-label={t('currency')}
          >
            {['all', ...currencies].map((currency) => (
              <button
                key={currency}
                type="button"
                aria-pressed={filters.currency === currency}
                onClick={() => onFilter({ currency, day: null })}
              >
                {currency === 'all' ? t('all') : currency}
              </button>
            ))}
          </div>
        )}
        {packageIds.length > 1 && report !== 'commissions' && (
          <select
            className={styles.select}
            aria-label={t('package')}
            value={filters.packageId}
            onChange={(event) => onFilter({ packageId: event.target.value })}
          >
            <option value="all">{t('anyPackage')}</option>
            {packageIds.map((id) => (
              <option key={id} value={id}>
                {label(id)}
              </option>
            ))}
          </select>
        )}
        {report === 'installments' && (
          <select
            className={styles.select}
            aria-label={t('status')}
            value={filters.status}
            onChange={(event) =>
              onFilter({ status: event.target.value as Filters['status'] })
            }
          >
            <option value="all">{t('anyStatus')}</option>
            {INSTALLMENT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(statusCopy[status])}
              </option>
            ))}
          </select>
        )}
        {hasMissing && (
          <button
            type="button"
            className={styles.toggle}
            aria-pressed={filters.missing}
            onClick={() => onFilter({ missing: !filters.missing })}
          >
            {t('missingRate')}
          </button>
        )}
      </div>

      {hasActiveFilters(filters) && (
        <div className={styles.chips}>
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className={styles.chip}
              aria-label={t('remove', { name: chip.label })}
              onClick={() => onFilter(chip.clear)}
            >
              <bdi>{chip.label}</bdi>
              <X aria-hidden />
            </button>
          ))}
          <button type="button" className={styles.link} onClick={onClear}>
            {t('clear')}
          </button>
          <span className={styles.note} role="status">
            {t(report === 'installments' ? 'filteredCurrent' : 'filtered')}
          </span>
        </div>
      )}

      {rows.length === 0 ? (
        <div className={styles.empty}>
          <p>
            {all.length === 0
              ? t(`empty.${report}`, {
                  month: monthLabel(data.month, locale),
                })
              : t('empty.filtered')}
          </p>
          {all.length > 0 && (
            <button type="button" className={styles.link} onClick={onClear}>
              {t('clear')}
            </button>
          )}
        </div>
      ) : (
        <div className={styles.tableScroll}>
          <table className={styles.table} data-report={report}>
            <caption className={styles.srOnly}>{t(report)}</caption>
            <thead>
              <tr>
                {columns.map((column) => {
                  const active =
                    column.sort && filters.sort.key === column.sort;
                  const Arrow =
                    filters.sort.direction === 'asc' ? ArrowUp : ArrowDown;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      data-col={column.key}
                      data-end={column.end || undefined}
                      aria-sort={
                        active
                          ? filters.sort.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                    >
                      {column.sort ? (
                        <button
                          type="button"
                          onClick={() =>
                            onFilter({
                              sort: {
                                key: column.sort!,
                                direction:
                                  active && filters.sort.direction === 'asc'
                                    ? 'desc'
                                    : 'asc',
                              },
                            })
                          }
                        >
                          {column.head}
                          {active && <Arrow aria-hidden />}
                        </button>
                      ) : (
                        column.head
                      )}
                    </th>
                  );
                })}
                <th scope="col" data-col="open">
                  <span className={styles.srOnly}>{t('c.details')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row, index) => {
                const id = idOf(row);
                const group =
                  grouped &&
                  (index === 0 ||
                    currencyOfRow(page.rows[index - 1]!) !==
                      currencyOfRow(row));
                return (
                  <Fragment key={id}>
                    {group && (
                      <tr className={styles.group}>
                        <th colSpan={columns.length + 1} scope="colgroup">
                          {t('sortGroup', { currency: currencyOfRow(row) })}
                        </th>
                      </tr>
                    )}
                    <tr
                      aria-selected={selectedId === id}
                      onClick={() => onSelect(id)}
                    >
                      {columns.map((column) => (
                        <td
                          key={column.key}
                          data-col={column.key}
                          data-end={column.end || undefined}
                          data-label={column.head}
                        >
                          {column.cell(row as never)}
                        </td>
                      ))}
                      <td data-col="open">
                        <button
                          type="button"
                          className={styles.open}
                          aria-label={t('open', { name: nameOf(row) })}
                          onClick={(event) => {
                            event.stopPropagation();
                            onSelect(id);
                          }}
                        >
                          <ChevronRight aria-hidden className={styles.flip} />
                        </button>
                      </td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {rows.length > 0 && (
        <footer className={styles.footer}>
          <span className={styles.note}>
            {t('showing', {
              from: page.start + 1,
              to: page.start + page.rows.length,
              total: rows.length,
            })}
          </span>
          <MorphingPageDots
            total={page.pages}
            page={page.index}
            onPageChange={(next) => onFilter({ page: next })}
            label={t('pages')}
            previousLabel={t('pagePrevious')}
            nextLabel={t('pageNext')}
            pageLabel={(n, total) => t('page', { n, total })}
            dir={locale === 'ar' ? 'rtl' : 'ltr'}
          />
        </footer>
      )}
    </section>
  );
}
