import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { clientContext, type Context } from './registration-approval-fixture';
import { sql } from './harness';

const db = sql();
let f: Context;

beforeAll(async () => {
  f = await clientContext();
});

afterAll(async () => {
  await db.end();
});

const rpcCalls = (client: Context['po']['client']) =>
  [
    client.rpc('po_platform_client_counts', {
      p_month_start: '2026-12-01',
      p_workspace_limit: 5,
      p_workspace_id: null,
      p_expiring_hours: 336,
    }),
    client.rpc('po_platform_workforce_rollup', { p_workspace_id: null }),
    client.rpc('po_platform_payment_queue', {
      p_status: 'overdue',
      p_workspace_id: null,
      p_limit: 2,
      p_cursor_due: null,
      p_cursor_id: null,
      p_horizon_days: 14,
    }),
    client.rpc('po_platform_client_directory', {
      p_search: `absent-${randomUUID()}`,
      p_workspace_id: null,
      p_trainer_id: null,
      p_unassigned: false,
      p_limit: 2,
      p_cursor_name: null,
      p_cursor_id: null,
    }),
  ] as const;

it('PO reads cross-workspace summaries and minimally scoped directory results', async () => {
  const [counts, workforce, overdue, directory] = await Promise.all(
    rpcCalls(f.po.client),
  );
  const upcoming = await f.po.client.rpc('po_platform_payment_queue', {
    p_status: 'upcoming',
    p_workspace_id: f.wsA.id,
    p_limit: 1,
    p_cursor_due: null,
    p_cursor_id: null,
    p_horizon_days: 14,
  });
  expect(counts.error).toBeNull();
  expect(counts.data).toMatchObject({ status: 'ok', expiring_hours: 336 });
  expect(counts.data.workspaces.length).toBeLessThanOrEqual(5);
  expect(counts.data.totals).toEqual(
    expect.objectContaining({
      active: expect.any(Number),
      frozen: expect.any(Number),
      expiring: expect.any(Number),
      expired: expect.any(Number),
      pending_approvals: expect.any(Number),
      new_clients: expect.any(Number),
    }),
  );
  expect(workforce.error).toBeNull();
  expect(workforce.data).toMatchObject({
    status: 'ok',
    trainers: expect.any(Number),
    sales: expect.any(Number),
  });
  expect(overdue.error).toBeNull();
  expect(overdue.data).toMatchObject({ status: 'ok', filter: 'overdue' });
  expect(Array.isArray(overdue.data.totals)).toBe(true);
  expect(upcoming.error).toBeNull();
  expect(upcoming.data).toMatchObject({ status: 'ok', filter: 'upcoming' });
  for (const total of upcoming.data.totals) {
    expect(total.currency).toEqual(expect.any(String));
    expect(total.count).toEqual(expect.any(Number));
    expect(total.amount_minor).toMatch(/^-?\d+$/);
  }
  if (upcoming.data.next_cursor) {
    const next = await f.po.client.rpc('po_platform_payment_queue', {
      p_status: 'upcoming',
      p_workspace_id: f.wsA.id,
      p_limit: 1,
      p_cursor_due: upcoming.data.next_cursor.due_on,
      p_cursor_id: upcoming.data.next_cursor.id,
      p_horizon_days: 14,
    });
    expect(next.error).toBeNull();
    expect(next.data).toMatchObject({ status: 'ok', filter: 'upcoming' });
    expect(
      next.data.items.map(
        (row: { obligation_id: string }) => row.obligation_id,
      ),
    ).not.toContain(upcoming.data.items[0]?.obligation_id);
  }
  expect(directory.error).toBeNull();
  expect(directory.data).toMatchObject({
    status: 'ok',
    items: [],
    next_cursor: null,
  });
});

it('denies workspace owners, trainers, sales, clients and anonymous callers on every cross-workspace RPC', async () => {
  for (const [role, actor] of [
    ['workspace_owner', f.actors.woA],
    ['trainer', f.actors.trainerA],
    ['sales', f.actors.salesA],
    ['client', f.actors.client],
    ['anon', f.actors.anon],
  ] as const) {
    const results = await Promise.all(rpcCalls(actor.client));
    for (const [index, result] of results.entries()) {
      expect(
        result.error?.code === '42501' ||
          (result.data as { status?: string } | null)?.status ===
            'not_permitted',
        `${role} RPC ${index}: ${result.error?.code ?? (result.data as { status?: string } | null)?.status ?? 'no response'}`,
      ).toBe(true);
    }
  }
});

it('rejects invalid paging and returns an empty directory for an unmatched unique search', async () => {
  const badPage = await f.po.client.rpc('po_platform_payment_queue', {
    p_status: 'other',
    p_workspace_id: null,
    p_limit: 2,
    p_cursor_due: null,
    p_cursor_id: null,
    p_horizon_days: 14,
  });
  expect(badPage.error).toBeNull();
  expect(badPage.data).toEqual({ status: 'invalid_input' });

  const absent = await f.po.client.rpc('po_platform_client_directory', {
    p_search: `pb2-${randomUUID()}`,
    p_workspace_id: f.wsA.id,
    p_trainer_id: null,
    p_unassigned: false,
    p_limit: 1,
    p_cursor_name: null,
    p_cursor_id: null,
  });
  expect(absent.error).toBeNull();
  expect(absent.data).toMatchObject({
    status: 'ok',
    items: [],
    next_cursor: null,
  });
});
