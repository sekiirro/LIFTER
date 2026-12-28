/* Strict parsers for the Trainer self projections (TP-PO-1). Client-safe, no I/O. */
import { isUuid } from '../client-access/portal-projection';

export const POINT_CATEGORIES = [
  'earned',
  'transformationFeedback',
  'planDelay',
  'checkinDelay',
  'refundReversal',
  'poAdjustment',
] as const;
export type PointCategory = (typeof POINT_CATEGORIES)[number];

export type TrainerPerformance = {
  month: string;
  closed: boolean;
  /** Canonical scale-2 decimal strings; never parse into floating point. */
  categories: Record<PointCategory, string>;
  total: string;
};

export type TrainerPayroll = {
  month: string;
  currency: string | null;
  /** Minor units as integer strings; null when not set for the month. */
  basicSalaryMinor: string | null;
  incentiveTotalMinor: string | null;
  deductionTotalMinor: string | null;
  /** What points added to a salary that is paid. Null before that. */
  pointsIncentiveMinor: string | null;
  approved: boolean;
  approvedTotalMinor: string | null;
};

export type TrainerCheckin = {
  assignmentId: string;
  scheduledOn: string;
  submittedAt: string | null;
  followedUpAt: string | null;
  formStatus: 'Scheduled' | 'Awaiting Client' | 'Client Overdue' | 'Submitted';
  followupStatus: 'Pending' | 'Followed Up' | 'Late' | 'Disputed';
  versionSnapshot: unknown;
  answers: Record<string, unknown> | null;
};

const FORM_STATUS = [
  'Scheduled',
  'Awaiting Client',
  'Client Overdue',
  'Submitted',
] as const;
const FOLLOWUP_STATUS = ['Pending', 'Followed Up', 'Late', 'Disputed'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const hasExactKeys = (
  value: Record<string, unknown>,
  keys: readonly string[],
) => Object.keys(value).sort().join('|') === [...keys].sort().join('|');
const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value);
const isPoints = (value: unknown): value is string =>
  typeof value === 'string' && /^-?\d+\.\d{2}$/u.test(value);
const isMinorOrNull = (value: unknown): value is string | null =>
  value === null || (typeof value === 'string' && /^-?\d+$/u.test(value));
const isInstantOrNull = (value: unknown): value is string | null =>
  value === null ||
  (typeof value === 'string' && Number.isFinite(Date.parse(value)));

/** First day of a month, `YYYY-MM-01`. */
export const isMonthStart = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])-01$/u.test(value);

export function parseTrainerPerformance(
  value: unknown,
): TrainerPerformance | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      'status',
      'month',
      'closed',
      'categories',
      'total',
    ]) ||
    value.status !== 'ok' ||
    !isMonthStart(value.month) ||
    typeof value.closed !== 'boolean' ||
    !isPoints(value.total) ||
    !isRecord(value.categories) ||
    !hasExactKeys(value.categories, POINT_CATEGORIES) ||
    !Object.values(value.categories).every(isPoints)
  )
    return null;
  return {
    month: value.month,
    closed: value.closed,
    categories: value.categories as Record<PointCategory, string>,
    total: value.total,
  };
}

export function parseTrainerPayroll(value: unknown): TrainerPayroll | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      'status',
      'month',
      'currency',
      'basic_salary_minor',
      'incentive_total_minor',
      'deduction_total_minor',
      'points_incentive_minor',
      'approved',
      'approved_total_minor',
    ]) ||
    value.status !== 'ok' ||
    !isMonthStart(value.month) ||
    !(
      value.currency === null ||
      (typeof value.currency === 'string' && /^[A-Z]{3}$/u.test(value.currency))
    ) ||
    typeof value.approved !== 'boolean' ||
    !isMinorOrNull(value.basic_salary_minor) ||
    !isMinorOrNull(value.incentive_total_minor) ||
    !isMinorOrNull(value.deduction_total_minor) ||
    !isMinorOrNull(value.points_incentive_minor) ||
    !isMinorOrNull(value.approved_total_minor)
  )
    return null;
  return {
    month: value.month,
    currency: value.currency,
    basicSalaryMinor: value.basic_salary_minor,
    incentiveTotalMinor: value.incentive_total_minor,
    deductionTotalMinor: value.deduction_total_minor,
    pointsIncentiveMinor: value.points_incentive_minor,
    approved: value.approved,
    approvedTotalMinor: value.approved_total_minor,
  };
}

export function parseTrainerCheckins(value: unknown): TrainerCheckin[] | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ['status', 'checkins']) ||
    value.status !== 'ok' ||
    !Array.isArray(value.checkins)
  )
    return null;
  const items: TrainerCheckin[] = [];
  for (const item of value.checkins) {
    if (
      !isRecord(item) ||
      !hasExactKeys(item, [
        'assignment_id',
        'scheduled_on',
        'submitted_at',
        'followed_up_at',
        'form_status',
        'followup_status',
        'version_snapshot',
        'answers',
      ]) ||
      typeof item.assignment_id !== 'string' ||
      !isUuid(item.assignment_id) ||
      !isDate(item.scheduled_on) ||
      !isInstantOrNull(item.submitted_at) ||
      !isInstantOrNull(item.followed_up_at) ||
      !FORM_STATUS.includes(item.form_status as never) ||
      !FOLLOWUP_STATUS.includes(item.followup_status as never) ||
      !(item.answers === null || isRecord(item.answers))
    )
      return null;
    items.push({
      assignmentId: item.assignment_id,
      scheduledOn: item.scheduled_on,
      submittedAt: item.submitted_at,
      followedUpAt: item.followed_up_at,
      formStatus: item.form_status as TrainerCheckin['formStatus'],
      followupStatus: item.followup_status as TrainerCheckin['followupStatus'],
      versionSnapshot: item.version_snapshot,
      answers: item.answers,
    });
  }
  return items;
}
