import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, anonClient, checked, createStaff, sql } from './harness';
import {
  call,
  registered,
  request,
} from './registration-approval-operations-fixture';
import { issue } from './registration-links-fixture';
import {
  activate,
  clientContext,
} from './registration-approval-payment-fixture';

/** The Platform Owner's Packages page: who holds which price, and writes that are whole or not at all. */
const db = sql();
type Raw = Record<string, unknown>;
type Person = {
  id: string;
  name: string;
  is: string;
  v: number;
  end: string | null;
};
type Offer = {
  id: string;
  group: string;
  tier: number;
  days: number;
  months: number | null;
  on: boolean;
  current: string;
  versions: {
    id: string;
    n: number;
    minor: string;
    currency: string;
    bp: number;
    en: string;
  }[];
  people: Person[];
};
type Page = {
  status: string;
  today: string;
  rate: number;
  levels: { tier: number; locale: string; name: string | null }[];
  groups: {
    id: string;
    market: string;
    type: string;
    from: string | null;
    to: string | null;
  }[];
  offers: Offer[];
};
let f: Awaited<ReturnType<typeof clientContext>>;
let lone: string;
let outsiders: Record<string, SupabaseClient>;

const ask = async <T = Raw>(
  name: string,
  args: Raw,
  who: SupabaseClient = f.po.client,
): Promise<T> => {
  const r = await who.rpc(name, args);
  if (r.error) throw new Error(`${r.error.code} ${r.error.message}`);
  return r.data as T;
};
const page = (ws = f.wsA.id) =>
  ask<Page>('po_packages_page', { p_workspace_id: ws });
const terms = (more: Raw = {}) => ({
  en: 'Strength',
  ar: 'قوة',
  gets_en: 'One plan',
  gets_ar: 'خطة',
  minor: '270000',
  currency: 'EGP',
  bp: '500',
  ...more,
});
const create = (more: Raw = {}, ws = lone) =>
  ask<{ status: string; offer: string; again: boolean }>('po_package_create', {
    p_workspace_id: ws,
    p_market: 'Egypt',
    p_type: 'Year-round',
    p_tier: 2,
    p_days: 90,
    p_months: 3,
    p_on: false,
    p_terms: terms(),
    ...more,
  });
const publish = (offer: string, seen: string, more: Raw = {}, ws = lone) =>
  ask<{ status: string; version: string; again?: boolean }>(
    'po_package_publish',
    {
      p_workspace_id: ws,
      p_offer_id: offer,
      p_seen: seen,
      p_terms: terms(more),
    },
  );
const find = async (id: string, ws = lone) =>
  (await page(ws)).offers.find((o) => o.id === id)!;
const space = async () => {
  const id = randomUUID();
  return (
    checked(
      await admin()
        .from('workspaces')
        .insert({
          name: `Fixture packages ${id}`,
          slug: `pkp-${id}`,
          created_by: f.po.userId,
        })
        .select('id')
        .single(),
    ) as { id: string }
  ).id;
};

beforeAll(async () => {
  f = await clientContext();
  lone = await space();
  outsiders = {
    owner: f.woA.client,
    sales: f.salesA.client,
    trainer: f.trainerA.client,
    client: (await createStaff(null, 'po-packages-client')).client,
    anonymous: anonClient(),
  };
}, 60_000);
afterAll(async () => {
  await db.end();
});

