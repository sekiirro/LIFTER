import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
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
  getClientTablePreferences: vi.fn(),
  loadClientFilterOptions: vi.fn(),
  loadClientTrainerFacets: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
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
vi.mock('../../lib/client-directory/preferences', () => ({
  getClientTablePreferences: mocks.getClientTablePreferences,
}));
vi.mock('../../lib/client-directory/filter-options', () => ({
  loadClientFilterOptions: mocks.loadClientFilterOptions,
}));
vi.mock('../../lib/client-directory/trainer-facets', () => ({
  loadClientTrainerFacets: mocks.loadClientTrainerFacets,
}));
vi.mock('../../components/home/OwnerHome', () => ({
  OwnerHome: ({ actor }: { actor: Actor }) =>
    createElement('div', {
      'data-testid': 'owner-home',
      'data-role': actor.role,
    }),
}));
// prompt3 P4-1: the Platform Owner lands on the Command center (scoped by ?workspace).
vi.mock('../../components/po/overview/CommandCenterPage', () => ({
  CommandCenterSkeleton: () =>
    createElement('div', { 'data-testid': 'command-center-skeleton' }),
  CommandCenterPage: ({ query }: { query: { workspace?: string } }) =>
    createElement('div', {
      'data-testid': 'command-center',
      'data-workspace': query.workspace ?? '',
    }),
}));
vi.mock('../../components/clients-table/ClientsTable', () => ({
  ClientsTable: ({ workspaceId }: { workspaceId: string }) =>
    createElement('div', {
      'data-testid': 'wo-clients-table',
      'data-workspace-id': workspaceId,
    }),
}));
vi.mock('../../app/(app)/exercise-library/WorkoutTemplates', () => ({
  WorkoutTemplates: ({ workspaceId }: { workspaceId: string }) =>
    createElement('div', {
      'data-testid': 'workout-templates',
      'data-workspace-id': workspaceId,
    }),
}));

import HomePage from '../../app/(app)/(gated)/(home)/page';
import ClientsPage from '../../app/(app)/(gated)/clients/page';
import ExerciseLibraryPage from '../../app/(app)/(gated)/exercise-library/page';
import { loadHomeExpiryRows } from '../../lib/client-directory/service';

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

describe('S93-PO-16 WO Portal PO route gates', () => {
  it('renders the Command center on / for PO (prompt3 P4-1), OwnerHome for WO, and keeps Trainer on non-WO home', async () => {
    mocks.actor.mockResolvedValue(po);
    const poHtml = renderToStaticMarkup(
      await HomePage({
        searchParams: Promise.resolve({ workspace: CAIRO_ID }),
      }),
    );
    expect(poHtml).toContain('data-testid="command-center"');
    expect(poHtml).toContain(`data-workspace="${CAIRO_ID}"`);
    expect(poHtml).not.toContain('data-testid="owner-home"');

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
    expect(woHtml).not.toContain('data-testid="command-center"');

    mocks.actor.mockResolvedValue(trainer);
    const trHtml = renderToStaticMarkup(
      await HomePage({
        searchParams: Promise.resolve({ workspace: CAIRO_ID }),
      }),
    );
    expect(trHtml).not.toContain('data-testid="owner-home"');
  });

  it('allows PO in loadHomeExpiryRows for any workspace while denying foreign WO and Trainer', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { status: 'ok', clients: [], has_more: false },
      error: null,
    });
    const poRes = await loadHomeExpiryRows({ rpc }, po, CAIRO_ID);
    expect(poRes.status).toBe('ok');
    expect(rpc).toHaveBeenCalledOnce();

    rpc.mockClear();
    await expect(
      loadHomeExpiryRows({ rpc }, foreignWo, CAIRO_ID),
    ).resolves.toEqual({ status: 'not_permitted' });
    await expect(
      loadHomeExpiryRows({ rpc }, trainer, CAIRO_ID),
    ).resolves.toEqual({ status: 'not_permitted' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('renders the WO ClientsTable on /clients for PO even when Cairo is outside the initial 1,000-row list', async () => {
    mocks.session.mockResolvedValue({
      from: () => ({
        select: () => ({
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
    const html = renderToStaticMarkup(
      await ClientsPage({
        searchParams: Promise.resolve({ workspace: CAIRO_ID }),
      }),
    );
    expect(html).toContain('data-testid="wo-clients-table"');
    expect(html).toContain(`data-workspace-id="${CAIRO_ID}"`);

    mocks.actor.mockResolvedValue(foreignWo);
    await expect(
      ClientsPage({ searchParams: Promise.resolve({ workspace: CAIRO_ID }) }),
    ).rejects.toThrow('404');
  });

  it('allows PO to open /exercise-library?tab=templates for a selected workspace', async () => {
    mocks.actor.mockResolvedValue(po);
    const html = renderToStaticMarkup(
      await ExerciseLibraryPage({
        searchParams: Promise.resolve({
          workspace: CAIRO_ID,
          tab: 'templates',
        }),
      }),
    );
    expect(html).toContain('data-testid="workout-templates"');
    expect(html).toContain(`data-workspace-id="${CAIRO_ID}"`);
  });
});
