import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  run: vi.fn(),
  status: vi.fn(),
  review: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({
  getActor: vi.fn(async () => ME),
}));
vi.mock('../../lib/registration-approval/service', () => ({
  executeRegistrationApprovalAction: mocks.run,
}));
vi.mock('../../lib/registration-approval/read', () => ({
  readSubscriptionPaymentStatus: mocks.status,
  readRegistrationApprovalReview: mocks.review,
}));

import {
  lookHomeAction,
  recordFromHomeAction,
} from '../../app/(app)/wo-home-actions';
import type { Item } from '../../components/home/day/model';

const WS = '99990000-0000-4000-8000-000000001200';
const ID = '11111111-1111-4111-8111-111111111111';
const KEY = '22222222-2222-4222-8222-222222222222';
const ME = {
  userId: '87ead29a-4e7a-40f1-8d5e-940d4d593c8d',
  role: 'workspace_owner',
  activeWorkspaceIds: [WS],
};
/** The first payment of a renewal: first of two for the owner, the subscription's fourth for the database. */
const item: Item = {
  id: ID,
  client: ID,
  name: 'Hassan Fathy',
  kind: 'payment',
  days: 3,
  since: '2026-12-26',
  amountMinor: '84000',
  currency: 'EGP',
  pack: 'Egypt',
  part: [1, 2],
  pay: { subscription: ID, seq: 4, revision: 0, event: null },
};

describe('recording an instalment from Home', () => {
  beforeEach(() => Object.values(mocks).forEach((m) => m.mockReset()));
  it('names the instalment by its own number, never by its place in the plan', async () => {
    mocks.run.mockResolvedValue({ status: 'ok' });
    await expect(
      recordFromHomeAction(ME.userId, WS, item, '2026-12-29', KEY),
    ).resolves.toBe('done');
    expect(mocks.run).toHaveBeenCalledExactlyOnceWith(
      'collect',
      expect.objectContaining({
        expectedInstallmentSeq: 4,
        expectedRevision: 0,
        obligationId: ID,
        requestKey: KEY,
      }),
    );
  });
  it('takes the number again when it looks at the instalment again', async () => {
    mocks.status.mockResolvedValue({
      status: 'ok',
      obligations: [
        {
          obligation_id: ID,
          seq: 7,
          amount_minor: '90000',
          currency: 'EGP',
          paid: false,
          cancelled: false,
          revision: 2,
          tail_event_id: null,
        },
      ],
    });
    const got = await lookHomeAction(ME.userId, WS, item);
    expect(got.item).toMatchObject({
      amountMinor: '90000',
      part: [1, 2],
      pay: { seq: 7, revision: 2 },
    });
  });
  it('sends nothing without what the database has to be told', async () => {
    const bare: Item = { ...item };
    delete bare.pay;
    await expect(
      recordFromHomeAction(ME.userId, WS, bare, '2026-12-29', KEY),
    ).resolves.toBe('changed');
    expect(mocks.run).not.toHaveBeenCalled();
  });
});
