import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ requireActor: vi.fn() }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mocks.requireActor }));
vi.mock('../../components/po/deck/ChooseWorkspace', () => ({
  ChooseWorkspace: () => null,
}));

import BrandingAddress from '../../app/(app)/(gated)/branding/page';

const ws = '00000000-0000-4000-8000-000000000001';
const visit = (
  role: string | null,
  search: Record<string, string | string[]>,
) => {
  mocks.requireActor.mockResolvedValue({ userId: 'u', role });
  return BrandingAddress({ searchParams: Promise.resolve(search) });
};
beforeEach(() => vi.resetAllMocks());

describe('/branding, an old address', () => {
  it('takes the platform owner to Appearance in the Studio', async () => {
    await expect(visit('platform_owner', { workspace: ws })).rejects.toThrow(
      `to /workspaces/${ws}?section=appearance`,
    );
  });
  it('asks the platform owner which workspace, when none is named', async () => {
    const page = await visit('platform_owner', {});
    expect(page.props).toEqual({ page: 'look' });
  });
  it('takes a workspace owner to Settings, with the workspace that was asked for', async () => {
    await expect(visit('workspace_owner', { workspace: ws })).rejects.toThrow(
      `to /settings?workspace=${ws}`,
    );
    await expect(visit('workspace_owner', {})).rejects.toThrow('to /settings');
  });
  it.each(['trainer', 'sales', null])('is not there for %s', async (role) => {
    await expect(visit(role, { workspace: ws })).rejects.toThrow('not found');
  });
  it('does not follow an address with two workspaces', async () => {
    await expect(
      visit('platform_owner', { workspace: [ws, ws] }),
    ).rejects.toThrow('not found');
  });
  it('never lets an address leave the page it names', async () => {
    await expect(
      visit('platform_owner', { workspace: '../../x?y=1' }),
    ).rejects.toThrow('to /workspaces/..%2F..%2Fx%3Fy%3D1?section=appearance');
  });
});
