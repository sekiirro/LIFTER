import type { WorkspacePaymentQueueItem } from '../registration-approval/read';

export type PaymentStatus = 'paid' | 'installment' | 'refunded' | 'notApproved';

/**
 * Lifecycle facts only: an approved subscription with an outstanding balance is
 * an Installment, an approved one with none is Paid (or Refunded when the queue
 * reports it fully refunded), and every registration
 * that is not approved (pending or rejected) is Not Approved. No due-date is
 * inferred, so nothing here is ever "overdue".
 */
export function mapPaymentStatus(
  item: Pick<
    WorkspacePaymentQueueItem,
    'approval_state' | 'unpaid_by_currency'
  > &
    Partial<Pick<WorkspacePaymentQueueItem, 'payment_status'>>,
): PaymentStatus {
  if (item.approval_state !== 'approved') return 'notApproved';
  if (item.unpaid_by_currency.length > 0) return 'installment';
  return item.payment_status === 'refunded' ? 'refunded' : 'paid';
}
