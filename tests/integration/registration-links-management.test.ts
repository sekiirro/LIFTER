import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  clientContext,
  registered,
  type Context,
} from './registration-approval-operations-fixture';
import { backdated, secret } from './registration-links-fixture';

type Item = {
  id: string;
  status: string;
  commission_rate_bp: number | null;
  expires_at: string;
  consumed_at: string | null;
  installments: { due_offset_days: number }[];
};
type List = {
  total: number;
  page: number;
  counts: Record<string, number>;
  items: Item[];
};

describe('registration link management', () => {
  let f: Context;
  let used: Awaited<ReturnType<typeof registered>>;

  const list = (
    client = f.actors.woA.client,
    patch: Record<string, unknown> = {},
  ) =>
    client.rpc('list_registration_links', {
      workspace_id: f.wsA.id,
      ...patch,
    });
  const read = async (patch: Record<string, unknown> = {}) => {
    const r = await list(f.actors.woA.client, patch);
    expect(r.error).toBeNull();
    return r.data as List;
  };
  const once = (
    key: string,
    patch: Record<string, unknown> = {},
    client = f.actors.woA.client,
  ) =>
    client.rpc('issue_registration_link_once', {
      workspace_id: f.wsA.id,
      package_version_id: f.p.versionId,
      token_hash: secret().hash,
      installments: null,
      upfront_amount_minor: null,
      total_payment_count: null,
      request_key: key,
      ...patch,
    });

  beforeAll(async () => {
    f = await clientContext();
    used = await registered(f);
    await backdated(f, new Date(Date.now() - 3_600_000).toISOString());
  }, 120_000);

  it('issues one link per request key, including concurrent replays', async () => {
    const before = (await read()).counts.all!;
    const key = randomUUID();
    const results = await Promise.all([once(key), once(key), once(key)]);
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    for (const r of results.filter((r) => r.error))
      expect(r.error!.message).toBe('duplicate_request');
    expect((await read()).counts.all).toBe(before + 1);
  });

  it('keeps the split-payment rules and permission of the issuer', async () => {
    const split = {
      installments: [
        { seq: 1, amount_minor: '500', due_offset_days: 0 },
        { seq: 2, amount_minor: '700', due_offset_days: 30 },
      ],
      upfront_amount_minor: '500',
      total_payment_count: 2,
    };
    const ok = await once(randomUUID(), split);
    expect(ok.error).toBeNull();
    const item = (await read()).items.find((i) => i.id === ok.data)!;
    expect(item.installments.map((i) => i.due_offset_days)).toEqual([0, 30]);
    const filtered = await read({
      market_filter: 'International',
      currency_filter: 'USD',
      payment_filter: 'installments',
      status_filter: 'valid',
      page_size: 1,
    });
    expect(filtered.counts.valid).toBe(filtered.total);
    expect(filtered.items.map((i) => i.id)).toContain(ok.data);
    expect(
      (await read({ market_filter: 'Egypt', currency_filter: 'USD' })).counts
        .all,
    ).toBe(0);
    const short = await once(randomUUID(), {
      ...split,
      installments: [{ seq: 1, amount_minor: '500', due_offset_days: 0 }],
      total_payment_count: 1,
    });
    expect(short.error?.message).toBe('invalid_input');
    const trainer = await once(randomUUID(), split, f.actors.trainerA.client);
    expect(trainer.error?.code).toBe('42501');
  });

  it('derives status, counts, filters and pages from all records', async () => {
    const all = await read({ page_size: 2 });
    expect(all.items).toHaveLength(2);
    expect(all.total).toBe(all.counts.all);
    expect(
      all.counts.valid! +
        all.counts.opened! +
        all.counts.consumed! +
        all.counts.expired!,
    ).toBe(all.counts.all);
    const consumed = await read({ status_filter: 'consumed' });
    expect(consumed.total).toBe(consumed.counts.consumed);
    expect(consumed.items.every((i) => i.consumed_at !== null)).toBe(true);
    const expired = await read({ status_filter: 'expired' });
    expect(expired.total).toBeGreaterThan(0);
    expect((await read({ page_number: 999, page_size: 2 })).page).toBe(
      Math.ceil(all.total / 2),
    );
    expect((await read({ search: '%' })).total).toBe(0);
    expect((await read({ currency_filter: 'JPY' })).total).toBe(0);
    const soonest = await read({ sort_order: 'expiry', page_size: 50 });
    const times = soonest.items.map((i) => Date.parse(i.expires_at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it('shows a link consumed by signup as used and queued for approval', async () => {
    const consumed = await read({ status_filter: 'consumed' });
    expect(consumed.counts.consumed).toBeGreaterThan(0);
    const inbox = await f.actors.woA.client.rpc('registration_approval_inbox', {
      workspace_id: f.wsA.id,
      status_filter: 'pending-approval',
    });
    expect(inbox.error).toBeNull();
    expect(
      (inbox.data as { items: { client_id: string }[] }).items.map(
        (i) => i.client_id,
      ),
    ).toContain(used.id);
  });

  it('returns commission only to owners', async () => {
    expect((await read()).items[0]!.commission_rate_bp).toBe(17);
    // TP-PO-1 Decision B: trainers cannot list registration links at all.
    expect((await list(f.actors.trainerA.client)).error?.code).toBe('42501');
    for (const actor of [f.actors.salesA]) {
      const r = await list(actor.client);
      expect(r.error).toBeNull();
      expect(
        (r.data as List).items.every((i) => i.commission_rate_bp === null),
      ).toBe(true);
    }
  });

  it('refuses other workspaces, revoked staff and anonymous callers', async () => {
    for (const actor of [f.actors.woB, f.actors.salesB, f.actors.revoked]) {
      expect((await list(actor.client)).error?.code).toBe('42501');
      expect((await once(randomUUID(), {}, actor.client)).error?.code).toBe(
        '42501',
      );
    }
    expect((await list(f.actors.anon.client)).error).not.toBeNull();
    expect(
      (await once(randomUUID(), {}, f.actors.anon.client)).error,
    ).not.toBeNull();
  });
});
