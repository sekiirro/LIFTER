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
