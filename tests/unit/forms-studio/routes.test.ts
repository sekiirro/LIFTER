// /forms and /studio/forms: one loader, redirect for trainers, role gating, workspace isolation.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FormsStaffPage from '../../../app/(app)/(gated)/forms/page';
import TrainerFormsStudioPage from '../../../app/(app)/(gated)/studio/forms/page';
import { LiveStudio } from '../../../components/forms-studio/live/LiveStudio';
import { MasterIntake } from '../../../components/forms-studio/master/MasterIntake';

const mocks = vi.hoisted(() => ({
  actor: {} as { role: string; activeWorkspaceIds: string[] },
  rows: [] as { id: string; name: string }[],
  scoped: undefined as string[] | undefined,
  read: [] as string[],
  answers: [] as unknown[],
  down: false,
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock('../../../lib/auth/actor', () => ({
  requireCachedActor: async () => mocks.actor,
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({
    from: () => {
      const query = {
        select: () => query,
        order: () => query,
        in: (_column: string, ids: string[]) => {
          mocks.scoped = ids;
          return query;
        },
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
        then: (done: (value: unknown) => unknown) =>
          done({
            data: mocks.rows.filter(
              (row) => !mocks.scoped || mocks.scoped.includes(row.id),
            ),
            error: null,
          }),
      };
      return query;
    },
  }),
}));
vi.mock('../../../components/forms-studio/master/MasterIntake', () => ({
  MasterIntake: () => null,
}));
vi.mock('../../../components/forms-studio/live/LiveStudio', () => ({
  LiveStudio: () => null,
}));
vi.mock('../../../lib/forms-studio/studio.server', () => ({
  readStudio: async (_client: unknown, id: string) => {
    mocks.read.push(id);
    if (mocks.down) throw new Error('down');
    return { status: 'ok' };
  },
  readReplies: async (
    _client: unknown,
    _workspace: string,
    _form: string | null,
    at?: { answers?: boolean },
  ) => {
    mocks.answers.push(at?.answers);
    return { status: 'ok' };
  },
}));
vi.mock('../../../lib/client-portal/brand', () => ({
  readWorkspaceBrand: async () => null,
}));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const FOREIGN = '33333333-3333-4333-8333-333333333333';

const as = (role: string, activeWorkspaceIds = [A, B]) => {
  mocks.actor = { role, activeWorkspaceIds };
};
type Query = { workspace?: string | string[]; tab?: string; view?: string };
const page = (query: Query = {}) =>
  FormsStaffPage({ searchParams: Promise.resolve(query) });
const owners = async (query: Query = {}) => (await page(query)).props;
const trainer = async (query: Query = {}) =>
  (await TrainerFormsStudioPage({ searchParams: Promise.resolve(query) }))
    .props;

describe('forms routes', () => {
  beforeEach(() => {
    mocks.scoped = undefined;
    mocks.read = [];
    mocks.answers = [];
    mocks.down = false;
    mocks.rows = [
      { id: A, name: 'Alpha' },
      { id: B, name: 'Beta' },
      { id: FOREIGN, name: 'Other gym' },
    ];
  });

  it.each([
    [{}, '/studio/forms'],
    [{ workspace: B }, `/studio/forms?workspace=${B}`],
    [{ tab: 'rules' }, '/studio/forms?tab=rules'],
    [{ workspace: B, tab: 'rules' }, `/studio/forms?workspace=${B}&tab=rules`],
    [{ tab: 'other' }, '/studio/forms'],
    [{ view: 'replies' }, '/studio/forms?view=replies'],
  ])('sends a trainer from /forms %o to %s', async (query, target) => {
    as('trainer');
    await expect(owners(query)).rejects.toThrow(`REDIRECT ${target}`);
  });

  it.each([
    ['platform_owner', 'po'],
    ['workspace_owner', 'wo'],
    ['trainer', 'trainer'],
  ])('opens the new studio for a %s, on one workspace', async (role, as_) => {
    as(role);
    const props = await (role === 'trainer' ? trainer : owners)({
      workspace: B,
    });
    expect(props).toMatchObject({
      role: as_,
      workspaceId: B,
      first: { facts: { status: 'ok' }, replies: { status: 'ok' } },
    });
    expect(mocks.read).toEqual([B]);
    expect(props).not.toHaveProperty('workspaces');
  });

  it.each([
    [undefined, true],
    ['anything', true],
    ['edit', false],
    ['send', false],
    ['answers', false],
  ])(
    'asks what clients wrote only for the screen that shows it: view %s',
    async (view, answers) => {
      for (const role of ['platform_owner', 'workspace_owner', 'trainer']) {
        as(role);
        await (role === 'trainer' ? trainer : owners)({ workspace: B, view });
      }
      expect(mocks.answers).toEqual([answers, answers, answers]);
    },
  );

  it('opens with a way to try again when the forms could not be read', async () => {
    as('workspace_owner');
    mocks.down = true;
    expect((await owners({ workspace: A })).first.facts).toBeNull();
  });

  it('opens the master intake of the platform for its owner alone', async () => {
    as('platform_owner', []);
    const inside = await page({ workspace: A, tab: 'master' });
    expect(inside.type).toBe(MasterIntake);
    expect(inside.props).toEqual({ locale: 'ar', workspaceId: A });
    // It belongs to the platform, so its address needs no workspace, and an unknown one is still refused.
    expect((await page({ tab: 'master' })).type).toBe(MasterIntake);
    await expect(page({ workspace: 'bad', tab: 'master' })).rejects.toThrow(
      'NOT_FOUND',
    );
    as('workspace_owner');
    expect((await page({ workspace: A, tab: 'master' })).type).toBe(LiveStudio);
  });

  it('has one studio: an old address opens it too', async () => {
    as('workspace_owner');
    expect((await page({ workspace: B, view: 'legacy' })).type).toBe(
      LiveStudio,
    );
  });

  it('asks the platform owner for a workspace first, and opens any of them', async () => {
    as('platform_owner', []);
    expect(await owners()).toEqual({ page: 'forms' });
    expect(await owners({ workspace: FOREIGN })).toMatchObject({
      role: 'po',
      workspaceId: FOREIGN,
    });
  });

  it('serves a trainer the same studio, scoped to their workspaces', async () => {
    as('trainer', [B]);
    expect(await trainer()).toMatchObject({ role: 'trainer', workspaceId: B });
    expect(mocks.scoped).toEqual([B]);
  });

  it.each(['workspace_owner', 'trainer'])(
    'answers 404 to a %s asking for a foreign or malformed workspace',
    async (role) => {
      as(role);
      const page = role === 'trainer' ? trainer : owners;
      for (const workspace of [FOREIGN, 'bad', '', [A, B]])
        await expect(page({ workspace })).rejects.toThrow('NOT_FOUND');
    },
  );

  it('answers 404 without authoring rights, without workspaces, and to owners on the trainer route', async () => {
    as('sales');
    await expect(owners()).rejects.toThrow('NOT_FOUND');
    await expect(trainer()).rejects.toThrow('NOT_FOUND');
    as('workspace_owner', []);
    await expect(owners()).rejects.toThrow('NOT_FOUND');
    as('workspace_owner');
    await expect(trainer()).rejects.toThrow('NOT_FOUND');
  });
});
