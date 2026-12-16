'use client';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { marketLabel } from '../../lib/packages/category-label';
import { isPackageMarket } from '../../lib/packages/validation';
import { formatSignedMinorUnits } from '../../lib/packages/money';
import styles from './links.module.css';

export const marketName = (market: string | null, locale: Locale) =>
  market && isPackageMarket(market) ? marketLabel(market, locale) : null;

/** Basis points as a Western-digit percentage in both languages. */
export const rateText = (bp: number) =>
  `${Math.floor(bp / 100)}.${String(bp % 100).padStart(2, '0')}%`;

const GLYPHS = [
  'M2 18 10 4l3 5-5 9Zm10 0 5-9 5 9Z',
  'M3 17l6-10 4 7 3-5 5 8M3 21h18',
  'M2 12h5l3-9 4 18 3-9h5',
  'M12 2l9 10-9 10-9-10ZM3 12h18M12 2v20',
  'M3 9l9-5 9 5-9 5ZM3 14l9 5 9-5',
];

export function PackageIdentity({
  name,
  meta,
  rank,
}: {
  name: string;
  meta: string;
  rank: number;
}) {
  const index =
    Array.from(name).reduce(
      (sum, letter) => sum + letter.codePointAt(0)!,
      rank,
    ) % GLYPHS.length;
  return (
    <span className={styles.identity}>
      <span className={styles.tile} data-glyph={index}>
        <svg
          width="23"
          height="23"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d={GLYPHS[index]} />
        </svg>
      </span>
      <span>
        <strong title={name}>
          <bdi>{name}</bdi>
        </strong>
        <small>{meta}</small>
      </span>
    </span>
  );
}

export function Amount({
  minor,
  currency,
  locale,
}: {
  minor: string;
  currency: string;
  locale: Locale;
}) {
  const text = formatSignedMinorUnits(minor, currency, 'en', true);
  return (
    <bdi className={styles.amount} dir="ltr" lang={locale}>
      {text.slice(0, -(currency.length + 1))} <em>{currency}</em>
    </bdi>
  );
}

export function PaymentSchedule({
  rows,
  price,
  currency,
  locale,
}: {
  rows: readonly { amountMinor: string; dueOffsetDays: number }[] | null;
  price: string;
  currency: string;
  locale: Locale;
}) {
  const m = getMessages(locale);
  const payments = rows?.length
    ? rows
    : [{ amountMinor: price, dueOffsetDays: 0 }];
  return (
    <div className={styles.schedule}>
      {payments.length > 1 && (
        <div className={styles.rail} aria-hidden="true">
          {payments.map((payment, index) => (
            <i
              key={index}
              style={{
                flexGrow: Number(
                  (BigInt(payment.amountMinor) * 1_000_000n) / BigInt(price),
                ),
              }}
            />
          ))}
        </div>
      )}
      {payments.map((payment, index) => (
        <div key={index} className={styles.pair}>
          <small>
            {index === 0
              ? m['s93.rl.onApproval']
              : m['s93.rl.daysAfter'].replace(
                  '{n}',
                  String(payment.dueOffsetDays),
                )}
          </small>
          <Amount
            minor={payment.amountMinor}
            currency={currency}
            locale={locale}
          />
        </div>
      ))}
    </div>
  );
}
