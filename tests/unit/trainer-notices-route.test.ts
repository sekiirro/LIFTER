import { beforeEach, describe, expect, it, vi } from 'vitest';

const read = vi.hoisted(() => vi.fn());
vi.mock('server-only', () => ({}));
vi.mock('../../app/(app)/trainer-actions', () => ({
  readTrainerNoticesAction: read,
}));
import { GET } from '../../app/api/trainer-notices/route';

const ask = (query = '') =>
  GET(new Request(`http://localhost/api/trainer-notices${query}`));
beforeEach(() => read.mockReset());

describe('the coach’s notices for the bell', () => {
  it('are those of the workspace on the screen, and kept nowhere on the way', async () => {
    read.mockResolvedValue({ status: 'ok', notices: [{ noticeId: 'n' }] });
    const answer = await ask('?workspace=w');
    expect(read).toHaveBeenCalledExactlyOnceWith('w');
    expect(answer.status).toBe(200);
    expect(answer.headers.get('cache-control')).toContain('no-store');
    expect(await answer.json()).toEqual({
      status: 'ok',
      notices: [{ noticeId: 'n' }],
    });
  });
  it('are asked for all workspaces where none is open', async () => {
    read.mockResolvedValue({ status: 'ok', notices: [] });
    await ask('?workspace=');
    expect(read).toHaveBeenCalledExactlyOnceWith(undefined);
  });
  it('say so when they may not or cannot be read', async () => {
    read.mockResolvedValue({ status: 'unavailable' });
    const answer = await ask();
    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({ status: 'unavailable' });
  });
});
