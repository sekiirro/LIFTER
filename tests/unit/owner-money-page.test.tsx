import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import type { Actor } from '../../lib/auth/authorize';

const mock = vi.hoisted(() => ({
  actor: vi.fn(),
  rpc: vi.fn(),
  live: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../lib/auth/actor', () => ({ requireActor: mock.actor }));
vi.mock('../../lib/supabase/server', () => ({
  createSessionClient: async () => ({ rpc: mock.rpc }),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'en' }) }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => '/reports',
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (to: string) => {
    throw new Error(`to ${to}`);
  },
}));
vi.mock('../../components/money/LiveMoney', () => ({ LiveMoney: mock.live }));

import ReportsPage from '../../app/(app)/(gated)/(finance)/reports/page';
import PaymentPage from '../../app/(app)/(gated)/(finance)/payments/[subscriptionId]/page';
import { stateWords } from '../../components/system-states/words';
import { OwnerMoney } from '../../components/money/OwnerMoney';

const own = '11111111-1111-4111-8111-111111111111';
const foreign = '22222222-2222-4222-8222-222222222222';
const owner = {
  userId: own,
  role: 'workspace_owner',
  activeWorkspaceIds: [own],
} as unknown as Actor;
const month = (name = '2026-12') => ({
  status: 'ok',
  today: '2026-12-29',
  month: name,
  up_to: 29,
  length: 31,
  packs: [],
  cells: [],
  backs: [],
  unrated: [],
  before: null,
});
const open = {
  status: 'ok',
  today: '2026-12-29',
  kinds: {},
  week: [],
  rows: [],
};
const answers = (a: Record<string, unknown>) =>
  mock.rpc.mockImplementation(async (name: string, args: unknown) => ({
    data:
      typeof a[name] === 'function'
        ? (a[name] as (x: unknown) => unknown)(args)
        : a[name],
    error: null,
  }));
const draw = async (query: Record<string, string | string[]>) =>
  (
    (await OwnerMoney({ actor: owner, query, page: 'money' })) as ReactElement<{
      ws: string;
      first: { month: { month: string } } | null;
    }>
  ).props;

beforeEach(() => {
  vi.resetAllMocks();
  answers({ wo_money_month: month(), wo_money_open: open });
});

describe('who gets a gym’s Money', () => {
  it.each(['sales', 'trainer', null])(
    'denies %s before anything is read',
    async (role) => {
      mock.actor.mockResolvedValue({ ...owner, role });
      const html = renderToStaticMarkup(
        await ReportsPage({ searchParams: Promise.resolve({}) }),
      );
      expect(html).toContain(stateWords.ar.closed.title);
      expect(mock.rpc).not.toHaveBeenCalled();
    },
  );
  it('leaves the platform owner to the layout, which draws the platform’s Money', async () => {
    mock.actor.mockResolvedValue({ ...owner, role: 'platform_owner' });
    expect(await ReportsPage({ searchParams: Promise.resolve({}) })).toBeNull();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it.each([
    { workspace: foreign },
    { workspace: 'all' },
    { workspace: [own, own] },
  ])('has no gym but their own: %o', async (query) => {
    await expect(draw(query)).rejects.toThrow('NEXT_NOT_FOUND');
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});

describe('what arrives with the page', () => {
  it('is one month and what is open, in one gym', async () => {
    expect(await draw({ workspace: own, month: '2026-11' })).toMatchObject({
      ws: own,
      first: { today: '2026-12-29' },
    });
    expect(mock.rpc.mock.calls).toEqual([
      ['wo_money_month', { p_workspace: own, p_month: '2026-11-01' }],
      ['wo_money_open', { p_workspace: own }],
    ]);
  });
  it('is this month when an old link asks for one that can’t be shown', async () => {
    answers({
      wo_money_month: (x: { p_month?: string }) =>
        x.p_month ? { status: 'invalid_input' } : month(),
      wo_money_open: open,
    });
    const late = await draw({ workspace: own, month: '2020-01' });
    expect(late.first?.month.month).toBe('2026-12');
  });
  it.each([
    ['the month', { wo_money_month: null, wo_money_open: open }],
    ['what is open', { wo_money_month: month(), wo_money_open: null }],
  ])(
    'says it failed when %s didn’t answer, and never shows zero',
    async (_, a) => {
      answers(a);
      expect((await draw({ workspace: own })).first).toBeNull();
    },
  );
});

it('opens an old link to one client’s payments on the new page', async () => {
  mock.actor.mockResolvedValue(owner);
  await expect(
    PaymentPage({
      params: Promise.resolve({ subscriptionId: foreign }),
      searchParams: Promise.resolve({ workspace: own }),
    } as never),
  ).rejects.toThrow(`to /payments?workspace=${own}&who=${foreign}`);
});
