/** Client-safe model of the Workspace Owner check-in board. Every state comes from stored timestamps. */
import type { TrainerCheckinRow } from './types';

export type BoardRow = {
  assignmentId: string;
  clientId: string;
  name: string;
  username: string | null;
  telegram: string | null;
  phone: string | null;
  trainerId: string | null;
  trainerName: string | null;
  scheduledAt: string;
  submittedAt: string | null;
  dueAt: string | null;
  reviewedAt: string | null;
  reviewerName: string | null;
  formStatus: TrainerCheckinRow['form_status'];
  /** Why the platform owner did not accept the review; null when they did or have not answered. */
  rejected: string | null;
};

export const BUCKETS = [
  'onTime',
  'late',
  'overdue',
  'awaiting',
  'missing',
] as const;
export type Bucket = (typeof BUCKETS)[number];

export type Tab = 'review' | 'reviewed' | 'overdue' | 'all';
export const TAB_BUCKETS: Record<Tab, readonly Bucket[]> = {
  review: ['overdue', 'awaiting'],
  reviewed: ['onTime', 'late'],
  overdue: ['overdue', 'late'],
  all: BUCKETS,
};

export const toBoardRow = (row: TrainerCheckinRow): BoardRow => ({
  assignmentId: row.assignment_id,
  clientId: row.client_id,
  name: row.client_name,
  username: row.username_normalized,
  telegram: row.telegram_username,
  phone: row.phone_e164,
  trainerId: row.responsible_trainer_id,
  trainerName: row.responsible_trainer_name ?? null,
  scheduledAt: row.scheduled_at,
  submittedAt: row.submitted_at,
  dueAt: row.followup_due_at,
  reviewedAt: row.followup_at,
  reviewerName: row.followup_actor_name ?? null,
  formStatus: row.form_status,
  rejected: row.rejected_reason ?? null,
});

/** Mutually exclusive: the five counts always add up to the number of rows. */
export function bucketOf(row: BoardRow, now: number): Bucket {
  if (!row.submittedAt || !row.dueAt) return 'missing';
  const due = Date.parse(row.dueAt);
  // A review the platform owner did not accept counts as a late one: that is what it cost.
  if (row.reviewedAt)
    return Date.parse(row.reviewedAt) <= due && row.rejected === null
      ? 'onTime'
      : 'late';
  return now > due ? 'overdue' : 'awaiting';
}

export const HOUR = 3_600_000;

/** Time-left slots, oldest first. The widths in hours are deliberately unequal and are labelled on the chart. */
export const SLOTS = ['o72', 'o24', 'o0', 'h6', 'h12', 'h24'] as const;
export type Slot = (typeof SLOTS)[number];

export function slotOf(row: BoardRow, now: number): Slot | null {
  const bucket = bucketOf(row, now);
  if (bucket !== 'overdue' && bucket !== 'awaiting') return null;
  const left = (Date.parse(row.dueAt!) - now) / HOUR;
  if (left <= -72) return 'o72';
  if (left <= -24) return 'o24';
  if (left < 0) return 'o0';
  if (left <= 6) return 'h6';
  if (left <= 12) return 'h12';
  return 'h24';
}

export function countBuckets(rows: BoardRow[], now: number) {
  const counts: Record<Bucket, number> = {
    onTime: 0,
    late: 0,
    overdue: 0,
    awaiting: 0,
    missing: 0,
  };
  for (const row of rows) counts[bucketOf(row, now)] += 1;
  return counts;
}

export type TrainerLoad = {
  id: string | null;
  name: string | null;
  total: number;
  counts: Record<Bucket, number>;
};

/** Grouped by the trainer responsible at submission time; most overdue first, unassigned last. */
export function trainerLoads(rows: BoardRow[], now: number): TrainerLoad[] {
  const groups = new Map<string, BoardRow[]>();
  for (const row of rows) {
    const key = row.trainerId ?? '';
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({
      id: key || null,
      name: list[0]!.trainerName,
      total: list.length,
      counts: countBuckets(list, now),
    }))
    .sort(
      (a, b) =>
        Number(!a.id) - Number(!b.id) ||
        b.counts.overdue - a.counts.overdue ||
        b.counts.awaiting - a.counts.awaiting ||
        b.total - a.total,
    );
}

export type Sort = 'urgent' | 'newest' | 'oldest' | 'name';

/** Urgent: open ones by nearest/oldest deadline, then not submitted, then reviewed (newest first). */
export function sortRows(rows: BoardRow[], sort: Sort, now: number) {
  const time = (value: string | null, fallback: number) =>
    value ? Date.parse(value) : fallback;
  const rank = (row: BoardRow) => {
    const bucket = bucketOf(row, now);
    return bucket === 'overdue' || bucket === 'awaiting'
      ? 0
      : bucket === 'missing'
        ? 1
        : 2;
  };
  return [...rows].sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'newest')
      return time(b.submittedAt, 0) - time(a.submittedAt, 0);
    if (sort === 'oldest')
      return (
        time(a.submittedAt, Number.MAX_SAFE_INTEGER) -
        time(b.submittedAt, Number.MAX_SAFE_INTEGER)
      );
    const group = rank(a) - rank(b);
    if (group) return group;
    return rank(a) === 0
      ? time(a.dueAt, 0) - time(b.dueAt, 0)
      : time(b.submittedAt ?? b.scheduledAt, 0) -
          time(a.submittedAt ?? a.scheduledAt, 0);
  });
}

export const matchesSearch = (row: BoardRow, query: string) => {
  const q = query.trim().toLocaleLowerCase().replace(/^@/, '');
  if (!q) return true;
  return [row.name, row.username, row.telegram, row.phone].some((value) =>
    value?.toLocaleLowerCase().includes(q),
  );
};
