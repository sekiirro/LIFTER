'use client';

import { useMemo } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { TriangleAlert } from 'lucide-react';
import type { Locale } from '../../lib/design/preferences';
import { DayBars } from './DayBars';
import { Digits } from './Digits';
import { amount, date, money, tone, type Copy } from './format';
import {
  daysInMonth,
  dueInMonth,
  isMissingRate,
  summarizeCollections,
  summarizeCommissions,
  summarizeInstallments,
  type CurrencyBucket,
  type Filters,
  type ReportKind,
} from './model';
import { PartitionBar } from './PartitionBar';
import type { BoardData } from './ReportsBoard';
import styles from './board.module.css';

type Props = {
  data: BoardData;
  filters: Filters;
  labels: Map<string, string>;
  locale: Locale;
  t: Copy;
  lastDay: number;
  onFilter: (change: Partial<Filters>) => void;
};

export function Bands({ report, ...props }: Props & { report: ReportKind }) {
  if (report === 'collections') return <CollectionsBand {...props} />;
  if (report === 'commissions') return <CommissionsBand {...props} />;
  return <InstallmentsBand {...props} />;
}

function Dot({ currency }: { currency: string }) {
  return <i className={styles.dot} data-tone={tone(currency)} aria-hidden />;
}

function Totals({ items, t }: { items: CurrencyBucket[]; t: Copy }) {
  const list = items.length ? items : [{ currency: 'EGP', count: 0, sum: 0n }];
  return (
    <div className={styles.totals}>
      {list.map((item) => (
        <div key={item.currency}>
          <p className={styles.legend}>
            <Dot currency={item.currency} />
            {item.currency}
          </p>
          <p className={styles.figure}>
            <Digits value={amount(item.sum, item.currency)} />
          </p>
          <p className={styles.note}>{t('records', { n: item.count })}</p>
        </div>
      ))}
    </div>
  );
}

function Converted({
  title,
  minor,
  partial,
  empty,
  children,
  t,
}: {
  title: string;
  minor: bigint;
  partial: boolean;
  empty: boolean;
  children?: React.ReactNode;
  t: Copy;
}) {
  return (
    <section className={styles.zone}>
      <h2>
        {title}
        {!empty && (
          <span className={styles.badge} data-partial={partial || undefined}>
            {t(partial ? 'partial' : 'complete')}
          </span>
        )}
      </h2>
      <p className={styles.legend}>EGP</p>
      <p className={styles.figure} data-hero>
        <Digits value={amount(minor, 'EGP')} />
      </p>
      {empty ? <p className={styles.note}>{t('noneConverted')}</p> : children}
    </section>
  );
}

