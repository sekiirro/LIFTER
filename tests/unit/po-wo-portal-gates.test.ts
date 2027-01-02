import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Actor } from '../../lib/auth/authorize';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  notFound: vi.fn(),
  session: vi.fn(),
  search: vi.fn(),
  workspaceLibrary: vi.fn(),
  loadClientDirectoryV2: vi.fn(),
  readListPlace: vi.fn(),
  getClientTablePreferences: vi.fn(),
  loadClientFilterOptions: vi.fn(),
  packageOptions: vi.fn(),
  groupPackageVersions: vi.fn(),
  loadClientTrainerFacets: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  redirect: (href: string) => {
    throw new Error(href);
  },
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock('../../lib/auth/actor', () => ({
  requireActor: mocks.actor,
  getActor: mocks.actor,
}));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../lib/catalog/server', () => ({
  search: mocks.search,
  workspaceLibrary: mocks.workspaceLibrary,
}));
vi.mock('../../lib/client-directory/service', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../lib/client-directory/service')>();
  return {
    ...actual,
    loadClientDirectoryV2: mocks.loadClientDirectoryV2,
  };
});
vi.mock('../../lib/client-directory/owner-list.server', () => ({
  readListPlace: mocks.readListPlace,
  readListFacts: async () => null,
}));
vi.mock('../../components/po/clients/GymDirectory', () => ({
  GymDirectory: ({
    start,
    ws,
  }: {
    start: unknown;
    ws: { id: string } | null;
  }) =>
    createElement('div', {
      'data-testid': start ? 'wo-clients-table' : 'clients-load-error',
      'data-workspace-id': ws?.id,
    }),
}));
vi.mock('../../lib/client-directory/preferences', () => ({
  getClientTablePreferences: mocks.getClientTablePreferences,
}));
vi.mock('../../lib/client-directory/filter-options', () => ({
  loadClientFilterOptions: mocks.loadClientFilterOptions,
  packageOptions: mocks.packageOptions,
  groupPackageVersions: mocks.groupPackageVersions,
}));
vi.mock('../../lib/client-directory/trainer-facets', () => ({
  loadClientTrainerFacets: mocks.loadClientTrainerFacets,
}));
vi.mock('../../components/home/OwnerDay', () => ({
  OwnerDay: ({ actor }: { actor: Actor }) =>
    createElement('div', {
      'data-testid': 'owner-home',
      'data-role': actor.role,
    }),
}));
// prompt3 P4-1: the Platform Owner lands on the Command center (scoped by ?workspace).
vi.mock('../../components/po/overview/dashboard/Dashboard', () => ({
  Dashboard: () => createElement('div', { 'data-testid': 'dashboard' }),
}));
vi.mock('../../components/po/overview/dashboard/DashboardView', () => ({
  DashboardWaiting: () => null,
}));
vi.mock('../../components/clients-table/ClientsTable', () => ({
  ClientsTable: ({ workspaceId }: { workspaceId: string }) =>
    createElement('div', {
      'data-testid': 'wo-clients-table',
      'data-workspace-id': workspaceId,
    }),
}));

import HomePage from '../../app/(app)/(gated)/(home)/page';
import { AddHere } from '../../components/people-in/AddHere';
import { Directory } from '../../components/po/clients/Directory';
import ClientsPage from '../../app/(app)/(gated)/clients/page';
import ExerciseLibraryPage from '../../app/(app)/(gated)/exercise-library/page';

const CAIRO_ID = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const OTHER_ID = '11111111-1111-4111-8111-111111111111';

const po: Actor = {
  userId: 'po-user',
  role: 'platform_owner',
  activeWorkspaceIds: [],
};
const foreignWo: Actor = {
  userId: 'wo-user',
  role: 'workspace_owner',
  activeWorkspaceIds: [OTHER_ID],
};
const trainer: Actor = {
  userId: 'trainer-user',
  role: 'trainer',
  activeWorkspaceIds: [CAIRO_ID],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
  mocks.notFound.mockImplementation(() => {
    throw new Error('404');
  });
  mocks.groupPackageVersions.mockReturnValue([]);
  mocks.search.mockResolvedValue({ status: 'ok', data: [] });
  mocks.workspaceLibrary.mockResolvedValue({ status: 'ok', data: [] });
  mocks.loadClientDirectoryV2.mockResolvedValue({
    status: 'ok',
    rows: [{ clientId: 'c1', name: 'Test Client' }],
    nextCursor: null,
  });
  mocks.getClientTablePreferences.mockResolvedValue({
    status: 'ok',
    preferences: null,
  });
  mocks.loadClientFilterOptions.mockResolvedValue({
    status: 'ok',
    packages: [],
    trainers: [],
  });
  mocks.loadClientTrainerFacets.mockResolvedValue({
    status: 'ok',
    trainers: [],
    unassignedCount: 0,
  });
});

/** What /clients hands to the Platform Owner's list. */
async function platformList(params: Record<string, string>) {
  const page = await ClientsPage({ searchParams: Promise.resolve(params) });
  return (
    page.type as (props: unknown) => Promise<ReactElement<{ ws: unknown }>>
  )(page.props);
}

