import { describe, expect, it, vi } from 'vitest';
import type { Actor } from '../../lib/auth/authorize';
import {
  ensureRequestedWorkspace,
  escapeIlikePattern,
  loadSwitchableWorkspaces,
  resolveSingleWorkspace,
  type NamedWorkspace,
  type WorkspaceClient,
} from '../../lib/workspaces/switcher';

const CAIRO_ID = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const FOREIGN_ID = '11111111-1111-4111-8111-111111111111';
const OWNED_ID = '22222222-2222-4222-8222-222222222222';

const po: Actor = {
  userId: 'po-user',
  role: 'platform_owner',
  activeWorkspaceIds: [],
};
const wo: Actor = {
  userId: 'wo-user',
  role: 'workspace_owner',
  activeWorkspaceIds: [OWNED_ID],
};
const trainer: Actor = {
  userId: 'tr-user',
  role: 'trainer',
  activeWorkspaceIds: [OWNED_ID],
};

function createFakeWorkspaceClient(rows: NamedWorkspace[]): WorkspaceClient {
  return {
    from() {
      let filtered = [...rows];
      const chain = {
        in(_column: string, values: string[]) {
          const set = new Set(values);
          filtered = filtered.filter((row) => set.has(row.id));
          return chain;
        },
        ilike(_column: string, pattern: string) {
          const needle = pattern
            .replace(/^%|%$/g, '')
            .replace(/\\([%_\\])/g, '$1')
            .toLowerCase();
          filtered = filtered.filter((row) =>
            row.name.toLowerCase().includes(needle),
          );
          return chain;
        },
        is(column: string, value: null) {
          if (column === 'archived_at' && value === null)
            filtered = filtered.filter((row) => row.archived_at == null);
          return chain;
        },
        eq(_column: string, value: string) {
          const match = filtered.find((row) => row.id === value) ?? null;
          return {
            maybeSingle: async () => ({ data: match, error: null }),
          };
        },
        order() {
          filtered.sort((a, b) => a.name.localeCompare(b.name));
          return chain;
        },
        async range(from: number, to: number) {
          return { data: filtered.slice(from, to + 1), error: null };
        },
      };
      return {
        select: () => chain,
      };
    },
  };
}

describe('PO workspace switcher searchable/paginated source', () => {
  const dataset: NamedWorkspace[] = [
    ...Array.from({ length: 1200 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      name: `Alpha Gym ${String(index + 1).padStart(4, '0')}`,
    })),
    { id: CAIRO_ID, name: 'P9 Cairo Studio' },
    { id: OWNED_ID, name: 'Iron Gym' },
    { id: FOREIGN_ID, name: 'Alex Gym' },
    {
      id: '00000000-0000-4000-8000-000000000999',
      name: 'Archived Gym',
      archived_at: '2026-12-15T00:00:00Z',
    },
  ];

  it('paginates PO workspaces past 1,000 rows and makes Cairo reachable by search', async () => {
    const client = createFakeWorkspaceClient(dataset);
    const firstPage = await loadSwitchableWorkspaces(client, po, {
      limit: 50,
      offset: 0,
      ironGymLabel: 'Iron Gym (AR)',
    });
    expect(firstPage).toMatchObject({
      status: 'ok',
      hasMore: true,
      nextOffset: 50,
    });
    if (firstPage.status !== 'ok') return;
    expect(firstPage.items).toHaveLength(50);

    const latePage = await loadSwitchableWorkspaces(client, po, {
      limit: 50,
      offset: 1200,
    });
    expect(latePage).toMatchObject({ status: 'ok', hasMore: false });
    if (latePage.status !== 'ok') return;
    expect(latePage.items.some((item) => item.id === CAIRO_ID)).toBe(true);

    const searched = await loadSwitchableWorkspaces(client, po, {
      search: 'Cairo',
      limit: 50,
      offset: 0,
    });
    expect(searched).toEqual({
      status: 'ok',
      items: [{ id: CAIRO_ID, label: 'P9 Cairo Studio' }],
      hasMore: false,
      nextOffset: null,
    });
  });

  it('keeps non-PO workspaces scoped to activeWorkspaceIds and denies non-owner roles', async () => {
    const client = createFakeWorkspaceClient(dataset);
    const woPage = await loadSwitchableWorkspaces(client, wo, {
      ironGymLabel: 'Localized Iron Gym',
    });
    expect(woPage).toEqual({
      status: 'ok',
      items: [{ id: OWNED_ID, label: 'Localized Iron Gym' }],
      hasMore: false,
      nextOffset: null,
    });

    await expect(loadSwitchableWorkspaces(client, trainer)).resolves.toEqual({
      status: 'not_permitted',
    });
  });

  it('resolves an explicit PO workspace past 1,000 rows without widening WO foreign scope', async () => {
    const client = createFakeWorkspaceClient(dataset);
    const firstThousand = dataset.slice(0, 1000);

    await expect(resolveSingleWorkspace(client, po, CAIRO_ID)).resolves.toEqual(
      { id: CAIRO_ID, name: 'P9 Cairo Studio' },
    );
    await expect(
      resolveSingleWorkspace(client, wo, FOREIGN_ID),
    ).resolves.toBeNull();

    const poMerged = await ensureRequestedWorkspace(
      client,
      po,
      firstThousand,
      CAIRO_ID,
    );
    expect(poMerged[0]).toEqual({ id: CAIRO_ID, name: 'P9 Cairo Studio' });

    const woMerged = await ensureRequestedWorkspace(
      client,
      wo,
      [{ id: OWNED_ID, name: 'Iron Gym' }],
      FOREIGN_ID,
    );
    expect(woMerged.some((item) => item.id === FOREIGN_ID)).toBe(false);
  });

  it('escapes SQL LIKE wildcards and rejects invalid paging bounds', async () => {
    expect(escapeIlikePattern('100%_test\\gym')).toBe('100\\%\\_test\\\\gym');
    const client = createFakeWorkspaceClient(dataset);
    const spy = vi.spyOn(client, 'from');
    await expect(
      loadSwitchableWorkspaces(client, po, { offset: -1 }),
    ).resolves.toEqual({ status: 'invalid_input' });
    await expect(
      loadSwitchableWorkspaces(client, po, { limit: 250 }),
    ).resolves.toEqual({ status: 'invalid_input' });
    expect(spy).not.toHaveBeenCalled();
  });
});
