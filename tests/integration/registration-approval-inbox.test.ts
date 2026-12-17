import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  call,
  clientContext,
  registered,
  request,
  state,
  sql,
  type Context,
  type Target,
} from './registration-approval-operations-fixture';

type Inbox = {
  status: string;
  page: number;
  matched: number;
  totals: Record<string, number>;
  pending_first_payments: { currency: string; amount_minor: string }[];
  items: {
    client_id: string;
    first_amount_minor: string;
    approval_state: string;
  }[];
};

describe('registration approval inbox and detail readers', () => {
  let f: Context;
  let single: Target;
  let split: Target;

  const inbox = async (
    extra: Record<string, unknown> = {},
    client = f.actors.woA.client,
    workspace = f.wsA.id,
  ) => {
    const r = await client.rpc('registration_approval_inbox', {
      workspace_id: workspace,
      status_filter: 'pending-approval',
      ...extra,
    });
    expect(r.error).toBeNull();
    return r.data as Inbox;
  };
  const detail = async (id: string, client = f.actors.woA.client) => {
    const r = await client.rpc('registration_approval_detail', {
      workspace_id: f.wsA.id,
      client_id: id,
    });
    expect(r.error).toBeNull();
    return r.data as { status: string; item?: Record<string, unknown> };
  };

  beforeAll(async () => {
    f = await clientContext();
    single = await registered(f);
    split = await registered(f, [
      { seq: 1, amount_minor: '500', due_offset_days: 0 },
      { seq: 2, amount_minor: '700', due_offset_days: 30 },
    ]);
  }, 120_000);

  it('totals required first payments per currency across the filtered set', async () => {
    const all = await inbox();
    expect(all).toMatchObject({ status: 'ok', page: 1, matched: 2 });
    expect(all.totals.pending).toBe(2);
    expect(all.pending_first_payments).toEqual([
      { currency: 'USD', amount_minor: '1700' },
    ]);
    const low = await inbox({ currency_filter: 'USD', sort: 'payment_low' });
    expect(low.items.map((i) => i.first_amount_minor)).toEqual(['500', '1200']);
    const high = await inbox({ currency_filter: 'USD', sort: 'payment_high' });
    expect(high.items.map((i) => i.first_amount_minor)).toEqual([
      '1200',
      '500',
    ]);
    const none = await inbox({ currency_filter: 'EGP' });
    expect(none).toMatchObject({ matched: 0, items: [] });
    expect(none.totals.pending).toBe(2);
  });

  it('searches names, clamps pages and refuses cross-currency amount order', async () => {
    expect((await inbox({ search: 'SYNTHETIC u3' })).matched).toBe(2);
    expect((await inbox({ search: 'nobody-here' })).matched).toBe(0);
    expect((await inbox({ page_number: 9 })).page).toBe(1);
    expect((await inbox({ sort: 'payment_low' })).status).toBe('invalid_input');
    expect((await inbox({ status_filter: 'all' })).status).toBe(
      'invalid_input',
    );
  });

  it('denies other roles and other workspaces', async () => {
    for (const client of [f.actors.trainerA.client, f.actors.salesA.client]) {
      expect(await inbox({}, client)).toEqual({ status: 'not_permitted' });
      expect(await detail(single.id, client)).toEqual({
        status: 'not_permitted',
      });
    }
    expect(await inbox({}, f.actors.woA.client, f.wsB.id)).toEqual({
      status: 'not_permitted',
    });
    const anon = await f.actors.anon.client.rpc('registration_approval_inbox', {
      workspace_id: f.wsA.id,
      status_filter: 'pending-approval',
    });
    expect(anon.error).not.toBeNull();
    expect(await detail(randomUUID())).toEqual({ status: 'not_permitted' });
  });

  it('shows no receipt date before approval and the recorded one after', async () => {
    const before = await detail(split.id);
    expect(before.item).toMatchObject({
      approval_state: 'pending-approval',
      price_minor: '1200',
      receipt_date: null,
      installments: [
        { seq: 1, amount_minor: '500', day_offset: 0 },
        { seq: 2, amount_minor: '700', day_offset: 30 },
      ],
    });
    const input = request(f, split, 'approve', { collected_on: '2026-01-15' });
    const first = await call(f.actors.woA.client, 'approve', input);
    expect(first.status).toBe('ok');
    // Idempotent replay: same receipt, no second payment or subscription.
    expect(await call(f.actors.woA.client, 'approve', input)).toEqual(first);
    const db = sql();
    try {
      expect(await state(db, split)).toMatchObject({
        approval_state: 'approved',
        subscriptions: 1,
        installments: 2,
        payments: 1,
      });
    } finally {
      await db.end();
    }
    expect((await detail(split.id)).item).toMatchObject({
      approval_state: 'approved',
      receipt_date: '2026-01-15',
    });
    const approved = await inbox({ status_filter: 'approved' });
    expect(approved.totals).toMatchObject({ pending: 1, approved: 1 });
    expect(approved.pending_first_payments).toEqual([]);
  });

  it('lets exactly one of concurrent approval and rejection win', async () => {
    const target = await registered(f);
    const results = await Promise.all([
      call(f.actors.woA.client, 'approve', request(f, target)),
      call(f.po.client, 'reject', request(f, target, 'reject')),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['ok', 'stale_state']);
    const db = sql();
    try {
      const after = await state(db, target);
      expect(after.decisions).toBe(1);
      expect(after.payments).toBe(after.approval_state === 'approved' ? 1 : 0);
    } finally {
      await db.end();
    }
  });

  it('rejects a future receipt date', async () => {
    const r = await call(
      f.actors.woA.client,
      'approve',
      request(f, single, 'approve', { collected_on: '2999-01-01' }),
    );
    expect(r.status).toBe('invalid_input');
  });
});