describe('who may ask', () => {
  it('answers nobody but the Platform Owner, in reads and in writes', async () => {
    const o = await create();
    const v = (await find(o.offer)).current;
    const calls: [string, Raw][] = [
      ['po_packages_page', { p_workspace_id: f.wsA.id }],
      [
        'po_package_publish',
        {
          p_workspace_id: lone,
          p_offer_id: o.offer,
          p_seen: v,
          p_terms: terms({ minor: '1' }),
        },
      ],
      [
        'po_package_create',
        {
          p_workspace_id: lone,
          p_market: 'Egypt',
          p_type: 'Year-round',
          p_tier: 1,
          p_days: 30,
          p_months: 1,
          p_on: true,
          p_terms: terms(),
        },
      ],
      [
        'po_package_sale',
        { p_workspace_id: lone, p_offer_id: o.offer, p_seen: v, p_on: true },
      ],
      [
        'po_package_days',
        { p_workspace_id: lone, p_market: 'Egypt', p_from: null, p_to: null },
      ],
      [
        'po_package_levels',
        {
          p_workspace_id: lone,
          p_names: [{ tier: 1, locale: 'en', name: 'Mine' }],
        },
      ],
    ];
    for (const [who, client] of Object.entries(outsiders))
      for (const [name, args] of calls)
        expect(
          (await client.rpc(name, args)).error?.code,
          `${who} ${name}`,
        ).toBe('42501');
    const after = await page(lone);
    expect(after.offers).toHaveLength(1);
    expect(after.offers[0]).toMatchObject({ on: false, current: v });
    expect(after.levels.every((l) => l.name !== 'Mine')).toBe(true);
  });
  it('does not reach a package through another workspace, or a workspace that is not there', async () => {
    const other = await space();
    const o = (await create({ p_tier: 3 })).offer;
    const v = (await find(o)).current;
    await expect(publish(o, v, { minor: '5' }, other)).rejects.toThrow('42501');
    await expect(
      ask('po_package_sale', {
        p_workspace_id: other,
        p_offer_id: o,
        p_seen: v,
        p_on: true,
      }),
    ).rejects.toThrow('42501');
    await expect(page(randomUUID())).rejects.toThrow('42501');
    expect((await page(other)).offers).toEqual([]);
  });
});

describe('making one', () => {
  it('is there as asked, on sale or not, in one step', async () => {
    const a = await create({ p_tier: 1, p_on: true });
    const b = await create({
      p_tier: 1,
      p_days: 45,
      p_months: null,
      p_market: 'International',
      p_terms: terms({ currency: 'USD', minor: '42050' }),
    });
    expect(await find(a.offer)).toMatchObject({
      tier: 1,
      days: 90,
      months: 3,
      on: true,
      people: [],
      versions: [{ n: 1, minor: '270000', currency: 'EGP', bp: 500 }],
    });
    expect(await find(b.offer)).toMatchObject({
      days: 45,
      months: null,
      on: false,
    });
  });
  it('leaves nothing behind when it is refused', async () => {
    const ws = await space();
    for (const bad of [
      { p_terms: terms({ currency: 'USD' }) },
      { p_terms: terms({ en: ' ' }) },
      { p_terms: terms({ en: 'x'.repeat(121) }) },
      { p_terms: terms({ gets_en: '<b>x</b>' }) },
      { p_terms: terms({ bp: '10001' }) },
      { p_terms: terms({ minor: '0' }) },
      { p_terms: { ...terms(), extra: '1' } },
      { p_days: 0, p_months: null },
      { p_days: 91 },
      { p_tier: 4 },
    ])
      expect(
        (await create({ p_on: true, ...bad }, ws)).status,
        JSON.stringify(bad).slice(0, 60),
      ).toBe('invalid_input');
    expect(await page(ws)).toMatchObject({ offers: [], groups: [] });
    expect(
      (await create({ p_terms: terms({ en: 'x'.repeat(120) }) }, ws)).status,
    ).toBe('ok');
  });
  it('asked twice makes one, and a taken place says who is in it', async () => {
    const ws = await space();
    const both = await Promise.all([create({}, ws), create({}, ws)]);
    expect(both.map((x) => x.status)).toEqual(['ok', 'ok']);
    expect(new Set(both.map((x) => x.offer)).size).toBe(1);
    expect(both.map((x) => x.again).sort()).toEqual([false, true]);
    expect(await create({ p_terms: terms({ minor: '999' }) }, ws)).toEqual({
      status: 'taken',
      offer: both[0]!.offer,
    });
    expect((await find(both[0]!.offer, ws)).versions).toHaveLength(1);
  });
});

