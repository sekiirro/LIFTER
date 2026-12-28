import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '../../app/(app)/(gated)/(finance)/reports/page';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  collections: vi.fn(),
  commissions: vi.fn(),
  installments: vi.fn(),
  push: vi.fn(),
  from: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../lib/packages/reporting', () => ({
  getPackageMonthlyCollections: mocks.collections,
  getPackageCommissionReport: mocks.commissions,
  getPackageCollectionCommissions: vi.fn(),
  getPackageInstallmentReport: mocks.installments,
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  usePathname: () => '/reports',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const own = '00000000-0000-0000-0000-000000000001';
const foreign = '00000000-0000-0000-0000-000000000002';
const packageRow = {
  id: 'package-private-id',
  market: 'Egypt',
  type: 'Promotional',
};
const workspaceRow = { id: own, name: 'Own workspace' };
function queryResult(data: unknown, error: unknown = null) {
  const query: Record<string, unknown> = {};
  for (const method of ['select', 'order', 'in', 'eq'])
    query[method] = vi.fn(() => query);
  query.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve({ data, error }).then(resolve);
  return query;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.actor.mockResolvedValue({
    userId: own,
    role: 'platform_owner',
    activeWorkspaceIds: [],
  });
  mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
  mocks.from.mockImplementation((table: string) =>
    queryResult(table === 'workspaces' ? [workspaceRow] : [packageRow]),
  );
  mocks.session.mockResolvedValue({ from: mocks.from });
  mocks.collections.mockResolvedValue({
    status: 'ok',
    collections: [],
    pending_event_ids: [],
    converted_egp_minor: '0',
  });
  mocks.commissions.mockResolvedValue({ status: 'ok', commissions: [] });
  mocks.installments.mockResolvedValue({ status: 'ok', installments: [] });
});

describe('ReportsPage authorization wall', () => {
  it.each(['sales', 'trainer', null])(
    'denies %s before workspace and reporting reads',
    async (role) => {
      mocks.actor.mockResolvedValue({
        userId: own,
        role,
        activeWorkspaceIds: [own],
      });
      const html = renderToStaticMarkup(
        await Page({ searchParams: Promise.resolve({}) }),
      );
      expect(html).toContain('You cannot view reports.');
      expect(mocks.session).not.toHaveBeenCalled();
      expect(mocks.collections).not.toHaveBeenCalled();
      expect(mocks.commissions).not.toHaveBeenCalled();
      expect(mocks.installments).not.toHaveBeenCalled();
    },
  );
  it('denies a foreign-workspace owner target before any workspace or report read', async () => {
    mocks.actor.mockResolvedValue({
      userId: own,
      role: 'workspace_owner',
      activeWorkspaceIds: [own],
    });
    await expect(
      Page({ searchParams: Promise.resolve({ workspace: foreign }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mocks.session).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.collections).not.toHaveBeenCalled();
    expect(mocks.commissions).not.toHaveBeenCalled();
    expect(mocks.installments).not.toHaveBeenCalled();
  });
  it.each([{ workspace: 'all' }, { workspace: own, drilldown: own }])(
    'gives a workspace owner one of their own workspaces at a time, never %o',
    async (asked) => {
      mocks.actor.mockResolvedValue({
        userId: own,
        role: 'workspace_owner',
        activeWorkspaceIds: [own],
      });
      await expect(
        Page({ searchParams: Promise.resolve(asked) }),
      ).rejects.toThrow('NEXT_NOT_FOUND');
      expect(mocks.session).not.toHaveBeenCalled();
    },
  );
  it('loads the report of a workspace owner', async () => {
    mocks.actor.mockResolvedValue({
      userId: own,
      role: 'workspace_owner',
      activeWorkspaceIds: [own],
    });
    const html = renderToStaticMarkup(
      await Page({
        searchParams: Promise.resolve({ workspace: own, month: '2026-11' }),
      }),
    );
    expect(html).toContain('Collections');
    expect(mocks.collections).toHaveBeenCalledWith(own, '2026-11-01');
    expect(mocks.installments).toHaveBeenCalledWith(own);
  });
  it('says so in Arabic, with Western digits', async () => {
    mocks.actor.mockResolvedValue({
      userId: own,
      role: 'workspace_owner',
      activeWorkspaceIds: [own],
    });
    mocks.cookies.mockResolvedValue({ get: () => ({ value: 'ar' }) });
    const html = renderToStaticMarkup(
      await Page({
        searchParams: Promise.resolve({ workspace: own, month: '2026-11' }),
      }),
    );
    expect(html).not.toMatch(/[\u0660-\u0669]/);
  });
  it('leaves the platform owner to the layout, which draws Money', async () => {
    expect(await Page({ searchParams: Promise.resolve({}) })).toBeNull();
    expect(mocks.session).not.toHaveBeenCalled();
  });
  it('CRIT-09: loadFailure uses AlertNotification and DS-styled >=44px retry link', async () => {
    mocks.actor.mockResolvedValue({
      userId: own,
      role: 'workspace_owner',
      activeWorkspaceIds: [own],
    });
    mocks.from.mockImplementation(() =>
      queryResult(null, { message: 'db down' }),
    );
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toContain('data-alert-notification');
    expect(html).toContain('ds-press');
    expect(html).toContain('max-lg:min-h-11');
  });
});
