/**
 * S92 P05: pure shaping for the Client Details record. No I/O; every function here is unit tested.
 * Product rules come from existing contracts (directory v2 row, progress measurements, trainer
 * check-in rows); nothing here invents data.
 */
import type { StatusKey } from '../../components/ds/StatusPill';
import type { ProgressMeasurement } from '../progress-coaching/types';
import {
  addCairoDays,
  cairoDateAt,
  cairoDateStart,
  daysBetweenCairoDates,
} from '../time/cairo-calendar';

export const RECORD_TABS = [
  'overview',
  'notes',
  'progress',
  'checkins',
  'nutrition',
  'workout',
  // Trainer Portal Decision E (T6-1). Only listed for roles whose page adds it.
  'subscription',
] as const;
export type RecordTab = (typeof RECORD_TABS)[number];

/** `?tab=` resolver. `forms` is the legacy Check-ins deep link; unknown values fall back to Overview. */
export function resolveRecordTab(
  raw: string | string[] | undefined,
): RecordTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'forms') return 'checkins';
  return (RECORD_TABS as readonly string[]).includes(value ?? '')
    ? (value as RecordTab)
    : 'overview';
}

export type RecordHrefOptions = {
  workspaceId?: string;
  sort?: string;
  dir?: string;
};

/** Stable deep link used by the Clients table Actions menu (Check-ins: `?tab=checkins`). */
export function recordHref(
  clientId: string,
  tab: RecordTab = 'overview',
  opts?: RecordHrefOptions,
) {
  const params = new URLSearchParams();
  if (tab !== 'overview') params.set('tab', tab);
  if (opts?.workspaceId) params.set('workspace', opts.workspaceId);
  if (opts?.sort) params.set('sort', opts.sort);
  if (opts?.dir) params.set('dir', opts.dir);
  const qs = params.toString();
  return qs ? `/clients/${clientId}?${qs}` : `/clients/${clientId}`;
}

export type RecordLifecycle =
  | 'pending_approval'
  | 'awaiting_activation'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'frozen'
  | 'other';

export function normalizeLifecycle(state: string): RecordLifecycle {
  switch (state) {
    case 'pending_approval':
    case 'awaiting_activation':
    case 'active':
    case 'expiring':
    case 'expired':
    case 'frozen':
      return state;
    default:
      return 'other';
  }
}

/** CT-STAT-1/3: Active green, Pending blue, lifecycle distinctions preserved. */
export function lifecycleStatusKey(state: RecordLifecycle): StatusKey | null {
  switch (state) {
    case 'pending_approval':
      return 'pending';
    case 'awaiting_activation':
      return 'awaitingActivation';
    case 'active':
      return 'active';
    case 'expiring':
      return 'expiring';
    case 'expired':
      return 'expired';
    case 'frozen':
      return 'frozen';
    default:
      return null;
  }
}

/** CT-PKG-1: highest tier green, middle blue, lowest purple (tier rank 3/2/1). */
export function tierStatusKey(rank: number | null): StatusKey | null {
  if (rank === null) return null;
  if (rank >= 3) return 'packageHighest';
  if (rank === 2) return 'packageMiddle';
  if (rank === 1) return 'packageLowest';
  return null;
}

export function displayName(row: {
  firstName: string | null;
  lastName: string | null;
  platformUsername: string | null;
}): string | null {
  const full = [row.firstName, row.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(' ');
  return full || row.platformUsername?.trim() || null;
}

/**
 * Whom a trainer reads as the client's trainer: "You", or that it is somebody else, without a name (Decision A). The
 * directory hides a colleague's name but says there is one. Null only when there is truly nobody.
 */
export function trainerLabel(
  row: { isAssignedToMe: boolean; hasResponsibleTrainer: boolean },
  locale: 'en' | 'ar',
): string | null {
  if (row.isAssignedToMe) return locale === 'ar' ? 'إنت' : 'You';
  if (row.hasResponsibleTrainer)
    return locale === 'ar' ? 'مدرب تاني' : 'Another trainer';
  return null;
}

/**
 * When a subscription ends, as its own page says it: the last day with access, and the days left with today counted.
 * The directory gives the moment access is over, which is already the next day. `left` is 0 or less once it has ended.
 */
export function accessEnd(
  effectiveExpiry: string | null,
  now: Date | string = new Date(),
): { lastDay: string; left: number } | null {
  if (!effectiveExpiry) return null;
  const over = cairoDateAt(effectiveExpiry);
  return {
    lastDay: cairoDateStart(addCairoDays(over, -1)),
    left: daysBetweenCairoDates(cairoDateAt(now), over),
  };
}

/** "1 day", "40 days", in the page's language. */
export const dayCount = (n: number, locale: 'en' | 'ar') =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
    style: 'unit',
    unit: 'day',
    unitDisplay: 'long',
  }).format(n);

export type SeriesPoint = { id: string; on: string; value: number };
export type MetricSeries = {
  key: string;
  type: string;
  label: { en: string; ar: string } | null;
  unitEn: string | null;
  unitAr: string | null;
  points: SeriesPoint[];
};

