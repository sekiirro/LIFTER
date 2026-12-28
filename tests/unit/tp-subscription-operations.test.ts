import { describe, expect, it, vi } from 'vitest';
import { clientRecoveryLinkAction } from '../../app/(app)/subscription-actions';
import type { Actor } from '../../lib/auth/authorize';
import { parseStaffSubscriptionState } from '../../lib/subscriptions/staff-model';
import {
  confirmRenewal,
  freezeOperation,
} from '../../lib/subscriptions/staff-operations';

const recovery = vi.hoisted(() => vi.fn());
vi.mock('../../lib/auth/recovery-link', () => ({
  generateClientRecoveryLink: recovery,
}));
vi.mock('../../lib/auth/actor', () => ({ getActor: vi.fn() }));
vi.mock('../../lib/supabase/server', () => ({ createSessionClient: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const ws = 'abcdefab-cdef-4abc-8def-abcdefabcdef';
const id = 'abcdefab-cdef-4abc-8def-abcdefabcdea';
const trainer: Actor = {
  userId: id,
  role: 'trainer',
  activeWorkspaceIds: [ws],
};
const input = {
  workspaceId: ws,
  clientId: id,
  subscriptionId: id,
  requestKey: id,
  expectedRevision: 0,
  days: 7,
  freezeId: id,
};
const rpcReturning = (data: unknown, error: { code: string } | null = null) =>
  vi.fn(async () => ({ data, error }));

describe('freezeOperation', () => {
  it.each([
    ['apply', 'applied', { duration_days: 7 }],
    ['stop', 'stopped', { freeze_id: id }],
    ['remove', 'removed', { freeze_id: id }],
  ] as const)('sends the exact %s request', async (action, status, extra) => {
    const rpc = rpcReturning({ status });
    expect(
      await freezeOperation(action, input, {
        actor: trainer,
        client: { rpc },
      }),
    ).toEqual({ status: 'ok' });
    expect(rpc).toHaveBeenCalledWith('subscription_freeze_operation', {
      request: {
        action,
        workspace_id: ws,
        client_id: id,
        subscription_id: id,
        request_key: id,
        expected_revision: 0,
        ...extra,
      },
    });
  });

  it.each([
    ['sales', { ...trainer, role: 'sales' as const }, ws],
    ['foreign workspace', trainer, id],
    ['anonymous', null, ws],
  ])('forbids %s without calling the RPC', async (_name, actor, scope) => {
    const rpc = rpcReturning({ status: 'applied' });
    expect(
      await freezeOperation(
        'apply',
        { ...input, workspaceId: scope },
        { actor, client: { rpc } },
      ),
    ).toEqual({ status: 'forbidden' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([0, 31, 1.5, '7'])('rejects a %s day duration', async (days) => {
    const rpc = rpcReturning({ status: 'applied' });
    expect(
      await freezeOperation(
        'apply',
        { ...input, days },
        { actor: trainer, client: { rpc } },
      ),
    ).toEqual({ status: 'invalid' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ status: 'stale_state' }, null, 'conflict'],
    [{ status: 'key_conflict' }, null, 'conflict'],
    [null, { code: '23514' }, 'conflict'],
    [null, { code: 'XX000' }, 'unavailable'],
    [{ status: 'not_permitted' }, null, 'forbidden'],
  ] as const)('maps %j %j to %s', async (data, error, status) => {
    expect(
      await freezeOperation('apply', input, {
        actor: trainer,
        client: { rpc: rpcReturning(data, error) },
      }),
    ).toEqual({ status });
  });
});

describe('confirmRenewal', () => {
  const renewal = { ...input, offerId: id, paymentReceived: true };

  it('requires the payment confirmation', async () => {
    const rpc = rpcReturning({ status: 'ok' });
    expect(
      await confirmRenewal(
        { ...renewal, paymentReceived: false },
        { actor: trainer, client: { rpc } },
      ),
    ).toEqual({ status: 'invalid' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('forbids sales and reports a stale renewal as conflict', async () => {
    const rpc = rpcReturning({ status: 'stale_state' });
    expect(
      await confirmRenewal(renewal, {
        actor: { ...trainer, role: 'sales' },
        client: { rpc },
      }),
    ).toEqual({ status: 'forbidden' });
    expect(rpc).not.toHaveBeenCalled();
    expect(
      await confirmRenewal(renewal, { actor: trainer, client: { rpc } }),
    ).toEqual({ status: 'conflict' });
  });
});

describe('parseStaffSubscriptionState', () => {
  it('maps freeze facts and rejects malformed rows', () => {
    const subscription = {
      subscription_id: id,
      revision: 2,
      renewal_revision: 0,
      activated: true,
      status: 'active',
      base_end_exclusive: '2027-01-01',
      effective_end_exclusive: '2027-01-02',
      freezes: [
        {
          id,
          applied_on: '2026-12-01',
          duration_days: 7,
          stopped_on: '2026-12-02',
          removed: false,
        },
      ],
      renewal: null,
    };
    expect(
      parseStaffSubscriptionState({ status: 'ok', subscription }),
    ).toMatchObject({
      status: 'ok',
      subscription: {
        revision: 2,
        freezes: [{ applyDate: '2026-12-01', stopDate: '2026-12-02' }],
      },
    });
    expect(
      parseStaffSubscriptionState({
        status: 'ok',
        subscription: { ...subscription, revision: -1 },
      }),
    ).toEqual({ status: 'unavailable' });
    expect(parseStaffSubscriptionState({ status: 'not_permitted' })).toEqual({
      status: 'forbidden',
    });
    // The smaller package agreed for the next renewal: known in full, or the whole answer isn't used.
    const planned = {
      id,
      offer_id: id,
      name_en: 'Base',
      name_ar: 'أساسي',
      amount_minor: '75000',
      seen_minor: '70000',
      currency: 'EGP',
      duration_days: 90,
      state: 'price',
      when: 'renewal',
    };
    expect(
      parseStaffSubscriptionState({
        status: 'ok',
        subscription: { ...subscription, planned },
      }),
    ).toMatchObject({
      subscription: {
        planned: { amountMinor: '75000', seenMinor: '70000', state: 'price' },
      },
    });
    expect(
      parseStaffSubscriptionState({
        status: 'ok',
        subscription: { ...subscription, planned: { ...planned, state: 'x' } },
      }),
    ).toEqual({ status: 'unavailable' });
    // One for a day says which. Without it, it would pass for the next renewal.
    const dated = {
      ...planned,
      when: 'date',
      state: 'due',
      suggested: '36111',
    };
    const read = (more: object) =>
      parseStaffSubscriptionState({
        status: 'ok',
        subscription: { ...subscription, planned: { ...dated, ...more } },
      });
    expect(read({ on: '2027-01-06' })).toMatchObject({
      subscription: {
        planned: { on: '2027-01-06', state: 'due', suggestedMinor: '36111' },
      },
    });
    expect(read({})).toEqual({ status: 'unavailable' });
  });
});

describe('clientRecoveryLinkAction', () => {
  it('rejects malformed ids before resolving any account', async () => {
    for (const input of [null, {}, { workspaceId: ws, clientId: 'x' }])
      expect(await clientRecoveryLinkAction(input)).toEqual({
        status: 'invalid',
      });
    expect(recovery).not.toHaveBeenCalled();
  });

  it.each([
    [
      { status: 'ok', link: 'L' },
      { status: 'ok', link: 'L' },
    ],
    [{ status: 'denied' }, { status: 'forbidden' }],
    [
      { status: 'rate_limited' },
      { status: 'unavailable', reason: 'rate_limited' },
    ],
    [{ status: 'unavailable' }, { status: 'unavailable' }],
  ])('maps %j to %j', async (issued, expected) => {
    recovery.mockResolvedValueOnce(issued);
    expect(
      await clientRecoveryLinkAction({ workspaceId: ws, clientId: id }),
    ).toEqual(expected);
  });
});
