import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createStaff } from './harness';
import {
  checked,
  registrationFixture,
  secret,
  sql,
  type RegistrationFixture,
} from './registration-links-fixture';

/** The Platform Owner's Registration links page and the packages on sale, opened by the owner of a gym. */
const db = sql();
let f: RegistrationFixture;
let version: string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers are checked by value, not by type
type Json = Record<string, any>;
type Who = { userId: string; client: SupabaseClient };
let second: Who;

const make = (who: Who, patch: Json = {}) =>
  who.client.rpc('po_issue_registration_link', {
    p_workspace_id: f.wsA.id,
    p_package_version_id: version,
    p_token_hash: secret().hash,
    p_installments: null,
    p_note: '',
    p_request_key: randomUUID(),
    ...patch,
  });
const read = async (who: Who, patch: Json = {}) =>
  checked(
    await who.client.rpc('po_registration_links_page', {
      p_workspace_id: f.wsA.id,
      ...patch,
    }),
  ) as Json;
const offers = (who: Who, ws = f.wsA.id) =>
  who.client.rpc('owner_offers', { p_workspace_id: ws });
const body = [{ v: 'package' }, ' ', { v: 'link' }];
const save = (who: Who, patch: Json = {}) =>
  who.client.rpc('po_save_link_message', {
    p_id: randomUUID(),
    p_name: 'Mine',
    p_ar: body,
    p_en: body,
    ...patch,
  });
const kept = async (who: Who) =>
  checked(await who.client.rpc('po_link_messages')) as Json;
const join = (who: Who, ws: string) =>
  db`insert into public.workspace_memberships(workspace_id,user_id,granted_by) values(${ws},${who.userId},${f.po.userId})`;
const leave = (who: Who, ws: string) =>
  db`update public.workspace_memberships set revoked_at=now(),revoked_by=${f.po.userId} where workspace_id=${ws} and user_id=${who.userId} and revoked_at is null`;
/** Every door, asked for one gym. */
const doors = (who: Who, ws: string) => [
  who.client.rpc('po_registration_links_page', { p_workspace_id: ws }),
  make(who, { p_workspace_id: ws }),
  offers(who, ws),
];
const messageDoors = (who: Who) => [
  who.client.rpc('po_link_messages'),
  save(who),
  who.client.rpc('po_choose_link_message', { p_id: null }),
  who.client.rpc('po_drop_link_message', { p_id: randomUUID() }),
];
const refused = async (
  calls: PromiseLike<{ error: { code?: string } | null }>[],
  name: string,
) => {
  for (const [i, r] of (await Promise.all(calls)).entries())
    expect(r.error?.code, `${name} ${i}`).toBe('42501');
};

beforeAll(async () => {
  f = await registrationFixture();
  version = f.p.offer.current_version_id;
  second = await createStaff('workspace_owner', 'links-second-owner');
  await join(second, f.wsA.id);
});
afterAll(() => db.end());

