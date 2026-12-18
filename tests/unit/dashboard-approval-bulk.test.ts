import { beforeEach, describe, expect, it, vi } from 'vitest';

const { queue, review, approve, revalidatePath } = vi.hoisted(() => ({
  queue: vi.fn(),
  review: vi.fn(),
  approve: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('next/cache', () => ({ revalidatePath }));
vi.mock('../../lib/registration-approval/read', () => ({
  readRegistrationApprovalQueue: queue,
  readRegistrationApprovalReview: review,
  readSubscriptionCommission: vi.fn(),
  readSubscriptionPaymentStatus: vi.fn(),
  readWorkspacePaymentQueue: vi.fn(),
}));
vi.mock('../../lib/registration-approval/service', () => ({
  executeRegistrationApprovalAction: approve,
}));

import {
  dashboardApprovalCandidatesAction,
  dashboardBulkApproveAction,
} from '../../app/(app)/registration-approvals/actions';

const workspaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const clientOne = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const clientTwo = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const keyOne = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const keyTwo = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

function pendingReview(clientId: string, amount = '12500', currency = 'EGP') {
  return {
    status: 'ok',
    item: {
      client_id: clientId,
      approval_state: 'pending-approval',
      installments: [{ seq: 1, amount_minor: amount, currency }],
    },
  };
}

describe('Dashboard bulk approval server actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queue.mockResolvedValue({
      status: 'ok',
      items: [
        {
          client_id: clientOne,
          name: 'Client One',
          offer_version_label: 'Issued offer',
        },
      ],
      totals: { pending: 1, approved: 0, rejected: 0 },
      next_cursor: null,
    });
    review.mockImplementation(async ({ clientId }: { clientId: string }) =>
      pendingReview(clientId),
    );
    approve.mockResolvedValue({ status: 'ok' });
  });

  it('builds candidates from the authorized queue and server-read first installment', async () => {
    await expect(
      dashboardApprovalCandidatesAction({ workspaceId }),
    ).resolves.toEqual({
      status: 'ok',
      totalPending: 1,
      items: [
        {
          clientId: clientOne,
          name: 'Client One',
          offer: 'Issued offer',
          amountMinor: '12500',
          currency: 'EGP',
        },
      ],
    });
    expect(queue).toHaveBeenCalledWith({
      workspaceId,
      status: 'pending-approval',
      cursorId: null,
      pageSize: 100,
    });
    expect(review).toHaveBeenCalledWith({ workspaceId, clientId: clientOne });
  });

  it('fails closed when approval queue authorization is denied', async () => {
    queue.mockResolvedValue({ status: 'not_permitted' });
    await expect(
      dashboardApprovalCandidatesAction({ workspaceId }),
    ).resolves.toEqual({ status: 'not_permitted' });
    expect(review).not.toHaveBeenCalled();
  });

  it('rejects duplicate clients, keys, and unconfirmed payments before mutation', async () => {
    const entry = {
      clientId: clientOne,
      requestKey: keyOne,
      collectedOn: '2026-12-10',
      confirmedPayment: true,
    };
    await expect(
      dashboardBulkApproveAction({
        workspaceId,
        entries: [entry, { ...entry, requestKey: keyTwo }],
      }),
    ).resolves.toMatchObject({ status: 'invalid_input' });
    await expect(
      dashboardBulkApproveAction({
        workspaceId,
        entries: [{ ...entry, confirmedPayment: false }],
      }),
    ).resolves.toMatchObject({ status: 'invalid_input' });
    expect(approve).not.toHaveBeenCalled();
  });

  it('uses server amount/currency and the existing atomic operation per client', async () => {
    review.mockImplementation(async ({ clientId }: { clientId: string }) =>
      pendingReview(clientId, clientId === clientOne ? '12500' : '7000', 'USD'),
    );
    await dashboardBulkApproveAction({
      workspaceId,
      entries: [
        {
          clientId: clientOne,
          requestKey: keyOne,
          collectedOn: '2026-12-10',
          confirmedPayment: true,
        },
        {
          clientId: clientTwo,
          requestKey: keyTwo,
          collectedOn: '2026-12-09',
          confirmedPayment: true,
        },
      ],
    });
    expect(approve).toHaveBeenNthCalledWith(
      1,
      'approve',
      expect.objectContaining({
        clientId: clientOne,
        expectedAmountMinor: '12500',
        currency: 'USD',
        requestKey: keyOne,
      }),
    );
    expect(approve).toHaveBeenNthCalledWith(
      2,
      'approve',
      expect.objectContaining({
        clientId: clientTwo,
        expectedAmountMinor: '7000',
        currency: 'USD',
        requestKey: keyTwo,
      }),
    );
  });

  it('returns explicit partial outcomes and refreshes after committed rows', async () => {
    review.mockImplementation(async ({ clientId }: { clientId: string }) =>
      clientId === clientOne
        ? pendingReview(clientId)
        : {
            status: 'ok',
            item: {
              approval_state: 'approved',
              installments: [
                { seq: 1, amount_minor: '12500', currency: 'EGP' },
              ],
            },
          },
    );
    const result = await dashboardBulkApproveAction({
      workspaceId,
      entries: [
        {
          clientId: clientOne,
          requestKey: keyOne,
          collectedOn: '2026-12-10',
          confirmedPayment: true,
        },
        {
          clientId: clientTwo,
          requestKey: keyTwo,
          collectedOn: '2026-12-10',
          confirmedPayment: true,
        },
      ],
    });
    expect(result).toEqual({
      status: 'ok',
      outcomes: [
        { clientId: clientOne, status: 'ok' },
        { clientId: clientTwo, status: 'stale_state' },
      ],
    });
    expect(revalidatePath).toHaveBeenCalledWith('/');
    expect(approve).toHaveBeenCalledTimes(1);
  });
});
