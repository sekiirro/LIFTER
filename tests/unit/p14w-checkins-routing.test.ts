import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const redirectMock = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const notFoundMock = vi.fn(() => {
  throw new Error('NOT_FOUND');
});
const requireActorMock = vi.fn();
const createSessionClientMock = vi.fn();
const readTrainerCheckinsMock = vi.fn();

vi.mock('next/navigation', () => ({
  redirect: (url: string) => redirectMock(url),
  notFound: () => notFoundMock(),
  useRouter: () => ({ back: () => undefined }),
  usePathname: () => '/workforce/check-ins',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'en' }) }),
}));

vi.mock('../../lib/auth/actor', () => ({
  requireActor: () => requireActorMock(),
}));

vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: () => createSessionClientMock(),
}));

vi.mock('../../lib/workforce/checkins', () => ({
  readTrainerCheckins: (...args: unknown[]) => readTrainerCheckinsMock(...args),
}));

vi.mock('../../app/(app)/workforce/check-ins/actions', () => ({
  confirmTrainerFollowupAction: vi.fn(),
  listFollowupDisputesAction: vi.fn(),
  loadMoreTrainerCheckinsAction: vi.fn(),
  resolveFollowupDisputeAction: vi.fn(),
}));

import LegacyCheckinsRedirect from '../../app/(app)/(gated)/check-ins/page';
import TrainerCheckinsPage from '../../app/(app)/(gated)/workforce/check-ins/page';

const CAIRO = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const FOREIGN = '00000000-0000-4000-8000-000000000099';

function makeWorkspaceClient(result: {
  data: { id: string; name: string }[] | null;
  error: { message: string } | null;
}) {
  const chain = {
    select: () => chain,
    order: () => chain,
    in: () => Promise.resolve(result),
    eq: (_col: string, id: string) => ({
      maybeSingle: () =>
        Promise.resolve({
          data: (result.data ?? []).find((w) => w.id === id) ?? null,
          error: result.error,
        }),
    }),
    then: (resolve: (value: typeof result) => unknown) =>
      Promise.resolve(result).then(resolve),
  };
  return { from: () => chain };
}

describe('P14W check-ins redirect and WO boundary classification (SOL-02, SOL-11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireActorMock.mockResolvedValue({
      userId: 'wo-1',
      role: 'workspace_owner',
      activeWorkspaceIds: [CAIRO],
    });
  });

  it('preserves validated workspace through /check-ins -> /forms?tab=rules&workspace=...', async () => {
    await expect(
      LegacyCheckinsRedirect({
        searchParams: Promise.resolve({ workspace: CAIRO }),
      }),
    ).rejects.toThrow(`REDIRECT:/forms?tab=rules&workspace=${CAIRO}`);
  });

  it('does not forward an unauthorized workspace through /check-ins', async () => {
    await expect(
      LegacyCheckinsRedirect({
        searchParams: Promise.resolve({ workspace: FOREIGN }),
      }),
    ).rejects.toThrow('REDIRECT:/forms?tab=rules');
  });

  it('throws on missing session client for WO so error boundary handles retry (SOL-11)', async () => {
    createSessionClientMock.mockResolvedValue(null);
    await expect(
      TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: CAIRO }),
      }),
    ).rejects.toThrow('checkins_unavailable');
  });

  it('throws on workspace query error for WO instead of showing PermissionDenied (SOL-11)', async () => {
    createSessionClientMock.mockResolvedValue(
      makeWorkspaceClient({ data: null, error: { message: 'db timeout' } }),
    );
    await expect(
      TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: CAIRO }),
      }),
    ).rejects.toThrow('checkins_unavailable');
  });

  it('calls notFound when WO requests a foreign workspace on /workforce/check-ins (SOL-11)', async () => {
    createSessionClientMock.mockResolvedValue(
      makeWorkspaceClient({
        data: [{ id: CAIRO, name: 'P9 Cairo Studio' }],
        error: null,
      }),
    );
    await expect(
      TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: FOREIGN }),
      }),
    ).rejects.toThrow('NOT_FOUND');
  });

  it('calls notFound when PO requests a foreign or unknown workspace on /workforce/check-ins', async () => {
    requireActorMock.mockResolvedValue({
      userId: 'po-1',
      role: 'platform_owner',
      activeWorkspaceIds: [],
    });
    createSessionClientMock.mockResolvedValue(
      makeWorkspaceClient({
        data: [{ id: CAIRO, name: 'P9 Cairo Studio' }],
        error: null,
      }),
    );
    await expect(
      TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: FOREIGN }),
      }),
    ).rejects.toThrow('NOT_FOUND');
    await expect(
      TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: 'unknown-workspace' }),
      }),
    ).rejects.toThrow('NOT_FOUND');
    await expect(
      TrainerCheckinsPage({
        searchParams: Promise.resolve({ workspace: '' }),
      }),
    ).rejects.toThrow('NOT_FOUND');
  });

  it('passes workspace-scoped links to PermissionDenied when queue RPC denies WO (SOL-02)', async () => {
    createSessionClientMock.mockResolvedValue(
      makeWorkspaceClient({
        data: [{ id: CAIRO, name: 'P9 Cairo Studio' }],
        error: null,
      }),
    );
    readTrainerCheckinsMock.mockResolvedValue({ status: 'denied' });
    const element = await TrainerCheckinsPage({
      searchParams: Promise.resolve({ workspace: CAIRO }),
    });
    const props = (
      element as { props?: { links?: { href: string; label: string }[] } }
    ).props;
    expect(props?.links?.map((l) => l.href)).toEqual([
      `/clients?workspace=${CAIRO}`,
      `/forms?workspace=${CAIRO}&tab=rules`,
    ]);
  });
});
