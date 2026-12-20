import {
  lastCoveredDay,
  planAccessGranted,
  subscriptionStatusLabelKey,
  type DeliveredPlanSummary,
  type SubscriptionStatusLabelKey,
  type SubscriptionSummary,
} from '../client-access/portal-projection';
import {
  isCurrentNotice,
  NOTICE_MESSAGE,
  type ClientNotice,
  type ClientNoticeKind,
} from '../client-access/notices-projection';
import type { ComputedValues, MacroField } from '../plans/nutrition/macros';
import type {
  ProgressMeasurement,
  LocalizedText,
} from '../progress-coaching/types';
import { cairoDateAt, daysBetweenCairoDates } from '../time/cairo-calendar';
import type { WorkoutExportDay } from '../workout-planner/export-payload';
import type { MessageKey } from '../i18n';

/**
 * D-TODAY-1 — pure view model for the client "Today" page. Every value comes
 * from an existing server read (overview, notices, self progress, plan
 * projections); nothing is invented. A missing source yields null, and the
 * view leaves that tile out instead of showing a placeholder number.
 */

export const WORKOUT_HREF = '/plans/workout';
export const NUTRITION_HREF = '/plans/nutrition';

export type DayPart = 'morning' | 'afternoon' | 'evening';

export function dayPart(instant: Date): DayPart {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(instant),
  );
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

export type TodaySubscription = {
  labelKey: SubscriptionStatusLabelKey | null;
  status: SubscriptionSummary['status'];
  lastDay: string | null;
  /** Covered days left including today; only for an active subscription. */
  daysLeft: number | null;
};

export function todaySubscription(
  subscription: SubscriptionSummary,
  today: string,
): TodaySubscription {
  let lastDay: string | null = null;
  let daysLeft: number | null = null;
  const end = subscription.effectiveEndExclusive;
  if (end) {
    try {
      lastDay = lastCoveredDay(end);
      if (subscription.status === 'active') {
        const left = daysBetweenCairoDates(today, end);
        daysLeft = left > 0 ? left : null;
      }
    } catch {
      lastDay = null;
      daysLeft = null;
    }
  }
  return {
    labelKey: subscriptionStatusLabelKey(subscription),
    status: subscription.status,
    lastDay,
    daysLeft,
  };
}

export type JourneyState =
  | { kind: 'plan' }
  | { kind: 'cooking' }
  | { kind: 'partial'; ready: 'workout' | 'nutrition' };

/**
 * Journey hand-off: with plan access granted, both kinds delivered → Plan
 * mode; one kind → the partial kitchen; none → the kitchen story. A brand-new
 * approved client whose subscription is `awaiting_activation` (not overdue)
 * is waiting on their coach's first delivery, so they also enter the kitchen
 * rather than seeing a "paused" error card. Other restricted states (frozen,
 * expired, refunded, overdue, future) stay in Plan mode with their status card.
 */
export function journeyState(
  access: 'granted' | 'restricted',
  plans: DeliveredPlanSummary[],
  subscription?: Pick<SubscriptionSummary, 'status' | 'overdue'>,
): JourneyState {
  if (access === 'restricted') {
    if (
      subscription?.status === 'awaiting_activation' &&
      !subscription.overdue
    ) {
      return { kind: 'cooking' };
    }
    return { kind: 'plan' };
  }
  const workout = plans.some((p) => p.kind === 'workout');
  const nutrition = plans.some((p) => p.kind === 'nutrition');
  if (workout && nutrition) return { kind: 'plan' };
  if (workout) return { kind: 'partial', ready: 'workout' };
  if (nutrition) return { kind: 'partial', ready: 'nutrition' };
  return { kind: 'cooking' };
}

