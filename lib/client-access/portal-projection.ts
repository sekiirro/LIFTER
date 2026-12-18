/**
 * F22 client portal projection guard (FR-004..FR-007, FR-010; SC-004..SC-006).
 *
 * The database boundary (`client_portal_overview`, `client_portal_plan`)
 * derives the client from the signed identity and consults F13 on every
 * call. This module is the app-layer wall: it accepts only the closed result
 * shapes, and a restricted result can never carry plan identities or
 * content, whatever the transport returned.
 */

import { addCairoDays } from '../time/cairo-calendar';

export type PlanKind = 'workout' | 'nutrition';

/** F13 projected states (lib/subscriptions/entitlement.ts). */
export const SUBSCRIPTION_STATUSES = [
  'awaiting_activation',
  'future',
  'active',
  'frozen',
  'expired',
  'refunded',
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export type SubscriptionSummary = {
  status: SubscriptionStatus;
  /** F13 exclusive Cairo end boundary, `YYYY-MM-DD`, or null before activation. */
  effectiveEndExclusive: string | null;
  /**
   * Only with `refunded`: whether every collected F13 obligation was refunded
   * in full (F13 per-obligation refund_state). S57-PO-12 shows the Refunded
   * label for `full` only.
   */
  refundScope?: RefundScope;
  /**
   * F13 FR-028 independent overdue input (S66). Overdue restricts plan content
   * and exports (FR-006) but never changes the F13 status or the end date.
   */
  overdue: boolean;
  /** CP-BG-12: Cairo calendar date of activation (ACTIVE projection only). */
  startDate?: string | null;
  /** CP-BG-12: stored Latin package version name (ACTIVE projection only). */
  packageName?: string | null;
  /** CP-BG-12: inclusive last date of the effective freeze, or null. */
  freezeUntil?: string | null;
};

/**
 * F13 plan entitlement (FR-028): only an explicit `active` state that is not
 * overdue grants plan content or exports.
 */
export function planAccessGranted(
  subscription: Pick<SubscriptionSummary, 'status' | 'overdue'>,
): boolean {
  return subscription.status === 'active' && !subscription.overdue;
}

export const REFUND_SCOPES = ['full', 'partial'] as const;
export type RefundScope = (typeof REFUND_SCOPES)[number];

export type DeliveredPlanSummary = {
  planId: string;
  kind: PlanKind;
  revisionNumber: number;
  publishedAt: string;
};

export type PublishedRevisionRef = {
  revisionNumber: number;
  publishedAt: string;
};

/** CP-BG-04/05: persisted one-time milestones (client_mark_milestone_seen). */
export const MILESTONE_KINDS = ['plans_ready', 'tour_v1'] as const;
export type MilestoneKind = (typeof MILESTONE_KINDS)[number];
export type Milestones = Partial<
  Record<MilestoneKind, { value: string; seenAt: string }>
>;

export type ClientPortalOverview =
  | {
      status: 'ok';
      subscription: SubscriptionSummary;
      plans: DeliveredPlanSummary[];
      /** CP-BG-09: first name; ACTIVE projection only (restricted stays nameless). */
      displayName: string | null;
      milestones: Milestones;
    }
  | { status: 'restricted'; subscription: SubscriptionSummary }
  | { status: 'denied' };

export type ClientPortalPlan =
  | {
      status: 'ok';
      subscription: SubscriptionSummary;
      plan: DeliveredPlanSummary & { content: unknown };
      revisions: PublishedRevisionRef[];
    }
  | { status: 'restricted'; subscription: SubscriptionSummary }
  | { status: 'not_found' }
  | { status: 'denied' };

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const datePattern = /^\d{4}-\d{2}-\d{2}$/u;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && uuidPattern.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

function isRevisionNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function parseSubscription(value: unknown): SubscriptionSummary | null {
  if (!isRecord(value)) return null;
  const status = value.status;
  const end = value.effective_end_exclusive;
  if (!(SUBSCRIPTION_STATUSES as readonly unknown[]).includes(status))
    return null;
  if (end !== null && !(typeof end === 'string' && datePattern.test(end)))
    return null;
  // A summary without a boolean overdue fact fails closed (denied).
  const overdue = value.overdue;
  if (typeof overdue !== 'boolean') return null;
  const scope = value.refund_scope;
  const extras = parseSubscriptionExtras(value);
  if (!extras) return null;
  if (status === 'refunded') {
    // A refunded summary without a known scope fails closed to `partial`
    // (no Refunded label), never to `full`.
    return {
      status,
      effectiveEndExclusive: end,
      refundScope: scope === 'full' ? 'full' : 'partial',
      overdue,
      ...extras,
    };
  }
  if (scope !== undefined && scope !== null) return null;
  return {
    status: status as SubscriptionStatus,
    effectiveEndExclusive: end,
    overdue,
    ...extras,
  };
}

/**
 * CP-BG-12 optional fields: absent keys stay absent; a present key must be a
 * calendar date / string or null, anything else fails closed.
 */
function parseSubscriptionExtras(
  value: Record<string, unknown>,
): Pick<
  SubscriptionSummary,
  'startDate' | 'packageName' | 'freezeUntil'
> | null {
  const out: Pick<
    SubscriptionSummary,
    'startDate' | 'packageName' | 'freezeUntil'
  > = {};
  for (const key of ['startDate', 'freezeUntil'] as const) {
    const v = value[key];
    if (v === undefined) continue;
    if (v !== null && !(typeof v === 'string' && datePattern.test(v)))
      return null;
    out[key] = v;
  }
  const name = value.packageName;
  if (name !== undefined) {
    if (name !== null && typeof name !== 'string') return null;
    out.packageName =
      typeof name === 'string' && name.trim() ? name.trim() : null;
  }
  return out;
}

function parseMilestones(value: unknown): Milestones {
  if (!isRecord(value)) return {};
  const out: Milestones = {};
  for (const kind of MILESTONE_KINDS) {
    const entry = value[kind];
    if (
      isRecord(entry) &&
      typeof entry.value === 'string' &&
      isTimestamp(entry.seenAt)
    )
      out[kind] = { value: entry.value, seenAt: entry.seenAt };
  }
  return out;
}

function parseDisplayName(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function parsePlanSummary(value: unknown): DeliveredPlanSummary | null {
  if (!isRecord(value)) return null;
  const { plan_id, plan_kind, revision_number, published_at } = value;
  if (
    !isUuid(plan_id) ||
    (plan_kind !== 'workout' && plan_kind !== 'nutrition') ||
    !isRevisionNumber(revision_number) ||
    !isTimestamp(published_at)
  )
    return null;
  return {
    planId: plan_id,
    kind: plan_kind,
    revisionNumber: revision_number,
    publishedAt: published_at,
  };
}

function parseRevision(value: unknown): PublishedRevisionRef | null {
  if (!isRecord(value)) return null;
  const { revision_number, published_at } = value;
  if (!isRevisionNumber(revision_number) || !isTimestamp(published_at))
    return null;
  return { revisionNumber: revision_number, publishedAt: published_at };
}

/**
 * Restricted projection: subscription status and end date only. Only an
 * explicit F13 `active` state may accompany plan data (F13-FR-028).
 */
function restricted(subscription: SubscriptionSummary): {
  status: 'restricted';
  subscription: SubscriptionSummary;
} {
  return {
    status: 'restricted',
    subscription: {
      status: subscription.status,
      effectiveEndExclusive: subscription.effectiveEndExclusive,
      overdue: subscription.overdue,
      ...(subscription.refundScope
        ? { refundScope: subscription.refundScope }
        : {}),
      // S96-PO-5 (PD-CP-4 B): a frozen restricted client sees the freeze end.
      ...(subscription.status === 'frozen' && subscription.freezeUntil
        ? { freezeUntil: subscription.freezeUntil }
        : {}),
    },
  };
}

export function projectClientPortalOverview(
  raw: unknown,
): ClientPortalOverview {
  if (!isRecord(raw)) return { status: 'denied' };
  const subscription = parseSubscription(raw.subscription);
  if (!subscription) return { status: 'denied' };
  if (raw.status === 'restricted' || !planAccessGranted(subscription))
    return raw.status === 'restricted' || raw.status === 'ok'
      ? restricted(subscription)
      : { status: 'denied' };
  if (raw.status !== 'ok' || !Array.isArray(raw.plans))
    return { status: 'denied' };
  const plans: DeliveredPlanSummary[] = [];
  const seen = new Set<string>();
  for (const item of raw.plans) {
    const plan = parsePlanSummary(item);
    if (!plan || seen.has(plan.planId)) return { status: 'denied' };
    seen.add(plan.planId);
    plans.push(plan);
  }
  return {
    status: 'ok',
    subscription,
    plans,
    displayName: parseDisplayName(raw.displayName),
    milestones: parseMilestones(raw.milestones),
  };
}

export function projectClientPortalPlan(
  raw: unknown,
  requested: { planId: string; revisionNumber: number | null },
): ClientPortalPlan {
  if (!isRecord(raw)) return { status: 'denied' };
  if (raw.status === 'not_found') return { status: 'not_found' };
  const subscription = parseSubscription(raw.subscription);
  if (!subscription) return { status: 'denied' };
  if (raw.status === 'restricted' || !planAccessGranted(subscription))
    return raw.status === 'restricted' || raw.status === 'ok'
      ? restricted(subscription)
      : { status: 'denied' };
  if (
    raw.status !== 'ok' ||
    !isRecord(raw.plan) ||
    !Array.isArray(raw.revisions)
  )
    return { status: 'denied' };
  const plan = parsePlanSummary(raw.plan);
  if (
    !plan ||
    plan.planId !== requested.planId ||
    (requested.revisionNumber !== null &&
      plan.revisionNumber !== requested.revisionNumber)
  )
    return { status: 'denied' };
  const revisions: PublishedRevisionRef[] = [];
  for (const item of raw.revisions) {
    const revision = parseRevision(item);
    if (!revision) return { status: 'denied' };
    revisions.push(revision);
  }
  if (!revisions.some((r) => r.revisionNumber === plan.revisionNumber))
    return { status: 'denied' };
  return {
    status: 'ok',
    subscription,
    plan: { ...plan, content: raw.plan.content },
    revisions,
  };
}

/** Accept only a canonical positive revision number from a URL search value. */
export function parseRevisionParam(
  value: string | string[] | undefined,
): number | null | 'invalid' {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,8}$/u.test(value))
    return 'invalid';
  return Number(value);
}