describe('the owner of the gym', () => {
  it('makes a link, reads it and makes one for one request', async () => {
    const key = randomUUID();
    const made = checked(
      await make(f.woA, {
        p_note: ' From the front desk ',
        p_request_key: key,
      }),
    ) as Json;
    expect(made).toMatchObject({
      package_version_id: version,
      status: 'valid',
      price_minor: '1200',
      note: 'From the front desk',
    });
    expect(
      made.duration_months === null ||
        made.duration_days === made.duration_months * 30,
    ).toBe(true);
    expect(JSON.stringify(made)).not.toMatch(/token|hash/i);
    expect((await make(f.woA, { p_request_key: key })).error).toMatchObject({
      message: 'duplicate_request',
    });
    const page = await read(f.woA);
    expect(page.items[0]).toEqual(made);
    expect(page.allowance.used).toBe(1);
    expect(page.months).toEqual(
      made.duration_months
        ? { [made.duration_days]: made.duration_months }
        : {},
    );
  });

  it('reads the words of this gym’s own people and nobody else’s', async () => {
    checked(await make(f.po, { p_note: 'Only for LIFTER zebra' }));
    checked(await make(second, { p_note: 'Second owner heron' }));
    const all = await read(f.woA);
    const lifter = all.items.find((x: Json) => x.note === null);
    expect(lifter).toMatchObject({ note: null, by: null });
    expect(JSON.stringify(all)).not.toContain('zebra');
    /* The word nobody may read is not found, and nothing counts differently because of it. */
    const zebra = await read(f.woA, { p_search: 'zebra' });
    const nothing = await read(f.woA, { p_search: 'no such words' });
    for (const x of [zebra, nothing]) delete x.now;
    expect(zebra).toEqual(nothing);
    expect(zebra.total).toBe(0);
    expect((await read(f.woA, { p_search: 'heron' })).total).toBe(1);
    expect((await read(f.po, { p_search: 'zebra' })).total).toBe(1);
    expect((await read(f.po, { p_search: 'heron' })).total).toBe(1);
    /* Somebody who left takes their words with them. */
    await leave(second, f.wsA.id);
    expect((await read(f.woA, { p_search: 'heron' })).total).toBe(0);
    expect(JSON.stringify(await read(f.woA))).not.toContain('heron');
    expect((await read(f.woA)).total).toBe(all.total);
    await join(second, f.wsA.id);
    expect((await read(f.woA, { p_search: 'heron' })).total).toBe(1);
  });

  it('sees what can be sold today, and nothing about people or drafts', async () => {
    const mine = checked(await offers(f.woA)) as Json;
    expect(mine.status).toBe('ok');
    expect(mine.today).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(mine.offers).toHaveLength(1);
    expect(Object.keys(mine.offers[0]).sort()).toEqual([
      'ar',
      'bp',
      'currency',
      'days',
      'en',
      'gets_ar',
      'gets_en',
        'group',
      'id',
      'last',
      'market',
      'minor',
      'months',
      'seasonal',
      'tier',
    ]);
    expect(mine.offers[0]).toMatchObject({ id: version, minor: '1200' });
    expect(checked(await offers(f.po))).toEqual(mine);
    await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
      await tx`update public.package_offers set available=false where id=${f.p.offer.id}`;
    });
    expect((checked(await offers(f.woA)) as Json).offers).toEqual([]);
    await db.begin(async (tx) => {
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: f.po.userId, role: 'authenticated' })},true)`;
      await tx`update public.package_offers set available=true where id=${f.p.offer.id}`;
    });
  });

  it('is told that links are switched off, not that there are no packages', async () => {
    await db`insert into public.workspace_features(workspace_id,feature_id,enabled,updated_by) values(${f.wsA.id},'registration_links',false,${f.po.userId})
      on conflict (workspace_id,feature_id) do update set enabled=false`;
    for (const who of [f.woA, f.po])
      expect(checked(await offers(who))).toEqual({ status: 'off' });
    expect((await make(f.woA)).error?.code).toBe('42501');
    const page = await read(f.woA);
    expect(page).toMatchObject({ room: null, can: { links: false } });
    expect(page.items.length).toBeGreaterThan(0);
    /* Somebody from outside isn't told even that. */
    await refused([offers(f.actors.woB), offers(f.salesA)], 'outside');
    await db`update public.workspace_features set enabled=true where workspace_id=${f.wsA.id}`;
  });

  it('finds a seasonal package only on its selling days, with its last one', async () => {
    const seasonal = checked(
      await f.po.client.rpc('create_package_category', {
        workspace_id: f.wsA.id,
        market: 'International',
        category_type: 'Promotional',
      }),
    ) as string;
    const publish = async (days: number, months: number | null) => {
      const id = checked(
        await f.po.client.rpc('publish_package_version', {
          workspace_id: f.wsA.id,
          package_id: seasonal,
          duration_months: months,
          duration_days: days,
          tier_rank: 2,
          name_ar: 'عرض',
          name_en: 'Offer',
          price_minor: '900',
          currency: 'USD',
          commission_rate_bp: 100,
        }),
      ) as string;
      const [offer] =
        await db`select id from public.package_offers where current_version_id=${id}`;
      const on = await f.po.client.rpc('set_package_offer_available', {
        workspace_id: f.wsA.id,
        offer_id: offer!.id,
        available: true,
      });
      expect(on.error).toBeNull();
      return id;
    };
    const id = await publish(90, 3);
    const [cairo] =
      await db`select (now() at time zone 'Africa/Cairo')::date::text as today, ((now() at time zone 'Africa/Cairo')::date + 1)::text as next, ((now() at time zone 'Africa/Cairo')::date - 3)::text as past`;
    const { today, next, past } = cairo as Record<string, string>;
    const found = async () =>
      ((checked(await offers(f.woA)) as Json).offers as Json[]).find(
        (o) => o.id === id,
      );
    const period = async (from: string, to: string | null) =>
      expect(
        (
          await f.po.client.rpc('set_package_promotion_period', {
            workspace_id: f.wsA.id,
            package_id: seasonal,
            starts_at: from,
            ends_at: to,
          })
        ).error,
      ).toBeNull();
    /* The end is kept as the day after the last one. */
    await period(past!, next!);
    expect(await found()).toMatchObject({
      seasonal: true,
      last: today,
      days: 90,
      months: 3,
      minor: '900',
    });
    const made = checked(
      await make(f.woA, { p_package_version_id: id }),
    ) as Json;
    expect(made).toMatchObject({ duration_days: 90, duration_months: 3 });
    expect((await read(f.woA)).months['90']).toBe(3);
    await period(past!, null);
    expect(await found()).toMatchObject({ last: null });
    await period(next!, null);
    expect(await found()).toBeUndefined();
    await period(past!, today!);
    expect(await found()).toBeUndefined();
    expect(
      (await make(f.woA, { p_package_version_id: id })).error,
    ).toMatchObject({ code: '22023', message: 'stale_terms' });
  });
});

describe('everybody else', () => {
  it('is refused at all seven doors', async () => {
    const outsider = await createStaff('workspace_owner', 'links-no-gym');
    for (const [name, who] of Object.entries({
      sales: f.salesA,
      coach: f.trainerA,
      'no gym': outsider,
      client: f.actors.client,
      'no account': f.actors.anon,
      'former sales': f.actors.revoked,
    } as unknown as Record<string, Who>)) {
      await refused(doors(who, f.wsA.id), name);
      await refused(messageDoors(who), name);
    }
    await refused(doors(f.actors.woB, f.wsA.id), 'owner of another gym');
    /* A gym that isn't there gives the same answer as one that is somebody else's. */
    await refused(doors(f.woA, randomUUID()), 'unknown gym');
  });

  it('is refused once the gym is not theirs any more, or is suspended', async () => {
    const former = await createStaff('workspace_owner', 'links-former');
    await join(former, f.wsA.id);
    expect((await read(former)).status).toBe('ok');
    const id = randomUUID();
    expect(checked(await save(former, { p_id: id }))).toBe('ok');
    await leave(former, f.wsA.id);
    await refused(doors(former, f.wsA.id), 'former');
    await refused(messageDoors(former), 'former');
    /* Back in a gym, their own words are there again. */
    await join(former, f.wsA.id);
    expect((await kept(former)).chosen).toBe(id);
    await db`update public.workspaces set suspended_at=now() where id=${f.wsA.id}`;
    try {
      await refused(doors(former, f.wsA.id), 'suspended');
      await refused(messageDoors(former), 'suspended');
      expect((await read(f.po)).status).toBe('ok');
    } finally {
      await db`update public.workspaces set suspended_at=null where id=${f.wsA.id}`;
    }
  });
});

describe('saved messages', () => {
  const ids = { a: '', b: '' };
  beforeEach(async () => {
    ids.a = randomUUID();
    ids.b = randomUUID();
    checked(await save(f.woA, { p_id: ids.a, p_name: 'A' }));
    checked(await save(second, { p_id: ids.b, p_name: 'B' }));
  });

  it('are out of reach for the other owner of the same gym, also by a known id', async () => {
    const before = await kept(second);
    expect((await kept(f.woA)).list.map((m: Json) => m.id)).not.toContain(
      ids.b,
    );
    expect(
      (await save(f.woA, { p_id: ids.b, p_name: 'Taken' })).error?.code,
    ).toBe('42501');
    /* Choosing or dropping somebody else's does nothing, and leaves one's own choice. */
    expect(
      (await f.woA.client.rpc('po_choose_link_message', { p_id: ids.b })).error,
    ).toBeNull();
    expect(
      (await f.woA.client.rpc('po_drop_link_message', { p_id: ids.b })).error,
    ).toBeNull();
    expect(
      (await f.po.client.rpc('po_drop_link_message', { p_id: ids.b })).error,
    ).toBeNull();
    expect((await kept(f.woA)).chosen).toBe(ids.a);
    expect(await kept(second)).toEqual(before);
    expect(JSON.stringify(await kept(f.po))).not.toContain(ids.b);
  });

  it('go with the person through all their gyms', async () => {
    await join(f.woA, f.wsB.id);
    expect((await kept(f.woA)).chosen).toBe(ids.a);
    await leave(f.woA, f.wsB.id);
    expect((await kept(f.woA)).chosen).toBe(ids.a);
  });
});