export function latestPlan(
  plans: DeliveredPlanSummary[],
  kind: DeliveredPlanSummary['kind'],
): DeliveredPlanSummary | null {
  return (
    plans
      .filter((p) => p.kind === kind)
      .sort(
        (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
      )[0] ?? null
  );
}

export type TodayWorkout = {
  revision: number;
  publishedAt: string;
  sessions: number | null;
  rest: number | null;
};

export function todayWorkout(
  plan: DeliveredPlanSummary,
  days: WorkoutExportDay[] | null,
): TodayWorkout {
  return {
    revision: plan.revisionNumber,
    publishedAt: plan.publishedAt,
    sessions: days ? days.filter((d) => d.kind === 'session').length : null,
    rest: days ? days.filter((d) => d.kind === 'rest').length : null,
  };
}

export type MacroDay = Record<MacroField, number>;

export type TodayNutrition = {
  revision: number;
  publishedAt: string;
  /** Per-day macros: the plan's day when it has one, else the average day. */
  perDay: MacroDay | null;
  dayCount: number;
};

/**
 * Computed totals sum every plan day (macros.ts), so a multi-day plan shows
 * its average day, labelled as such. Values stay derived from the stored
 * decimal strings; an unparsable value drops the tile rather than guess.
 */
export function perDayMacros(computed: ComputedValues | null | undefined): {
  perDay: MacroDay | null;
  dayCount: number;
} {
  if (!computed) return { perDay: null, dayCount: 0 };
  const dayCount = Math.max(1, Object.keys(computed.days ?? {}).length);
  const fields: MacroField[] = ['kcal', 'protein', 'carbs', 'fat'];
  const out = {} as MacroDay;
  for (const field of fields) {
    const value = Number(computed.totals?.[field]);
    if (!Number.isFinite(value)) return { perDay: null, dayCount };
    out[field] = Math.round(value / dayCount);
  }
  return { perDay: out, dayCount };
}

export type TodayProgress = {
  measurementType: string;
  label: LocalizedText | null;
  unitEn: string | null;
  unitAr: string | null;
  latest: number;
  recordedOn: string;
  /** Change since the first recorded value of this measurement. */
  delta: number | null;
  /** Oldest → newest, at most 12 points. */
  series: number[];
};

/** The measurement recorded most recently (ties → the one with more history). */
export function progressHighlight(
  measurements: ProgressMeasurement[],
): TodayProgress | null {
  if (!measurements.length) return null;
  const byType = new Map<string, ProgressMeasurement[]>();
  for (const m of measurements) {
    if (!Number.isFinite(m.value)) continue;
    const list = byType.get(m.measurementType) ?? [];
    list.push(m);
    byType.set(m.measurementType, list);
  }
  let best: ProgressMeasurement[] | null = null;
  for (const list of byType.values()) {
    list.sort((a, b) =>
      a.recordedOn < b.recordedOn ? -1 : a.recordedOn > b.recordedOn ? 1 : 0,
    );
    if (!best) {
      best = list;
      continue;
    }
    const a = list[list.length - 1]!.recordedOn;
    const b = best[best.length - 1]!.recordedOn;
    if (a > b || (a === b && list.length > best.length)) best = list;
  }
  if (!best?.length) return null;
  const last = best[best.length - 1]!;
  const first = best[0]!;
  return {
    measurementType: last.measurementType,
    label: last.label,
    unitEn: last.unitEn,
    unitAr: last.unitAr,
    latest: last.value,
    recordedOn: last.recordedOn,
    delta:
      best.length > 1 ? Math.round((last.value - first.value) * 10) / 10 : null,
    series: best.slice(-12).map((m) => m.value),
  };
}

export const NOTICE_HREF: Record<ClientNoticeKind, string> = {
  workout_delivered: WORKOUT_HREF,
  workout_delivered_activated: WORKOUT_HREF,
  nutrition_delivered: NUTRITION_HREF,
  nutrition_delivered_activated: NUTRITION_HREF,
  food_replacement_resolved: NUTRITION_HREF,
  subscription_activated: '/subscription',
  subscription_expiring_t3: '/subscription',
  subscription_expiring_t3_short_lead: '/subscription',
  subscription_expiring_t1: '/subscription',
  subscription_expired: '/subscription',
  checkin_reminder_day_of: '/my-forms',
  checkin_reminder_followup: '/my-forms',
  checkin_submission_deadline: '/my-forms',
};

export type TodayAction = {
  noticeId: string;
  kind: ClientNoticeKind;
  message: MessageKey;
  createdAt: string;
  href: string;
};

/** Days-left threshold at which an active subscription reads as "ending soon". */
export const SUBSCRIPTION_SOON_DAYS = 3;

const EXPIRING_KINDS: ReadonlySet<ClientNoticeKind> = new Set<ClientNoticeKind>(
  [
    'subscription_expiring_t3',
    'subscription_expiring_t3_short_lead',
    'subscription_expiring_t1',
  ],
);

/**
 * Defence-in-depth only (CP-BG-13): the backend now supersedes stale expiry
 * notices (`supersededAt`), which `isCurrentNotice` drops first. A subscription notice is stale when the current subscription facts no
 * longer say what it says (e.g. "expires in 3 days" after a renewal or date
 * adjustment). Stale notices stay in the inbox/history but never ask for
 * action on Today, which would contradict the subscription tile beside it.
 */
function staleForToday(
  kind: ClientNoticeKind,
  facts: TodaySubscription | undefined,
): boolean {
  if (!facts) return false;
  if (EXPIRING_KINDS.has(kind))
    return (
      facts.status !== 'active' ||
      facts.daysLeft === null ||
      facts.daysLeft > SUBSCRIPTION_SOON_DAYS
    );
  if (kind === 'subscription_expired') return facts.status === 'active';
  return false;
}

/** Unread, undismissed, still-true notices with approved copy, newest first (max 3). */
export function todayActions(
  notices: ClientNotice[],
  limit = 3,
  facts?: TodaySubscription,
): TodayAction[] {
  return notices
    .filter(
      (n) =>
        n.readAt === null &&
        n.dismissedAt === null &&
        isCurrentNotice(n) &&
        NOTICE_MESSAGE[n.kind] &&
        !staleForToday(n.kind, facts),
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit)
    .map((n) => ({
      noticeId: n.noticeId,
      kind: n.kind,
      message: NOTICE_MESSAGE[n.kind]!,
      createdAt: n.createdAt,
      href: NOTICE_HREF[n.kind],
    }));
}

export function unreadCount(notices: ClientNotice[]): number {
  return notices.filter(
    (n) => n.readAt === null && n.dismissedAt === null && isCurrentNotice(n),
  ).length;
}

export type TodayModel = {
  now: string;
  today: string;
  part: DayPart;
  access: 'granted' | 'restricted';
  /** CP-BG-09: first name from the ACTIVE overview projection; null/absent → nameless greeting. */
  displayName?: string | null;
  subscription: TodaySubscription;
  workout: TodayWorkout | null;
  nutrition: TodayNutrition | null;
  progress: TodayProgress | null;
  actions: TodayAction[];
};

export function todayBase(now: Date, subscription: SubscriptionSummary) {
  const today = cairoDateAt(now);
  return {
    now: now.toISOString(),
    today,
    part: dayPart(now),
    access: planAccessGranted(subscription)
      ? ('granted' as const)
      : ('restricted' as const),
    subscription: todaySubscription(subscription, today),
  };
}