describe('publishing', () => {
  it('refuses when another price went out since the change was begun', async () => {
    const ws = await space();
    const o = (await create({}, ws)).offer;
    const seen = (await find(o, ws)).current;
    const [x, y] = await Promise.all([
      publish(o, seen, { minor: '300000' }, ws),
      publish(o, seen, { minor: '310000' }, ws),
    ]);
    expect([x!.status, y!.status].sort()).toEqual(['changed_elsewhere', 'ok']);
    const now = await find(o, ws);
    expect(now.versions).toHaveLength(2);
    const [won, lost] = x!.status === 'ok' ? [x!, y!] : [y!, x!];
    expect(lost.version).toBe(won.version);
    expect(now.current).toBe(won.version);
  });
  it('asked twice publishes once, and old terms can come back as new ones', async () => {
    const ws = await space();
    const o = (await create({}, ws)).offer;
    const v1 = (await find(o, ws)).current;
    const a = await publish(o, v1, { minor: '300000' }, ws);
    expect(await publish(o, v1, { minor: '300000' }, ws)).toEqual({
      status: 'ok',
      version: a.version,
      again: true,
    });
    expect((await publish(o, a.version, {}, ws)).status).toBe('ok');
    const now = await find(o, ws);
    expect(now.versions.map((v) => v.minor)).toEqual([
      '270000',
      '300000',
      '270000',
    ]);
    expect(now.versions.map((v) => v.n)).toEqual([3, 2, 1]);
  });
  it('sells only at the price that was seen', async () => {
    const ws = await space();
    const o = (await create({}, ws)).offer;
    const v1 = (await find(o, ws)).current;
    const v2 = (await publish(o, v1, { minor: '1' }, ws)).version;
    const sale = (seen: string, on: boolean) =>
      ask('po_package_sale', {
        p_workspace_id: ws,
        p_offer_id: o,
        p_seen: seen,
        p_on: on,
      });
    expect(await sale(v1, true)).toEqual({
      status: 'changed_elsewhere',
      version: v2,
    });
    expect((await find(o, ws)).on).toBe(false);
    expect(await sale(v2, true)).toEqual({ status: 'ok' });
    expect(await sale(v1, false)).toEqual({ status: 'ok' });
  });
});

describe('days and names', () => {
  it('keeps the last day as a day that still sells', async () => {
    const ws = await space();
    const days = (from: string | null, to: string | null, market = 'Egypt') =>
      ask('po_package_days', {
        p_workspace_id: ws,
        p_market: market,
        p_from: from,
        p_to: to,
      });
    const { today } = await page(ws);
    expect(await days(today, today)).toEqual({ status: 'ok' });
    const g = (await page(ws)).groups.find(
      (x) => x.type === 'Promotional' && x.market === 'Egypt',
    )!;
    expect([g.from, g.to]).toEqual([today, today]);
    const [open] =
      await db`select app_private.package_promotion_period_active(${g.id}, now()) as yes`;
    expect(open!.yes).toBe(true);
    expect((await days('2027-02-02', '2027-02-01')).status).toBe(
      'invalid_input',
    );
    expect((await days(null, null, 'Mars')).status).toBe('invalid_input');
    expect(await days(null, null)).toEqual({ status: 'ok' });
  });
  it('names all levels or none, here only, and leaves alone what did not change', async () => {
    const ws = await space();
    const put = (p_names: Raw[]) =>
      ask('po_package_levels', { p_workspace_id: ws, p_names });
    expect(
      (
        await put([
          { tier: 1, locale: 'en', name: 'Start' },
          { tier: 2, locale: 'ar', name: '  ' },
        ])
      ).status,
    ).toBe('invalid_input');
    expect(
      (await page(ws)).levels.find((l) => l.tier === 1 && l.locale === 'en')!
        .name,
    ).not.toBe('Start');
    expect(await put([{ tier: 1, locale: 'en', name: ' Start ' }])).toEqual({
      status: 'ok',
    });
    expect(
      (await page(ws)).levels.find((l) => l.tier === 1 && l.locale === 'en')!
        .name,
    ).toBe('Start');
    expect(
      (await page(lone)).levels.find((l) => l.tier === 1 && l.locale === 'en')!
        .name,
    ).not.toBe('Start');
    await put([{ tier: 1, locale: 'en', name: 'Start' }]);
    const [n] =
      await db`select count(*)::int as n from public.package_tier_name_overrides where workspace_id=${ws}`;
    expect(n!.n).toBe(1);
  });
});

