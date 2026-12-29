/*
 * View model for the Priorities workspace and bell panel. Pure: maps the canonical
 * read_priorities item to the prototype's row, without inventing dates or rules.
 * Groups follow the source type; "Late" only once an existing due date has passed.
 */
import { s101Ar } from '../i18n/messages/s101-priorities.ar';
import { s101En, type PriorityCopy } from '../i18n/messages/s101-priorities.en';
import {
  cairoDateAt,
  compareCairoDates,
  daysBetweenCairoDates,
} from '../time/cairo-calendar';
import { isUrgent } from './urgent';
import type { PriorityItem } from './contract';
import { fillTemplate, itemHref } from './present';

export type Lang = 'en' | 'ar';
export type VKind =
  | 'review'
  | 'plan'
  | 'approval'
  | 'replacement'
  | 'payment'
  | 'exp_soon'
  | 'expired';
export type GroupId = 'late' | 'decide' | 'subs';
export type Tone = 'late' | 'urgent' | 'soon' | 'ended' | 'wait';

export const KINDS: VKind[] = [
  'review',
  'plan',
  'approval',
  'replacement',
  'payment',
  'exp_soon',
  'expired',
];
export const GROUPS: GroupId[] = ['late', 'decide', 'subs'];
export const GROUP_TONE: Record<GroupId, string> = {
  late: 'var(--pr-bad)',
  decide: 'var(--pr-accent)',
  subs: 'var(--pr-warn)',
};
/** Chip tone follows the type's home group, not the rows currently in it. */
export const KIND_TONE_GROUP: Record<VKind, GroupId> = {
  review: 'late',
  plan: 'late',
  approval: 'decide',
  replacement: 'decide',
  payment: 'subs',
  exp_soon: 'subs',
  expired: 'subs',
};
export const FAMILY: Record<VKind, string> = {
  review: 'ci',
  plan: 'plan',
  approval: 'reg',
  replacement: 'food',
  payment: 'sub',
  exp_soon: 'sub',
  expired: 'sub',
};
export const KIND_ICON: Record<VKind, string> = {
  review: 'checks',
  plan: 'plan',
  approval: 'person',
  replacement: 'swap',
  payment: 'wallet',
  exp_soon: 'calc',
  expired: 'calx',
};

export const copyFor = (lang: Lang): PriorityCopy =>
  lang === 'ar' ? s101Ar : s101En;
export const fill = fillTemplate;

const MIN = 6e4;
const HOUR = 36e5;
const DAY = 864e5;

const UNITS = {
  en: {
    day: ['day', 'days'],
    hour: ['hour', 'hours'],
    minute: ['minute', 'minutes'],
    prio: ['priority', 'priorities'],
  },
  ar: {
    day: ['يوم', 'يومين', 'أيام', 'يوم'],
    hour: ['ساعة', 'ساعتين', 'ساعات', 'ساعة'],
    minute: ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'],
    prio: ['أولوية', 'أولويتين', 'أولويات', 'أولوية'],
  },
} as const;

/** Counted words: Egyptian Arabic 1 / 2 / 3-10 / 11+, Western digits. */
export function plural(
  n: number,
  unit: 'day' | 'hour' | 'minute' | 'prio',
  lang: Lang,
): string {
  if (lang === 'ar') {
    const u = UNITS.ar[unit];
    if (n === 1) return u[0];
    if (n === 2) return u[1];
    return `${n} ${n <= 10 ? u[2] : u[3]}`;
  }
  return `${n} ${UNITS.en[unit][n === 1 ? 0 : 1]}`;
}

export function duration(ms: number, lang: Lang): string {
  const v = Math.max(0, ms);
  if (v < HOUR) return plural(Math.max(1, Math.floor(v / MIN)), 'minute', lang);
  if (v < DAY) return plural(Math.floor(v / HOUR), 'hour', lang);
  return plural(Math.floor(v / DAY), 'day', lang);
}

const formats = new Map<string, Intl.DateTimeFormat>();
function format(
  lang: Lang,
  key: string,
  options: Intl.DateTimeFormatOptions,
  ms: number,
) {
  let f = formats.get(lang + key);
  if (!f) {
    f = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
      timeZone: 'Africa/Cairo',
      ...options,
    });
    formats.set(lang + key, f);
  }
  return f.format(ms);
}
export const fTime = (ms: number, l: Lang) =>
  format(l, 't', { hour: 'numeric', minute: '2-digit' }, ms);
