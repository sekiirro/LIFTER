import { openWorkforceCheckinDisputeAction } from '../../app/(app)/workforce/report/actions';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  session: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('next/cache', () => ({
  refresh: vi.fn(),
  revalidatePath: mocks.revalidatePath,
}));

const input = {
  workspaceId: '00000000-0000-0000-0000-000000000001',
  assignmentId: '11111111-1111-1111-1111-111111111111',
  reasonCode: 'follow_up_not_recorded',
  idempotencyKey: '22222222-2222-2222-2222-222222222222',
};

describe('openWorkforceCheckinDisputeAction', () => {
  beforeEach(() => {
    mocks.actor.mockReset();
    mocks.session.mockReset();
    mocks.rpc.mockReset();
    mocks.revalidatePath.mockReset();
    mocks.actor.mockResolvedValue({ role: 'platform_owner' });
    mocks.session.mockResolvedValue({ rpc: mocks.rpc });
  });

  it('calls the existing open-dispute RPC once and revalidates the report on success', async () => {
    mocks.rpc.mockResolvedValue({ data: { status: 'ok' }, error: null });

    await expect(openWorkforceCheckinDisputeAction(input)).resolves.toEqual({
      status: 'ok',
    });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith('open_workforce_checkin_dispute', {
      p_workspace_id: input.workspaceId,
      p_assignment_id: input.assignmentId,
      p_reason_code: input.reasonCode,
      p_idempotency_key: input.idempotencyKey,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/workforce/report');
  });

  it('does not open or revalidate when the RPC refuses a missing -0.5 entry', async () => {
    mocks.rpc.mockResolvedValue({
      data: { status: 'missing_checkin_penalty' },
      error: null,
    });

    await expect(openWorkforceCheckinDisputeAction(input)).resolves.toEqual({
      status: 'missing_checkin_penalty',
    });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('denies non-PO roles before calling the RPC', async () => {
    mocks.actor.mockResolvedValue({ role: 'sales' });

    await expect(openWorkforceCheckinDisputeAction(input)).resolves.toEqual({
      status: 'denied',
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('rejects reason values outside the approved S73-PO-8 list', async () => {
    await expect(
      openWorkforceCheckinDisputeAction({ ...input, reasonCode: 'other' }),
    ).resolves.toEqual({ status: 'invalid_input' });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
