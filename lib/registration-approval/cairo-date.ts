/**
 * Cairo-local calendar date helpers for C27 RecordDatePicker <-> canonical YYYY-MM-DD ISO strings.
 */
export function cairoTodayDate(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = Number(
    parts.find((p) => p.type === 'year')?.value ?? now.getFullYear(),
  );
  const month = Number(
    parts.find((p) => p.type === 'month')?.value ?? now.getMonth() + 1,
  );
  const day = Number(
    parts.find((p) => p.type === 'day')?.value ?? now.getDate(),
  );
  return new Date(year, month - 1, day);
}

export function dateToIso(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function isoToDate(iso: string): Date | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  )
    return undefined;
  return d;
}

/** Epoch ms of the last second of a Cairo calendar day (payable through Cairo day-end, F12-8). */
export function cairoDayEnd(iso: string): number {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  if (!match) return Number.NaN;
  const day = match[1]!;
  const probe = new Date(`${day}T12:00:00Z`);
  const zone = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    timeZoneName: 'shortOffset',
  })
    .formatToParts(probe)
    .find((part) => part.type === 'timeZoneName')?.value;
  const hours = Number(/GMT([+-]\d+)/.exec(zone ?? '')?.[1] ?? 2);
  return Date.parse(`${day}T23:59:59Z`) - hours * 3_600_000;
}

/** Medium calendar date for a stored YYYY-MM-DD, Western digits in both locales. */
export function formatDay(iso: string, locale: 'en' | 'ar'): string {
  const date = isoToDate(iso.slice(0, 10));
  if (!date) return iso;
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    { dateStyle: 'medium' },
  ).format(date);
}
