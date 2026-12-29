import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMessages } from '../../lib/i18n';

const mocks = vi.hoisted(() => ({
  requireActor: vi.fn(),
  session: vi.fn(),
  readOwnLook: vi.fn(),
  own: vi.fn(),
  asked: vi.fn(),
  locale: 'en',
}));

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: mocks.locale }) }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mocks.requireActor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../lib/platform-owner/own-look.server', () => ({
  readOwnLook: mocks.readOwnLook,
}));
vi.mock('../../components/settings/LiveOwnSettings', () => ({
  LiveOwnSettings: (props: unknown) => {
    mocks.own(props);
    return 'own settings';
  },
}));
vi.mock('../../components/po/settings/LiveSettings', () => ({
  LiveSettings: () => 'platform settings',
}));
vi.mock('../../components/tp/settings/TrainerSettings', () => ({
  TrainerSettings: () => null,
}));

import SettingsPage from '../../app/(app)/(gated)/settings/page';

const FIRST = '00000000-0000-4000-8000-000000000001';
const SECOND = '00000000-0000-4000-8000-000000000002';
const FOREIGN = '00000000-0000-4000-8000-0000000000ff';

/** What the workspaces table answers. Every step of the question is kept, so a test can say what was asked for. */
function answers(data: unknown, error: unknown = null) {
  const query: Record<string, unknown> = {};
  for (const step of ['select', 'in', 'is', 'order'])
    query[step] = (...with_: unknown[]) => {
      mocks.asked(step, ...with_);
      return query;
    };
  query.then = (done: (v: unknown) => unknown) =>
    Promise.resolve({ data, error }).then(done);
  mocks.session.mockResolvedValue({ from: () => query });
}
const render = async (search: Record<string, string | string[]> = {}) =>
  renderToStaticMarkup(
    await SettingsPage({ searchParams: Promise.resolve(search) }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.locale = 'en';
  mocks.requireActor.mockResolvedValue({
    userId: 'user-1',
    role: 'workspace_owner',
    activeWorkspaceIds: [FIRST, SECOND],
  });
  answers([
    { id: FIRST, name: 'Nile Gym' },
    { id: SECOND, name: 'Delta Gym' },
  ]);
});

describe('Settings of a workspace owner', () => {
  it('shows the look of the workspace in the address, and the first one without it', async () => {
    expect(await render()).toBe('own settings');
    expect(mocks.own).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: FIRST, label: 'Nile Gym' }),
    );
    await render({ workspace: SECOND });
    expect(mocks.own).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: SECOND, label: 'Delta Gym' }),
    );
    expect(mocks.readOwnLook.mock.calls).toEqual([[FIRST], [SECOND]]);
    expect(mocks.asked).toHaveBeenCalledWith('in', 'id', [FIRST, SECOND]);
  });

  it('never waits for the look: a slow or lost one leaves the rest of the page there', async () => {
    const never = new Promise(() => {});
    mocks.readOwnLook.mockReturnValueOnce(never);
    expect(await render()).toBe('own settings');
    expect(mocks.own).toHaveBeenLastCalledWith(
      expect.objectContaining({ first: never }),
    );
  });

  it('answers not-found for an unknown workspace, and never reads its look', async () => {
    await expect(render({ workspace: FOREIGN })).rejects.toThrow('not found');
    expect(mocks.readOwnLook).not.toHaveBeenCalled();
  });

  it('says so without a workspace, in both languages', async () => {
    answers([]);
    expect(await render()).toContain(getMessages('en')['settings.noWorkspace']);
    mocks.locale = 'ar';
    const html = await render();
    expect(html).toContain('dir="rtl"');
    expect(html).toContain(getMessages('ar')['settings.noWorkspace']);
  });

  it('a failed read is an error with a retry, never a not-found', async () => {
    answers(null, { message: 'x' });
    await expect(render()).rejects.toThrow('settings_workspaces_read_failed');
  });

  it('gives the platform owner their own Settings, and asks for no workspace', async () => {
    mocks.requireActor.mockResolvedValue({
      userId: 'po',
      role: 'platform_owner',
    });
    expect(await render({ workspace: 'anything' })).toBe('platform settings');
    expect(mocks.session).not.toHaveBeenCalled();
  });

  it('keeps Sales and nobody out', async () => {
    for (const role of [null, 'sales']) {
      mocks.requireActor.mockResolvedValue({ userId: 'u', role });
      await expect(render()).rejects.toThrow('not found');
    }
  });
});
