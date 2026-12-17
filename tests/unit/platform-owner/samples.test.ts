import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const mocks = vi.hoisted(() => ({ getCachedActor: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({
  getCachedActor: mocks.getCachedActor,
}));

import { canViewSamplePages } from '../../../lib/platform-owner/samples.server';

describe('canViewSamplePages (PO-BG-22)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    mocks.getCachedActor.mockReset();
  });

  it('stays open with the local showcase flag, without reading the actor', async () => {
    vi.stubEnv('LIFTER_SHOWCASE', '1');
    await expect(canViewSamplePages()).resolves.toBe(true);
    expect(mocks.getCachedActor).not.toHaveBeenCalled();
  });

  it('opens for a signed-in Platform Owner without the flag', async () => {
    vi.stubEnv('LIFTER_SHOWCASE', '');
    mocks.getCachedActor.mockResolvedValue({ role: 'platform_owner' });
    await expect(canViewSamplePages()).resolves.toBe(true);
  });

  it.each(['workspace_owner', 'trainer', 'sales', 'client'])(
    'stays closed for %s',
    async (role) => {
      vi.stubEnv('LIFTER_SHOWCASE', '');
      mocks.getCachedActor.mockResolvedValue({ role });
      await expect(canViewSamplePages()).resolves.toBe(false);
    },
  );

  it('stays closed when signed out', async () => {
    vi.stubEnv('LIFTER_SHOWCASE', '');
    mocks.getCachedActor.mockResolvedValue(null);
    await expect(canViewSamplePages()).resolves.toBe(false);
  });

  it.each(['wo', 'sales'])(
    'gates the %s sample layout with a 404',
    (portal) => {
      const layout = readFileSync(
        `app/(dev)/showcase/${portal}/layout.tsx`,
        'utf8',
      );
      expect(layout).toContain('canViewSamplePages');
      expect(layout).toContain('if (!(await canViewSamplePages())) notFound()');
    },
  );
});
