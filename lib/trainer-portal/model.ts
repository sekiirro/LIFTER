/**
 * Trainer Portal work model (T4-1..T4-5). Pure, client-safe. Every deadline comes from an
 * authoritative server timestamp (D-03 `urgencyDueAt`, follow-up `followup_due_at`); nothing here
 * invents a deadline or urgency rule. Buckets only group by Cairo calendar day relative to `now`.
 */
export type WorkKind = 'plan' | 'followup' | 'food' | 'awaiting';
/** `reply` = client asked for something with no approved response deadline (food requests). */
export type WorkBucket = 'overdue' | 'today' | 'reply' | 'soon' | 'info';

export type PlanDelivery = {
  workout: boolean | null; // null = unknown (not loaded)
  nutrition: boolean | null;
};

export type WorkItem = {
  id: string;
  kind: WorkKind;
  clientId: string;
  clientName: string;
  mine: boolean;
  /** Authoritative deadline (ISO). Absent for items without an approved deadline policy. */
  dueAt: string | null;
  /** When the client acted (submitted check-in / requested alternative). */
  eventAt: string | null;
  href: string;
  plan?: PlanDelivery;
  /** Food request: client's own words. */
  detail?: string;
};

export type MyLoad = {
  active: number;
  frozen: number;
  expiring: number;
  waiting: number;
  expired: number;
  total: number;
};

export type RecentClient = { id: string; name: string };

export type TodayData = {
  workspaceId: string;
  trainerName: string;
  now: string;
  items: WorkItem[];
  load: MyLoad | null;
  partial: boolean;
  hasAssignments: boolean;
};

const CAIRO = 'Africa/Cairo';

const dayKeyFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAIRO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function cairoDayKey(instant: number | string): string {
  return dayKeyFmt.format(new Date(instant));
}

export function bucketOf(item: WorkItem, now: number): WorkBucket {
  if (item.kind === 'awaiting') return 'info';
  if (!item.dueAt) return item.kind === 'food' ? 'reply' : 'info';
  const due = Date.parse(item.dueAt);
  if (due < now) return 'overdue';
  return cairoDayKey(due) === cairoDayKey(now) ? 'today' : 'soon';
}

const ORDER: Record<WorkBucket, number> = {
  overdue: 0,
  today: 1,
  reply: 2,
  soon: 3,
  info: 4,
};

/** Mine first inside each bucket, then earliest deadline (or oldest request) first. */
export function sortWork(items: WorkItem[], now: number): WorkItem[] {
  return [...items].sort((a, b) => {
    const ba = ORDER[bucketOf(a, now)];
    const bb = ORDER[bucketOf(b, now)];
    if (ba !== bb) return ba - bb;
    if (a.mine !== b.mine) return a.mine ? -1 : 1;
    const ta = Date.parse(a.dueAt ?? a.eventAt ?? '') || Infinity;
    const tb = Date.parse(b.dueAt ?? b.eventAt ?? '') || Infinity;
    return ta - tb;
  });
}

export type Remaining = {
  late: boolean;
  unit: 'minutes' | 'hours' | 'days';
  n: number;
};

export function remaining(dueAt: string, now: number): Remaining {
  const diff = Date.parse(dueAt) - now;
  const late = diff < 0;
  const abs = Math.abs(diff);
  const minutes = Math.floor(abs / 60_000);
  if (minutes < 60) return { late, unit: 'minutes', n: Math.max(1, minutes) };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { late, unit: 'hours', n: hours };
  return { late, unit: 'days', n: Math.floor(hours / 24) };
}

export type HorizonDay = {
  key: string;
  start: number;
  dayOff: boolean;
  isToday: boolean;
};

/** Seven Cairo calendar days starting today. Friday is the approved non-working day (F15 D-03). */
export function horizonDays(now: number): HorizonDay[] {
  const days: HorizonDay[] = [];
  const todayKey = cairoDayKey(now);
  // Walk forward in 1h steps to find each Cairo midnight (DST-safe).
  let cursor = now;
  let key = todayKey;
  let start = startOfCairoDay(now);
  for (let i = 0; i < 7; i++) {
    days.push({
      key,
      start,
      dayOff: weekdayIn(start) === 5,
      isToday: key === todayKey,
    });
    cursor = start + 26 * 3_600_000;
    start = startOfCairoDay(cursor);
    key = cairoDayKey(start);
  }
  return days;
}

function weekdayIn(instant: number): number {
  const name = new Intl.DateTimeFormat('en-US', {
    timeZone: CAIRO,
    weekday: 'short',
  }).format(new Date(instant + 6 * 3_600_000));
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(name);
}

export function startOfCairoDay(instant: number): number {
  const key = cairoDayKey(instant);
  // Search back up to 26h for the first instant whose key equals `key`.
  let lo = instant - 26 * 3_600_000;
  let hi = instant;
  while (hi - lo > 60_000) {
    const mid = Math.floor((lo + hi) / 2);
    if (cairoDayKey(mid) === key) hi = mid;
    else lo = mid;
  }
  return hi - (hi % 60_000);
}

export function countByBucket(items: WorkItem[], now: number) {
  const counts = { overdue: 0, today: 0, reply: 0, soon: 0, info: 0 };
  for (const item of items) counts[bucketOf(item, now)] += 1;
  return counts;
}
