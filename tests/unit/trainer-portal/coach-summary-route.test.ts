import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rpc, actor } = vi.hoisted(() => ({ rpc: vi.fn(), actor: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'ar' }) }),
}));
vi.mock('../../../lib/auth/actor', () => ({ getActor: actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc }),
}));
vi.mock('../../../lib/workforce/checkins', () => ({
  confirmTrainerCheckinFollowup: vi.fn(),
}));

import { GET, dynamic } from '../../../app/api/coach-summary/route';

const summary = {
  status: 'ok',
  as_of: '2026-12-31T11:40:20Z',
  at_least: false,
  gyms: [],
};

describe('GET /api/coach-summary', () => {
  beforeEach(() => {
    actor.mockReset().mockResolvedValue({ userId: 'me' });
    rpc.mockReset().mockResolvedValue({ data: summary, error: null });
  });
  it('answers the summary itself, never cached', async () => {
    const r = await GET();
    expect(dynamic).toBe('force-dynamic');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    expect(await r.json()).toEqual(summary);
    expect(rpc).toHaveBeenCalledWith('coach_work_summary', {});
  });
  it('signed out, refused and failed are told apart, with no numbers', async () => {
    const said = async () => {
      const r = await GET();
      expect(await r.json()).toBeNull();
      return r.status;
    };
    actor.mockResolvedValue(null);
    expect(await said()).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    actor.mockResolvedValue({ userId: 'me' });
    rpc.mockResolvedValue({ data: null, error: { code: '42501' } });
    expect(await said()).toBe(403);
    rpc.mockResolvedValue({ data: null, error: { code: 'XX000' } });
    expect(await said()).toBe(503);
    rpc.mockResolvedValue({ data: { status: 'ok' }, error: null });
    expect(await said()).toBe(503);
  });
});
