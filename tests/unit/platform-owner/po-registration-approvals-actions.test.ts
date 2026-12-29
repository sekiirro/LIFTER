import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ actor: vi.fn(), rpc: vi.fn(), run: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ getActor: m.actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc: m.rpc }),
}));
vi.mock('../../../lib/registration-approval/service', () => ({
  executeRegistrationApprovalAction: m.run,
}));
import {
  approveRegistrationForAction,
  readRegistrationAction,
  readRegistrationsAction,
  readReviewAboutAction,
  rejectRegistrationForAction,
} from '../../../app/(app)/po-registration-approvals';
import { queryFrom } from '../../../lib/platform-owner/registration-approvals';

const ws = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000009';
const id = '00000000-0000-4000-8000-000000000002';
const key = '00000000-0000-4000-8000-000000000003';
const who = '00000000-0000-4000-8000-00000000000a';
const query = queryFrom(() => null);
const approval = {
  id,
  key,
  minor: '180000',
  currency: 'EGP',
  day: '2026-12-23',
  confirmed: true as const,
  again: false,
};
const receipt = {
  client_id: id,
  subscription_id: '00000000-0000-4000-8000-000000000004',
  outcome: 'approved',
  amount_minor: '180000',
  currency: 'EGP',
  collected_on: '2026-12-23',
  recorded_at: '2026-12-24T10:00:00Z',
};

describe('what the Registration approvals page may ask', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.actor.mockResolvedValue({
      userId: who,
      role: 'platform_owner',
      activeWorkspaceIds: [],
      deleted: false,
    });
  });

  it.each([
    [null],
    [{ role: 'workspace_owner', activeWorkspaceIds: [] }],
    [{ role: 'workspace_owner', activeWorkspaceIds: [other] }],
    [{ role: 'trainer', activeWorkspaceIds: [ws] }],
    [{ role: 'sales', activeWorkspaceIds: [ws] }],
    [{ role: 'platform_owner', activeWorkspaceIds: [], deleted: true }],
  ])(
    'answers nobody who doesn’t decide in this workspace: %j',
    async (actor) => {
      m.actor.mockResolvedValue(actor && { userId: who, ...actor });
      expect(await readRegistrationsAction(ws, query)).toBeNull();
      expect(await readRegistrationAction(ws, id)).toBeNull();
      expect(await approveRegistrationForAction(who, ws, approval)).toEqual({
        status: 'not_permitted',
      });
      expect(await rejectRegistrationForAction(who, ws, id, key)).toEqual({
        status: 'not_permitted',
      });
      expect(m.rpc).not.toHaveBeenCalled();
      expect(m.run).not.toHaveBeenCalled();
    },
  );

  it('lets whoever owns this gym read and decide, and asks their own question about the person', async () => {
    m.actor.mockResolvedValue({
      userId: who,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    m.rpc.mockResolvedValue({
      data: { status: 'ok', twins: [], coach_state: null, coach_name: null },
      error: null,
    });
    expect(await readReviewAboutAction(ws, id)).toEqual({
      twins: [],
      coach: null,
    });
    expect(m.rpc).toHaveBeenLastCalledWith('wo_registration_review', {
      p_workspace_id: ws,
      p_client_id: id,
    });
    m.run.mockResolvedValue({ status: 'ok', receipt });
    expect(await approveRegistrationForAction(who, ws, approval)).toMatchObject(
      { status: 'ok' },
    );
    m.actor.mockResolvedValue({
      userId: who,
      role: 'platform_owner',
      activeWorkspaceIds: [],
    });
    await readReviewAboutAction(ws, id);
    expect(m.rpc.mock.lastCall![0]).toBe('registration_review_context');
  });

  it('says that the gym was suspended, not that its owner has no rights', async () => {
    m.actor.mockResolvedValue({
      userId: who,
      role: 'workspace_owner',
      activeWorkspaceIds: [],
      suspendedWorkspaceIds: [ws],
    });
    expect(await approveRegistrationForAction(who, ws, approval)).toEqual({
      status: 'workspace_suspended',
    });
    expect(m.run).not.toHaveBeenCalled();
    m.actor.mockResolvedValue({
      userId: who,
      role: 'workspace_owner',
      activeWorkspaceIds: [],
      suspendedWorkspaceIds: [other],
    });
    expect(await approveRegistrationForAction(who, ws, approval)).toEqual({
      status: 'not_permitted',
    });
  });

  it('records nothing in the name of an account that signed in after the page was opened', async () => {
    m.actor.mockResolvedValue({
      userId: '00000000-0000-4000-8000-00000000000b',
      role: 'platform_owner',
      activeWorkspaceIds: [],
      deleted: false,
    });
    expect(await approveRegistrationForAction(who, ws, approval)).toEqual({
      status: 'switched',
    });
    expect(await rejectRegistrationForAction(who, ws, id, key)).toEqual({
      status: 'switched',
    });
    expect(m.run).not.toHaveBeenCalled();
  });

  it('asks nothing with damaged input, and survives none at all', async () => {
    expect(await readRegistrationsAction('x', query)).toBeNull();
    expect(await readRegistrationsAction(ws, { ...query, page: 0 })).toBeNull();
    expect(await readRegistrationAction(ws, 'x')).toBeNull();
    expect(m.rpc).not.toHaveBeenCalled();
    m.run.mockResolvedValue({ status: 'invalid_input', fields: [] });
    expect(
      await approveRegistrationForAction(who, ws, undefined as never),
    ).toMatchObject({ status: 'invalid_input' });
  });

  it('hands the decision to the service that owns it, once', async () => {
    m.run.mockResolvedValue({ status: 'ok', receipt });
    expect(await approveRegistrationForAction(who, ws, approval)).toEqual({
      status: 'ok',
      value: {
        id,
        minor: '180000',
        currency: 'EGP',
        day: '2026-12-23',
        at: Date.parse('2026-12-24T10:00:00Z'),
        subscription: '00000000-0000-4000-8000-000000000004',
      },
    });
    expect(m.run).toHaveBeenCalledExactlyOnceWith('approve', {
      workspaceId: ws,
      clientId: id,
      requestKey: key,
      expectedAmountMinor: '180000',
      currency: 'EGP',
      collectedOn: '2026-12-23',
      paymentConfirmed: true,
    });
    await approveRegistrationForAction(who, ws, { ...approval, again: true });
    expect(m.run).toHaveBeenLastCalledWith('reconsider', expect.anything());
  });

  it('shows what was recorded, and doubts an answer it cannot read', async () => {
    m.run.mockResolvedValue({
      status: 'ok',
      receipt: { ...receipt, collected_on: '2026-12-20' },
    });
    expect(await approveRegistrationForAction(who, ws, approval)).toMatchObject(
      {
        value: { day: '2026-12-20' },
      },
    );
    m.run.mockResolvedValue({
      status: 'ok',
      receipt: { ...receipt, amount_minor: null },
    });
    expect(await approveRegistrationForAction(who, ws, approval)).toEqual({
      status: 'unavailable',
    });
    m.run.mockResolvedValue({ status: 'ok', receipt });
    expect(await rejectRegistrationForAction(who, ws, id, key)).toEqual({
      status: 'unavailable',
    });
  });

  it('says nothing was read when the database refuses or is gone', async () => {
    m.rpc.mockResolvedValue({ data: null, error: { code: '57014' } });
    expect(await readRegistrationsAction(ws, query)).toBeNull();
    m.rpc.mockRejectedValue(new Error('gone'));
    expect(await readRegistrationAction(ws, id)).toBeNull();
  });
});
