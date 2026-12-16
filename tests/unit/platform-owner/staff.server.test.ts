import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  session: vi.fn(),
  admin: vi.fn(),
  recovery: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ getActor: mocks.actor }));
vi.mock('../../../lib/auth/recovery-link', () => ({
  sendRecoveryEmail: mocks.recovery,
}));
vi.mock('../../../lib/supabase/admin', () => ({
  createAdminClient: mocks.admin,
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));

import {
  deactivateStaff,
  provisionStaff,
} from '../../../lib/platform-owner/staff.server';

describe('Platform Owner staff actions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.actor.mockResolvedValue({
      userId: 'actor-id',
      role: 'trainer',
      activeWorkspaceIds: [],
    });
  });

  it('denies provisioning and governance before creating clients for non-POs', async () => {
    expect(
      await provisionStaff({
        idempotencyKey: 'a0000000-0000-4000-8000-000000000001',
        name: 'PB5 Unit Staff',
        email: 'pb5-unit@example.test',
        role: 'workspace_owner',
        workspaceIds: ['a0000000-0000-4000-8000-000000000002'],
      }),
    ).toEqual({ ok: false, code: 'not_permitted' });
    expect(
      await deactivateStaff('a0000000-0000-4000-8000-000000000003'),
    ).toEqual({ ok: false, code: 'not_permitted' });
    expect(mocks.session).not.toHaveBeenCalled();
    expect(mocks.admin).not.toHaveBeenCalled();
    expect(mocks.recovery).not.toHaveBeenCalled();
  });
});
