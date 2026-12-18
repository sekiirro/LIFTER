import { describe, expect, it, vi } from 'vitest';

const load = vi.hoisted(() => vi.fn());
vi.mock('../../lib/client-directory/service', () => ({
  loadClientDirectory: load,
}));
import { findClientName } from '../../lib/client-directory/name';

const actor = { role: 'workspace_owner' } as never;
const row = (clientId: string, name: string) => ({ clientId, name });

describe('findClientName (client details masthead)', () => {
  it('finds the name on a later directory page and stops there', async () => {
    load
      .mockResolvedValueOnce({
        status: 'ok',
        rows: [row('a', 'A')],
        hasMore: true,
      })
      .mockResolvedValueOnce({
        status: 'ok',
        rows: [row('b', 'B Name')],
        hasMore: true,
      });
    expect(await findClientName({} as never, actor, 'w', 'b')).toBe('B Name');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('returns null when the directory is denied or unavailable', async () => {
    load.mockReset();
    load.mockResolvedValueOnce({ status: 'not_permitted' });
    expect(await findClientName({} as never, actor, 'w', 'b')).toBeNull();
  });

  it('returns null when the client is not in the workspace directory', async () => {
    load.mockReset();
    load.mockResolvedValueOnce({
      status: 'ok',
      rows: [row('a', 'A')],
      hasMore: false,
    });
    expect(await findClientName({} as never, actor, 'w', 'zzz')).toBeNull();
  });
});
