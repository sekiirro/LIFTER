// /forms and /studio/forms: one loader, redirect for trainers, role gating, workspace isolation.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FormsStaffPage from '../../../app/(app)/(gated)/forms/page';
import TrainerFormsStudioPage from '../../../app/(app)/(gated)/studio/forms/page';

const mocks = vi.hoisted(() => ({
  actor: {} as { role: string; activeWorkspaceIds: string[] },
  rows: [] as { id: string; name: string }[],
  scoped: undefined as string[] | undefined,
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
vi.mock('../../../components/tp/forms-studio/LiveFormsStudio', () => ({
  LiveFormsStudio: () => null,
}));

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const FOREIGN = '33333333-3333-4333-8333-333333333333';

const as = (role: string, activeWorkspaceIds = [A, B]) => {
  mocks.actor = { role, activeWorkspaceIds };
};
type Query = { workspace?: string | string[]; tab?: string };
const owners = async (query: Query = {}) =>
  (await FormsStaffPage({ searchParams: Promise.resolve(query) })).props;
const trainer = async (query: Query = {}) =>
  (await TrainerFormsStudioPage({ searchParams: Promise.resolve(query) }))
    .props;

describe('forms routes', () => {
  beforeEach(() => {
    mocks.scoped = undefined;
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
  ])('sends a trainer from /forms %o to %s', async (query, target) => {
    as('trainer');
    await expect(owners(query)).rejects.toThrow(`REDIRECT ${target}`);
  });

  it('gives a workspace owner their own workspaces only, with the switcher', async () => {
    as('workspace_owner');
    const props = await owners({ workspace: B });
    expect(props).toMatchObject({
      role: 'wo',
      workspaceId: B,
      basePath: '/forms',
    });
    expect(props.workspaces.map((w: { id: string }) => w.id)).toEqual([A, B]);
  });

  it('gives the platform owner every workspace', async () => {
    as('platform_owner', []);
    const props = await owners();
    expect(props).toMatchObject({ role: 'po', workspaceId: A });
    expect(props.workspaces).toHaveLength(3);
  });

  it('serves a trainer the same studio scoped to their workspaces', async () => {
    as('trainer', [B]);
    expect(await trainer()).toMatchObject({
      role: 'trainer',
      workspaceId: B,
      basePath: '/studio/forms',
      workspaces: undefined,
    });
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
