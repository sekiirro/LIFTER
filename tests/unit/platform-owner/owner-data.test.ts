import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const client = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../../../lib/supabase/server', () => ({
  createSessionClient: async () => client,
}));
vi.mock('../../../lib/workspaces/look.server', () => ({
  loadWorkspaceBrand: async (id: string) => ({ color: `#${id}` }),
}));

import {
  findOwnWorkspaces,
  loadOwnFacts,
  loadOwnWorkspaces,
  resolveOwnWorkspace,
} from '../../../lib/workspaces/own.server';
import { ownerPlan } from '../../../components/po/deck/ownerPlan';
import type { Actor } from '../../../lib/auth/authorize';

const owner = {
  userId: 'u',
  role: 'workspace_owner',
  activeWorkspaceIds: ['a', 'b'],
} as unknown as Actor;
beforeEach(() => vi.clearAllMocks());

describe("an owner's workspaces", () => {
  it('never asks the database about one that is not theirs now', async () => {
    expect(await resolveOwnWorkspace(owner, 'c', 'x')).toBe('missing');
    /* A coach's own gyms come through belongs() (tp-deck-workspaces.test.ts); a gym's counts never do. */
    expect(
      (
        await loadOwnFacts({ ...owner, role: 'trainer' } as Actor, [
          { id: 'a' },
          { id: 'b' },
        ])
      ).tally,
    ).toEqual({});
    for (const role of ['sales', 'platform_owner', null]) {
      const other = { ...owner, role } as Actor;
      expect(await resolveOwnWorkspace(other, 'a', 'x')).toBe('missing');
      expect(await findOwnWorkspaces(other, 'a', 'x')).toEqual([]);
      expect(await loadOwnWorkspaces(other, ['a'], 'x')).toEqual({
        items: [],
        total: 0,
      });
      expect((await loadOwnFacts(other, [{ id: 'a' }])).tally).toEqual({});
    }
    expect(client.from).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
  });

  it('come with their own look, and the first by name is where one starts', async () => {
    const rows = Array.from({ length: 14 }, (_, i) => ({
      id: `w${i}`,
      name: `G${i}`,
      created_at: null,
    }));
    const chain: Record<string, unknown> = {};
    for (const f of ['select', 'in', 'is', 'order'])
      chain[f] = vi.fn(() => chain);
    chain.then = (done: (x: unknown) => void) =>
      done({ data: rows, error: null });
    client.from.mockReturnValue(chain);
    const got = await loadOwnWorkspaces(owner, ['w13'], 'x');
    expect(chain.in).toHaveBeenCalledWith('id', ['a', 'b']);
    expect(got).toMatchObject({ total: 14, home: 'w0' });
    /* Twelve, and the one the address names. */
    expect(got!.items.map((w) => w.id)).toEqual([
      ...rows.slice(0, 12).map((r) => r.id),
      'w13',
    ]);
    expect(got!.items[3]!.look).toEqual({ color: '#w3' });
  });
});

describe('what waits', () => {
  it('is counted by the database, and only for own workspaces', async () => {
    client.rpc.mockImplementation(
      async (_: string, ask: { p_workspace_id: string }) =>
        ask.p_workspace_id === 'b'
          ? { data: null, error: new Error('down') }
          : {
              data: {
                status: 'ok',
                unread_count: 3,
                kind_counts: { approval: 70, odd: 'x' },
              },
              error: null,
            },
    );
    const { tally } = await loadOwnFacts(
      owner,
      ['a', 'b', 'c'].map((id) => ({ id })),
    );
    /* One that could not be read is left out: it shows no number, not a zero. */
    expect(tally).toEqual({ a: { unread: 3, kinds: { approval: 70 } } });
    expect(client.rpc.mock.calls.map((c) => c[0])).toEqual([
      'read_priorities_summary',
      'read_priorities_summary',
    ]);
    expect(client.rpc.mock.calls.map((c) => c[1].p_workspace_id)).not.toContain(
      'c',
    );
  });

  it('shows the exact number even when not every item is here', () => {
    const tally = {
      a: {
        unread: 9,
        kinds: {
          approval: 70,
          review: 40,
          payment: 2,
          /* The feed names an expiry twice: as a notice, and by how close it is. */
          notice: 3,
          exp_soon: 1,
          expired: 2,
        },
      },
    };
    expect(ownerPlan.count('priorities', [], 'a', tally)).toBe(75);
    expect(ownerPlan.count('approvals', [], 'a', tally)).toBe(70);
    expect(ownerPlan.count('followups', [], 'a', tally)).toBe(0);
    expect(ownerPlan.count('priorities', [], 'b', tally)).toBe(0);
    expect(ownerPlan.waits([], tally).get('a')).toEqual({ n: 75 });
  });
});

describe('what waits for the owner', () => {
  const kinds = { approval: 5, replacement: 1, notice: 3, plan: 9, payment: 0 };
  it("is the database's own answer when it gives one: ended subscriptions and other coaches' work are not in it", () => {
    const tally = {
      a: { unread: 18, kinds, yours: { approval: 5, review: 2, plan: 1 } },
      b: { unread: 4, kinds, yours: {} },
    };
    const waits = ownerPlan.waits([], tally);
    expect(waits.get('a')).toEqual({ n: 8 });
    expect(waits.has('b')).toBe(false);
    const n = (key: Parameters<typeof ownerPlan.count>[0], ws = 'a') =>
      ownerPlan.count(key, [], ws, tally);
    expect([n('priorities'), n('approvals'), n('payments')]).toEqual([8, 5, 0]);
    expect([n('followups'), n('clients'), n('priorities', 'b')]).toEqual([
      2, 0, 0,
    ]);
  });
  it('is counted by kind until the database gives one', () => {
    const tally = { a: { unread: 18, kinds } };
    expect(ownerPlan.waits([], tally).get('a')).toEqual({ n: 9 });
  });
  it('is read for other gyms too, and an empty answer stays an answer', async () => {
    client.rpc.mockImplementation(
      async (_: string, a: { p_workspace_id: string }) => ({
        data: {
          status: 'ok',
          unread_count: 1,
          kind_counts: kinds,
          ...(a.p_workspace_id === 'a' ? { owner_kind_counts: {} } : {}),
        },
        error: null,
      }),
    );
    const { tally } = await loadOwnFacts(owner, [{ id: 'a' }, { id: 'b' }]);
    expect(tally?.a?.yours).toEqual({});
    expect(tally?.b).not.toHaveProperty('yours');
  });
});
