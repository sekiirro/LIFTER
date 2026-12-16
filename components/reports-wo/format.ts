import type { Locale } from '../../lib/design/preferences';
import type { MessageKey, Messages } from '../../lib/i18n/index';
import { formatSignedMinorUnits } from '../../lib/packages/money';

type Short =
  Extract<MessageKey, `s96.fr.${string}`> extends `s96.fr.${infer K}`
    ? K
    : never;

export type Copy = (
  key: Short,
  values?: Record<string, string | number>,
) => string;

export const copy =
  (m: Messages): Copy =>
  (key, values = {}) =>
    Object.entries(values).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      m[`s96.fr.${key}` as MessageKey] as string,
    );

/** "1,234.50" without the currency code or bidi controls. */
export const amount = (minor: bigint | string, currency: string) =>
  formatSignedMinorUnits(minor, currency, 'en').replace(` ${currency}`, '');

export const money = (minor: bigint | string, currency: string) =>
  `${amount(minor, currency)} ${currency}`;

export const date = (
  value: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
    timeZone: 'Africa/Cairo',
    ...options,
  }).format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value));

export const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

/** Currencies keep one tone across bars, dots and legends. */
export const tone = (currency: string) =>
  currency === 'EGP' ? 'egp' : currency === 'USD' ? 'usd' : 'other';

export const rateText = (rate: string) =>
  rate.includes('.') ? rate.replace(/0+$/, '').replace(/\.$/, '') : rate;
