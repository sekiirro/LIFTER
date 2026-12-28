'use server';

import { revalidatePath } from 'next/cache';
import {
  readRegistrationApprovalDetail,
  readRegistrationApprovalInbox,
  readRegistrationApprovalPaymentContext,
  readRegistrationApprovalQueue,
  readRegistrationApprovalReview,
  readSubscriptionCommission,
  readSubscriptionPaymentStatus,
  readWorkspacePaymentQueue,
} from '../../../lib/registration-approval/read';
import { executeRegistrationApprovalAction } from '../../../lib/registration-approval/service';

async function mutation(
  operation: 'approve' | 'reject' | 'reconsider' | 'collect' | 'correct',
  input: unknown,
) {
  const result = await executeRegistrationApprovalAction(operation, input);
  if (result.status === 'ok') {
    revalidatePath('/registration-approvals');
    revalidatePath('/registration-approvals/[clientId]', 'page');
    revalidatePath('/payments/[subscriptionId]', 'page');
  }
  return result;
}

export async function approveRegistrationAction(input: unknown) {
  return mutation('approve', input);
}
export async function rejectRegistrationAction(input: unknown) {
  return mutation('reject', input);
}
/** Someone who was rejected is approved after all, with the same date and confirmation as a first approval. */
export async function reconsiderRegistrationAction(input: unknown) {
  return mutation('reconsider', input);
}
export async function recordInstallmentAction(input: unknown) {
  return mutation('collect', input);
}
export async function correctCollectionAction(input: unknown) {
  return mutation('correct', input);
}

