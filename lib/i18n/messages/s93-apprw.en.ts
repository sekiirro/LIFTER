/* S93 P09W (W9 rebuild) Needs approval: copy for the queue pager, review page and installment schedule. */
export const s93ApprwEn = {
  's93.apw.pager.label': 'Queue pages',
  's93.apw.pager.prev': 'Previous page',
  's93.apw.pager.next': 'Next page',
  's93.apw.pager.page': 'Page {n} of {total}',
  's93.apw.pager.pageMore': 'Page {n} of {total}+',
  's93.apw.queue.count': '{n} on this page',
  's93.apw.kbd.inList': 'In list:',
  's93.apw.kbd.enter': 'Enter',
  's93.apw.row.open': 'Open {name}',
  's93.apw.back': 'Back to Needs approval',
  's93.apw.decision.pending': 'Approve this registration',
  's93.apw.decision.pendingBody':
    'Confirm you received the first payment and when it arrived. Approving creates the subscription from the issued terms.',
  's93.apw.decision.rejected': 'This registration was rejected',
  's93.apw.decision.rejectedBody':
    'The client has no access. As platform owner you can reconsider it by confirming the first payment.',
  's93.apw.decision.rejectedStaff':
    'The client has no access. Only the platform owner can reconsider a rejected registration.',
  's93.apw.decision.approved': 'This registration is approved',
  's93.apw.decision.approvedBody':
    'The first payment is recorded. Later installments are recorded below once the plans are delivered.',
  's93.apw.decision.approvedSuccess':
    'Registration approved and first payment recorded.',
  's93.apw.paymentContext.unavailable':
    'Could not load payment history right now. Refresh to try again.',
  's93.apw.paymentContext.retry': 'Refresh',
  's93.apw.firstPayment': 'First payment, due now',
  's93.apw.details': 'Details',
  's93.apw.schedule': 'Payment schedule',
  's93.apw.schedule.body':
    'Installment amounts and dates are fixed from the issued package terms.',
  's93.apw.step.dueAtApproval': 'Collected when you approve',
  's93.apw.step.dueAfter': '{n} days after activation',
  's93.apw.step.dueAfterOne': '1 day after activation',
  's93.apw.step.dueOn': 'Due {date}',
  's93.apw.step.paidOn': 'Recorded for {date}',
  's93.apw.step.waiting': 'Available after installment {n} is recorded.',
  's93.apw.step.recordHeading': 'Record this payment',
  's93.apw.step.recordBody':
    'Add it only after the money has been collected outside LIFTER.',
  's93.apw.step.uncertainReset': 'Change date instead',
  's93.apw.step.commission': 'Commission {amount}',
  's93.apw.step.commissionReversed': 'Commission {amount} · reversed',
  's93.apw.step.pastDue': 'Past due',
  's93.apw.step.due': 'Due {date}',
  's93.apw.step.next': 'Next',
  's93.apw.step.planned': 'Planned',
  's93.apw.errorTitle': 'Could not load this registration',
  's93.apw.decision.reconsider': 'Reconsider',
  's93.apw.decision.keepRejected': 'Keep it rejected',
} as const;
