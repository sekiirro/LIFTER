/* W01 condition (T02-C-frame): a coach's Deck lists exactly the coach's live gyms; a former gym, a foreign id and a
   deleted account give nothing; the gym's counts (loadOwnFacts / readOwnTalliesAction) give a coach nothing. */
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const client = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => client,
}));
vi.mock('../../../lib/workspaces/look.server', () => ({
  loadWorkspaceBrand: async (id: string) => ({ color: `#${id}` }),
}));
const tallies = vi.hoisted(() => vi.fn(async () => ({ a: { unread: 9 } })));
vi.mock('../../../lib/priorities/tally.server', () => ({
  readTallies: tallies,
}));
const actor = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../../lib/auth/actor', () => ({
  requireActor: async () => actor.current,
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}));

import {
  findOwnWorkspaces,
  loadOwnFacts,
  loadOwnWorkspaces,
  resolveOwnWorkspace,
} from '../../../lib/workspaces/own.server';
import { readOwnTalliesAction } from '../../../app/(app)/wo-deck-actions';
import type { Actor } from '../../../lib/auth/authorize';

/* Two live gyms; a third (former) is not among activeWorkspaceIds, as lib/auth/actor.ts builds them. */
const coach = {
  userId: 'c',
  role: 'trainer',
  activeWorkspaceIds: ['a', 'b'],
} as unknown as Actor;
const rowsOf = (ids: string[]) =>
  ids.map((id) => ({ id, name: `G-${id}`, created_at: null }));
const answer = (data: unknown) => {
  const chain: Record<string, unknown> = {};
  for (const f of ['select', 'in', 'is', 'order', 'eq', 'ilike', 'limit'])
    chain[f] = vi.fn(() => chain);
  chain.maybeSingle = vi.fn(async () => ({ data, error: null }));
  chain.then = (done: (x: unknown) => void) => done({ data, error: null });
  client.from.mockReturnValue(chain);
  return chain;
};
beforeEach(() => vi.clearAllMocks());

it('a coach of two gyms gets exactly those two, asked by their ids only', async () => {
  const chain = answer(rowsOf(['a', 'b']));
  const got = await loadOwnWorkspaces(coach, ['former', 'foreign'], 'x');
  expect(chain.in).toHaveBeenCalledWith('id', ['a', 'b']);
  expect(got?.items.map((w) => w.id)).toEqual(['a', 'b']);
  expect(got?.total).toBe(2);
  await findOwnWorkspaces(coach, 'G', 'x');
  expect(chain.in).toHaveBeenLastCalledWith('id', ['a', 'b']);
});

it('a former gym, a foreign id and a deleted account give nothing, without asking the database', async () => {
  expect(await resolveOwnWorkspace(coach, 'former', 'x')).toBe('missing');
  expect(await resolveOwnWorkspace(coach, 'foreign', 'x')).toBe('missing');
  const gone = { ...coach, deleted: true } as Actor;
  expect(await resolveOwnWorkspace(gone, 'a', 'x')).toBe('missing');
  expect(await findOwnWorkspaces(gone, 'G', 'x')).toEqual([]);
  expect(await loadOwnWorkspaces(gone, ['a'], 'x')).toEqual({
    items: [],
    total: 0,
  });
  expect(client.from).not.toHaveBeenCalled();
});

it("a coach's own gym resolves with its look", async () => {
  answer(rowsOf(['b'])[0]);
  expect(await resolveOwnWorkspace(coach, 'b', 'x')).toMatchObject({
    id: 'b',
    look: { color: '#b' },
  });
});

it("the gym's counts are never a coach's: loadOwnFacts and readOwnTalliesAction give nothing", async () => {
  expect((await loadOwnFacts(coach, [{ id: 'a' }, { id: 'b' }])).tally).toEqual(
    {},
  );
  actor.current = coach;
  expect(await readOwnTalliesAction(['a', 'b'])).toEqual({});
  expect(tallies).not.toHaveBeenCalled();
});
