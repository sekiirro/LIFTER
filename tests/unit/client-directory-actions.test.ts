import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getActor: vi.fn(),
  createSessionClient: vi.fn(),
  rpc: vi.fn(),
  table: {} as Record<string, ReturnType<typeof vi.fn>>,
}));

Object.assign(mocks.table, {
  select: vi.fn(() => mocks.table),
  eq: vi.fn(() => mocks.table),
  maybeSingle: vi.fn(),
  upsert: vi.fn(),
  delete: vi.fn(() => mocks.table),
});

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../lib/auth/actor', () => ({ getActor: mocks.getActor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));

import {
  getClientTablePreferencesAction,
  reassignClientTrainerAction,
  resetClientTablePreferencesAction,
  saveClientTablePreferencesAction,
} from '../../app/(app)/clients/actions';

const workspaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const clientId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const trainerUserId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const assignmentId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

describe('S91 PO-only client Trainer reassignment action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createSessionClient.mockResolvedValue({
      rpc: mocks.rpc,
      from: vi.fn(() => mocks.table),
    });
    mocks.rpc.mockResolvedValue({
      data: { status: 'ok', assignment_id: assignmentId },
      error: null,
    });
  });

  it('allows the Platform Owner and invokes the existing assignment RPC', async () => {
    mocks.getActor.mockResolvedValue({
      userId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      role: 'platform_owner',
      activeWorkspaceIds: [],
    });
    await expect(
      reassignClientTrainerAction({ workspaceId, clientId, trainerUserId }),
    ).resolves.toEqual({ status: 'ok', assignmentId });
    expect(mocks.rpc).toHaveBeenCalledWith(
      'assign_client_responsible_trainer',
      {
        p_workspace_id: workspaceId,
        p_client_id: clientId,
        p_trainer_user_id: trainerUserId,
      },
    );
  });

  it.each(['workspace_owner', 'trainer', 'sales'] as const)(
    'denies %s before session access or RPC invocation',
    async (role) => {
      mocks.getActor.mockResolvedValue({
        userId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        role,
        activeWorkspaceIds: [workspaceId],
      });
      await expect(
        reassignClientTrainerAction({ workspaceId, clientId, trainerUserId }),
      ).resolves.toEqual({ status: 'not_permitted' });
      expect(mocks.createSessionClient).not.toHaveBeenCalled();
      expect(mocks.rpc).not.toHaveBeenCalled();
    },
  );

  it('gets, saves and resets preferences for the signed-in user and workspace', async () => {
    const userId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const columns = [
      'name',
      'status',
      'package',
      'expiry',
      'urgency',
      'trainer',
      'joined',
    ].map((id, order) => ({ id, visible: true, width: 160, order }));
    const preferences = { columns };
    mocks.getActor.mockResolvedValue({
      userId,
      role: 'trainer',
      activeWorkspaceIds: [workspaceId],
    });
    mocks.table.maybeSingle!.mockResolvedValue({
      data: { preferences },
      error: null,
    });
    mocks.table.upsert!.mockResolvedValue({ error: null });
    mocks.table.delete!.mockReturnValue(mocks.table);

    await expect(
      getClientTablePreferencesAction({ workspaceId, tableKey: 'clients' }),
    ).resolves.toEqual({ status: 'ok', preferences });
    expect(mocks.table.select).toHaveBeenCalledWith('preferences');
    expect(mocks.table.eq).toHaveBeenCalledWith('workspace_id', workspaceId);
    expect(mocks.table.eq).toHaveBeenCalledWith('user_id', userId);
    expect(mocks.table.eq).toHaveBeenCalledWith('table_key', 'clients');

    await expect(
      saveClientTablePreferencesAction({
        workspaceId,
        tableKey: 'clients',
        preferences,
      }),
    ).resolves.toMatchObject({ status: 'ok', preferences });
    expect(mocks.table.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        workspace_id: workspaceId,
        user_id: userId,
        table_key: 'clients',
        preferences,
      }),
    );

    await expect(
      resetClientTablePreferencesAction({ workspaceId, tableKey: 'clients' }),
    ).resolves.toEqual({ status: 'ok', preferences: null });
    expect(mocks.table.delete).toHaveBeenCalled();
  });
});
