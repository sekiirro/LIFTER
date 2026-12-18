import type { Locale } from '../../../lib/design/preferences';
import {
  currencyExponent,
  formatSignedMinorUnits,
} from '../../../lib/packages/money';

/** Exact signed amount with currency code; Western digits in both languages (S83-PO-10). */
export function money(
  amount: string,
  currency: string,
  locale: Locale,
): string {
  try {
    return formatSignedMinorUnits(amount, currency, locale, true);
  } catch {
    return '—';
  }
}

/** Major-unit number for charts only (display scale; exact values stay in minor-unit strings). */
export function toMajor(amount: string, currency: string): number {
  const places = currencyExponent(currency) ?? 0;
  return Number(amount) / 10 ** places;
}

const numberLocale = (locale: Locale) =>
  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en';

export function compact(value: number, locale: Locale): string {
  return new Intl.NumberFormat(numberLocale(locale), {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

export function integer(value: number, locale: Locale): string {
  return new Intl.NumberFormat(numberLocale(locale)).format(value);
}

export function percent(value: number, locale: Locale, digits = 0): string {
  return new Intl.NumberFormat(numberLocale(locale), {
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
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
    month: style,
    year: style === 'long' ? 'numeric' : undefined,
    timeZone: 'UTC',
  }).format(date);
}
