import { describe, expect, it } from 'vitest';
import { mapPaymentStatus } from '../../lib/owner-operations/payment-status';

describe('mapPaymentStatus refunded (UI-4a)', () => {
  it('maps an approved, fully refunded item to refunded, not paid', () => {
    expect(
      mapPaymentStatus({
        approval_state: 'approved',
        unpaid_by_currency: [],
        payment_status: 'refunded',
      }),
    ).toBe('refunded');
  });
  it('keeps paid / installment / notApproved behaviour', () => {
    const base = { approval_state: 'approved', unpaid_by_currency: [] };
    expect(mapPaymentStatus({ ...base, payment_status: 'paid' })).toBe('paid');
    expect(mapPaymentStatus(base)).toBe('paid');
    expect(
      mapPaymentStatus({
        ...base,
        unpaid_by_currency: [{ unpaid_minor: '1', currency: 'EGP' }],
        payment_status: 'refunded',
      }),
    ).toBe('installment');
    expect(
      mapPaymentStatus({ ...base, approval_state: 'pending-approval' }),
    ).toBe('notApproved');
  });
});
