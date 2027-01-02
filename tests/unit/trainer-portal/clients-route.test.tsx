import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import Page from '../../../app/(app)/(gated)/clients/page';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  directory: vi.fn(),
  directoryV2: vi.fn(),
  table: vi.fn(),
  facets: vi.fn(),
  place: vi.fn(),
  gym: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../../lib/client-directory/service', () => ({
  loadClientDirectory: mocks.directory,
  loadClientDirectoryV2: mocks.directoryV2,
}));
vi.mock('../../../lib/client-directory/owner-list.server', () => ({
  readListPlace: mocks.place,
  readListFacts: vi.fn(async () => null),
}));
vi.mock('../../../components/po/clients/Directory', () => ({
  Directory: () => null,
}));
vi.mock('../../../components/po/clients/GymDirectory', () => ({
  GymDirectory: (props: Record<string, unknown>) => {
    mocks.gym(props);
    return null;
  },
}));
vi.mock('../../../lib/client-directory/preferences', () => ({
  getClientTablePreferences: vi.fn(async () => ({
    status: 'ok',
    preferences: null,
  })),
}));
vi.mock('../../../lib/client-directory/filter-options', () => ({
  loadClientFilterOptions: vi.fn(async () => ({
    status: 'ok',
    packages: [],
    trainers: [],
  })),
  groupPackageVersions: () => [],
  packageOptions: vi.fn(async () => []),
}));
vi.mock('../../../lib/client-directory/trainer-facets', () => ({
  loadClientTrainerFacets: mocks.facets,
}));
vi.mock('../../../components/clients-table/ClientsTable', () => ({
  ClientsTable: (props: Record<string, unknown>) => {
    mocks.table(props);
    return null;
  },
}));
vi.mock('../../../components/clients-table/ClientsEmptyState', () => ({
  ClientsEmptyState: () => 'EMPTY',
}));
vi.mock('next/headers', () => ({ cookies: mocks.cookies }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound called');
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('next/link', async () => {
  const React = await import('react');
  return {
    default: ({ children, ...props }: React.ComponentProps<'a'>) =>
      React.createElement('a', props, children),
  };
});

const workspaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const foreignId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const workspaceRow = { id: workspaceId, name: 'Own workspace' };
const SELF = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTHER_TRAINER = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const someRow = { clientId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' };

function queryResult(data: unknown, error: unknown = null) {
  const query: Record<string, unknown> = {};
  for (const method of ['select', 'order', 'eq'])
    query[method] = vi.fn(() => query);
  query.then = (resolve: (value: unknown) => unknown) =>
    Promise.resolve({ data, error }).then(resolve);
  return query;
}

type Loaded = { status: string; rows: unknown[]; nextCursor: null };
async function render(
  role: string,
  params: Record<string, string> = {},
  loads: Loaded[] = [{ status: 'ok', rows: [someRow], nextCursor: null }],
) {
  mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
  mocks.actor.mockResolvedValue({
    userId: SELF,
    role,
    activeWorkspaceIds: [workspaceId],
  });
  mocks.session.mockResolvedValue({
    from: vi.fn(() => queryResult([workspaceRow])),
  });
  mocks.facets.mockResolvedValue({
    status: 'ok',
    trainers: [{ id: OTHER_TRAINER, displayName: 'Other Coach' }],
    unassignedCount: 0,
  });
  for (const load of loads) mocks.directoryV2.mockResolvedValueOnce(load);
  const element = await Page({ searchParams: Promise.resolve(params) });
  return new JSDOM(renderToStaticMarkup(element)).window.document;
}
const tableProps = () =>
  mocks.table.mock.calls.at(-1)?.[0] as Record<string, unknown>;
const v2Filters = (call: number) =>
  (mocks.directoryV2.mock.calls[call]?.[2] as { filters: unknown }).filters;

describe('trainer clients route = shared WO table (TP-PO-1 R1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.directoryV2.mockReset();
  });

  it('renders the shared ClientsTable in trainer mode, opening on My clients', async () => {
    await render('trainer');
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(v2Filters(0)).toEqual({ trainerIds: [SELF] });
    expect(tableProps()).toMatchObject({
      viewer: { role: 'trainer', userId: SELF },
      initialMine: true,
      workspaceId,
    });
  });

  it('falls back to all workspace clients when nothing is assigned yet (Decision A)', async () => {
    await render('trainer', {}, [
      { status: 'ok', rows: [], nextCursor: null },
      { status: 'ok', rows: [someRow], nextCursor: null },
    ]);
    expect(v2Filters(0)).toEqual({ trainerIds: [SELF] });
    expect(v2Filters(1)).toEqual({});
    expect(tableProps()).toMatchObject({ initialMine: false });
  });

  it('honours ?scope=all and ignores a Team Overview ?trainer= deep link for trainers', async () => {
    await render('trainer', { scope: 'all', trainer: OTHER_TRAINER });
    expect(v2Filters(0)).toEqual({});
    expect(tableProps()).toMatchObject({ initialMine: false });
    expect(JSON.stringify(tableProps())).not.toContain(OTHER_TRAINER);
  });

  it('never loads or passes other trainers’ identities to a trainer', async () => {
    await render('trainer');
    expect(mocks.facets).not.toHaveBeenCalled();
    expect(tableProps().canAdd ?? false).toBe(false);
    expect(tableProps().initialTrainerFacets ?? null).toBeNull();
    expect(JSON.stringify(tableProps())).not.toContain('Other Coach');
  });

  it('never offers Add client to a trainer', async () => {
    const doc = await render('trainer');
    expect(
      doc.querySelector(`a[href="/clients/add?workspace=${workspaceId}"]`),
    ).toBeNull();
  });

  it('refuses a workspace outside the trainer’s active workspaces', async () => {
    await expect(render('trainer', { workspace: foreignId })).rejects.toThrow(
      'notFound',
    );
    expect(mocks.directoryV2).not.toHaveBeenCalled();
  });

  it('gives a gym owner the owners’ list of their own gym, and never the trainer’s', async () => {
    mocks.place.mockResolvedValue({
      total: 1,
      position: null,
      me: null,
      prev: null,
      next: null,
      cursors: [],
      opened: { page: 0, start: null, after: null, rows: [someRow] },
    });
    const owner = async (params: Record<string, string>) => {
      const element = (await (async () => {
        mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
        mocks.actor.mockResolvedValue({
          userId: SELF,
          role: 'workspace_owner',
          activeWorkspaceIds: [workspaceId],
        });
        mocks.session.mockResolvedValue({
          from: vi.fn(() => queryResult([workspaceRow])),
        });
        mocks.facets.mockResolvedValue({
          status: 'ok',
          trainers: [{ id: OTHER_TRAINER, displayName: 'Other Coach' }],
          unassignedCount: 2,
        });
        return Page({ searchParams: Promise.resolve(params) });
      })()) as {
        type: (p: unknown) => Promise<React.ReactElement>;
        props: unknown;
      };
      renderToStaticMarkup(await element.type(element.props));
      return mocks.gym.mock.calls.at(-1)![0] as Record<string, unknown>;
    };
    expect(await owner({})).toMatchObject({
      ws: workspaceRow,
      start: { total: 1, rows: [someRow] },
      options: {
        trainers: [{ id: OTHER_TRAINER, name: 'Other Coach' }],
        unassigned: 2,
      },
    });
    expect(mocks.directoryV2).not.toHaveBeenCalled();
    expect(mocks.place.mock.calls[0]![2]).toBe(workspaceId);
    /* Team's links keep their meaning. */
    await owner({ trainer: OTHER_TRAINER });
    expect(mocks.place.mock.calls[1]![3]).toMatchObject({
      filters: { trainerIds: [OTHER_TRAINER] },
    });
    await owner({ coach: 'none' });
    expect(mocks.place.mock.calls[2]![3]).toMatchObject({
      filters: { includeUnassigned: true },
    });
    await expect(owner({ workspace: foreignId })).rejects.toThrow('notFound');
  });

  it('shows the empty directory state only when the whole workspace is empty', async () => {
    const doc = await render('trainer', {}, [
      { status: 'ok', rows: [], nextCursor: null },
      { status: 'ok', rows: [], nextCursor: null },
    ]);
    expect(doc.body.textContent).toContain('EMPTY');
    expect(mocks.table).not.toHaveBeenCalled();
  });
});
