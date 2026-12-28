import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
const actor = {
  userId: '55555555-5555-4555-8555-555555555555',
  role: 'platform_owner',
  activeWorkspaceIds: [],
};
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({
  requireActor: async () => actor,
  requireCachedActor: async () => actor,
  getActor: async () => actor,
}));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => ({
    from: m.from,
    rpc: m.rpc,
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'en' }) }),
  headers: async () => new Headers(),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const G = '../../../app/(app)/(gated)';
type PageModule = {
  default: (props: {
    searchParams: Promise<Record<string, string>>;
  }) => Promise<React.ReactElement>;
};
const PAGES: [string, () => Promise<unknown>][] = [
  ['registration approvals', () => import(`${G}/registration-approvals/page`)],
  ['registration links', () => import(`${G}/registration-links/page`)],
  ['packages', () => import(`${G}/packages/page`)],
  ['branding', () => import(`${G}/branding/page`)],
  ['theme studio', () => import(`${G}/studio/themes/page`)],
  ['forms', () => import(`${G}/forms/page`)],
  ['workout templates', () => import(`${G}/workout-templates/page`)],
  ['nutrition templates', () => import(`${G}/nutrition-templates/page`)],
];

describe('Platform Owner pages that work inside one workspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const rows = {
      data: [{ id: '00000000-0000-4000-8000-000000000001', name: 'First' }],
      error: null,
    };
    const chain: Record<string, unknown> = {
      then: (done: (v: unknown) => unknown) => Promise.resolve(rows).then(done),
    };
    for (const step of ['select', 'order', 'eq', 'in', 'is', 'limit', 'range'])
      chain[step] = () => chain;
    m.from.mockReturnValue(chain);
  });

  it.each(PAGES)(
    '%s asks which one, and reads no workspace’s records first',
    async (_, load) => {
      const { default: Page } = (await load()) as PageModule;
      const html = renderToStaticMarkup(
        await Page({ searchParams: Promise.resolve({}) }),
      );
      expect(html).toContain('dk-pick');
      expect(html).not.toContain('First');
      expect(m.rpc).not.toHaveBeenCalled();
      for (const [table] of m.from.mock.calls) expect(table).toBe('workspaces');
    },
    // The first one also loads what all of them share.
    30_000,
  );

  it.each([
    ['leaderboard', `${G}/workspace-leaderboard/page`],
    ['leaderboard review', `${G}/workspace-leaderboard/review/page`],
  ])(
    '%s opens on every workspace, and never swaps an unknown one for another',
    async (_, path) => {
      const { default: Page } = (await (path.includes('review')
        ? import(`${G}/workspace-leaderboard/review/page`)
        : import(`${G}/workspace-leaderboard/page`))) as PageModule;
      m.rpc.mockResolvedValue({ data: null, error: { code: 'x' } });
      const page = await Page({ searchParams: Promise.resolve({}) });
      expect(page.props).toHaveProperty('first');
      await (page.props as { first: Promise<unknown> }).first;
      expect(m.rpc.mock.calls.map(([name]) => name)).toEqual([
        'po_leaderboard_overview',
      ]);
      await expect(
        Page({ searchParams: Promise.resolve({ workspace: 'not-an-id' }) }),
      ).rejects.toThrow('404');
    },
    30_000,
  );

  it.each(['finalize', 'quality', 'report', 'strikes', 'check-ins'])(
    'workforce %s is Performance now, which asks for itself',
    async (page) => {
      const { default: Page } = (await import(
        `${G}/workforce/${page}/page`
      )) as PageModule;
      await expect(Page({ searchParams: Promise.resolve({}) })).rejects.toThrow(
        'REDIRECT /team?view=performance',
      );
      expect(m.rpc).not.toHaveBeenCalled();
    },
  );
});
