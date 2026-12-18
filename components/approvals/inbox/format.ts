import type { Locale } from '../../../lib/design/preferences';

/** "1,260.00" from minor units without floating point. EGP and USD use 2 decimals. */
export function amountText(minor: string): string {
  const value = BigInt(minor);
  const whole = (value / 100n).toLocaleString('en-US');
  return `${whole}.${(value % 100n).toString().padStart(2, '0')}`;
}

const tag = (locale: Locale) => (locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');

/** A stored calendar day (YYYY-MM-DD), never shifted by the viewer's zone. */
export function dayText(
  iso: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'long' },
): string {
  return new Intl.DateTimeFormat(tag(locale), {
    ...options,
    timeZone: 'UTC',
  }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
}

export function timestampText(raw: string, locale: Locale): string {
  return new Intl.DateTimeFormat(tag(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Africa/Cairo',
  }).format(new Date(raw));
}

export function cairoIso(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function shiftDay(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function shiftMonth(iso: string, months: number): string {
  const [year, month, day] = iso.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const target = new Date(Date.UTC(year, month - 1 + months + 1, 0));
  target.setUTCDate(Math.min(day, target.getUTCDate()));
  return target.toISOString().slice(0, 10);
}

export function waitingDays(signup: string, now: number): number {
  const time = Date.parse(signup);
  return Number.isNaN(time)
    ? 0
    : Math.max(0, Math.floor((now - time) / 86_400_000));
}

export function initials(name: string): string {
  return name
    .split(/[\s/—-]+/)
    .filter((word) => /\p{L}|\p{N}/u.test(word))
    .slice(0, 2)
    .map((word) => [...word][0]!.toUpperCase())
    .join('‌');
}