describe('S93-PO-16 WO Portal PO route gates', () => {
  it('renders the Command center on / for PO (prompt3 P4-1), Home for WO, and keeps Trainer on non-WO home', async () => {
    mocks.actor.mockResolvedValue(po);
    const dashboard = renderToStaticMarkup(await HomePage());
    expect(dashboard).toContain('data-testid="dashboard"');
    expect(dashboard).not.toContain('data-testid="owner-home"');

    mocks.actor.mockResolvedValue({
      ...po,
      role: 'workspace_owner',
      activeWorkspaceIds: [CAIRO_ID],
    });
    const woHtml = renderToStaticMarkup(
      await HomePage({
        searchParams: Promise.resolve({ workspace: CAIRO_ID }),
      }),
    );
    expect(woHtml).toContain('data-testid="owner-home"');
    expect(woHtml).toContain('data-role="workspace_owner"');
    expect(woHtml).not.toContain('data-testid="dashboard"');

    mocks.actor.mockResolvedValue(trainer);
    const trHtml = renderToStaticMarkup(
      await HomePage({
        searchParams: Promise.resolve({ workspace: CAIRO_ID }),
      }),
    );
    expect(trHtml).not.toContain('data-testid="owner-home"');
  });

  it('opens /clients for PO on the one workspace even when Cairo is outside the initial 1,000-row list', async () => {
    mocks.session.mockResolvedValue({
      rpc: async () => ({ data: null, error: { code: 'XX000' } }),
      from: () => ({
        select: () => ({
          is: async () => ({ data: [], error: null }),
          order: async () => ({
            data: [{ id: OTHER_ID, name: 'Alpha Gym' }],
            error: null,
          }),
          eq: (_col: string, id: string) => ({
            maybeSingle: async () => ({
              data:
                id === CAIRO_ID
                  ? { id: CAIRO_ID, name: 'P9 Cairo Studio' }
                  : null,
              error: null,
            }),
          }),
        }),
      }),
    });

    mocks.actor.mockResolvedValue(po);
    // The Platform Owner has a list of their own: it opens on that one workspace.
    const page = await platformList({ workspace: CAIRO_ID });
    /* The list stands inside the window for adding people to this one gym. */
    expect(page.type).toBe(AddHere);
    expect(page.props.ws).toBe(CAIRO_ID);
    const { children: list } = page.props as unknown as {
      children: { type: unknown; props: { ws: unknown } };
    };
    expect(list.type).toBe(Directory);
    expect(list.props.ws).toMatchObject({ id: CAIRO_ID });

    mocks.actor.mockResolvedValue(foreignWo);
    await expect(
      ClientsPage({ searchParams: Promise.resolve({ workspace: CAIRO_ID }) }),
    ).rejects.toThrow('404');
  });

  it('never opens everybody when a package is asked for and cannot be listed', async () => {
    const VERSION = '22222222-2222-4222-8222-222222222222';
    mocks.session.mockResolvedValue({
      from: () => ({
        select: () => ({
          eq: async () => ({ data: [], error: null }),
          order: async () => ({
            data: [{ id: CAIRO_ID, name: 'P9 Cairo Studio' }],
            error: null,
          }),
        }),
      }),
    });
    mocks.actor.mockResolvedValue({
      ...foreignWo,
      activeWorkspaceIds: [CAIRO_ID],
    });
    const open = (pack: string) =>
      platformList({ workspace: CAIRO_ID, package: pack });
    mocks.readListPlace.mockClear();
    /* Could not be read: said, with a way to try again. */
    mocks.packageOptions.mockResolvedValueOnce(null);
    expect(renderToStaticMarkup(await open(OTHER_ID))).toContain(
      'data-testid="clients-load-error"',
    );
    /* Another gym's, or none at all. */
    mocks.packageOptions.mockResolvedValueOnce([]);
    await expect(open(OTHER_ID)).rejects.toThrow('404');
    await expect(open('abc')).rejects.toThrow('404');
    expect(mocks.readListPlace).not.toHaveBeenCalled();
    /* Its own: only that package’s versions, and nobody whose term is over or frozen. */
    mocks.packageOptions.mockResolvedValueOnce([
      { key: 'standard', versionIds: [VERSION] },
    ]);
    mocks.groupPackageVersions.mockReturnValue([
      { key: 'standard', versionIds: [VERSION] },
    ]);
    await open(OTHER_ID);
    expect(mocks.readListPlace.mock.calls[0]![3]).toMatchObject({
      filters: {
        packageVersionIds: [VERSION],
        status: ['active', 'future', 'expiring'],
      },
    });
  });

  it('opens every workspace with exactly the clients an overview link counted', async () => {
    const query: Record<string, unknown> = {};
    for (const step of ['select', 'eq', 'is', 'in', 'order', 'limit'])
      query[step] = () => query;
    query.then = (done: (value: unknown) => unknown) =>
      done({ data: [], error: null, count: 0 });
    mocks.session.mockResolvedValue({
      from: () => query,
      rpc: async () => ({ data: null, error: { code: 'XX000' } }),
    });
    mocks.readListPlace.mockResolvedValue(null);
    mocks.actor.mockResolvedValue(po);
    const asked = async (params: Record<string, string>) => {
      mocks.readListPlace.mockClear();
      await platformList(params);
      return mocks.readListPlace.mock.calls[0]![3].filters;
    };
    expect(await asked({})).toEqual({});
    expect(await asked({ coach: 'none' })).toEqual({
      includeUnassigned: true,
    });
    expect(await asked({ state: 'expiring' })).toMatchObject({
      expiringHours: 336,
    });
    // A state nobody counts is no filter, not an empty list.
    expect(await asked({ state: 'constructor' })).toEqual({});
  });

  it('sends old links to the templates to the page they moved to', async () => {
    mocks.actor.mockResolvedValue(po);
    await expect(
      ExerciseLibraryPage({
        searchParams: Promise.resolve({
          workspace: CAIRO_ID,
          tab: 'templates',
          template: 'new',
        }),
      }),
    ).rejects.toThrow(`/workout-templates?workspace=${CAIRO_ID}&template=new`);
  });
});
