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
import { readTallies } from '../../../lib/priorities/tally.server';
import { ownerPlan } from '../../../components/po/deck/ownerPlan';
import type { Actor } from '../../../lib/auth/authorize';

const owner = {
  userId: 'u',
  role: 'workspace_owner',
  activeWorkspaceIds: ['a', 'b'],
} as unknown as Actor;
const page = (items: { kind: string }[], next: object | null, unread = 3) => ({
  data: {
    status: 'ok',
    items,
    unread_count: unread,
    next_cursor: next
      ? Buffer.from(JSON.stringify(next)).toString('base64url')
      : null,
  },
  error: null,
});
beforeEach(() => vi.clearAllMocks());

describe("an owner's workspaces", () => {
  it('never asks the database about one that is not theirs now', async () => {
    expect(await resolveOwnWorkspace(owner, 'c', 'x')).toBe('missing');
    for (const role of ['trainer', 'sales', 'platform_owner', null]) {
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
  it('is counted over every page, and only for own workspaces', async () => {
    client.rpc.mockImplementation(
      async (_: string, ask: { p_workspace_id: string; p_cursor: unknown }) =>
        ask.p_workspace_id === 'b'
          ? { data: null, error: new Error('down') }
          : ask.p_cursor
            ? page([{ kind: 'payment' }], null)
            : page([{ kind: 'approval' }, { kind: 'review' }], { at: 1 }),
    );
    const { tally } = await loadOwnFacts(
      owner,
      ['a', 'b', 'c'].map((id) => ({ id })),
    );
    /* One that could not be read is left out: it shows no number, not a zero. */
    expect(tally).toEqual({
      a: { unread: 3, kinds: { approval: 1, review: 1, payment: 1 } },
    });
    expect(client.rpc.mock.calls.map((c) => c[1].p_workspace_id)).not.toContain(
      'c',
    );
  });

  it('gives no number rather than one that is too small', async () => {
    client.rpc.mockResolvedValue(page([{ kind: 'approval' }], { at: 1 }));
    expect(await readTallies(['a'])).toEqual({});
  });

  it('shows the exact number even when not every item is here', () => {
    const tally = {
      a: { unread: 9, kinds: { approval: 70, review: 40, payment: 2, odd: 5 } },
    };
    expect(ownerPlan.count('priorities', [], 'a', tally)).toBe(72);
    expect(ownerPlan.count('approvals', [], 'a', tally)).toBe(70);
    expect(ownerPlan.count('followups', [], 'a', tally)).toBe(0);
    expect(ownerPlan.count('priorities', [], 'b', tally)).toBe(0);
    expect(ownerPlan.waits([], tally).get('a')).toEqual({ n: 72 });
  });
});