function CollectionsBand({
  data,
  filters,
  labels,
  locale,
  t,
  lastDay,
  onFilter,
}: Props) {
  const rows = data.collections ?? [];
  const summary = useMemo(
    () => summarizeCollections(data.collections ?? []),
    [data.collections],
  );
  const excluded = rows.filter(isMissingRate);
  const total = daysInMonth(data.month);
  const days = (currency: string) =>
    Array.from({ length: total }, (_, index) =>
      Number(summary.days.get(currency)?.get(index + 1)?.sum ?? 0n),
    );
  const dayDate = (day: number) =>
    date(`${data.month}-${String(day).padStart(2, '0')}`, locale);

  return (
    <div className={styles.band}>
      <section className={styles.zone}>
        <h2>
          {t('collected')}
          <small>{t('records', { n: summary.count })}</small>
        </h2>
        <Totals items={summary.byCurrency} t={t} />
        <p className={styles.note}>
          {t('actualOnly')}
          {data.reversals > 0 && ` ${t('reversals', { n: data.reversals })}`}
        </p>
      </section>

      <Converted
        title={t('converted')}
        minor={summary.convertedMinor}
        partial={summary.missingCount > 0}
        empty={summary.count === 0}
        t={t}
      >
        <PartitionBar
          label={t('coverage', {
            n: summary.convertedCount,
            total: summary.count,
          })}
          segments={[
            {
              key: 'covered',
              value: BigInt(summary.convertedCount),
              tone: 'covered',
              title: `${t('covered')}: ${summary.convertedCount}`,
            },
            {
              key: 'missing',
              value: BigInt(summary.missingCount),
              tone: 'missing',
              title: `${t('noRateShort')}: ${summary.missingCount}`,
            },
          ]}
        />
        <p className={styles.note}>
          {t('coverage', { n: summary.convertedCount, total: summary.count })}
        </p>
        {summary.missingCount > 0 && (
          <Popover.Root>
            <Popover.Trigger className={styles.excluded}>
              <TriangleAlert aria-hidden />
              <span>
                {t('leftOut', { n: summary.missingCount })} ·{' '}
                <bdi>
                  {summary.missing
                    .map((item) => money(item.sum, item.currency))
                    .join(' · ')}
                </bdi>
              </span>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                className={styles.popover}
                sideOffset={6}
                dir={locale === 'ar' ? 'rtl' : 'ltr'}
                aria-label={t('leftOutTitle')}
              >
                <strong>{t('leftOutTitle')}</strong>
                <p className={styles.note}>{t('leftOutNote')}</p>
                <ul className={styles.excludedList}>
                  {excluded.map((row) => (
                    <li key={row.id}>
                      <bdi>{row.clientName || t('unnamed')}</bdi>
                      <span>{date(row.recordedAt, locale)}</span>
                      <b dir="ltr">
                        {money(BigInt(row.amountMinor), row.currency)}
                      </b>
                    </li>
                  ))}
                </ul>
                <Popover.Close
                  className={styles.thisMonth}
                  onClick={() => onFilter({ missing: true, currency: 'all' })}
                >
                  {t('showThem')}
                </Popover.Close>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
      </Converted>

      <section className={styles.zone}>
        <h2>{t('byPackage')}</h2>
        <PackageBars
          items={summary.packages.map((item) => ({
            key: `${item.packageId}:${item.currency}`,
            packageId: item.packageId,
            currency: item.currency,
            sum: item.sum,
            note: String(item.count),
          }))}
          labels={labels}
          filters={filters}
          onFilter={onFilter}
          t={t}
        />
        {summary.count === 0 && (
          <p className={styles.note}>{t('dailyEmpty')}</p>
        )}
      </section>

      <section className={styles.zone}>
        <h2>
          {t('daily')}
          {summary.byCurrency.length > 1 && <small>{t('dailyNote')}</small>}
        </h2>
        {(summary.byCurrency.length
          ? summary.byCurrency.map((item) => item.currency)
          : ['EGP']
        ).map((currency) => (
          <div key={currency} className={styles.dayRow}>
            <p className={styles.legend}>
              <Dot currency={currency} />
              {currency}
            </p>
            <DayBars
              values={days(currency)}
              lastDay={lastDay}
              selected={filters.currency === currency ? filters.day : null}
              onSelect={(day) =>
                onFilter({ day, currency: day === null ? 'all' : currency })
              }
              tone={tone(currency)}
              label={t('dailyLabel', { currency })}
              describe={(day) => {
                const entry = summary.days.get(currency)?.get(day);
                return t('dayBar', {
                  date: dayDate(day),
                  amount: money(entry?.sum ?? 0n, currency),
                  n: entry?.count ?? 0,
                });
              }}
            />
          </div>
        ))}
        <p className={styles.axis} dir="ltr">
          <span>{dayDate(1)}</span>
          <span>{dayDate(Math.ceil(total / 2))}</span>
          <span>{dayDate(total)}</span>
        </p>
      </section>
    </div>
  );
}

function PackageBars({
  items,
  labels,
  filters,
  onFilter,
  t,
}: {
  items: {
    key: string;
    packageId: string;
    currency: string;
    sum: bigint;
    note: string;
  }[];
  labels: Map<string, string>;
  filters: Filters;
  onFilter: (change: Partial<Filters>) => void;
  t: Copy;
}) {
  const max = new Map<string, bigint>();
  for (const item of items)
    if (item.sum > (max.get(item.currency) ?? 0n))
      max.set(item.currency, item.sum);
  return (
    <ul className={styles.bars}>
      {items.map((item) => {
        const active =
          filters.packageId === item.packageId &&
          filters.currency === item.currency;
        const label = labels.get(item.packageId) ?? t('package');
        const peak = max.get(item.currency) ?? 0n;
        return (
          <li key={item.key}>
            <button
              type="button"
              aria-pressed={active}
              title={`${label} · ${money(item.sum, item.currency)}`}
              onClick={() =>
                onFilter(
                  active
                    ? { packageId: 'all', currency: 'all' }
                    : { packageId: item.packageId, currency: item.currency },
                )
              }
            >
              <span className={styles.barLabel}>{label}</span>
              <span className={styles.barValue} dir="ltr">
                {money(item.sum, item.currency)}
              </span>
              <span className={styles.barTrack} aria-hidden>
                <span
                  data-tone={tone(item.currency)}
                  style={{
                    inlineSize: `${peak > 0n ? Math.max(2, Number((item.sum * 1000n) / peak) / 10) : 0}%`,
                  }}
                />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function CommissionsBand({ data, filters, labels, t, onFilter }: Props) {
  const rows = data.commissions ?? [];
  const summary = summarizeCommissions(rows);
  return (
    <div className={styles.band} data-report="commissions">
      <section className={styles.zone}>
        <h2>{t('commissionTotals')}</h2>
        <Totals
          items={summary.byCurrency.map((item) => ({
            ...item,
            count: (data.collections ?? []).filter(
              (row) => row.currency === item.currency,
            ).length,
          }))}
          t={t}
        />
      </section>
      <Converted
        title={t('convertedCommission')}
        minor={summary.convertedMinor}
        partial={summary.pending > 0}
        empty={rows.length === 0}
        t={t}
      >
        {summary.pending > 0 && (
          <button
            type="button"
            className={styles.excluded}
            aria-pressed={filters.missing}
            onClick={() => onFilter({ missing: !filters.missing })}
          >
            <TriangleAlert aria-hidden />
            {t('missingCount', { n: summary.pending })}
          </button>
        )}
      </Converted>
      <section className={styles.zone} data-span>
        <h2>{t('share')}</h2>
        {summary.byCurrency.map((total) => {
          const parts = rows
            .filter((row) => total.currency in row.byCurrency)
            .map((row) => ({
              packageId: row.packageId,
              value: BigInt(row.byCurrency[total.currency]!),
            }))
            .sort((a, b) => Number(b.value - a.value));
          return (
            <div key={total.currency} className={styles.shareRow}>
              <p className={styles.legend}>
                <Dot currency={total.currency} />
                {total.currency}
              </p>
              <PartitionBar
                label={`${t('share')} ${total.currency}`}
                segments={parts.map((part, index) => {
                  const label = labels.get(part.packageId) ?? t('package');
                  const percent =
                    total.sum > 0n
                      ? Number((part.value * 1000n) / total.sum) / 10
                      : 0;
                  return {
                    key: part.packageId,
                    value: part.value,
                    tone: `${tone(total.currency)}${index % 2 ? '-soft' : ''}`,
                    title: `${label}: ${money(part.value, total.currency)} (${percent}%)`,
                    selected: filters.packageId === part.packageId,
                    onSelect: () =>
                      onFilter({
                        packageId:
                          filters.packageId === part.packageId
                            ? 'all'
                            : part.packageId,
                      }),
                    caption: (
                      <span className={styles.caption}>
                        <b>{percent}%</b> {label}
                      </span>
                    ),
                  };
                })}
              />
            </div>
          );
        })}
        {rows.length === 0 && <PartitionBar label={t('share')} segments={[]} />}
      </section>
    </div>
  );
}

function InstallmentsBand({ data, filters, locale, t, onFilter }: Props) {
  const rows = data.installments ?? [];
  const summary = summarizeInstallments(rows, data.today);
  const due = dueInMonth(rows, data.month, data.today);
  const total = daysInMonth(data.month);
  const todayDay = data.today.startsWith(data.month)
    ? Number(data.today.slice(8, 10))
    : null;
  const entries = [...due.entries()];
  const overdue = entries.reduce((sum, [, item]) => sum + item.overdue, 0);
  const upcoming = entries.reduce((sum, [, item]) => sum + item.upcoming, 0);
  const position = (day: number) => `${((day - 0.5) / total) * 100}%`;
  const dayDate = (day: number) =>
    date(`${data.month}-${String(day).padStart(2, '0')}`, locale);
  const statuses = [
    ['overdue', t('overdue')],
    ['partial', t('partialStatus')],
    ['unpaid', t('unpaid')],
    ['nodue', t('nodue')],
    ['paid', t('fullyPaid')],
  ] as const;

  return (
    <div className={styles.band} data-report="installments">
      <section className={styles.zone}>
        <h2>
          {t('balances')}
          <small>{t('records', { n: summary.count })}</small>
        </h2>
        {summary.totals.map((item) => (
          <div key={item.currency} className={styles.balance}>
            <p className={styles.legend}>
              <Dot currency={item.currency} />
              {item.currency}
              <small dir="ltr">
                {t('total')} {amount(item.total, item.currency)}
              </small>
            </p>
            <dl>
              {(
                [
                  ['paid', item.paid],
                  ['remaining', item.remaining],
                  ['overdue', item.overdue],
                ] as const
              ).map(([key, value]) => (
                <div
                  key={key}
                  data-warn={(key === 'overdue' && value > 0n) || undefined}
                >
                  <dd>
                    <Digits value={amount(value, item.currency)} />
                  </dd>
                  <dt>{t(key)}</dt>
                </div>
              ))}
            </dl>
            <PartitionBar
              label={`${t('balances')} ${item.currency}`}
              segments={[
                {
                  key: 'paid',
                  value: item.paid,
                  tone: tone(item.currency),
                  title: `${t('paid')}: ${money(item.paid, item.currency)}`,
                },
                {
                  key: 'overdue',
                  value: item.overdue,
                  tone: 'overdue',
                  title: `${t('overdue')}: ${money(item.overdue, item.currency)}`,
                },
                {
                  key: 'rest',
                  value: item.remaining - item.overdue,
                  tone: 'empty',
                  title: `${t('remaining')}: ${money(item.remaining, item.currency)}`,
                },
              ]}
            />
          </div>
        ))}
        {summary.count === 0 && (
          <PartitionBar label={t('balances')} segments={[]} />
        )}
        <p className={styles.note}>{t('currentNote')}</p>
      </section>

      <section className={styles.zone}>
        <h2>{t('status')}</h2>
        <div className={styles.statuses}>
          {statuses.map(([key, label]) => (
            <button
              key={key}
              type="button"
              data-status={key}
              data-zero={summary.counts[key] === 0 || undefined}
              aria-pressed={filters.status === key}
              onClick={() =>
                onFilter({ status: filters.status === key ? 'all' : key })
              }
            >
              <span>{label}</span>
              <Digits value={String(summary.counts[key])} />
            </button>
          ))}
        </div>
      </section>

      <section className={styles.zone}>
        <h2>{t('dueMonth')}</h2>
        <div className={styles.timeline} dir="ltr">
          <span className={styles.timelineAxis} aria-hidden />
          {todayDay && (
            <span
              className={styles.today}
              style={{ left: position(todayDay) }}
              aria-hidden
            >
              <em data-flip={todayDay > total / 2 || undefined}>
                {t('today')}
              </em>
            </span>
          )}
          {entries.map(([day, item]) => {
            const label = t('dueDay', { date: dayDate(day), ...item });
            const count = item.overdue + item.upcoming;
            return (
              <button
                key={day}
                type="button"
                className={styles.marker}
                data-overdue={item.overdue > 0 || undefined}
                style={{ left: position(day) }}
                aria-label={label}
                title={label}
                aria-pressed={filters.day === day}
                onClick={() =>
                  onFilter({ day: filters.day === day ? null : day })
                }
              >
                <span>{count > 1 ? count : ''}</span>
              </button>
            );
          })}
        </div>
        <p className={styles.axis} dir="ltr">
          <span>{dayDate(1)}</span>
          <span>{dayDate(Math.ceil(total / 2))}</span>
          <span>{dayDate(total)}</span>
        </p>
        <p className={styles.note}>
          {entries.length === 0 ? (
            t('dueNone')
          ) : (
            <>
              {t('overdueCount', { n: overdue })} ·{' '}
              {t('upcoming', { n: upcoming })}
            </>
          )}
        </p>
        {summary.counts.nodue > 0 && (
          <button
            type="button"
            className={styles.link}
            onClick={() => onFilter({ status: 'nodue', day: null })}
          >
            {t('noDueCount', { n: summary.counts.nodue })}
          </button>
        )}
      </section>
    </div>
  );
}
