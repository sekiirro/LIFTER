import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import Page from '../../app/(app)/(gated)/packages/page';
import Home from '../../app/(app)/(gated)/(home)/page';
import Loading from '../../app/(app)/(gated)/packages/loading';
import PackagesError from '../../app/(app)/(gated)/packages/error';
const m = vi.hoisted(() => ({
  actor: vi.fn(),
  load: vi.fn(),
  there: vi.fn(),
  offers: vi.fn(),
  first: vi.fn(),
  session: vi.fn(),
  from: vi.fn(),
  notFound: vi.fn(),
  forbidden: vi.fn(),
  cookies: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({
  requireActor: m.actor,
  getCachedActor: m.actor,
}));
vi.mock('../../lib/platform-owner/registration-links.server', () => ({
  linksOwner: async () => null,
  readOwnerOffers: m.offers,
  readLinksFirst: m.first,
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: m.session,
}));
vi.mock('next/headers', () => ({ cookies: m.cookies }));
vi.mock('next/navigation', () => ({
  notFound: m.notFound,
  forbidden: m.forbidden,
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/packages',
}));
vi.mock('../../components/home/OwnerDay', () => ({
  OwnerDay: ({ actor }: { actor: { role: string | null } }) =>
    createElement(
      'div',
      { 'data-testid': 'owner-home', 'data-role': actor.role ?? '' },
      createElement('a', { href: '/packages' }, 'Packages'),
    ),
}));
vi.mock('../../lib/platform-owner/packages-page.server', () => ({
  readPackages: m.load,
}));
vi.mock('../../lib/platform-owner/workspace-studio-page.server', () => ({
  workspaceIsThere: m.there,
}));
vi.mock('../../components/po/deck/ChooseWorkspace', () => ({
  ChooseWorkspace: () =>
    createElement('div', { 'data-testid': 'choose-workspace' }),
}));
vi.mock('../../components/po/packages/range/Live', async (original) => ({
  ...(await original<object>()),
  LivePackages: (props: { ws: string; first: unknown }) =>
    createElement(
      'div',
      { 'data-testid': 'manager' },
      props.first === null ? 'unread' : JSON.stringify(props.first),
    ),
}));
vi.mock('../../app/(app)/po-packages', () => ({}));
// prompt3 P4-1: the PO lands on the Command center (its Packages card links to /packages).
vi.mock('../../components/po/overview/dashboard/Dashboard', () => ({
  Dashboard: () => createElement('div', { 'data-testid': 'dashboard' }),
}));
vi.mock('../../components/po/overview/dashboard/DashboardView', () => ({
  DashboardWaiting: () => null,
}));
const ws = '00000000-0000-0000-0000-000000000001';
beforeEach(() => {
  vi.resetAllMocks();
  m.actor.mockResolvedValue({
    userId: ws,
    role: 'platform_owner',
    activeWorkspaceIds: [],
  });
  m.notFound.mockImplementation(() => {
    throw new Error('404');
  });
  m.forbidden.mockImplementation(() => {
    throw new Error('403');
  });
  m.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
  m.from.mockReturnValue({
    select: () => ({
      order: async () => ({
        data: [{ id: ws, name: 'test-workspace' }],
        error: null,
      }),
    }),
  });
  m.session.mockResolvedValue({ from: m.from });
  m.offers.mockResolvedValue(null);
  m.first.mockResolvedValue(null);
  m.load.mockResolvedValue({ packs: [] });
  m.there.mockResolvedValue(true);
});
describe('PO package page', () => {
  it('loading shell contains no management values', async () => {
    const html = renderToStaticMarkup(await Loading());
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('commission');
    m.actor.mockResolvedValue({ userId: ws, role: 'workspace_owner' });
    const own = renderToStaticMarkup(await Loading());
    expect(own).toContain('aria-busy="true"');
    /* No price, no share, no invented figure while nothing is known. */
    expect(own).not.toMatch(/\d,\d{3}|EGP|LIFTER’s share/);
    expect(m.load).not.toHaveBeenCalled();
  });
  it('error shell never renders the thrown provider error or management data', () => {
    const html = renderToStaticMarkup(
      createElement(PackagesError, {
        reset: vi.fn(),
        error: new Error('private-provider-detail'),
      }),
    );
    expect(html).toContain('alert');
    expect(html).not.toContain('private-provider-detail');
    expect(html).not.toContain('manager');
    expect(m.load).not.toHaveBeenCalled();
  });
  it.each(['sales', 'trainer', null])(
    'guards %s before session/management reads with forbidden',
    async (role) => {
      m.actor.mockResolvedValue({ userId: ws, role, activeWorkspaceIds: [ws] });
      await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow(
        '403',
      );
      expect(m.forbidden).toHaveBeenCalledTimes(1);
      expect(m.load).not.toHaveBeenCalled();
      expect(m.session).not.toHaveBeenCalled();
    },
  );
  it('opens the owner’s own page for their gym, without a management read', async () => {
    m.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    m.offers.mockResolvedValue({ status: 'off' });
    renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ workspace: ws }) }),
    );
    await vi.waitFor(() => expect(m.offers).toHaveBeenCalledTimes(1));
    expect(m.offers).toHaveBeenCalledWith(null, ws);
    /* The maker of a link opens with the same reading, not with one of its own. */
    expect(m.first).toHaveBeenCalledWith(ws, expect.any(Promise));
    expect(m.load).not.toHaveBeenCalled();
  });
  it('answers 404 to an owner who names another gym, before any read', async () => {
    m.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    await expect(
      Page({
        searchParams: Promise.resolve({
          workspace: '00000000-0000-0000-0000-000000000002',
        }),
      }),
    ).rejects.toThrow('404');
    expect(m.offers).not.toHaveBeenCalled();
    expect(m.first).not.toHaveBeenCalled();
  });
  it('requires verified actor independently of hiding UI', async () => {
    m.actor.mockRejectedValue(new Error('redirect:/login'));
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      'redirect:/login',
    );
    expect(m.load).not.toHaveBeenCalled();
  });
  it('reads the chosen workspace only after the Platform Owner guard', async () => {
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ workspace: ws }) }),
    );
    expect(html).toContain('manager');
    expect(m.load).toHaveBeenCalledWith(ws);
  });
  it('asks which workspace when none is named', async () => {
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('choose-workspace');
    expect(m.load).not.toHaveBeenCalled();
  });
  it.each([['forged'], [[ws, ws]]])(
    'answers 404 to the address %s without reading',
    async (workspace) => {
      await expect(
        Page({ searchParams: Promise.resolve({ workspace }) }),
      ).rejects.toThrow('404');
      expect(m.load).not.toHaveBeenCalled();
    },
  );
  it('answers 404 to a workspace that is not there', async () => {
    m.load.mockResolvedValue(null);
    m.there.mockResolvedValue(false);
    await expect(
      Page({ searchParams: Promise.resolve({ workspace: ws }) }),
    ).rejects.toThrow('404');
  });
  it('says it could not read, and invents nothing', async () => {
    m.load.mockResolvedValue(null);
    expect(
      renderToStaticMarkup(
        await Page({ searchParams: Promise.resolve({ workspace: ws }) }),
      ),
    ).toContain('unread');
  });
  it('lands only the Platform Owner on the Dashboard', async () => {
    expect(renderToStaticMarkup(await Home())).toContain(
      'data-testid="dashboard"',
    );
    m.actor.mockResolvedValue({
      userId: ws,
      role: 'sales',
      activeWorkspaceIds: [ws],
    });
    expect(renderToStaticMarkup(await Home())).not.toContain(
      'data-testid="dashboard"',
    );
  });
});