export const fDay = (ms: number, l: Lang) =>
  format(l, 'd', { month: 'short', day: 'numeric' }, ms);
export const fWeekDay = (ms: number, l: Lang) =>
  format(l, 'wd', { weekday: 'short', month: 'short', day: 'numeric' }, ms);
export const fFull = (ms: number, l: Lang) =>
  format(
    l,
    'f',
    {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    },
    ms,
  );

/** Calendar days from today (Cairo): negative is past. */
function dayOffset(ms: number, now: number): number {
  const day = cairoDateAt(new Date(ms));
  const today = cairoDateAt(new Date(now));
  const order = compareCairoDates(day, today);
  if (order === 0) return 0;
  return order < 0
    ? -daysBetweenCairoDates(day, today)
    : daysBetweenCairoDates(today, day);
}

export function fWhen(ms: number, lang: Lang, now: number): string {
  const d = dayOffset(ms, now);
  if (d === 0) return fTime(ms, lang);
  if (d === -1) return copyFor(lang).yest;
  return fDay(ms, lang);
}

/** A moment inside a sentence. */
export function fOn(ms: number, lang: Lang, now: number): string {
  const d = dayOffset(ms, now);
  if (lang === 'ar') {
    if (d === 0) return 'النهارده';
    if (d === 1) return 'بكرة';
    if (d === -1) return 'امبارح';
    return `يوم ${fWeekDay(ms, lang)}`;
  }
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  return `on ${fWeekDay(ms, lang)}`;
}

export type PriorityRow = {
  key: string;
  kind: VKind;
  group: GroupId;
  name: string;
  clientId: string | null;
  href: string | null;
  context: string;
  trainer: string;
  packageName: string;
  status: { tone: Tone; icon: string; label: string };
  time: string;
  arrived: number;
  /** True when arrived is a real event time rather than the due date. */
  hasArrival: boolean;
  due: number | null;
  /** Days from today to due: negative means overdue. */
  dueDays: number | null;
  read: boolean;
  readAt: number | null;
  item?: PriorityItem;
};

const CLIENT_ID =
  /(?:\/clients\/|\/registration-approvals\/|[?&]client=)([0-9a-f]{8}-[0-9a-f-]{27})/i;

/** Extracts unique client UUIDs referenced by the currently loaded priority items. */
export function extractPriorityClientIds(
  items: readonly PriorityItem[],
): string[] {
  const ids = new Set<string>();
  for (const item of items) {
    const id = item.display?.href?.match(CLIENT_ID)?.[1];
    if (id) ids.add(id);
  }
  return [...ids];
}

/** Subscription rows name the package and registrations add it, when known. */
function contextFor(c: PriorityCopy, kind: VKind, pkg: string): string {
  if (!pkg) return c[`rc_${kind}`];
  if (kind === 'exp_soon' || kind === 'expired') return pkg;
  return kind === 'approval' ? `${c.rc_approval} · ${pkg}` : c[`rc_${kind}`];
}

