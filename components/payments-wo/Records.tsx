import { ListFilter, X } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import MorphingPageDots from '../ui/MorphingPageDots';
import { SearchField } from '../ui/SearchField';
import { Select } from '../ui/Select';
import { date, money, tone, type Copy } from './format';
import {
  noFilters,
  outstandingByCurrency,
  type Filters,
  type Item,
  type Quick,
  type Summary,
  type Tab,
} from './model';
import { statusText } from './Panel';
import styles from './board.module.css';

const TABS: Tab[] = ['all', 'installment', 'paid', 'refunded', 'notApproved'];
const QUICK: Quick[] = ['overdue', 'soon', 'noDue', 'pending', 'rejected'];
const SORTS = ['newest', 'nextDue', 'outstanding', 'recent', 'name'] as const;

export function Records({
  items,
  view,
  page,
  totalMatched,
  totalWorkspaceCount,
  filteredOutstanding,
  filters,
  summary,
  packages,
  currencies,
  selectedKey,
  today,
  locale,
  t,
  closeLabel,
  onFilter,
  onSelect,
  onRecord,
  onReview,
}: {
  items: Item[];
  /** The complete filtered result, before paging. */
  view: Item[];
  page: { index: number; pages: number; rows: Item[] };
  /** Server-side total matched count (when server-paginated). */
  totalMatched?: number;
  /** Server-side total workspace count (when server-paginated). */
  totalWorkspaceCount?: number;
  /** Server-side filtered outstanding balances by currency (when server-paginated). */
  filteredOutstanding?: [string, bigint][];
  filters: Filters;
  summary: Summary;
  packages: string[];
  currencies: string[];
  selectedKey: string | null;
  today: string;
  locale: Locale;
  t: Copy;
  closeLabel: string;
  onFilter: (change: Partial<Filters>) => void;
  onSelect: (key: string) => void;
  onRecord: (item: Item) => void;
  onReview: (item: Item) => void;
}) {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const shortDate = (value: string) =>
    date(value, locale, { day: 'numeric', month: 'short' });
  const filtered =
    filters.tab !== 'all' ||
    filters.quick !== null ||
    filters.query !== '' ||
    filters.pack !== '' ||
    filters.currency !== '' ||
    filters.balance !== '' ||
    filters.day !== null;
  const select = (
    label: string,
    value: string,
    options: [string, string][],
    onChange: (value: string) => void,
    active: boolean,
  ) => (
    <div className={styles.filterBox} data-active={active || undefined}>
      <Select
        label={label}
        closeLabel={closeLabel}
        dir={dir}
        // The shared Select reserves '' for its placeholder.
        data={options.map(([v, text]) => ({ value: v || 'any', label: text }))}
        value={value || 'any'}
        onChange={(next) => onChange(next === 'any' ? '' : next)}
      />
    </div>
  );
  const balances = filteredOutstanding ?? outstandingByCurrency(view);
  const matchedCount = totalMatched ?? view.length;
  const totalCount = totalWorkspaceCount ?? items.length;

  return (
    <section className={styles.records} aria-label={t('records')}>
      <div className={styles.toolbar}>
        <div
          className={styles.tabs}
          role="group"
          aria-label={t('statusLabel')}
          style={
            { '--index': TABS.indexOf(filters.tab) } as React.CSSProperties
          }
        >
          <span className={styles.indicator} aria-hidden />
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={filters.tab === tab}
              onClick={() => onFilter({ tab, quick: null })}
            >
              <span>{t(`tab.${tab}`)}</span>
              <small>{summary.tabs[tab]}</small>
            </button>
          ))}
        </div>
        <SearchField
          label={t('search')}
          placeholder={t('search')}
          value={filters.query}
          onChange={(event) => onFilter({ query: event.currentTarget.value })}
          className={styles.search}
        />
      </div>

      <div className={styles.filters}>
        <ListFilter className={styles.filterIcon} aria-hidden />
        {select(
          t('filter.package'),
          filters.pack,
          [
            ['', t('filter.anyPackage')],
            ...packages.map((p): [string, string] => [p, p]),
          ],
          (pack) => onFilter({ pack }),
          filters.pack !== '',
        )}
        {select(
          t('filter.currency'),
          filters.currency,
          [
            ['', t('filter.anyCurrency')],
            ...currencies.map((c): [string, string] => [c, c]),
          ],
          (currency) => onFilter({ currency }),
          filters.currency !== '',
        )}
        {select(
          t('filter.balance'),
          filters.balance,
          [
            ['', t('filter.anyBalance')],
            ['with', t('filter.withBalance')],
            ['without', t('filter.noBalance')],
          ],
          (balance) => onFilter({ balance: balance as Filters['balance'] }),
          filters.balance !== '',
        )}
        <div className={styles.sortBox}>
          <Select
            label={t('sort.label')}
            closeLabel={closeLabel}
            dir={dir}
            data={SORTS.map((value) => ({ value, label: t(`sort.${value}`) }))}
            value={filters.sort}
            onChange={(sort) => onFilter({ sort: sort as Filters['sort'] })}
          />
        </div>
      </div>

      <div className={styles.chips} role="group" aria-label={t('quickLabel')}>
        {QUICK.map((quick) => (
          <button
            key={quick}
            type="button"
            aria-pressed={filters.quick === quick}
            data-kind={quick}
            data-zero={summary.quick[quick] === 0 || undefined}
            onClick={() =>
              onFilter({
                quick: filters.quick === quick ? null : quick,
                tab: 'all',
              })
            }
          >
            {t(`quick.${quick}`)} <small>{summary.quick[quick]}</small>
          </button>
        ))}
        {filters.day && (
          <button
            type="button"
            aria-pressed
            onClick={() => onFilter({ day: null })}
          >
            {t('dueOn', { date: shortDate(filters.day) })}
            <X aria-hidden />
          </button>
        )}
        {filtered && (
          <button
            type="button"
            className={styles.link}
            onClick={() => onFilter({ ...noFilters, sort: filters.sort })}
          >
            {t('clear')}
          </button>
        )}
      </div>

      <p className={styles.count} aria-live="polite">
        {t('inView', { n: matchedCount, total: totalCount })}
        {balances.length > 0 && (
          <>
            {' · '}
            {t('viewBalance')}{' '}
            {balances.map(([currency, minor], i) => (
              <span key={currency}>
                {i > 0 && ' · '}
                <bdi dir="ltr">{money(minor, currency)}</bdi>
              </span>
            ))}
          </>
        )}
      </p>

      {page.rows.length === 0 ? (
        <div className={styles.empty}>
          <h2>{t(totalCount === 0 ? 'empty.title' : 'noMatch.title')}</h2>
          <p>{t(totalCount === 0 ? 'empty.body' : 'noMatch.body')}</p>
          {totalCount > 0 && (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => onFilter({ ...noFilters, sort: filters.sort })}
            >
              {t('clear')}
            </button>
          )}
        </div>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('col.client')}</th>
              <th scope="col" data-num data-col="price">
                {t('price')}
              </th>
              <th scope="col" data-num data-col="paid">
                {t('paid')}
              </th>
              <th scope="col" data-num>
                {t('outstanding')}
              </th>
              <th scope="col" data-col="progress">
                {t('col.progress')}
              </th>
              <th scope="col">{t('col.nextDue')}</th>
              <th scope="col">
                <span className={styles.srOnly}>{t('col.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody key={`${filters.tab}:${filters.quick}:${page.index}`}>
            {page.rows.map((item) => {
              const approved = item.status !== 'notApproved';
              const cash = (minor: bigint) => (
                <bdi dir="ltr">{money(minor, item.row.currency)}</bdi>
              );
              return (
                <tr
                  key={item.key}
                  data-selected={selectedKey === item.key || undefined}
                  onClick={() => onSelect(item.key)}
                >
                  <th scope="row">
                    <button
                      type="button"
                      className={styles.who}
                      aria-current={selectedKey === item.key || undefined}
                      title={item.row.name}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(item.key);
                      }}
                    >
                      <bdi dir="auto">{item.row.name}</bdi>
                      <small>{item.row.package_name ?? t('noPackage')}</small>
                    </button>
                  </th>
                  <td data-num data-col="price">
                    {cash(item.price)}
                  </td>
                  <td data-num data-col="paid">
                    {approved ? cash(item.paid) : '—'}
                  </td>
                  <td
                    data-num
                    data-label={t('outstanding')}
                    data-due={item.outstanding > 0n || undefined}
                  >
                    {approved ? cash(item.outstanding) : '—'}
                  </td>
                  <td data-col="progress">
                    {!approved ? (
                      <span
                        className={styles.status}
                        data-status={item.row.approval_state}
                      >
                        {statusText(item, t)}
                      </span>
                    ) : item.status === 'paid' || item.status === 'refunded' ? (
                      <span className={styles.status} data-status={item.status}>
                        {statusText(item, t)}
                      </span>
                    ) : (
                      <span
                        className={styles.progress}
                        data-tone={tone(item.row.currency)}
                      >
                        <span aria-hidden>
                          <i style={{ inlineSize: `${item.percent ?? 0}%` }} />
                        </span>
                        {item.percent === null ? '—' : `${item.percent}%`}
                      </span>
                    )}
                  </td>
                  <td data-label={t('col.nextDue')}>
                    {item.nextDue ? (
                      <span
                        data-tone-text={
                          item.nextDue < today ? 'overdue' : undefined
                        }
                      >
                        {shortDate(item.nextDue)}
                        {item.nextDue < today && (
                          <small>{t('state.overdue')}</small>
                        )}
                      </span>
                    ) : item.isNoDue ? (
                      <span className={styles.quiet}>{t('noDueDate')}</span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-action>
                    {item.next && item.row.subscription_id ? (
                      <button
                        type="button"
                        className={styles.rowAction}
                        aria-label={t('recordFor', { name: item.row.name })}
                        onClick={(event) => {
                          event.stopPropagation();
                          onRecord(item);
                        }}
                      >
                        {t('record')}
                      </button>
                    ) : item.row.approval_state === 'pending-approval' ? (
                      <button
                        type="button"
                        className={styles.rowAction}
                        aria-label={t('reviewFor', { name: item.row.name })}
                        onClick={(event) => {
                          event.stopPropagation();
                          onReview(item);
                        }}
                      >
                        {t('reviewShort')}
                      </button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {page.pages > 1 && (
        <div className={styles.pages}>
          <MorphingPageDots
            total={page.pages}
            page={page.index}
            onPageChange={(next) => onFilter({ page: next })}
            label={t('pages')}
            previousLabel={t('previousPage')}
            nextLabel={t('nextPage')}
            pageLabel={(n, of) => t('pageOf', { n, total: of })}
            dir={dir}
          />
          <span>{t('pageOf', { n: page.index, total: page.pages })}</span>
        </div>
      )}
    </section>
  );
}
