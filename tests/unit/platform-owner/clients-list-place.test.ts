import { describe, expect, it } from 'vitest';
import { goneFrom } from '../../../components/po/clients/back';
import {
  answer,
  pageFor,
  pageOf,
  placeOf,
  type Asked,
} from '../../../components/po/clients/showcase/server';
import {
  backToList,
  readListAddress,
  writeListAddress,
} from '../../../lib/client-directory/list-address';
import { DEFAULT_SORT } from '../../../lib/client-directory/table-model';

const ID = '20000000-0000-4000-8000-000000200017',
  WS = '10000000-0000-4000-8000-000000000002';
const read = (href: string) => {
  const q: Record<string, string[]> = {};
  for (const [k, v] of new URL(href, 'http://x').searchParams)
    (q[k] ??= []).push(v);
  return q;
};
const place = (position: number | null, total = 1200) => ({
  total,
  position,
  me: { name: 'Mariam Adel', life: 'active' },
  prev: null,
  next: null,
  cursors: [],
});

describe('the way back from a client to the list', () => {
  const list = `workspace=${WS}&q=mariam&is=expiring&within=168&page=2`;
  it('brings the whole list and who was on the screen last', () => {
    const q = read(backToList(list, WS, ID)),
      a = readListAddress(q);
    expect(q.workspace).toEqual([WS]);
    expect(a).toMatchObject({
      tokens: ['mariam'],
      within: 168,
      page: 1,
      at: ID,
    });
    expect(a.filters.status).toEqual(['expiring']);
  });
  it('opens the gym when nobody came from a list', () =>
    expect(read(backToList('', WS, ID))).toEqual({
      workspace: [WS],
      at: [ID],
    }));
  it('never writes the client back into the address', () => {
    const on = new URLSearchParams(`workspace=${WS}&at=${ID}&status=expiring`),
      a = readListAddress({ at: ID, status: 'expiring', within: '168' });
    expect(writeListAddress(on, a, DEFAULT_SORT).toString()).toBe(
      `workspace=${WS}&is=expiring&within=168`,
    );
  });
  it('takes no other value for a client', () =>
    expect(readListAddress({ at: 'me' }).at).toBeUndefined());
  it('opens the page they stand on today, not the one they were opened from', () => {
    const a = readListAddress({ at: ID, page: '2' });
    expect(pageFor(a, place(31), 80)).toBe(2);
    expect(pageFor(a, place(30), 80)).toBe(1);
    expect(goneFrom(a, place(31), WS)).toBeNull();
  });
  it('keeps the page and says who, when they left the list', () => {
    const a = readListAddress({ at: ID, page: '2' });
    expect(pageFor(a, place(null), 80)).toBe(1);
    expect(goneFrom(a, place(null), WS)).toEqual({
      id: ID,
      name: 'Mariam Adel',
      ws: WS,
    });
  });
  it('opens the last page when the list got shorter', () =>
    expect(pageFor(readListAddress({ page: '9' }), place(null, 40), 3)).toBe(
      2,
    ));
});

describe('the invented list pages like the real one', () => {
  for (const direction of ['asc', 'desc'] as const)
    it(`shows each of 1,200 people once, ${direction}`, () => {
      const q: Asked = {
          searchTokens: [],
          filters: { workspaceIds: [WS] },
          sort: { field: 'urgency', direction },
        },
        all = answer(['helio'], q, new Set()),
        seen: string[] = [];
      for (let cursor: string | null = null, i = 0; i < 100; i++) {
        const page = pageOf(all, { ...q, page: { limit: 15, cursor } });
        seen.push(...page.rows.map((r) => r.clientId));
        cursor = page.nextCursor;
        if (!cursor) break;
      }
      expect(seen).toHaveLength(1200);
      expect(new Set(seen).size).toBe(1200);
      expect(placeOf(all, 'urgency', seen[15]!, () => undefined).position).toBe(
        16,
      );
    });
});
