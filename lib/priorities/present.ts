/*
 * Pure presentation helpers for the unified Priorities views (spec 033, FR-009).
 * Grouping rule (derived ONLY from existing signals, no score/SLA): an item with due_at is
 * Overdue (Cairo date before today), Due today, or Coming up; an item without due_at is
 * "Needs action". Within a group the order is the server order.
 */
import {
  addCairoDays,
  cairoDateAt,
  cairoDateStart,
  compareCairoDates,
  daysBetweenCairoDates,
} from '../time/cairo-calendar';
import type { PriorityItem, PriorityKind } from './contract';

export type PriorityGroup = 'overdue' | 'today' | 'upcoming' | 'open';
export const GROUP_ORDER: PriorityGroup[] = [
  'overdue',
  'today',
  'upcoming',
  'open',
];

export type DueInfo =
  | { state: 'none' }
  | { state: 'overdue'; days: number; at: string }
  | { state: 'today'; at: string }
  | { state: 'upcoming'; days: number; at: string };

export function dueInfo(dueAt: string | null, now: Date): DueInfo {
  if (!dueAt) return { state: 'none' };
  const parsed = new Date(dueAt);
  if (Number.isNaN(parsed.getTime())) return { state: 'none' };
  const today = cairoDateAt(now);
  const due = cairoDateAt(parsed);
  const order = compareCairoDates(due, today);
  if (order === 0)
    return { state: 'today', at: cairoDateStart(addCairoDays(today, 1)) };
  if (order < 0)
    return {
      state: 'overdue',
      days: daysBetweenCairoDates(due, today),
      at: cairoDateStart(due),
    };
  return {
    state: 'upcoming',
    days: daysBetweenCairoDates(today, due),
    at: cairoDateStart(due),
  };
}

export function groupOf(item: PriorityItem, now: Date): PriorityGroup {
  const info = dueInfo(item.dueAt, now);
  return info.state === 'none' ? 'open' : info.state;
}

/** Source link from the authorized server projection; payment destinations are never guessed. */
export function itemHref(
  item: PriorityItem,
  workspaceId: string,
): string | null {
  const raw = item.display?.href;
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//'))
    return null;
  if (
    item.kind === 'payment' &&
    !/^\/payments\/[0-9a-f-]{36}(?:\?|$)/i.test(raw)
  )
    return null;
  const url = new URL(raw, 'https://priorities.invalid');
  if (!url.searchParams.has('workspace'))
    url.searchParams.set('workspace', workspaceId);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Shared template interpolation helper (P08W-08). */
export function fillTemplate(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/** Egyptian Arabic plural helper with Western digits (P08W-14). */
function arPlural(
  count: number,
  singular: string,
  dual: string,
  few: string,
  many: string,
): string {
  const n = Math.abs(Math.round(count));
  if (n === 0) return `0 ${many}`;
  if (n === 1) return singular;
  if (n === 2) return dual;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function formatDueDays(
  days: number,
  mode: 'overdue' | 'upcoming',
  locale: 'en' | 'ar',
): string {
  const n = Math.max(1, Math.round(days));
  if (locale === 'en') {
    if (mode === 'overdue') return `Overdue ${n}d`;
    return n === 1 ? 'Due tomorrow' : `Due in ${n} days`;
  }
  if (mode === 'overdue') {
    return `متأخرة ${arPlural(n, 'يوم', 'يومين', 'أيام', 'يوم')}`;
  }
  if (n === 1) return 'ميعادها بكره';
  return `باقي ${arPlural(n, 'يوم', 'يومين', 'أيام', 'يوم')}`;
}

/** Safe activity stage label lookup — never leaks raw stage identifiers (P08W-14). */
export function stageLabel(
  stage: string | undefined,
  messages: Record<string, string>,
): string {
  if (stage) {
    const known = messages[`priorities.stage.${stage}`];
    if (known) return known;
  }
  return messages['priorities.stage.fallback'] ?? '';
}

/** Shared localized announcement formatter for both full page and bell panel (P08W-08). */
export function formatPriorityAnnouncement(
  announcement: {
    seq: number;
    kind: 'read' | 'unread' | 'all' | 'all-partial';
    key?: string;
    failedCount?: number;
  },
  itemsByKey: Map<string, PriorityItem>,
  messages: Record<string, string>,
): string {
  if (announcement.seq === 0) return '';
  if (announcement.kind === 'all') {
    return messages['priorities.announceAll'] ?? '';
  }
  if (announcement.kind === 'all-partial') {
    return fillTemplate(messages['priorities.announceMarkAllPartial'] ?? '', {
      count: announcement.failedCount ?? 1,
    });
  }
  const key = announcement.key;
  const item = key ? itemsByKey.get(key) : undefined;
  const kindPrefix = key ? key.split(':')[0] : '';
  const name =
    item?.display?.name?.trim() ||
    (kindPrefix ? messages[`priorities.kind.${kindPrefix}`] : '') ||
    messages['priorities.title'] ||
    '';
  const template =
    messages[
      announcement.kind === 'read'
        ? 'priorities.announceRead'
        : 'priorities.announceUnread'
    ] ?? '';
  return fillTemplate(template, { name });
}

export const KIND_ORDER: PriorityKind[] = [
  'approval',
  'payment',
  'plan',
  'review',
  'replacement',
  'notice',
];

export function relativeTime(iso: string, locale: 'en' | 'ar', now: number) {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const seconds = Math.round((then - now) / 1000);
  if (locale === 'ar') {
    const abs = Math.abs(seconds);
    const past = seconds <= 0;
    if (abs < 60) return 'دلوقتي';
    const prefix = past ? 'من ' : 'بعد ';
    if (abs < 3600) {
      const mins = Math.round(abs / 60);
      return `${prefix}${arPlural(mins, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة')}`;
    }
    if (abs < 86400) {
      const hours = Math.round(abs / 3600);
      return `${prefix}${arPlural(hours, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`;
    }
    if (abs < 2592000) {
      const days = Math.round(abs / 86400);
      if (days === 1) return past ? 'امبارح' : 'بكره';
      return `${prefix}${arPlural(days, 'يوم', 'يومين', 'أيام', 'يوم')}`;
    }
    if (abs < 31536000) {
      const months = Math.round(abs / 2592000);
      return `${prefix}${arPlural(months, 'شهر', 'شهرين', 'شهور', 'شهر')}`;
    }
    const years = Math.round(abs / 31536000);
    return `${prefix}${arPlural(years, 'سنة', 'سنتين', 'سنين', 'سنة')}`;
  }
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, size] of steps) {
    if (Math.abs(seconds) >= size)
      return formatter.format(Math.round(seconds / size), unit);
  }
  return formatter.format(0, 'minute');
}

export function shortDate(iso: string, locale: 'en' | 'ar') {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      day: 'numeric',
      month: 'short',
      timeZone: 'Africa/Cairo',
    },
  ).format(parsed);
}

/** Time column: dated items show their due date, undated ones show how long ago they arrived. */
export function itemTime(
  item: PriorityItem,
  locale: 'en' | 'ar',
  now: Date,
): string {
  return item.dueAt
    ? shortDate(item.dueAt, locale)
    : relativeTime(item.createdAt, locale, now.getTime());
}
