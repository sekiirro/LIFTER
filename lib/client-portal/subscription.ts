import type {
  ClientNotice,
  ClientNoticeKind,
} from '../client-access/notices-projection';
import { NOTICE_MESSAGE } from '../client-access/notices-projection';
import {
  planAccessGranted,
  type SubscriptionStatusLabelKey,
  type SubscriptionSummary,
} from '../client-access/portal-projection';
import type { Messages } from '../i18n';
import { daysBetweenCairoDates } from '../time/cairo-calendar';
import { SUBSCRIPTION_SOON_DAYS, todaySubscription } from './today';
import type { CpKey } from './copy';

/**
 * P7-8 — pure view model for the client subscription page. Every fact comes
 * from the F13 projection in `client_portal_overview` (status, end boundary,
 * refund scope, overdue, and — since CP-BG-12 — start date, Latin package
 * name and freeze end) and the client's own subscription notices. Price and
 * payment history are NOT projected (product decision pending), so none is
 * shown or derived.
 */

export type SubscriptionTone = 'good' | 'soon' | 'paused' | 'ended' | 'waiting';

export type SubscriptionHistoryItem = {
  id: string;
  kind: ClientNoticeKind;
  title: string;
  createdAt: string;
};

export type SubscriptionView = {
  status: SubscriptionSummary['status'];
  labelKey: SubscriptionStatusLabelKey | null;
  tone: SubscriptionTone;
  /** Copy key for the headline when no day count is shown. */
  headlineKey: CpKey | null;
  bodyKey: CpKey;
  daysLeft: number | null;
  lastDay: string | null;
  overdue: boolean;
  plansOpen: boolean;
  /** CP-BG-12 facts; null when the backend has none. */
  startDate: string | null;
  packageName: string | null;
  freezeUntil: string | null;
  /** Whole percent of the term elapsed (0–100); null without a start date and end boundary. */
  termProgress: number | null;
  history: SubscriptionHistoryItem[];
};

const SUBSCRIPTION_KINDS: ReadonlySet<ClientNoticeKind> =
  new Set<ClientNoticeKind>([
    'subscription_activated',
    'workout_delivered_activated',
    'nutrition_delivered_activated',
    'subscription_expiring_t3',
    'subscription_expiring_t3_short_lead',
    'subscription_expiring_t1',
    'subscription_expired',
  ]);

/** Days at or under which an active subscription reads as "ending soon". */
export const SOON_DAYS = SUBSCRIPTION_SOON_DAYS;

/** Share of [startDate, end boundary) that has elapsed, clamped to 0–100. */
export function termProgress(
  sub: Pick<SubscriptionSummary, 'startDate' | 'effectiveEndExclusive'>,
  today: string,
): number | null {
  if (!sub.startDate || !sub.effectiveEndExclusive) return null;
  try {
    const total = daysBetweenCairoDates(
      sub.startDate,
      sub.effectiveEndExclusive,
    );
    if (total <= 0) return null;
    const elapsed = daysBetweenCairoDates(sub.startDate, today);
    return Math.round(Math.min(1, Math.max(0, elapsed / total)) * 100);
  } catch {
    return null;
  }
}

export function subscriptionView(
  sub: SubscriptionSummary,
  notices: readonly ClientNotice[],
  m: Messages,
  today: string,
): SubscriptionView {
  const base = todaySubscription(sub, today);
  let tone: SubscriptionTone;
  let headlineKey: CpKey | null = null;
  let bodyKey: CpKey;
  switch (sub.status) {
    case 'active':
      tone =
        base.daysLeft !== null && base.daysLeft <= SOON_DAYS ? 'soon' : 'good';
      // Overdue locks plans (FR-028) without changing status or end date.
      bodyKey = sub.overdue
        ? 'sub.active.overdue'
        : tone === 'soon'
          ? 'sub.active.soon'
          : 'sub.active.body';
      break;
    case 'awaiting_activation':
      tone = 'waiting';
      headlineKey = 'sub.awaiting.headline';
      bodyKey = 'sub.awaiting.body';
      break;
    case 'future':
      tone = 'waiting';
      headlineKey = 'sub.future.headline';
      bodyKey = 'sub.future.body';
      break;
    case 'frozen':
      tone = 'paused';
      headlineKey = 'sub.frozen.headline';
      bodyKey = 'sub.frozen.body';
      break;
    case 'expired':
      tone = 'ended';
      headlineKey = 'sub.expired.headline';
      bodyKey = 'sub.expired.body';
      break;
    case 'refunded':
      tone = 'ended';
      // S57-PO-12: "Refunded" only for a full refund; a partial one has no label.
      headlineKey =
        sub.refundScope === 'full'
          ? 'sub.refunded.headline'
          : 'sub.ended.headline';
      bodyKey =
        sub.refundScope === 'full' ? 'sub.refunded.body' : 'sub.ended.body';
      break;
  }
  if (sub.status === 'active' && base.daysLeft === null) headlineKey = null;
  const history = notices
    .filter((n) => SUBSCRIPTION_KINDS.has(n.kind) && NOTICE_MESSAGE[n.kind])
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((n) => ({
      id: n.noticeId,
      kind: n.kind,
      title: m[NOTICE_MESSAGE[n.kind]!],
      createdAt: n.createdAt,
    }));
  return {
    status: sub.status,
    labelKey: base.labelKey,
    tone,
    headlineKey,
    bodyKey,
    daysLeft: base.daysLeft,
    lastDay: base.lastDay,
    overdue: sub.overdue,
    plansOpen: planAccessGranted(sub),
    startDate: sub.startDate ?? null,
    packageName: sub.packageName ?? null,
    freezeUntil: sub.freezeUntil ?? null,
    termProgress: termProgress(sub, today),
    history,
  };
}