export function toRow(
  item: PriorityItem,
  lang: Lang,
  now: number,
  workspaceId: string,
  facts: Record<string, { trainer: string | null; packageName: string | null }>,
): PriorityRow {
  const c = copyFor(lang);
  let due = item.dueAt ? Date.parse(item.dueAt) : Number.NaN;
  let dueDays = Number.isNaN(due) ? null : dayOffset(due, now);
  const arrived = Date.parse(item.createdAt);
  // A notice's due_at is the exclusive end date: today or earlier means ended.
  const kind: VKind =
    item.kind === 'notice'
      ? dueDays !== null && dueDays <= 0
        ? 'expired'
        : 'exp_soon'
      : item.kind;
  /* The end is the first moment without the subscription. Said to a person, it ends on the last day they still have, as on Home. */
  if (kind === 'exp_soon' && dueDays !== null) {
    due -= 1;
    dueDays = dayOffset(due, now);
  }
  const overdue = dueDays !== null && dueDays < 0;
  const group: GroupId =
    kind === 'payment' || kind === 'exp_soon' || kind === 'expired'
      ? 'subs'
      : (kind === 'review' || kind === 'plan') && overdue
        ? 'late'
        : 'decide';

  const days = (n: number) => plural(n, 'day', lang);
  let status: PriorityRow['status'];
  if (kind === 'exp_soon' || kind === 'expired') {
    const left = dueDays ?? 0;
    status =
      kind === 'exp_soon'
        ? {
            /* The same one notice, only louder in its last 72 hours. */
            ...(isUrgent(item.dueAt, now)
              ? { tone: 'urgent' as const, icon: 'alarm' }
              : { tone: 'soon' as const, icon: 'calc' }),
            label:
              left === 0
                ? c.st_soon0
                : left === 1
                  ? c.st_soon1
                  : fill(c.st_soonN, { d: days(left) }),
          }
        : {
            tone: 'ended',
            icon: 'calx',
            label:
              left === 0
                ? c.st_end0
                : left === -1
                  ? c.st_end1
                  : fill(c.st_endN, { d: days(-left) }),
          };
  } else if (
    (kind === 'review' || kind === 'plan' || kind === 'payment') &&
    dueDays !== null
  ) {
    status = overdue
      ? {
          tone: 'late',
          icon: 'clock',
          // Overdue stays a Cairo-day rule; only the elapsed wording is finer.
          label: fill(c.st_late, { d: duration(now - due, lang) }),
        }
      : dueDays === 0
        ? { tone: 'soon', icon: 'clock', label: c.st_today }
        : {
            tone: 'wait',
            icon: 'hour',
            label: fill(c.st_dueIn, { d: days(dueDays) }),
          };
  } else {
    const waited = now - arrived;
    status = {
      tone: 'wait',
      icon: 'hour',
      label:
        waited < 5 * MIN
          ? c.st_waitNow
          : fill(c.st_wait, { d: duration(waited, lang) }),
    };
  }

  const clientId = item.display?.href?.match(CLIENT_ID)?.[1] ?? null;
  const fact = clientId ? facts[clientId] : undefined;
  let href = itemHref(item, workspaceId);
  if (href && item.kind === 'review') href += '&tab=checkins';
  const hasArrival = kind !== 'review' && kind !== 'plan' && kind !== 'payment';
  const timeAt = hasArrival || Number.isNaN(due) ? arrived : due;
  return {
    key: item.key,
    kind,
    group,
    name: item.display?.name?.trim() || c[`it_${kind}`],
    clientId,
    href,
    context: contextFor(c, kind, fact?.packageName?.trim() ?? ''),
    trainer: fact?.trainer?.trim() ?? '',
    packageName: fact?.packageName?.trim() ?? '',
    status,
    // A subscription that ends on today's date reads "Today", not midnight.
    time:
      group === 'subs' && kind !== 'payment' && dayOffset(timeAt, now) === 0
        ? c.tday
        : fWhen(timeAt, lang, now),
    arrived,
    hasArrival,
    due: Number.isNaN(due) ? null : due,
    dueDays,
    read: item.readState === 'read',
    readAt: item.readAt ? Date.parse(item.readAt) : null,
    item,
  };
}

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();

export function rowLabel(row: PriorityRow, lang: Lang): string {
  const c = copyFor(lang);
  const trainer = row.trainer
    ? `. ${fill(c.trainerL, { n: row.trainer })}`
    : '';
  return fill(c.rowL, {
    n: row.name,
    c: row.context + trainer,
    s: row.status.label,
    r: row.read ? c.readS : c.unreadS,
  });
}

export function summarize(rows: PriorityRow[]) {
  const make = () => ({ all: 0, unread: 0 });
  const kind = Object.fromEntries(KINDS.map((k) => [k, make()])) as Record<
    VKind,
    { all: number; unread: number }
  >;
  const group = Object.fromEntries(GROUPS.map((g) => [g, make()])) as Record<
    GroupId,
    { all: number; unread: number }
  >;
  for (const row of rows) {
    kind[row.kind].all += 1;
    group[row.group].all += 1;
    if (!row.read) {
      kind[row.kind].unread += 1;
      group[row.group].unread += 1;
    }
  }
  return { kind, group };
}
