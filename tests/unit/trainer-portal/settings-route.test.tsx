import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  session: vi.fn(),
  trainerSettings: vi.fn(),
  ownSettings: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../../lib/staff/display-names', () => ({
  readStaffDisplayNames: vi.fn(async () => ({ 'trainer-1': 'Mona Coach' })),
}));
vi.mock('../../../components/tp/settings/TrainerSettings', () => ({
  TrainerSettings: (props: unknown) => {
    mocks.trainerSettings(props);
    return null;
  },
}));
vi.mock('../../../components/settings/LiveOwnSettings', () => ({
  LiveOwnSettings: (props: unknown) => {
    mocks.ownSettings(props);
    return null;
  },
}));
vi.mock('../../../lib/platform-owner/own-look.server', () => ({
  readOwnLook: vi.fn(),
}));
vi.mock('../../../components/po/settings/LiveSettings', () => ({
  LiveSettings: () => null,
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'en' }) }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound called');
  },
}));

import Page from '../../../app/(app)/(gated)/settings/page';

const WS_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WS_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FOREIGN = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function client() {
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'in', 'order']) query[m] = vi.fn(() => query);
  query.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve({
      data: [
        { id: WS_A, name: 'Alpha Gym' },
        { id: WS_B, name: 'Beta Gym' },
        { id: FOREIGN, name: 'Leaked' },
      ],
      error: null,
    }).then(resolve);
  return {
    from: vi.fn(() => query),
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { email: 'mona@example.test' } },
      })),
    },
  };
}

async function render(role: string, workspace?: string) {
  mocks.actor.mockResolvedValue({
    userId: 'trainer-1',
    role,
    activeWorkspaceIds: [WS_A, WS_B],
  });
  mocks.session.mockResolvedValue(client());
  return Page({
    searchParams: Promise.resolve(workspace ? { workspace } : {}),
  });
}

describe('Trainer Settings route (TP-PO-1 R6)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders Trainer Settings with own profile and only active workspaces', async () => {
    const element = await render('trainer', WS_B);
    const { renderToStaticMarkup } = await import('react-dom/server');
    renderToStaticMarkup(element);
    expect(mocks.ownSettings).not.toHaveBeenCalled();
    expect(mocks.trainerSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Mona Coach',
        email: 'mona@example.test',
        currentWorkspaceId: WS_B,
        workspaces: [
          { id: WS_A, name: 'Alpha Gym' },
          { id: WS_B, name: 'Beta Gym' },
        ],
      }),
    );
  });

  it('404s a workspace the trainer is not active in', async () => {
    await expect(render('trainer', FOREIGN)).rejects.toThrow('notFound');
  });

  it('still refuses sales', async () => {
    await expect(render('sales')).rejects.toThrow('notFound');
  });
});
