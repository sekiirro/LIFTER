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
  offers: vi.fn(),
  session: vi.fn(),
  from: vi.fn(),
  notFound: vi.fn(),
  forbidden: vi.fn(),
  cookies: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: m.actor }));
vi.mock('../../lib/packages/read', () => ({
  loadPackageManagement: m.load,
  loadPackageOffers: m.offers,
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: m.session,
}));
vi.mock('next/headers', () => ({ cookies: m.cookies }));
vi.mock('next/navigation', () => ({
  notFound: m.notFound,
  forbidden: m.forbidden,
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('../../components/home/OwnerHome', () => ({
  OwnerHome: ({ actor }: { actor: { role: string | null } }) =>
    createElement(
      'div',
      { 'data-testid': 'owner-home', 'data-role': actor.role ?? '' },
      createElement('a', { href: '/packages' }, 'Packages'),
    ),
}));
vi.mock('../../app/(app)/packages/PackagesManager', () => ({
  PackagesManager: (props: { data: unknown }) =>
    createElement(
      'div',
      { 'data-testid': 'manager' },
      JSON.stringify(props.data),
    ),
}));
// P9-1 (prompt3): the PO route renders PackagesStudio over the same F09 reads; the marker
// stays 'manager' so every guard assertion below keeps its meaning.
vi.mock('../../components/po/packages/PackagesStudio', () => ({
  PackagesStudio: (props: { data: unknown }) =>
    createElement(
      'div',
      { 'data-testid': 'manager' },
      JSON.stringify(props.data),
    ),
}));
vi.mock('../../lib/packages/tier-names', () => ({
  loadWorkspaceTierNames: async () => ({ status: 'ok', names: [] }),
}));
// prompt3 P4-1: the PO lands on the Command center (its Packages card links to /packages).
vi.mock('../../components/po/overview/CommandCenterPage', () => ({
  CommandCenterSkeleton: () =>
    createElement('div', { 'data-testid': 'command-center-skeleton' }),
  CommandCenterPage: () =>
    createElement(
      'div',
      { 'data-testid': 'command-center' },
      createElement('a', { href: '/packages' }, 'Packages'),
    ),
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
  m.offers.mockResolvedValue({
    status: 'ok',
    packages: [],
    offers: [],
    versions: [],
  });
  m.load.mockResolvedValue({
    status: 'ok',
    packages: [],
    offers: [],
    versions: [],
  });
});
describe('PO package page', () => {
  it('loading shell contains no management values', async () => {
    const html = renderToStaticMarkup(await Loading());
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('commission');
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
  it('renders forbidden when WO capability check returns denied on an active workspace', async () => {
    m.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    m.offers.mockResolvedValue({ status: 'denied' });
    await expect(
      Page({ searchParams: Promise.resolve({ workspace: ws }) }),
    ).rejects.toThrow('403');
    expect(m.forbidden).toHaveBeenCalledTimes(1);
  });
  it('loads safe published offers for WO without opening management reads', async () => {
    m.actor.mockResolvedValue({
      userId: ws,
      role: 'workspace_owner',
      activeWorkspaceIds: [ws],
    });
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ workspace: ws }) }),
    );
    expect(html).toContain('No packages published yet');
    expect(m.offers).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'workspace_owner' }),
      ws,
    );
    expect(html).not.toContain('manager');
    expect(m.load).not.toHaveBeenCalled();
    expect(m.session).not.toHaveBeenCalled();
  });
  it('requires verified actor independently of hiding UI', async () => {
    m.actor.mockRejectedValue(new Error('redirect:/login'));
    await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      'redirect:/login',
    );
    expect(m.load).not.toHaveBeenCalled();
  });
  it('loads selected real workspace only after PO guard', async () => {
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ workspace: ws }) }),
    );
    expect(html).toContain('manager');
    expect(m.load).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'platform_owner' }),
      ws,
    );
  });
  it.each(['forged', '00000000-0000-0000-0000-000000000002'])(
    'handles invalid/absent workspace %s generically',
    async (workspace) => {
      const html = renderToStaticMarkup(
        await Page({ searchParams: Promise.resolve({ workspace }) }),
      );
      expect(html).not.toContain('manager');
      expect(m.load).not.toHaveBeenCalled();
    },
  );
  it('shows no fabricated catalog for no workspaces', async () => {
    m.from.mockReturnValue({
      select: () => ({ order: async () => ({ data: [], error: null }) }),
    });
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({}) }),
    );
    expect(html).not.toContain('manager');
    expect(m.load).not.toHaveBeenCalled();
  });
  it('shows generic safe error without provider text', async () => {
    m.load.mockResolvedValue({ status: 'unavailable' });
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ workspace: ws }) }),
    );
    expect(html).not.toContain('manager');
    expect(html).toContain('alert');
  });
  it('landing link is PO-only', async () => {
    expect(renderToStaticMarkup(await Home())).toContain('href="/packages"');
    m.actor.mockResolvedValue({
      userId: ws,
      role: 'sales',
      activeWorkspaceIds: [ws],
    });
    expect(renderToStaticMarkup(await Home())).not.toContain(
      'href="/packages"',
    );
  });
});
