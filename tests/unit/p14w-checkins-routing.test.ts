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
  loadMoreTrainerCheckinsAction: vi.fn(),
}));

const readWorkMock = vi.fn();
vi.mock('../../lib/team/work.server', () => ({
  readWork: (...args: unknown[]) => readWorkMock(...args),
}));
vi.mock('../../components/wo/coaches/Live', () => ({
  LiveFollowUps: () => null,
}));
vi.mock('../../components/wo/coaches/Opening', () => ({
  Opening: () => null,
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

  const page = async (search: Record<string, string>) =>
    (
      (await TrainerCheckinsPage({
        searchParams: Promise.resolve(search),
      })) as unknown as {
        props: { children: { props: { ws: string; first: Promise<unknown> } } };
      }
    ).props.children.props;

  it('hands the gym owner their own queue, also what could not be read or is refused', async () => {
    for (const said of [null, 'denied']) {
      readWorkMock.mockResolvedValue(said);
      const props = await page({ workspace: CAIRO });
      expect(props.ws).toBe(CAIRO);
      expect(await props.first).toBe(said);
    }
    expect(readTrainerCheckinsMock).not.toHaveBeenCalled();
  });

  it('asks for the check-in of the address, and for nothing that is no id', async () => {
    readWorkMock.mockResolvedValue(null);
    await page({ workspace: CAIRO, open: FOREIGN });
    expect(readWorkMock).toHaveBeenLastCalledWith(CAIRO, {
      kind: 'checkin',
      item: FOREIGN,
    });
    await page({ workspace: CAIRO, open: 'x' });
    expect(readWorkMock).toHaveBeenLastCalledWith(CAIRO, {
      kind: 'checkin',
      item: undefined,
    });
  });

  it('throws when the owner’s gyms cannot be read, so the error boundary handles the retry (SOL-11)', async () => {
    createSessionClientMock.mockResolvedValue(null);
    await expect(
      TrainerCheckinsPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow('workspace_unavailable');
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

  it('sends a coach to their own review and reads nothing of the gym’s (T01-3)', async () => {
    requireActorMock.mockResolvedValue({
      userId: 'coach-1',
      role: 'trainer',
      activeWorkspaceIds: [CAIRO],
    });
    for (const [search, to] of [
      [{ workspace: CAIRO }, `/trainer-check-ins?workspace=${CAIRO}`],
      [{ workspace: 'x' }, '/trainer-check-ins'],
      [{}, '/trainer-check-ins'],
    ] as const)
      await expect(
        TrainerCheckinsPage({ searchParams: Promise.resolve(search) }),
      ).rejects.toThrow(new Error(`REDIRECT:${to}`));
    expect(readTrainerCheckinsMock).not.toHaveBeenCalled();
    expect(createSessionClientMock).not.toHaveBeenCalled();
  });

  it('sends the Platform Owner to Performance with the workspace, days and coach of the address', async () => {
    requireActorMock.mockResolvedValue({
      userId: 'po-1',
      role: 'platform_owner',
      activeWorkspaceIds: [],
    });
    await expect(
      TrainerCheckinsPage({
        searchParams: Promise.resolve({
          workspace: CAIRO,
          from: '2026-10-01',
          to: '2026-11-30',
        }),
      }),
    ).rejects.toThrow(
      `REDIRECT:/team?view=performance&workspace=${CAIRO}&month=2026-11&sheet=you`,
    );
    expect(createSessionClientMock).not.toHaveBeenCalled();
  });
});
