'use client';

import { ChevronLeft, ChevronRight, ReceiptText } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { amount, date, money, rateText, tone, type Copy } from './format';
import {
  currencyOrder,
  egpMinor,
  installmentStatus,
  type Collection,
  type Commission,
  type Filters,
  type Installment,
  type ReportKind,
} from './model';
import { PartitionBar } from './PartitionBar';
import { Money, NoRate, statusCopy } from './Records';
import type { BoardData } from './ReportsBoard';
import styles from './board.module.css';

type Row = Collection | Commission | Installment;
const RELATED = 8;

function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className={styles.facts}>
      {items.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Links({
  clientId,
  workspaceId,
  t,
}: {
  clientId: string;
  workspaceId: string;
  t: Copy;
}) {
  return (
    <div className={styles.actions}>
      <Link href={`/clients/${clientId}?workspace=${workspaceId}`}>
        {t('openClient')}
      </Link>
      <Link href={`/payments?workspace=${workspaceId}`}>
        {t('openPayments')}
      </Link>
    </div>
  );
}

export function Panel({
  report,
  row,
  rows,
  data,
  labels,
  locale,
  t,
  onSelect,
  onShowCollections,
}: {
  report: ReportKind;
  row: Row | null;
  rows: Row[];
  data: BoardData;
  labels: Map<string, string>;
  locale: Locale;
  t: Copy;
  onSelect: (id: string) => void;
  onShowCollections: (change: Partial<Filters>) => void;
}) {
  if (!row)
    return (
      <div className={styles.placeholder}>
        <ReceiptText aria-hidden />
        <h2>{t('select')}</h2>
        <p>{t('selectNote')}</p>
      </div>
    );

  const idOf = (item: Row) => ('id' in item ? item.id : item.packageId);
  const index = rows.findIndex((item) => idOf(item) === idOf(row));
  const label = (packageId: string) => labels.get(packageId) ?? t('package');
  const step = (offset: number) => {
    const next = rows[index + offset];
    if (next) onSelect(idOf(next));
  };

  return (
    <div className={styles.panel}>
      <div key={idOf(row)} className={styles.panelBody}>
        {report === 'collections' && collectionDetail(row as Collection)}
        {report === 'commissions' && commissionDetail(row as Commission)}
        {report === 'installments' && installmentDetail(row as Installment)}
      </div>
      <nav className={styles.stepper} aria-label={t('details')}>
        <span>{t('position', { n: index + 1, total: rows.length })}</span>
        <button
          type="button"
          className={styles.step}
          aria-label={t('previousRecord')}
          disabled={index <= 0}
          onClick={() => step(-1)}
        >
          <ChevronLeft aria-hidden className={styles.flip} />
        </button>
        <button
          type="button"
          className={styles.step}
          aria-label={t('nextRecord')}
          disabled={index >= rows.length - 1}
          onClick={() => step(1)}
        >
          <ChevronRight aria-hidden className={styles.flip} />
        </button>
      </nav>
    </div>
  );

  function collectionDetail(item: Collection) {
    const converted = egpMinor(item.egpExact);
    const commission = egpMinor(item.commissionEgpExact);
    const related = (data.collections ?? []).filter(
      (other) => other.clientId === item.clientId && other.id !== item.id,
    );
    return (
      <>
        <p className={styles.eyebrow}>
          {date(item.recordedAt, locale)} · {label(item.packageId)}
        </p>
        <h2>
          <bdi>{item.clientName || t('unnamed')}</bdi>
        </h2>
        <p className={styles.figure} data-hero dir="ltr">
          {amount(item.amountMinor, item.currency)}{' '}
          <small>{item.currency}</small>
        </p>
        <h3>{t('conversion')}</h3>
        <div
          className={styles.conversion}
          data-missing={converted === null || undefined}
        >
          <p>
            <small>{t('original')}</small>
            <Money minor={item.amountMinor} currency={item.currency} />
          </p>
          <p>
            <small>{t('rate')}</small>
            {item.currency === 'EGP' ? (
              <span>—</span>
            ) : item.rate ? (
              <span dir="ltr">× {rateText(item.rate)}</span>
            ) : (
              <NoRate label={t('noRateShort')} />
            )}
          </p>
          <p>
            <small>{t('c.egp')}</small>
            {converted === null ? (
              <NoRate label={t('notConverted')} />
            ) : (
              <Money minor={converted} currency="EGP" />
            )}
          </p>
        </div>
        <p className={styles.note}>
          {item.currency === 'EGP'
            ? t('notNeeded')
            : converted === null
              ? t('missingNote')
              : item.provider && item.rateDate
                ? t('rateSource', {
                    provider: item.provider.toUpperCase(),
                    date: date(item.rateDate, locale),
                  })
                : t('rateRecorded')}
        </p>
        <Facts
          items={[
            [
              t('recordedAt'),
              date(item.recordedAt, locale, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            ],
            [t('c.package'), label(item.packageId)],
            ...(item.commissionMinor !== null
              ? ([
                  [
                    t('c.commission'),
                    <Money
                      key="c"
                      minor={item.commissionMinor}
                      currency={item.currency}
                    />,
                  ],
                  ...(item.currency !== 'EGP'
                    ? [
                        [
                          t('commissionEgp'),
                          commission === null ? (
                            <NoRate label={t('notConverted')} />
                          ) : (
                            <Money minor={commission} currency="EGP" />
                          ),
                        ],
                      ]
                    : []),
                ] as [string, ReactNode][])
              : []),
            [
              t('recordId'),
              <code key="id" title={item.id} dir="ltr">
                {item.id.slice(0, 8)}
              </code>,
            ],
          ]}
        />
        <h3>{t('related')}</h3>
        {related.length === 0 ? (
          <p className={styles.note}>{t('noRelated')}</p>
        ) : (
          <ul className={styles.related}>
            {related.slice(0, RELATED).map((other) => (
              <li key={other.id}>
                <button type="button" onClick={() => onSelect(other.id)}>
                  <span>{date(other.recordedAt, locale)}</span>
                  <Money minor={other.amountMinor} currency={other.currency} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Links clientId={item.clientId} workspaceId={data.workspaceId} t={t} />
      </>
    );
  }

  function commissionDetail(item: Commission) {
    const underlying = (data.collections ?? []).filter(
      (other) => other.packageId === item.packageId,
    );
    const collected = new Map<string, bigint>();
    for (const other of underlying)
      collected.set(
        other.currency,
        (collected.get(other.currency) ?? 0n) + BigInt(other.amountMinor),
      );
    const commissions = Object.entries(item.byCurrency).sort(([a], [b]) =>
      currencyOrder(a, b),
    );
    return (
      <>
        <p className={styles.eyebrow}>{t('category')}</p>
        <h2>{label(item.packageId)}</h2>
        {commissions.map(([currency, value]) => {
          const total = (data.commissions ?? []).reduce(
            (sum, other) => sum + BigInt(other.byCurrency[currency] ?? 0),
            0n,
          );
          const percent =
            total > 0n ? Number((BigInt(value) * 1000n) / total) / 10 : 0;
          return (
            <div key={currency} className={styles.balance}>
              <p className={styles.figure} data-hero dir="ltr">
                {amount(value, currency)} <small>{currency}</small>
              </p>
              <PartitionBar
                label={t('shareOf', { currency })}
                segments={[
                  {
                    key: 'this',
                    value: BigInt(value),
                    tone: tone(currency),
                    title: money(value, currency),
                  },
                  {
                    key: 'rest',
                    value: total - BigInt(value),
                    tone: 'empty',
                    title: money(total - BigInt(value), currency),
                  },
                ]}
              />
              <p className={styles.note}>
                {t('shareOf', { currency })}: <b dir="ltr">{percent}%</b>
              </p>
            </div>
          );
        })}
        <Facts
          items={[
            [t('paymentCount'), underlying.length],
            [
              t('collectedAmount'),
              <span key="c" className={styles.stack}>
                {[...collected]
                  .sort(([a], [b]) => currencyOrder(a, b))
                  .map(([currency, value]) => (
                    <Money key={currency} minor={value} currency={currency} />
                  ))}
              </span>,
            ],
            [
              t('commissionEgp'),
              item.egpMinor === null ? (
                <NoRate key="e" label={t('notConverted')} />
              ) : (
                <Money key="e" minor={item.egpMinor} currency="EGP" />
              ),
            ],
            ...(item.pending > 0
              ? ([
                  [
                    t('missingRate'),
                    <NoRate
                      key="m"
                      label={t('missingCount', { n: item.pending })}
                    />,
                  ],
                ] as [string, ReactNode][])
              : []),
          ]}
        />
        <h3>{t('underlying')}</h3>
        <ul className={styles.related}>
          {underlying.slice(0, RELATED).map((other) => (
            <li key={other.id}>
              <button
                type="button"
                onClick={() =>
                  onShowCollections({
                    packageId: item.packageId,
                    query: other.clientName,
                  })
                }
              >
                <bdi>{other.clientName || t('unnamed')}</bdi>
                <Money minor={other.amountMinor} currency={other.currency} />
              </button>
            </li>
          ))}
        </ul>
        <div className={styles.actions}>
          <button
            type="button"
            onClick={() => onShowCollections({ packageId: item.packageId })}
          >
            {t('showInCollections')}
          </button>
        </div>
      </>
    );
  }

  function installmentDetail(item: Installment) {
    const status = installmentStatus(item, data.today);
    const percent =
      BigInt(item.amountMinor) > 0n
        ? Number((BigInt(item.paidMinor) * 100n) / BigInt(item.amountMinor))
        : 0;
    const related = (data.installments ?? []).filter(
      (other) => other.clientId === item.clientId && other.id !== item.id,
    );
    return (
      <>
        <p>
          <span className={styles.status} data-status={status}>
            {t(statusCopy[status])}
          </span>
        </p>
        <h2>
          <bdi>{item.clientName || t('unnamed')}</bdi>
        </h2>
        <p className={styles.figure} data-hero dir="ltr">
          {amount(item.remainingMinor, item.currency)}{' '}
          <small>{item.currency}</small>
        </p>
        <p className={styles.note}>{t('remaining')}</p>
        <PartitionBar
          label={t('progress', { n: percent })}
          segments={[
            {
              key: 'paid',
              value: BigInt(item.paidMinor),
              tone: tone(item.currency),
              title: `${t('paid')}: ${money(item.paidMinor, item.currency)}`,
            },
            {
              key: 'rest',
              value: BigInt(item.remainingMinor),
              tone: status === 'overdue' ? 'overdue' : 'empty',
              title: `${t('remaining')}: ${money(item.remainingMinor, item.currency)}`,
            },
          ]}
        />
        <p className={styles.note}>{t('progress', { n: percent })}</p>
        <Facts
          items={[
            [
              t('c.due'),
              item.dueOn
                ? date(item.dueOn, locale, { dateStyle: 'medium' })
                : t('nodue'),
            ],
            [
              t('c.amount'),
              <Money
                key="a"
                minor={item.amountMinor}
                currency={item.currency}
              />,
            ],
            [
              t('paid'),
              <Money key="p" minor={item.paidMinor} currency={item.currency} />,
            ],
            [t('c.package'), label(item.packageId)],
            [t('installments'), t('installmentNo', { n: item.seq })],
          ]}
        />
        <h3>{t('relatedPlan')}</h3>
        {related.length === 0 ? (
          <p className={styles.note}>{t('noRelated')}</p>
        ) : (
          <ul className={styles.related}>
            {related.slice(0, RELATED).map((other) => (
              <li key={other.id}>
                <button type="button" onClick={() => onSelect(other.id)}>
                  <span>
                    {t('installmentNo', { n: other.seq })} ·{' '}
                    {t(statusCopy[installmentStatus(other, data.today)])}
                  </span>
                  <Money minor={other.amountMinor} currency={other.currency} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Links clientId={item.clientId} workspaceId={data.workspaceId} t={t} />
      </>
    );
  }
}
