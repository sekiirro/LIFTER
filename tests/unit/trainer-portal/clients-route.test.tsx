import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import Page from '../../../app/(app)/(gated)/clients/page';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  cookies: vi.fn(),
  session: vi.fn(),
  coachPlace: vi.fn(),
  coach: vi.fn(),
  facets: vi.fn(),
  place: vi.fn(),
  gym: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: mocks.session,
}));
vi.mock('../../../lib/client-file/coach-read.server', () => ({
  readCoachPlace: mocks.coachPlace,
  readCoachRows: vi.fn(async () => null),
}));
vi.mock('../../../components/tp/clients/CoachDirectory', () => ({
  CoachDirectory: (props: Record<string, unknown>) => {
    mocks.coach(props);
    return null;
  },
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
  groupPackageVersions: () => [],
  packageOptions: vi.fn(async () => []),
}));
vi.mock('../../../lib/client-directory/trainer-facets', () => ({
  loadClientTrainerFacets: mocks.facets,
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

const page = {
  total: 1,
  position: null,
  me: null,
  prev: null,
  next: null,
  cursors: [],
  opened: {
    page: 0,
    start: null,
    after: null,
    rows: [someRow],
    phones: { [someRow.clientId]: '+201000000000' },
    months: {},
  },
};
/** The route picks a page for the reader; the page then reads. Both are run, as the server does. */
async function render(role: string, params: Record<string, string> = {}) {
  mocks.cookies.mockResolvedValue({ get: () => ({ value: 'en' }) });
  mocks.actor.mockResolvedValue({
    userId: SELF,
    role,
    activeWorkspaceIds: [workspaceId],
  });
  mocks.session.mockResolvedValue({
    from: vi.fn(() => queryResult([workspaceRow])),
  });
  const element = (await Page({
    searchParams: Promise.resolve(params),
  })) as unknown as {
    type: (p: unknown) => Promise<React.ReactElement>;
    props: unknown;
  };
  renderToStaticMarkup(await element.type(element.props));
  return mocks.coach.mock.calls.at(-1)![0] as Record<string, unknown>;
}
const asked = () => mocks.coachPlace.mock.calls.at(-1)! as unknown[];

describe('Clients for a coach: the owners’ list behind a coach’s own door', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.coachPlace.mockResolvedValue(page);
  });

  it('opens on everybody in the gym, asked in one question', async () => {
    const shown = await render('trainer');
    expect(mocks.coachPlace).toHaveBeenCalledTimes(1);
    expect(asked()).toEqual([
      workspaceId,
      expect.objectContaining({ search_tokens: [], filters: {} }),
      null,
      0,
      true,
    ]);
    expect(shown).toMatchObject({
      me: SELF,
      ws: workspaceRow,
      start: { total: 1, rows: [{ ...someRow, phone: '+201000000000' }] },
      options: { trainers: [], unassigned: 0 },
    });
  });

  it('asks for their own when the address says so, and keeps the rest of it', async () => {
    const shown = await render('trainer', { by: SELF, q: 'nada', page: '3' });
    expect(asked()[1]).toMatchObject({
      search_tokens: ['nada'],
      filters: { trainerIds: [SELF] },
    });
    expect(asked()[3]).toBe(2);
    expect(shown).toMatchObject({
      address: { filters: { trainerIds: [SELF] } },
    });
  });

  it.each([
    ['a colleague', { by: OTHER_TRAINER }],
    ['a link from Team', { trainer: OTHER_TRAINER }],
    ['nobody', { coach: 'none' }],
    ['another gym', { in: foreignId }],
    ['the old address', { scope: 'all' }],
  ])('never asks for %s: the list opens on everybody', async (_, params) => {
    const shown = await render('trainer', params as Record<string, string>);
    expect(asked()[1]).toMatchObject({ filters: {} });
    expect(JSON.stringify([asked(), shown])).not.toContain(OTHER_TRAINER);
    expect(JSON.stringify([asked(), shown])).not.toContain(foreignId);
  });

  it('asks nothing of the owners, and loads no list of coaches', async () => {
    await render('trainer');
    expect(mocks.place).not.toHaveBeenCalled();
    expect(mocks.facets).not.toHaveBeenCalled();
    expect(mocks.gym).not.toHaveBeenCalled();
  });

  it.each([[null], ['denied'], ['invalid_input']])(
    'says the list could not be read when the answer is %s, never that nobody is there',
    async (answer) => {
      mocks.coachPlace.mockResolvedValue(answer);
      expect(await render('trainer')).toMatchObject({ start: null });
    },
  );

  it('refuses a gym the coach is not in', async () => {
    await expect(render('trainer', { workspace: foreignId })).rejects.toThrow(
      'notFound',
    );
    expect(mocks.coachPlace).not.toHaveBeenCalled();
  });

  /* A client has no staff role. */
  it.each(['sales', ''])('is not there for “%s”', async (role) => {
    await expect(render(role)).rejects.toThrow('notFound');
    expect(mocks.coachPlace).not.toHaveBeenCalled();
    expect(mocks.place).not.toHaveBeenCalled();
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
    expect(mocks.coachPlace).not.toHaveBeenCalled();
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
});
