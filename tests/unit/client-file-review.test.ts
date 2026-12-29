import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  role: 'workspace_owner' as string | null,
  yes: vi.fn(async () => ({ status: 'ok' as const, transitionId: '' })),
  seen: vi.fn(async (): Promise<{ status: string; transitionId?: string }> => ({
    status: 'ok',
    transitionId: 't',
  })),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/client-file/read.server', () => ({
  fileReader: async () =>
    h.role ? { actor: { role: h.role }, session: {} } : null,
}));
vi.mock('../../lib/workforce/checkins', () => ({
  confirmCheckinFollowups: h.yes,
  confirmTrainerCheckinFollowup: h.seen,
}));

const t = {
    ws: '1e3577c0-c6c0-47fa-82c5-c1331fbe5b14',
    id: 'faba218b-1cf3-444c-9484-861aec9ac86a',
  },
  checkin = 'a45398b9-f2ac-4b12-9e4a-5b4b664bd59e';
const review = async () =>
  (await import('../../app/(app)/client-file-actions')).reviewCheckinAction(
    t as never,
    checkin,
  );

describe('marking a check-in as reviewed', () => {
  beforeEach(() => vi.clearAllMocks());

  /* Found on the real page: the Platform Owner's own yes is refused for a gym's owner, so nothing was ever recorded. */
  it("records a gym owner's review with the function that is theirs", async () => {
    h.role = 'workspace_owner';
    expect(await review()).toEqual({ ok: true });
    expect(h.seen).toHaveBeenCalledWith({
      workspaceId: t.ws,
      assignmentId: checkin,
    });
    expect(h.yes).not.toHaveBeenCalled();
    h.seen.mockResolvedValueOnce({ status: 'denied' });
    expect(await review()).toEqual({ ok: false, why: 'denied' });
  });
  it("keeps the Platform Owner's yes, which also settles the deduction", async () => {
    h.role = 'platform_owner';
    expect(await review()).toEqual({ ok: true });
    expect(h.yes).toHaveBeenCalledWith(t.ws, [checkin]);
    expect(h.seen).not.toHaveBeenCalled();
  });
  it('asks nothing for anybody else', async () => {
    h.role = null;
    expect(await review()).toEqual({ ok: false, why: 'denied' });
    expect(h.yes).not.toHaveBeenCalled();
    expect(h.seen).not.toHaveBeenCalled();
  });
});