/** One series per measurement type + unit, points ascending by recorded date. */
export function buildSeries(
  measurements: readonly ProgressMeasurement[],
): MetricSeries[] {
  const map = new Map<string, MetricSeries>();
  for (const m of measurements) {
    const key = `${m.measurementType}|${m.unitEn ?? ''}|${m.unitAr ?? ''}`;
    let series = map.get(key);
    if (!series) {
      series = {
        key,
        type: m.measurementType,
        label: m.label,
        unitEn: m.unitEn,
        unitAr: m.unitAr,
        points: [],
      };
      map.set(key, series);
    }
    series.points.push({ id: m.id, on: m.recordedOn, value: m.value });
  }
  const out = [...map.values()];
  for (const s of out)
    s.points.sort(
      (a, b) => a.on.localeCompare(b.on) || a.id.localeCompare(b.id),
    );
  return out.sort(
    (a, b) => b.points.length - a.points.length || a.key.localeCompare(b.key),
  );
}

export type RangeKey = '7' | '30' | '90' | 'all';
export const RANGE_KEYS: readonly RangeKey[] = ['7', '30', '90', 'all'];

export function filterRange<T extends { on: string }>(
  points: readonly T[],
  range: RangeKey,
  now: Date,
): T[] {
  if (range === 'all') return [...points];
  const cutoff = new Date(now.getTime() - Number(range) * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return points.filter((p) => p.on.slice(0, 10) >= cutoff);
}

export function seriesSummary(points: readonly SeriesPoint[]) {
  if (points.length === 0) return null;
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return {
    latest: last.value,
    change: last.value - first.value,
    entries: points.length,
  };
}

/** Entries per month for the last `months` calendar months (UTC month keys), oldest first. */
export function monthlyCounts(
  measurements: readonly { recordedOn: string }[],
  now: Date,
  months = 6,
): { key: string; month: number; value: number }[] {
  const out: { key: string; month: number; value: number }[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const d = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1),
    );
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    out.push({
      key,
      month: d.getUTCMonth(),
      value: measurements.filter((m) => m.recordedOn.startsWith(key)).length,
    });
  }
  return out;
}

export type CheckinReview =
  'reviewed' | 'pending' | 'late' | 'disputed' | 'none';

export type CheckinRow = {
  assignmentId: string;
  scheduledAt: string;
  submittedAt: string | null;
  followupDueAt: string | null;
  reviewedAt?: string | null;
  answers?: Record<string, unknown> | null;
  formStatus: string;
  followupStatus: string;
};

/** Review state of a check-in. The stored value `Followed Up` is unchanged; only the label is "Reviewed". */
export function checkinReview(
  row: Pick<CheckinRow, 'submittedAt' | 'followupStatus'>,
): CheckinReview {
  if (!row.submittedAt) return 'none';
  switch (row.followupStatus) {
    case 'Followed Up':
      return 'reviewed';
    case 'Pending':
      return 'pending';
    case 'Late':
      return 'late';
    case 'Disputed':
      return 'disputed';
    default:
      return 'none';
  }
}

export function canMarkReviewed(
  row: Pick<CheckinRow, 'submittedAt' | 'followupStatus'>,
) {
  const state = checkinReview(row);
  return state === 'pending' || state === 'late';
}

const cairoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function cairoDateKey(iso: string): string {
  const parts = cairoDay.formatToParts(new Date(iso));
  return ['year', 'month', 'day']
    .map((t) => parts.find((p) => p.type === t)?.value)
    .join('-');
}

/** Measurements recorded on the Cairo day a check-in was submitted. */
export function measurementsOnCheckinDay<T extends { recordedOn: string }>(
  submittedAt: string | null,
  measurements: readonly T[],
): T[] {
  if (!submittedAt) return [];
  const day = cairoDateKey(submittedAt);
  return measurements.filter((m) => m.recordedOn.slice(0, 10) === day);
}

/** Default selection: newest submitted check-in awaiting review, else newest row. */
export function defaultCheckin<T extends CheckinRow>(
  rows: readonly T[],
): T | null {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) =>
    b.scheduledAt.localeCompare(a.scheduledAt),
  );
  return sorted.find((r) => canMarkReviewed(r)) ?? sorted[0]!;
}

/** "Expired 3 days ago" / "29 days left", the same count the subscription page shows. */
export function expiryPhrase(
  input: {
    lifecycle: RecordLifecycle;
    /** From `accessEnd`. */
    left: number | null;
  },
  locale: 'en' | 'ar',
  words: {
    expiresIn: string;
    expiredAgo: string;
    expiresToday: string;
    expiredToday: string;
  },
): { text: string; tone: 'quiet' | 'warning' | 'danger' } | null {
  if (
    input.left === null ||
    (input.lifecycle !== 'active' &&
      input.lifecycle !== 'expiring' &&
      input.lifecycle !== 'expired')
  )
    return null;
  const expired = input.lifecycle === 'expired';
  const n = expired ? Math.max(0, -input.left) : input.left;
  // The last day itself counts as one day left.
  const text =
    n <= (expired ? 0 : 1)
      ? words[expired ? 'expiredToday' : 'expiresToday']
      : words[expired ? 'expiredAgo' : 'expiresIn'].replace(
          '{d}',
          dayCount(n, locale),
        );
  return {
    text,
    tone: expired
      ? 'danger'
      : input.lifecycle === 'expiring'
        ? 'warning'
        : 'quiet',
  };
}
