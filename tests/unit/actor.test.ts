import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actorFromRows, getActor, requireActor } from '../../lib/auth/actor';
import { authorize } from '../../lib/auth/authorize';
import { CAPABILITIES } from '../../lib/auth/capabilities';

const mocks = vi.hoisted(() => ({
  factory: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.factory,
}));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
beforeEach(() => {
  vi.resetAllMocks();
  mocks.factory.mockResolvedValue({
    auth: { getUser: mocks.getUser },
    from: mocks.from,
    rpc: mocks.rpc,
  });
  mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
  mocks.rpc.mockResolvedValue({ data: [], error: null });
});

describe('server actor verification', () => {
  it.each(['missing', 'tampered', 'network', 'env'])(
    'denies %s sessions',
    async (kind) => {
      if (kind === 'tampered')
        mocks.getUser.mockResolvedValue({
          data: { user: { id: 'forged' } },
          error: { message: 'invalid' },
        });
      if (kind === 'network')
        mocks.getUser.mockRejectedValue(new Error('network'));
      if (kind === 'env') mocks.factory.mockResolvedValue(null);
      expect(await getActor()).toBeNull();
      expect(mocks.from).not.toHaveBeenCalled();
    },
  );
  it('loads both tables only for the verified user id', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'verified' } },
      error: null,
    });
    const staffEq = vi.fn().mockReturnValue({
      maybeSingle: async () => ({ data: { role: 'trainer' }, error: null }),
    });
    const membershipsEq = vi.fn().mockResolvedValue({
      data: [{ workspace_id: 'A', revoked_at: null }],
      error: null,
    });
    const staffSelect = vi.fn().mockReturnValue({ eq: staffEq });
    const membershipsSelect = vi.fn().mockReturnValue({ eq: membershipsEq });
    mocks.from.mockImplementation((table) => ({
      select: table === 'staff_profiles' ? staffSelect : membershipsSelect,
    }));
    expect(await getActor()).toEqual({
      userId: 'verified',
      role: 'trainer',
      activeWorkspaceIds: ['A'],
    });
    expect(staffSelect).toHaveBeenCalledWith('role');
    expect(membershipsSelect).toHaveBeenCalledWith('workspace_id, revoked_at');
    expect(staffEq).toHaveBeenCalledWith('user_id', 'verified');
    expect(membershipsEq).toHaveBeenCalledWith('user_id', 'verified');
  });
  it('T027 getActor re-reads membership state after revocation', async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: 'verified' } },
      error: null,
    });
    let revoked = false;
    mocks.from.mockImplementation((table) => ({
      select: () => ({
        eq: () =>
          table === 'staff_profiles'
            ? {
                maybeSingle: async () => ({
                  data: { role: 'trainer' },
                  error: null,
                }),
              }
            : {
                data: [
                  {
                    workspace_id: 'workspace-a',
                    revoked_at: revoked ? '2026-11-17T00:00:00Z' : null,
                  },
                ],
                error: null,
              },
      }),
    }));

    const beforeRevocation = await getActor();
    expect(authorize(beforeRevocation!, 'coaching_work', 'workspace-a')).toBe(
      true,
    );
    revoked = true;
    const afterRevocation = await getActor();
    expect(afterRevocation).toEqual({
      userId: 'verified',
      role: 'trainer',
      activeWorkspaceIds: [],
    });
    expect(authorize(afterRevocation!, 'coaching_work', 'workspace-a')).toBe(
      false,
    );
    expect(mocks.from).toHaveBeenCalledTimes(4);
  });
  /* W04-9: a page that could not ask fails; it neither opens nor sends anybody to sign in. */
  it.each(['no way there', 'a failed read', 'no answer to a read'])(
    'a page neither opens nor redirects on %s',
    async (kind) => {
      vi.useFakeTimers();
      try {
        if (kind === 'no way there')
          mocks.getUser.mockRejectedValue(new Error('network'));
        else {
          mocks.getUser.mockResolvedValue({
            data: { user: { id: 'verified' } },
            error: null,
          });
          const answer =
            kind === 'a failed read'
              ? Promise.resolve({ data: null, error: { message: 'down' } })
              : new Promise(() => {});
          mocks.from.mockReturnValue({
            select: () => ({
              eq: () => Object.assign(answer, { maybeSingle: () => answer }),
            }),
          });
        }
        const page = requireActor().catch((error: Error) => error.name);
        const action = getActor();
        await vi.advanceTimersByTimeAsync(5000);
        expect(await page).toBe('ActorUnavailable');
        expect(await action).toBeNull();
        expect(mocks.redirect).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    },
  );
  it('redirects protected pages without an actor', async () => {
    mocks.redirect.mockImplementation(() => {
      throw new Error('redirect');
    });
    await expect(requireActor()).rejects.toThrow('redirect');
    expect(mocks.redirect).toHaveBeenCalledWith('/login');
  });
});

describe('actorFromRows', () => {
  it('excludes revoked memberships and deduplicates active rows', () => {
    const actor = actorFromRows('user', { role: 'trainer' }, [
      { workspace_id: 'A', revoked_at: null },
      { workspace_id: 'A', revoked_at: null },
      { workspace_id: 'B', revoked_at: '2026-01-01' },
    ]);
    expect(actor).toEqual({
      userId: 'user',
      role: 'trainer',
      activeWorkspaceIds: ['A'],
    });
    expect(authorize(actor, 'coaching_work', 'B')).toBe(false);
  });
  it('denies every capability for an auth-only identity', () => {
    const actor = actorFromRows('user', null, [
      { workspace_id: 'A', revoked_at: null },
    ]);
    expect(actor.role).toBeNull();
    for (const cap of CAPABILITIES)
      expect(authorize(actor, cap, 'A')).toBe(false);
  });
  it('denies every capability when actor is marked deleted', () => {
    const actor = {
      userId: 'user',
      role: 'platform_owner' as const,
      activeWorkspaceIds: ['A'],
      deleted: true,
    };
    for (const cap of CAPABILITIES)
      expect(authorize(actor, cap, 'A')).toBe(false);
  });
});
