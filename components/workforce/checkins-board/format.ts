import type { Locale } from '../../../lib/design/preferences';
import type { MessageKey } from '../../../lib/i18n';
import {
  bucketOf,
  HOUR,
  type Bucket,
  type BoardRow,
} from '../../../lib/workforce/checkin-board-model';
import { fill, num, numberTag } from '../../team/bits';

export type T = (key: MessageKey, values?: Record<string, string>) => string;

const date = (
  value: string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(numberTag(locale), {
    timeZone: 'Africa/Cairo',
    ...options,
  }).format(new Date(value));

export const dayTime = (value: string, locale: Locale) =>
  date(value, locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

export const day = (value: string, locale: Locale) =>
  date(value, locale, { month: 'short', day: 'numeric' });

export function duration(ms: number, t: T, locale: Locale) {
  const minutes = Math.max(1, Math.round(Math.abs(ms) / 60_000));
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days)
    return t('s95.ci.durD', {
      d: num(days, locale),
      h: num(hours % 24, locale),
    });
  if (hours)
    return t('s95.ci.durH', {
      h: num(hours, locale),
      m: num(minutes % 60, locale),
    });
  return t('s95.ci.durM', { m: num(minutes, locale) });
}

export const translator =
  (messages: Record<string, string>): T =>
  (key, values) =>
    values ? fill(messages[key]!, values) : messages[key]!;

/**
 * One line and a 0..1 share for the deadline meter. Open: share of the 24h window already used.
 * Reviewed late / overdue: share of the whole elapsed time that fell inside the window.
 */
export function deadlineState(
  row: BoardRow,
  now: number,
  t: T,
  locale: Locale,
) {
  const bucket: Bucket = bucketOf(row, now);
  if (bucket === 'missing')
    return {
      bucket,
      label: t('s95.ci.st.missing'),
      text:
        row.formStatus === 'Scheduled'
          ? t('s95.ci.scheduled', { date: day(row.scheduledAt, locale) })
          : t('s95.ci.notSubmitted'),
      used: 0,
      over: 0,
    };
  const submitted = Date.parse(row.submittedAt!);
  const end = row.reviewedAt ? Date.parse(row.reviewedAt) : now;
  const overBy = end - Date.parse(row.dueAt!);
  const elapsed = Math.max(0, end - submitted);
  const over = overBy > 0 ? Math.min(0.75, overBy / elapsed) : 0;
  const used = over ? 1 - over : Math.min(1, elapsed / (24 * HOUR));
  const label = t(
    row.rejected === null ? `s95.ci.st.${bucket}` : 's95.ci.st.rejected',
  );
  const text =
    row.rejected !== null
      ? label
      : bucket === 'awaiting'
        ? t('s95.ci.left', { d: duration(-overBy, t, locale) })
        : bucket === 'overdue'
          ? t('s95.ci.over', { d: duration(overBy, t, locale) })
          : bucket === 'late'
            ? t('s95.ci.afterTime', { d: duration(overBy, t, locale) })
            : t('s95.ci.inTime');
  return { bucket, label, text, used, over };
}
