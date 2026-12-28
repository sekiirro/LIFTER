import type { Locale } from '../../../lib/design/preferences';
import {
  currencyExponent,
  formatSignedMinorUnits,
} from '../../../lib/packages/money';

/**
 * Formatters are costly to make and free to reuse. A page of numbers asked for hundreds of new ones on
 * every render, which showed as a pause when the language changed.
 */
const made = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>();
const reuse = <T extends Intl.NumberFormat | Intl.DateTimeFormat>(
  key: string,
  make: () => T,
): T => {
  const old = made.get(key);
  if (old) return old as T;
  const next = make();
  made.set(key, next);
  return next;
};
export const numbers = (
  locale: string,
  options: Intl.NumberFormatOptions = {},
) =>
  reuse(
    `n${locale}${JSON.stringify(options)}`,
    () => new Intl.NumberFormat(locale, options),
  );
export const dates = (locale: string, options: Intl.DateTimeFormatOptions) =>
  reuse(
    `d${locale}${JSON.stringify(options)}`,
    () => new Intl.DateTimeFormat(locale, options),
  );

/** Amounts already written out: the shared formatter looks the currency up again for each one. */
const amounts = new Map<string, string>();

/** Exact signed amount with currency code; Western digits in both languages (S83-PO-10). */
export function money(
  amount: string,
  currency: string,
  locale: Locale,
): string {
  const key = `${amount} ${currency} ${locale}`;
  const seen = amounts.get(key);
  if (seen !== undefined) return seen;
  let text = '—';
  try {
    text = formatSignedMinorUnits(amount, currency, locale, true);
  } catch {}
  if (amounts.size >= 1000) amounts.clear();
  amounts.set(key, text);
  return text;
}

/** Major-unit number for charts only (display scale; exact values stay in minor-unit strings). */
export function toMajor(amount: string, currency: string): number {
  const places = currencyExponent(currency) ?? 0;
  return Number(amount) / 10 ** places;
}

const numberLocale = (locale: Locale) =>
  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en';

export function compact(value: number, locale: Locale): string {
  return numbers(numberLocale(locale), {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

export function integer(value: number, locale: Locale): string {
  return numbers(numberLocale(locale)).format(value);
}

export function percent(value: number, locale: Locale, digits = 0): string {
  return numbers(numberLocale(locale), {
    style: 'percent',
    maximumFractionDigits: digits,
  }).format(value);
}

/** 'YYYY-MM' → short or long month label (Gregorian, Western digits). */
export function monthLabel(
  month: string,
  locale: Locale,
  style: 'short' | 'long' = 'short',
): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const date = new Date(Date.UTC(y, m - 1, 15));
  return dates(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
    month: style,
    year: style === 'long' ? 'numeric' : undefined,
    timeZone: 'UTC',
  }).format(date);
}
