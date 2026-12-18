import type { Locale } from '../design/preferences';

/** Arabic UI uses Western digits (S83-PO-10); Cairo is the business timezone. */
const tag = (locale: Locale) => (locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');

export function formatCairoDate(
  iso: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  },
): string {
  return new Intl.DateTimeFormat(tag(locale), {
    timeZone: 'Africa/Cairo',
    ...options,
  }).format(new Date(iso));
}

/** Formats a plain Cairo calendar date (YYYY-MM-DD) without timezone drift. */
export function formatPlainDate(
  date: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric' },
): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(tag(locale), {
    timeZone: 'UTC',
    ...options,
  }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function formatNumber(
  value: number,
  locale: Locale,
  digits = 0,
): string {
  return new Intl.NumberFormat(tag(locale), {
    maximumFractionDigits: digits,
  }).format(value);
}