/**
 * PO 2026-11-14 (PO-2 "Last covered day"): the portal shows the last covered
 * Cairo calendar day, i.e. F13's exclusive end boundary minus one day. Display
 * only: F13 data and every authorization decision keep the exclusive boundary.
 */
export function lastCoveredDay(effectiveEndExclusive: string): string {
  return addCairoDays(effectiveEndExclusive, -1);
}

/**
 * S57-PO-12 approved status label for a projected F13 state, or null when no
 * label applies: a partial refund shows no status (Refunded is for full
 * refunds only, and F13 has no other state for it).
 */
export function subscriptionStatusLabelKey(
  subscription: Pick<SubscriptionSummary, 'status' | 'refundScope'>,
): SubscriptionStatusLabelKey | null {
  if (subscription.status === 'refunded')
    return subscription.refundScope === 'full'
      ? 'client.portal.subscriptionStatus.refunded'
      : null;
  return STATUS_LABEL[subscription.status];
}

export type SubscriptionStatusLabelKey =
  | 'client.portal.subscriptionStatus.awaitingActivation'
  | 'client.portal.subscriptionStatus.future'
  | 'client.portal.subscriptionStatus.active'
  | 'client.portal.subscriptionStatus.frozen'
  | 'client.portal.subscriptionStatus.expired'
  | 'client.portal.subscriptionStatus.refunded';