export async function registrationApprovalQueueAction(input: unknown) {
  return readRegistrationApprovalQueue(input);
}
export async function registrationApprovalReviewAction(input: unknown) {
  return readRegistrationApprovalReview(input);
}
export async function workspacePaymentQueueAction(input: unknown) {
  return readWorkspacePaymentQueue(input);
}
export async function subscriptionPaymentStatusAction(input: unknown) {
  return readSubscriptionPaymentStatus(input);
}
export async function subscriptionCommissionAction(input: unknown) {
  return readSubscriptionCommission(input);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validCairoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const [year, month, day] = value.split('-').map(Number);
  const leap = year! % 4 === 0 && (year! % 100 !== 0 || year! % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return Boolean(
    year! >= 1 &&
    month! >= 1 &&
    month! <= 12 &&
    day! >= 1 &&
    day! <= days[month! - 1]!,
  );
}

type DashboardApprovalCandidate = {
  clientId: string;
  name: string;
  offer: string;
  amountMinor: string;
  currency: string;
};

export async function dashboardApprovalCandidatesAction(input: unknown) {
  if (
    !record(input) ||
    Object.keys(input).some((key) => key !== 'workspaceId') ||
    typeof input.workspaceId !== 'string' ||
    !UUID.test(input.workspaceId)
  )
    return { status: 'not_permitted' as const };

  const workspaceId = input.workspaceId;
  const items: DashboardApprovalCandidate[] = [];
  let cursorId: string | null = null;
  let totalPending = 0;
  for (let page = 0; page < 100; page += 1) {
    const queue = await readRegistrationApprovalQueue({
      workspaceId,
      status: 'pending-approval',
      cursorId,
      pageSize: 100,
    });
    if (queue.status !== 'ok') return { status: queue.status };
    totalPending = queue.totals.pending;
    for (const queued of queue.items) {
      const review = await readRegistrationApprovalReview({
        workspaceId,
        clientId: queued.client_id,
      });
      if (review.status !== 'ok')
        return {
          status:
            review.status === 'not_permitted'
              ? ('not_permitted' as const)
              : ('unavailable' as const),
        };
      const item = (review as { item?: unknown }).item;
      if (!record(item)) return { status: 'unavailable' as const };
      if (
        item.approval_state !== 'pending-approval' ||
        !Array.isArray(item.installments)
      )
        return { status: 'unavailable' as const };
      const first = item.installments[0];
      if (
        !record(first) ||
        first.seq !== 1 ||
        typeof first.amount_minor !== 'string' ||
        !/^[0-9]+$/.test(first.amount_minor) ||
        typeof first.currency !== 'string' ||
        !/^[A-Z]{3}$/.test(first.currency)
      )
        return { status: 'unavailable' as const };
      items.push({
        clientId: queued.client_id,
        name: queued.name,
        offer: queued.offer_version_label,
        amountMinor: first.amount_minor,
        currency: first.currency,
      });
    }
    cursorId = queue.next_cursor;
    if (!cursorId) return { status: 'ok' as const, items, totalPending };
  }
  return { status: 'unavailable' as const };
}

export async function dashboardBulkApproveAction(input: unknown) {
  if (
    !record(input) ||
    Object.keys(input).some(
      (key) => !['workspaceId', 'entries'].includes(key),
    ) ||
    typeof input.workspaceId !== 'string' ||
    !UUID.test(input.workspaceId) ||
    !Array.isArray(input.entries) ||
    input.entries.length < 1 ||
    input.entries.length > 100
  )
    return { status: 'invalid_input' as const, outcomes: [] };

  const workspaceId = input.workspaceId;
  const entries = input.entries;
  const clients = new Set<string>();
  const keys = new Set<string>();
  for (const entry of entries) {
    if (
      !record(entry) ||
      Object.keys(entry).some(
        (key) =>
          ![
            'clientId',
            'requestKey',
            'collectedOn',
            'confirmedPayment',
          ].includes(key),
      ) ||
      typeof entry.clientId !== 'string' ||
      !UUID.test(entry.clientId) ||
      typeof entry.requestKey !== 'string' ||
      !UUID.test(entry.requestKey) ||
      !validCairoDate(entry.collectedOn) ||
      entry.confirmedPayment !== true ||
      clients.has(entry.clientId) ||
      keys.has(entry.requestKey)
    )
      return { status: 'invalid_input' as const, outcomes: [] };
    clients.add(entry.clientId);
    keys.add(entry.requestKey);
  }

  const outcomes: { clientId: string; status: string }[] = [];
  for (const value of entries) {
    const entry = value as {
      clientId: string;
      requestKey: string;
      collectedOn: string;
      confirmedPayment: true;
    };
    const review = await readRegistrationApprovalReview({
      workspaceId,
      clientId: entry.clientId,
    });
    if (review.status !== 'ok') {
      outcomes.push({
        clientId: entry.clientId,
        status:
          review.status === 'not_permitted' ? 'not_permitted' : 'unavailable',
      });
      continue;
    }
    const item = (review as { item?: unknown }).item;
    if (!record(item)) {
      outcomes.push({ clientId: entry.clientId, status: 'unavailable' });
      continue;
    }
    const first = Array.isArray(item.installments)
      ? item.installments[0]
      : null;
    if (
      item.approval_state !== 'pending-approval' ||
      !record(first) ||
      first.seq !== 1 ||
      typeof first.amount_minor !== 'string' ||
      !/^[0-9]+$/.test(first.amount_minor) ||
      typeof first.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(first.currency)
    ) {
      outcomes.push({ clientId: entry.clientId, status: 'stale_state' });
      continue;
    }
    const result = await executeRegistrationApprovalAction('approve', {
      workspaceId,
      clientId: entry.clientId,
      requestKey: entry.requestKey,
      expectedAmountMinor: first.amount_minor,
      currency: first.currency,
      collectedOn: entry.collectedOn,
      paymentConfirmed: entry.confirmedPayment,
    });
    outcomes.push({
      clientId: entry.clientId,
      status: typeof result.status === 'string' ? result.status : 'unavailable',
    });
  }

  if (outcomes.some((outcome) => outcome.status === 'ok')) {
    revalidatePath('/');
    revalidatePath('/priority');
    revalidatePath('/registration-approvals');
  }
  return { status: 'ok' as const, outcomes };
}

export async function registrationApprovalInboxAction(input: unknown) {
  return readRegistrationApprovalInbox(input);
}
export async function registrationApprovalDetailAction(input: unknown) {
  const detail = await readRegistrationApprovalDetail(input);
  if (detail.status !== 'ok' || detail.item.approval_state !== 'approved')
    return detail;
  // Due, paid and received dates come from the existing payment context read.
  const context = (await readRegistrationApprovalPaymentContext(input)) as {
    status: string;
    obligations?: NonNullable<typeof detail.item.obligations>;
  };
  return context.status === 'ok'
    ? { ...detail, item: { ...detail.item, obligations: context.obligations } }
    : detail;
}
