/**
 * S91 P04 Clients table: pure shaping of directory rows into display models.
 * No React, no I/O. Numbers/dates are formatted by the caller's locale helpers;
 * this module only decides state, tone, unit and ordering semantics.
 */
import type {
  ClientDirectoryRow,
  DirectorySort,
  SortDirection,
} from './directory-v2';

export type ToneName =
  'green' | 'blue' | 'red' | 'yellow' | 'purple' | 'gray' | 'cyan';

/* ---- sort (URL <-> RPC) ---- */

/** First click on a header uses this direction (RPC semantics: asc = Pending first / highest package first / soonest expiry / most overdue first). */
export const DEFAULT_SORT: { field: DirectorySort; direction: SortDirection } =
  { field: 'urgency', direction: 'asc' };

const SORT_FIELDS: readonly DirectorySort[] = [
  'status',
  'package',
  'expiry',
  'urgency',
];

export function parseSortParams(params: {
  sort?: string | string[];
  dir?: string | string[];
}): { field: DirectorySort; direction: SortDirection } {
  const field = typeof params.sort === 'string' ? params.sort : '';
  const direction = typeof params.dir === 'string' ? params.dir : '';
  if (!SORT_FIELDS.includes(field as DirectorySort)) return DEFAULT_SORT;
  return {
    field: field as DirectorySort,
    direction: direction === 'desc' ? 'desc' : 'asc',
  };
}

/** Next sort when a header is activated: new field starts ascending, same field reverses. */
export function nextSort(
  current: { field: DirectorySort; direction: SortDirection },
  field: DirectorySort,
): { field: DirectorySort; direction: SortDirection } {
  if (current.field !== field) return { field, direction: 'asc' };
  return { field, direction: current.direction === 'asc' ? 'desc' : 'asc' };
}

/* ---- status ---- */

export type StatusKey =
  | 'pending'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'frozen'
  | 'awaitingActivation'
  | 'refunded'
  | 'other';

export function statusKey(lifecycleState: string): StatusKey {
  switch (lifecycleState) {
    case 'pending_approval':
      return 'pending';
    case 'active':
    case 'future':
      return 'active';
    case 'expiring':
      return 'expiring';
    case 'expired':
      return 'expired';
    case 'frozen':
      return 'frozen';
    case 'awaiting_activation':
      return 'awaitingActivation';
    case 'refunded':
      return 'refunded';
    default:
      return 'other';
  }
}

/** CT-STAT-1 / CT-COLOR: Apple semantic tones (mirrors components/ds statusTone). */
export const STATUS_TONE: Record<StatusKey, ToneName> = {
  pending: 'blue',
  active: 'green',
  expiring: 'red',
  expired: 'red',
  frozen: 'blue',
  awaitingActivation: 'gray',
  refunded: 'gray',
  other: 'gray',
};

/* ---- package ---- */

/** CT-PKG-1: highest tier green, middle blue, lowest purple (tier_rank 1..3, 3 = highest). */
export function packageTone(rank: number | null): ToneName {
  if (rank === null) return 'gray';
  if (rank >= 3) return 'green';
  if (rank === 2) return 'blue';
  return 'purple';
}

/** Purchased duration (days) as a count + unit; whole 30-day multiples are shown in months (F9: month = 30 days). */
export function durationParts(days: number | null): {
  value: number;
  unit: 'month' | 'day';
} | null {
  if (days === null || days <= 0) return null;
  if (days % 30 === 0) return { value: days / 30, unit: 'month' };
  return { value: days, unit: 'day' };
}

/* ---- expiry (C04 cards, CT-EXP) ---- */

export type ExpiryState =
  'active' | 'expiringSoon' | 'expired' | 'frozen' | 'awaiting' | 'none';

export function expiryState(row: ClientDirectoryRow): ExpiryState {
  switch (statusKey(row.lifecycleState)) {
    case 'active':
      return 'active';
    case 'expiring':
      return 'expiringSoon';
    case 'expired':
      return 'expired';
    case 'frozen':
      return 'frozen';
    case 'awaitingActivation':
      return 'awaiting';
    default:
      return 'none';
  }
}

export const EXPIRY_TONE: Record<ExpiryState, ToneName> = {
  active: 'green',
  expiringSoon: 'red',
  expired: 'red',
  frozen: 'blue',
  awaiting: 'gray',
  none: 'gray',
};

/** CT-EXP-1: stable decorative series (lifecycle shape, not history). */
export const EXPIRY_SERIES: Record<ExpiryState, number[]> = {
  active: [28, 33, 38, 45, 50, 57, 63, 69, 75, 82],
  expiringSoon: [82, 76, 69, 62, 55, 48, 41, 34, 27, 20],
  expired: [82, 66, 50, 34, 18, 4, 4, 4, 4, 4],
  frozen: [18, 30, 42, 54, 62, 62, 62, 62, 62, 62],
  awaiting: [45, 45, 45, 45, 45, 45, 45, 45, 45, 45],
  none: [45, 45, 45, 45, 45, 45, 45, 45, 45, 45],
};

/** Decomposes seconds into the two largest non-zero units (days+hours, hours+minutes, minutes). */
export function durationUnits(seconds: number): {
  days: number;
  hours: number;
  minutes: number;
} {
  const total = Math.max(0, Math.floor(seconds));
  return {
    days: Math.floor(total / 86_400),
    hours: Math.floor((total % 86_400) / 3_600),
    minutes: Math.floor((total % 3_600) / 60),
  };
}

/* ---- urgency (CT-URG) ---- */

export type UrgencyLevel = 'HIGH' | 'MID' | 'LOW';
export const URGENCY_TONE: Record<UrgencyLevel, ToneName> = {
  HIGH: 'red',
  MID: 'yellow',
  LOW: 'green',
};

export type UrgencyDetail =
  | { kind: null }
  | {
      kind: 'plan' | 'review';
      /** Signed whole days when |remaining| >= 1 day, otherwise signed whole hours. */
      value: number;
      unit: 'day' | 'hour';
      overdue: boolean;
    };

/** CT-URG-4: numbers = remaining days; hours below one day; negative = overdue; dash (kind null) when nothing is due. */
export function urgencyDetail(row: ClientDirectoryRow): UrgencyDetail {
  if (
    row.pendingActivation ||
    row.urgencyKind === null ||
    row.urgencyRemainingSeconds === null
  )
    return { kind: null };
  const seconds = row.urgencyRemainingSeconds;
  const overdue = seconds < 0;
  const abs = Math.abs(seconds);
  if (abs >= 86_400) {
    const days = Math.floor(abs / 86_400);
    return {
      kind: row.urgencyKind,
      value: overdue ? -days : days,
      unit: 'day',
      overdue,
    };
  }
  const hours = Math.ceil(abs / 3_600);
  return {
    kind: row.urgencyKind,
    value: overdue ? -hours : hours,
    unit: 'hour',
    overdue,
  };
}

/** Display name: first + last, falling back to the platform username. */
export function displayName(row: ClientDirectoryRow): string {
  const full = [row.firstName, row.lastName]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ')
    .trim();
  return full || row.platformUsername || row.clientId.slice(0, 8);
}