const STATUS_LABEL: Record<
  Exclude<SubscriptionStatus, 'refunded'>,
  SubscriptionStatusLabelKey
> = {
  awaiting_activation: 'client.portal.subscriptionStatus.awaitingActivation',
  future: 'client.portal.subscriptionStatus.future',
  active: 'client.portal.subscriptionStatus.active',
  frozen: 'client.portal.subscriptionStatus.frozen',
  expired: 'client.portal.subscriptionStatus.expired',
};

export type StaffSubscriptionStatusLabelKey =
  `staff.clientDirectory.subscriptionStatus.${'awaitingActivation' | 'future' | 'active' | 'frozen' | 'expired' | 'refunded'}`;

/**
 * S57-PO-13 staff directory status label. Same states and the same
 * full-refund-only rule as the client label, with separate staff wording
 * (the client labels address the client: "your subscription ...").
 */
export function staffSubscriptionStatusLabelKey(
  subscription: Pick<SubscriptionSummary, 'status' | 'refundScope'>,
): StaffSubscriptionStatusLabelKey | null {
  const client = subscriptionStatusLabelKey(subscription);
  return client
    ? (client.replace(
        'client.portal.',
        'staff.clientDirectory.',
      ) as StaffSubscriptionStatusLabelKey)
    : null;
}
