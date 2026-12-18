import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadApprovals, ownerContext } from '../../lib/owner-operations/read';
import type { Actor } from '../../lib/auth/authorize';

const mocks = vi.hoisted(() => ({
  cookies: vi.fn(),
  session: vi.fn(),
  notFound: vi.fn(),
  readRegistrationApprovalQueue: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../lib/registration-approval/read', () => ({
  readRegistrationApprovalQueue: mocks.readRegistrationApprovalQueue,
}));

const workspaceId = '00000000-0000-0000-0000-000000000123';
const po: Actor = {
  userId: 'po-user',
  role: 'platform_owner',
  activeWorkspaceIds: [],
};
const wo: Actor = {
  userId: 'wo-user',
  role: 'workspace_owner',
  activeWorkspaceIds: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
  mocks.notFound.mockImplementation(() => {
    throw new Error('not-found');
  });
  mocks.session.mockResolvedValue({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { id: workspaceId }, error: null }),
        }),
      }),
    }),
  });
});

describe('WO Portal workspace context', () => {
  it('lets a Platform Owner select an existing workspace without membership', async () => {
    await expect(ownerContext(workspaceId, po)).resolves.toMatchObject({
      workspace: workspaceId,
      actor: po,
    });
    expect(mocks.session).toHaveBeenCalledOnce();
  });

  it('keeps a foreign workspace denied for a non-PO owner', async () => {
    await expect(ownerContext(workspaceId, wo)).rejects.toThrow('not-found');
    expect(mocks.session).not.toHaveBeenCalled();
  });

  it('does not allow a PO to select a nonexistent workspace', async () => {
    mocks.session.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    });
    await expect(ownerContext(workspaceId, po)).rejects.toThrow('not-found');
  });

  it('calls notFound without querying when PO passes a non-UUID workspace on /team', async () => {
    await expect(ownerContext('unknown-workspace', po)).rejects.toThrow(
      'not-found',
    );
    expect(mocks.session).not.toHaveBeenCalled();
  });

  it('passes status=pending-approval when loading priority approvals', async () => {
    mocks.readRegistrationApprovalQueue.mockResolvedValue({
      status: 'ok',
      items: [
        {
          client_id: 'c1',
          name: 'Client One',
          signup_time: '2026-12-08T00:00:00Z',
          approval_state: 'pending-approval',
        },
      ],
      next_cursor: null,
    });
    const rows = await loadApprovals(workspaceId);
    expect(mocks.readRegistrationApprovalQueue).toHaveBeenCalledWith({
      workspaceId,
      cursorId: null,
      pageSize: 100,
      status: 'pending-approval',
    });
    expect(rows).toHaveLength(1);
  });
});
