import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('../../lib/supabase/server', () => ({}));
vi.mock('../../lib/auth/actor', () => ({}));

import type { Actor } from '../../lib/auth/authorize';
import {
  placeFrom,
  readListFacts,
  readListPlace,
} from '../../lib/client-directory/owner-list.server';
import { countsFrom, startsFrom } from '../../lib/client-directory/page-starts';
import { loadOwnerRecord } from '../../lib/client-record/load';
import {
  answer,
  pageOf,
  placeOf,
} from '../../components/po/clients/showcase/server';

const MINE = '10000000-0000-4000-8000-000000000002',
  OTHER = '10000000-0000-4000-8000-000000000001';
const who = (role: string, ws: string[] = [MINE]) =>
  ({
    userId: '30000000-0000-4000-8000-000000000001',
    role,
    activeWorkspaceIds: ws,
    deleted: false,
  }) as unknown as Actor;
const q = {
  searchTokens: [],
  filters: {},
  sort: { field: 'urgency', direction: 'asc' } as const,
};
const people = answer(
  ['helio'],
  { search_tokens: [], ...q, page: { limit: 15, cursor: null } } as never,
  new Set(),
);
const reply = (client: string | null, page: number | null) => {
  const place = placeOf(people, 'urgency', client, () => undefined),
    at = place.position ? Math.floor((place.position - 1) / 15) : (page ?? 0);
  return {
    status: 'ok',
    ...place,
    me: place.me && { ...place.me, code: 'ABCD2345' },
    page: at,
    start: at ? place.cursors[at - 1] : null,
    after: place.cursors[at] ?? null,
    clients: pageOf(people, {
      ...q,
      page: { limit: 15, cursor: [null, ...place.cursors][at]! },
    } as never).rows,
  };
};
const session = () => {
  const rpc = vi.fn(async (name: string, a: Record<string, unknown>) =>
    name.endsWith('_place')
      ? {
          data: reply(a.p_client as string | null, a.p_page as number | null),
          error: null,
        }
      : {
          data: {
            status: 'ok',
            today: '2026-12-29',
            now: '2026-12-29T00:00:00Z',
            rows: [],
          },
          error: null,
        },
  );
  return { rpc };
};

describe('the door each owner asks through', () => {
  it('sends a gym owner to their own gym and the Platform Owner over all', async () => {
    const s = session();
    const got = await readListPlace(
      s,
      who('workspace_owner'),
      MINE,
      q,
      null,
      0,
    );
    expect(got).toMatchObject({ total: 1200, opened: { page: 0 } });
    expect(got!.opened!.rows).toHaveLength(15);
    expect(s.rpc.mock.calls[0]![0]).toBe('wo_client_place');
    expect(s.rpc.mock.calls[0]![1].p_workspace_id).toBe(MINE);
    await readListPlace(s, who('platform_owner', []), MINE, q);
    expect(s.rpc.mock.calls[1]![0]).toBe('po_client_place');
  });

  it('asks nothing for a trainer, a stranger, another gym or no gym', async () => {
    const s = session();
    for (const [actor, ws] of [
      [who('trainer'), MINE],
      [who('sales'), MINE],
      [null, MINE],
      [who('workspace_owner'), OTHER],
      [who('workspace_owner'), null],
      [{ ...who('workspace_owner'), deleted: true } as Actor, MINE],
    ] as const) {
      expect(await readListPlace(s, actor, ws, q)).toBeNull();
      expect(await readListFacts(s, actor, ws, [people[0]!.id])).toBeNull();
    }
    expect(s.rpc).not.toHaveBeenCalled();
  });

  it('never shows a list with somebody missing', () => {
    const good = reply(null, 0);
    expect(placeFrom(good)).not.toBeNull();
    expect(
      placeFrom({ ...good, clients: [...good.clients, { clientId: 'x' }] }),
    ).toBeNull();
    expect(placeFrom({ status: 'invalid_input' })).toBeNull();
  });
});

describe("a gym owner's client, in the list they came from", () => {
  it('finds number 1,000 in one read, with who stands beside them over a page end', async () => {
    const s = session(),
      i = 989;
    const got = await loadOwnerRecord(
      s,
      who('workspace_owner'),
      MINE,
      people[i]!.id,
      `workspace=${MINE}`,
      async () => ({}),
    );
    expect(got).toMatchObject({
      status: 'ok',
      position: i + 1,
      total: 1200,
      clientCode: 'ABCD2345',
      prev: { clientId: people[i - 1]!.id },
      next: { clientId: people[i + 1]!.id },
    });
    expect(got.status === 'ok' && got.row.clientId).toBe(people[i]!.id);
    expect(s.rpc).toHaveBeenCalledTimes(1);
  });
});

describe('where the pages begin', () => {
  it('knows this page and the next, keeps what it knew, and leaves the rest open', () => {
    const at = startsFrom(
      { total: 1200, page: 5, start: 'five', after: 'six' },
      [null, 'one', 'two'],
    );
    expect(at).toHaveLength(80);
    expect(at.slice(0, 8)).toEqual([
      null,
      'one',
      'two',
      undefined,
      undefined,
      'five',
      'six',
      undefined,
    ]);
    expect(startsFrom({ total: 0, page: 0, start: null, after: null })).toEqual(
      [null],
    );
    expect(countsFrom(31)).toEqual([15, 15, 1]);
    expect(countsFrom(0)).toEqual([0]);
  });
});
