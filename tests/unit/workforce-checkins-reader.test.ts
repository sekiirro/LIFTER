import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createSessionClient: vi.fn(),
  loadActorRows: vi.fn(),
  readStaffDisplayNames: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.createSessionClient,
}));
vi.mock('../../lib/auth/actor', () => ({ loadActorRows: mocks.loadActorRows }));
vi.mock('../../lib/staff/display-names', () => ({
  readStaffDisplayNames: mocks.readStaffDisplayNames,
}));

import { readTrainerCheckins } from '../../lib/workforce/checkins';

describe('workforce check-in queue reader', () => {
  const rpc = vi.fn();
  const getUser = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({ data: { user: { id: 'actor-1' } } });
    mocks.createSessionClient.mockResolvedValue({ auth: { getUser }, rpc });
    mocks.loadActorRows.mockResolvedValue({ role: 'workspace_owner' });
    mocks.readStaffDisplayNames.mockResolvedValue({});
    rpc.mockResolvedValue({ data: [], error: null });
  });

  it('uses the WO-scoped review queue with explicit workspace and date/page bounds', async () => {
    await expect(
      readTrainerCheckins({
        workspaceId: 'workspace-1',
        from: '2026-12-01',
        to: '2026-12-07',
        limit: 25,
        offset: 50,
      }),
    ).resolves.toEqual({ status: 'ok', checkins: [] });
    expect(rpc).toHaveBeenCalledWith('get_workforce_checkin_review_queue', {
      p_workspace_id: 'workspace-1',
      p_from: '2026-12-01',
      p_to: '2026-12-07',
      p_limit: 25,
      p_offset: 50,
    });
  });

  it('preserves the existing Trainer projection and maps auth denial honestly', async () => {
    mocks.loadActorRows.mockResolvedValue({ role: 'trainer' });
    rpc.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'denied' },
    });
    await expect(
      readTrainerCheckins({
        workspaceId: 'workspace-1',
        from: '2026-12-01',
        to: '2026-12-07',
      }),
    ).resolves.toEqual({ status: 'denied' });
    expect(rpc).toHaveBeenCalledWith(
      'get_trainer_checkins',
      expect.objectContaining({ p_workspace_id: 'workspace-1' }),
    );
  });
});
