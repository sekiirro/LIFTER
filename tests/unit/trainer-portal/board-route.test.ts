/* Who reads the leaderboard's page through which door. */
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  coach: vi.fn(),
  gym: vi.fn(),
  list: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../../../lib/auth/actor', () => ({ requireActor: mocks.actor }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => ({ value: 'en' }) }),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('404');
  },
  useRouter: () => ({}),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../../../lib/trainer-portal/coach-reads.server', () => ({
  readCoachRanking: mocks.coach,
}));
vi.mock('../../../lib/team/work.server', () => ({ readMonth: mocks.gym }));
vi.mock('../../../lib/leaderboard/service', () => ({
  readStaffFullWorkspaceLeaderboard: mocks.list,
}));
vi.mock('../../../lib/platform-owner/leaderboard.server', () => ({
  readLeaderboards: vi.fn(),
  readLedger: vi.fn(),
}));
vi.mock('../../../lib/platform-owner/workspace-studio-page.server', () => ({
  workspaceIsThere: vi.fn(),
}));
vi.mock('../../../lib/owner-operations/read', () => ({
  ownerContext: vi.fn(),
}));
vi.mock('../../../components/po/leaderboard/Live', () => ({
  LiveLeaderboard: () => null,
  LiveLeaderboards: () => null,
}));
vi.mock('../../../components/wo/coaches/Live', () => ({
  LiveBoard: () => null,
}));
vi.mock('../../../components/tp/board/CoachBoard', () => ({
  CoachBoard: () => null,
}));
vi.mock('../../../app/(app)/workspace-leaderboard/workspaces', async () => ({
  loadViewableWorkspaces: async () => [{ id: OWN, name: 'Own gym' }],
  selectWorkspace: (all: { id: string }[], asked?: string) =>
    asked === undefined ? all[0] : (all.find((w) => w.id === asked) ?? null),
}));

import Page from '../../../app/(app)/(gated)/workspace-leaderboard/page';

const OWN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const month = { status: 'ok', places: [] };
const open = async (role: string, query: Record<string, string> = {}) => {
  mocks.actor.mockResolvedValue({
    userId: 'me',
    role,
    activeWorkspaceIds: [OWN],
  });
  return (await Page({
    searchParams: Promise.resolve(query),
  })) as ReactElement<{
    children: ReactElement<{ ws: string; first: Promise<unknown> }>;
  }>;
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.coach.mockResolvedValue(month);
  mocks.list.mockResolvedValue({
    view: { status: 'empty' },
    fullAccess: false,
  });
});

describe('the leaderboard page', () => {
  it('a coach: their own door only, the newest month', async () => {
    const page = await open('trainer');
    expect(page.props.children.props.ws).toBe(OWN);
    expect(await page.props.children.props.first).toBe(month);
    expect(mocks.coach.mock.calls).toEqual([
      [OWN, { month: null, after: 0, limit: 60 }],
    ]);
    expect(mocks.gym).not.toHaveBeenCalled();
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it('a month of the address, and the newest where that one was not published', async () => {
    mocks.coach.mockResolvedValueOnce({ status: 'no_month', months: [] });
    const page = await open('trainer', { month: '2026-10' });
    expect(await page.props.children.props.first).toBe(month);
    expect(mocks.coach.mock.calls.map(([, q]) => q.month)).toEqual([
      '2026-10',
      null,
    ]);
  });
  it('an address that is no month asks for none', async () => {
    await open('trainer', { month: '2026-13' });
    expect(mocks.coach.mock.calls[0]![1].month).toBeNull();
  });
  it('another gym is not there', async () => {
    await expect(
      open('trainer', { workspace: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }),
    ).rejects.toThrow('404');
    expect(mocks.coach).not.toHaveBeenCalled();
  });
  it('sales keep the page they had', async () => {
    await open('sales');
    expect(mocks.list).toHaveBeenCalledOnce();
    expect(mocks.coach).not.toHaveBeenCalled();
  });
});