describe('the people on a price', () => {
  it('follows them from the link to the renewal, each at the price they hold', async () => {
    const ws = f.wsA.id;
    const o = (
      await create(
        {
          p_tier: 3,
          p_days: 30,
          p_months: 1,
          p_on: true,
          p_terms: terms({ minor: '100000' }),
        },
        ws,
      )
    ).offer;
    const v1 = (await find(o, ws)).current;
    const own = { ...f, p: { ...f.p, versionId: v1 } } as typeof f;
    const pay = [{ seq: 1, amount_minor: '100000', due_offset_days: 0 }];
    const [waits, ready, runs] = [
      await registered(own, pay),
      await registered(own, pay),
      await registered(own, pay),
    ];
    const approve = async (t: typeof ready) =>
      (
        await call(
          f.po.client,
          'approve',
          request(own, t, 'approve', { currency: 'EGP' }),
        )
      ).receipt!.subscription_id as string;
    await approve(ready);
    const sid = await approve(runs);
    await db.begin((tx) => activate(tx, own, { t: runs, sid } as never));
    expect(
      (
        await issue(
          { ...f, p: { ...f.p, versionId: v1 } } as never,
          f.po.client,
        )
      ).error,
    ).toBeNull();
    const v2 = (await publish(o, v1, { minor: '120000' }, ws)).version;
    let now = await find(o, ws);
    const at = (id: string) => now.people.find((p) => p.id === id);
    expect(at(waits.id)).toMatchObject({ is: 'waiting', v: 1, end: null });
    expect(at(ready.id)).toMatchObject({ is: 'ready', v: 1, end: null });
    expect(now.people.filter((p) => p.is === 'link')).toEqual([
      expect.objectContaining({ v: 1, end: expect.stringContaining('T') }),
    ]);
    const { today } = await page(ws);
    const plus = (n: number) =>
      new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
    expect(at(runs.id)).toMatchObject({ is: 'on', v: 1, end: plus(29) });
    const renewal = await ask<{ status: string }>('record_renewal', {
      request: {
        workspace_id: ws,
        client_id: runs.id,
        predecessor_subscription_id: sid,
        package_offer_id: o,
        request_key: randomUUID(),
        expected_revision: 0,
        renewal_confirmed: true,
        installments: null,
      },
    });
    expect(renewal.status).toBe('ok');
    now = await find(o, ws);
    expect(at(runs.id)).toMatchObject({ is: 'on', v: 2, end: plus(59) });
    expect(now.current).toBe(v2);
    const [money] =
      await db`select amount_minor::text as minor from public.subscription_installments where subscription_id=${sid} order by seq desc limit 1`;
    expect(money!.minor).toBe('120000');
    /* Off sale: nobody can renew on it, and nobody loses what they have. */
    await ask('po_package_sale', {
      p_workspace_id: ws,
      p_offer_id: o,
      p_seen: v2,
      p_on: false,
    });
    const again = await ask<{ status: string }>('record_renewal', {
      request: {
        workspace_id: ws,
        client_id: runs.id,
        predecessor_subscription_id: sid,
        package_offer_id: o,
        request_key: randomUUID(),
        expected_revision: 1,
        renewal_confirmed: true,
        installments: null,
      },
    });
    expect(again.status).toBe('stale_state');
    expect((await find(o, ws)).people).toHaveLength(now.people.length);
  });
});
