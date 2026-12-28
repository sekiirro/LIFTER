import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  dealFrom,
  fold,
  listingFrom,
  type Deal,
  type Listing,
} from '../../lib/platform-owner/directory';
import { admin, anonClient, createStaff, sql } from './harness';
import { clientContext, graph } from './registration-approval-fixture';

/** The Platform Owner's Workspaces page. Everything goes through the real functions as real people. */
const db = sql();
type Ctx = Awaited<ReturnType<typeof clientContext>>;
type Staff = Awaited<ReturnType<typeof createStaff>>;
let f: Ctx;
let ownerA: Staff;
let ownerB: Staff;
beforeAll(async () => {
  f = await clientContext();
  ownerA = await createStaff('workspace_owner', 'ws-owner-a');
  ownerB = await createStaff('workspace_owner', 'ws-owner-b');
});
afterAll(async () => {
  await db.end();
});

type Json = Record<string, unknown>;
const call = async (name: string, args: Json = {}): Promise<Json> => {
  const r = await f.po.client.rpc(name, args);
  if (r.error) throw new Error(`${r.error.code} ${r.error.message}`);
  return r.data as Json;
};
const list = async (args: Json = {}) =>
  listingFrom(await call('po_workspace_directory', args)) as Listing;
const deal = async (id: string) =>
  dealFrom(await call('po_workspace_deal', { p_workspace_id: id })) as Deal;
const save = async (id: string, change: Json, seen?: Json, only = false) =>
  call('po_workspace_save', {
    p_workspace_id: id,
    p_seen: seen ?? (await deal(id)).seen,
    p_change: change,
    p_try: only,
  });
const slug = () => `t-${randomUUID().slice(0, 13)}`;
const make = async (sketch: Json = {}, id: string = randomUUID()) => {
  const r = await call('po_workspace_create', {
    p_id: id,
    p_sketch: { name: `Test ${id.slice(0, 6)}`, slug: slug(), ...sketch },
  });
  return { id, r };
};
const pack = (over: Json = {}) => ({
  en: 'Start',
  ar: 'بداية',
  days: 30,
  price_minor: '45000',
  currency: 'EGP',
  ...over,
});
const settleOwner = async (
  id: string,
  user: Staff | null,
  problem: string | null = null,
) => {
  const t = await call('po_owner_request_take', { p_workspace_id: id });
  return {
    t,
    s: await call('po_owner_request_settle', {
      p_request: t.request,
      p_user_id: user?.userId ?? null,
      p_problem: problem,
    }),
  };
};

describe('who may ask', () => {
  it('answers nobody but the platform owner', async () => {
    const id = f.wsA.id;
    const asks: [string, Json][] = [
      ['po_workspace_directory', {}],
      ['po_workspace_deal', { p_workspace_id: id }],
      [
        'po_workspace_save',
        { p_workspace_id: id, p_seen: {}, p_change: { clients: 5 } },
      ],
      [
        'po_workspace_create',
        { p_id: randomUUID(), p_sketch: { name: 'X', slug: slug() } },
      ],
      ['po_workspace_address', { p_slug: 'abc' }],
      ['po_workspace_owners', {}],
      ['po_workspace_drafts', {}],
      [
        'po_workspace_draft_save',
        { p_id: randomUUID(), p_revision: 0, p_sketch: {} },
      ],
      ['po_workspace_draft_drop', { p_id: randomUUID() }],
      ['po_owner_request_take', { p_workspace_id: id }],
      [
        'po_owner_request_settle',
        { p_request: randomUUID(), p_user_id: null, p_problem: null },
      ],
      ['po_owner_requests_heal', {}],
    ];
    for (const [name, args] of asks) {
      for (const who of [f.trainerA.client, ownerA.client, anonClient()]) {
        const r = await who.rpc(name, args);
        expect(r.error?.code, name).toBe('42501');
      }
    }
  });
  it('keeps its tables to itself', async () => {
    for (const table of [
      'workspace_terms',
      'workspace_owner_requests',
      'workspace_drafts',
      'workspace_openings',
    ]) {
      const [row] =
        await db`select has_table_privilege('authenticated', ${`app_private.${table}`}, 'select') as a,
        has_table_privilege('service_role', ${`app_private.${table}`}, 'select') as b, c.relrowsecurity as rls
        from pg_class c where c.oid = ${`app_private.${table}`}::regclass`;
      expect(row, table).toEqual({ a: false, b: false, rls: true });
    }
  });
});

describe('the list', () => {
  it('says the same money as the reports', async () => {
    const l = await list({ p_all_below: 200 });
    const report = await call('po_reporting_aggregate', {
      p_workspace_id: null,
      p_month_start: `${l.month}-01`,
      p_package_id: null,
    });
    const by = new Map<string, number>();
    for (const x of report.workspaces as Record<string, string>[])
      by.set(
        x.workspace_id!,
        (by.get(x.workspace_id!) ?? 0) +
          Number(x.converted_commission_egp_minor ?? 0),
      );
    for (const w of l.rows)
      expect(Math.round((w.brought ?? 0) * 100), w.name).toBe(
        by.get(w.id) ?? 0,
      );
  });
  it('finds, narrows, orders and pages without losing or repeating anybody', async () => {
    const key = `zq${randomUUID().slice(0, 6)}`;
    const ids: string[] = [];
    for (const [i, name] of [
      'أكاديمية القوّة',
      'نادى الجزيره',
      'Cairo Lift',
    ].entries()) {
      const { id } = await make({
        name: `${name} ${key}`,
        clients: 10 * (i + 1),
      });
      ids.push(id);
    }
    const all = await list({ p_query: key });
    expect(all.total).toBe(3);
    expect(all.complete).toBe(false);
    /* Letters that sound alike, marks nobody types, any order of words. */
    for (const q of [
      `${key} اكاديميه القوه`,
      `الجزيرة نادي ${key}`,
      `LIFT cairo ${key}`,
    ])
      expect((await list({ p_query: q })).total, q).toBe(1);
    const seats = await list({ p_query: key, p_by: 'seats' });
    expect(seats.rows.map((w) => w.limit)).toEqual([30, 20, 10]);
    const pages = await Promise.all(
      [0, 1, 2].map((p_offset) =>
        list({ p_query: key, p_by: 'seats', p_offset, p_limit: 1 }),
      ),
    );
    expect(pages.flatMap((p) => p.rows.map((w) => w.id))).toEqual(
      seats.rows.map((w) => w.id),
    );
    /* Asked for one of them, the page is the one it stands on. */
    const at = await list({
      p_query: key,
      p_by: 'seats',
      p_limit: 1,
      p_find: ids[0],
    });
    expect([at.offset, at.rows[0]!.id]).toEqual([2, ids[0]]);
    /* One scale, whatever is being read. */
    expect(at.top).toEqual(all.top);
    expect((await list({ p_query: key, p_only: 'closed' })).total).toBe(3);
    expect((await list({ p_query: key, p_only: 'suspended' })).total).toBe(0);
    expect((await list({ p_all_below: 200 })).complete).toBe(
      (await list()).everything <= 200,
    );
  });
  it('folds letters exactly as the browser does', async () => {
    for (const s of [
      'أكاديمية القُوّة',
      'نادى الجزيرة',
      'ÉCOLE Zürich',
      'Iron  Gym',
      'ـمــركـز آمال إبداع',
      'مؤسسة ئ',
      'ＦＵＬＬ width',
      '  x ',
    ]) {
      const [r] = await db`select app_private.fold_name(${s}) as v`;
      expect(r!.v, s).toBe(fold(s));
    }
  });
  it('refuses questions that make no sense', async () => {
    for (const p of [
      { p_by: 'name' },
      { p_only: 'none' },
      { p_offset: -1 },
      { p_limit: 0 },
      { p_limit: 500 },
    ])
      expect(await call('po_workspace_directory', p)).toEqual({
        status: 'invalid_input',
      });
  });
});

describe('opening one', () => {
  it('needs a name and an address, and nothing else', async () => {
    const { id, r } = await make({ name: '  نادي   النيل ' });
    expect(r).toMatchObject({ status: 'ok', again: false, same: true });
    const d = await deal(id);
    expect(d.row).toMatchObject({
      name: 'نادي النيل',
      limit: null,
      offers: 0,
      share: 5,
      life: 'live',
      owner: null,
    });
    expect(d).toMatchObject({
      prices: [],
      off: [],
      owner: null,
      next: null,
      coaches: { limit: null },
      sales: { limit: null },
    });
  });
  it('takes everything at once', async () => {
    const { id } = await make({
      clients: 120,
      coaches: 4,
      sales: null,
      rate: 750,
      packages: [
        pack(),
        pack({ days: 90, price_minor: '120000' }),
        pack({ currency: 'USD', price_minor: '9900', ar: '' }),
      ],
      off: ['leaderboard'],
      look: {
        color: '#8A3FFC',
        corner: 'soft',
        tone: 'warm',
        preset: 'custom',
      },
      owner: { id: ownerA.userId },
    });
    const d = await deal(id);
    expect(d.row).toMatchObject({
      limit: 120,
      share: 7.5,
      offers: 3,
      owner: { id: ownerA.userId, joined: true },
      mark: { colour: '#8A3FFC', corners: 'rounded', tone: 'warm' },
      from: { amount: 450, money: 'EGP' },
    });
    expect(d.off).toEqual(['leaderboard']);
    expect(d.prices.map((p) => [p.days, p.amount, p.money, p.ar])).toEqual([
      [30, 450, 'EGP', 'بداية'],
      [90, 1200, 'EGP', 'بداية'],
      [30, 99, 'USD', 'Start'],
    ]);
  });
  it('opens one, however often and however fast it is asked', async () => {
    const id = randomUUID();
    const sketch = { name: 'Twice', slug: slug(), packages: [pack()] };
    const answers = await Promise.all(
      [1, 2, 3].map(() =>
        call('po_workspace_create', { p_id: id, p_sketch: sketch }),
      ),
    );
    expect(answers.map((a) => a.status)).toEqual(['ok', 'ok', 'ok']);
    expect(answers.filter((a) => a.again === false)).toHaveLength(1);
    const later = await call('po_workspace_create', {
      p_id: id,
      p_sketch: { ...sketch, name: 'Other' },
    });
    expect(later).toMatchObject({ status: 'ok', again: true, same: false });
    expect((await deal(id)).row).toMatchObject({ name: 'Twice', offers: 1 });
  });
  it('gives an address to one of them only, and says which one is free', async () => {
    const s = slug();
    const answers = await Promise.all([make({ slug: s }), make({ slug: s })]);
    expect(answers.map((a) => a.r.status).sort()).toEqual([
      'address_taken',
      'ok',
    ]);
    expect(answers.find((a) => a.r.status !== 'ok')!.r.next).toBe(`${s}-2`);
    expect(await call('po_workspace_address', { p_slug: s })).toEqual({
      status: 'ok',
      free: false,
      next: `${s}-2`,
    });
    await make({ slug: `${s}-2` });
    expect(await call('po_workspace_address', { p_slug: s })).toMatchObject({
      next: `${s}-3`,
    });
    expect(await call('po_workspace_address', { p_slug: 'No Good' })).toEqual({
      status: 'invalid_input',
    });
  });
  it('leaves nothing behind when any part of it fails', async () => {
    for (const [bad, status] of [
      [{ packages: [pack(), pack({ price_minor: '0' })] }, 'invalid_package'],
      [
        {
          packages: [
            pack(),
            pack({ en: 'b' }),
            pack({ en: 'c' }),
            pack({ en: 'd' }),
          ],
        },
        'no_place',
      ],
      [{ clients: 0 }, 'invalid_input'],
      [{ rate: 10001 }, 'invalid_input'],
      [{ off: ['money'] }, 'invalid_input'],
      [{ off: ['registration_links'] }, 'invalid_input'],
      [
        {
          look: {
            color: 'red',
            corner: 'soft',
            tone: 'warm',
            preset: 'custom',
          },
        },
        'invalid_input',
      ],
      [{ owner: { name: 'Hana', email: 'not an email' } }, 'owner_email'],
      [
        { owner: { name: 'Coach', email: f.trainerA.email } },
        'owner_email_taken',
      ],
      [{ owner: { id: f.trainerA.userId } }, 'owner_gone'],
      [{ name: ' ' }, 'invalid_name'],
      [{ slug: '-x' }, 'invalid_address'],
      [{ surprise: 1 }, 'invalid_input'],
    ] as [Json, string][]) {
      const { id, r } = await make({ clients: 5, packages: [pack()], ...bad });
      expect(r.status, JSON.stringify(bad)).toBe(status);
      const [left] =
        await db`select (select count(*) from public.workspaces where id=${id})::int + (select count(*) from public.package_offers where workspace_id=${id})::int
        + (select count(*) from app_private.workspace_terms where workspace_id=${id})::int + (select count(*) from app_private.workspace_owner_requests where workspace_id=${id})::int as n`;
      expect(left!.n).toBe(0);
    }
  });
  it('copies what is sold, and nobody and nothing that is private', async () => {
    const from = await make({
      rate: 1000,
      clients: 50,
      packages: [pack({ en: 'Copied' })],
      owner: { id: ownerA.userId },
    });
    const [offer] =
      await db`select o.id, o.package_id, o.duration_months, o.duration_days, o.tier_rank from public.package_offers o where o.workspace_id=${from.id}`;
    await call('publish_package_version_with_description', {
      workspace_id: from.id,
      package_id: offer!.package_id,
      duration_months: offer!.duration_months,
      duration_days: offer!.duration_days,
      tier_rank: offer!.tier_rank,
      name_ar: 'منسوخة',
      name_en: 'Copied',
      price_minor: 45000,
      currency: 'EGP',
      commission_rate_bp: 1000,
      description_ar: 'وصف',
      description_en: 'What it is',
    });
    const d = await deal(from.id);
    const to = await make({
      rate: 600,
      packages: d.prices.map((p) => ({
        from: p.from,
        en: p.en,
        ar: p.ar,
        days: p.days,
        price_minor: String(p.amount * 100),
        currency: p.money,
      })),
    });
    const [v] =
      await db`select v.description_en, v.commission_rate_bp, v.version, o.id <> ${offer!.id} as other from public.package_offers o join public.package_versions v on v.id=o.current_version_id where o.workspace_id=${to.id}`;
    expect(v).toEqual({
      description_en: 'What it is',
      commission_rate_bp: 600,
      version: 1,
      other: true,
    });
    const [n] =
      await db`select (select count(*) from public.clients where workspace_id=${to.id})::int + (select count(*) from public.workspace_memberships where workspace_id=${to.id})::int
      + (select count(*) from public.registration_links where workspace_id=${to.id})::int + (select count(*) from public.payment_events where workspace_id=${to.id})::int as n`;
    expect(n!.n).toBe(0);
  });
});

describe('changing one', () => {
  it('saves everything together, or nothing at all', async () => {
    const { id } = await make({ packages: [pack()] });
    const was = await deal(id);
    const keep = was.prices.map((p) => ({
      offer: p.offer,
      en: p.en,
      ar: p.ar,
      days: p.days,
      price_minor: '50000',
      currency: p.money,
    }));
    expect(
      await save(id, {
        clients: 10,
        rate: 900,
        packages: [...keep, pack({ days: 90, price_minor: '' })],
      }),
    ).toMatchObject({ status: 'invalid_package', at: 2 });
    expect(await deal(id)).toMatchObject({
      row: { limit: null, share: 5 },
      prices: [{ amount: 450 }],
    });
    expect(
      await save(
        id,
        { clients: 10, rate: 900, packages: keep },
        undefined,
        true,
      ),
    ).toEqual({ status: 'ok' });
    expect((await deal(id)).row.limit).toBeNull();
    expect(
      await save(id, {
        clients: 10,
        rate: 900,
        packages: [...keep, pack({ days: 90 })],
      }),
    ).toMatchObject({ status: 'ok' });
    const now = await deal(id);
    expect(now).toMatchObject({
      row: { limit: 10, share: 9, offers: 2 },
      prices: [{ amount: 500, offer: was.prices[0]!.offer }, { amount: 450 }],
    });
  });
  it('a new percentage is for new subscriptions only', async () => {
    const ids = await db.begin((tx) => graph(tx, f));
    const read = async () => {
      const [r] =
        await db`select (select commission_rate_bp from public.subscriptions where id=${ids.subscription}) as rate,
        (select commission_minor::text from public.payment_events where id=${ids.event}) as earned,
        (select v.commission_rate_bp from public.registration_links l join public.package_versions v on v.id=l.package_version_id where l.id=${f.link}) as link,
        (select md5(string_agg(v::text, '' order by v.id)) from public.package_versions v where v.workspace_id=${f.wsA.id} and v.published_at < ${since}) as versions`;
      return r;
    };
    const since = new Date();
    const before = await read();
    const report = async () =>
      (
        await call('po_reporting_aggregate', {
          p_workspace_id: f.wsA.id,
          p_month_start: null,
          p_package_id: null,
        })
      ).workspaces;
    const money = await report();
    expect((await save(f.wsA.id, { rate: 1250 })).status).toBe('ok');
    expect((await save(f.wsA.id, { rate: 0 })).status).toBe('ok');
    expect((await save(f.wsA.id, { rate: 1500 })).status).toBe('ok');
    expect(await read()).toEqual(before);
    expect(await report()).toEqual(money);
    const [now] =
      await db`select min(v.commission_rate_bp) as a, max(v.commission_rate_bp) as b from public.package_offers o join public.package_versions v on v.id=o.current_version_id where o.workspace_id=${f.wsA.id}`;
    expect(now).toEqual({ a: 1500, b: 1500 });
    const [log] =
      await db`select details from public.audit_events where workspace_id=${f.wsA.id} and action='workspace_terms.changed' order by id desc limit 1`;
    expect(log!.details).toEqual({ before: 0, after: 1500 });
  });
  it('shows percentages that do not agree, and one number makes them agree', async () => {
    const { id } = await make({ packages: [pack(), pack({ days: 90 })] });
    const [o] =
      await db`select o.package_id, o.duration_months, o.duration_days, o.tier_rank from public.package_offers o where o.workspace_id=${id} and o.duration_days=90`;
    await call('publish_package_version_with_description', {
      workspace_id: id,
      package_id: o!.package_id,
      duration_months: o!.duration_months,
      duration_days: 90,
      tier_rank: o!.tier_rank,
      name_ar: 'ب',
      name_en: 'b',
      price_minor: 90000,
      currency: 'EGP',
      commission_rate_bp: 800,
      description_ar: '',
      description_en: '',
    });
    expect((await deal(id)).row).toMatchObject({
      share: null,
      low: 5,
      high: 8,
    });
    await save(id, { rate: 500 });
    expect((await deal(id)).row).toMatchObject({ share: 5, low: 5, high: 5 });
  });
  it('puts a package away instead of deleting it, and finds its place again', async () => {
    const { id } = await make({ packages: [pack(), pack({ en: 'Second' })] });
    const d = await deal(id);
    const row = (p: Deal['prices'][number], over: Json = {}) => ({
      offer: p.offer,
      en: p.en,
      ar: p.ar,
      days: p.days,
      price_minor: String(p.amount * 100),
      currency: p.money,
      ...over,
    });
    /* Two of the same length: the second one stands behind the first. */
    expect(d.prices.map((p) => p.en)).toEqual(['Start', 'Second']);
    await save(id, { packages: [row(d.prices[1]!)] });
    expect((await deal(id)).prices.map((p) => p.en)).toEqual(['Second']);
    const [kept] =
      await db`select count(*)::int as n from public.package_offers where workspace_id=${id}`;
    expect(kept!.n).toBe(2);
    /* Another length is another place. The old one is put away and the new one is sold. */
    const e = await deal(id);
    await save(id, {
      packages: [row(e.prices[0]!, { days: 180 }), pack({ en: 'Back' })],
    });
    const g = await deal(id);
    expect(g.prices.map((p) => [p.en, p.days])).toEqual([
      ['Back', 30],
      ['Second', 180],
    ]);
    expect(
      await save(id, {
        packages: [
          pack(),
          pack({ en: '2' }),
          pack({ en: '3' }),
          pack({ en: '4' }),
        ],
      }),
    ).toMatchObject({ status: 'no_place', at: 4 });
    expect(await save(id, { packages: [] })).toMatchObject({ status: 'ok' });
    expect((await deal(id)).row.offers).toBe(0);
  });
  it('says when somebody else was first, and never when the answer was only lost', async () => {
    const { id } = await make({ packages: [pack()] });
    const seen = (await deal(id)).seen;
    expect(
      (await save(id, { clients: 20, off: ['leaderboard'] }, seen)).status,
    ).toBe('ok');
    /* The same again, as after a lost answer. */
    expect(
      (await save(id, { clients: 20, off: ['leaderboard'] }, seen)).status,
    ).toBe('ok');
    const other = await save(id, { clients: 30 }, seen);
    expect(other).toMatchObject({
      status: 'changed_elsewhere',
      parts: ['clients'],
    });
    expect(dealFrom(other.deal)!.row.limit).toBe(20);
    /* What somebody else changed next to it is no reason to stop. */
    expect((await save(id, { sales: 3 }, seen)).status).toBe('ok');
    const race = await deal(id);
    const both = await Promise.all([
      save(id, { clients: 40 }, race.seen),
      save(id, { clients: 50 }, race.seen),
    ]);
    expect(both.map((x) => x.status).sort()).toEqual([
      'changed_elsewhere',
      'ok',
    ]);
  });
  it('never takes a seat somebody sits on', async () => {
    const d = await deal(f.wsA.id);
    const crew = d.coaches.n;
    expect(crew).toBeGreaterThan(0);
    if (d.row.used > 0)
      expect(
        await save(f.wsA.id, { clients: d.row.used - 1 || 0 }),
      ).toMatchObject({
        status: d.row.used > 1 ? 'seats_taken' : 'invalid_input',
      });
    await save(f.wsA.id, { coaches: crew });
    if (crew > 1)
      expect(await save(f.wsA.id, { coaches: crew - 1 })).toMatchObject({
        status: 'seats_taken',
        part: 'coaches',
        used: crew,
      });
    expect(
      (await save(f.wsA.id, { coaches: null, clients: null })).status,
    ).toBe('ok');
    expect((await deal(f.wsA.id)).coaches.limit).toBeNull();
  });
  it('switches features with what they need', async () => {
    const { id } = await make();
    expect(
      (
        await save(id, {
          off: ['registration_links', 'installments', 'check_ins'],
        })
      ).status,
    ).toBe('ok');
    expect((await deal(id)).off.sort()).toEqual([
      'check_ins',
      'installments',
      'registration_links',
    ]);
    expect((await save(id, { off: ['registration_links'] })).status).toBe(
      'invalid_input',
    );
    expect((await deal(id)).off).toHaveLength(3);
    expect((await save(id, { off: [] })).status).toBe('ok');
  });
  it('keeps its look, and hides it from nobody who should see it', async () => {
    const { id } = await make();
    const look = {
      color: '#123ABC',
      corner: 'tight',
      tone: 'cool',
      preset: 'custom',
    };
    expect((await save(id, { look })).status).toBe('ok');
    expect((await deal(id)).row.mark).toMatchObject({
      colour: '#123ABC',
      corners: 'compact',
      tone: 'cool',
      logo: null,
    });
    const [b] =
      await db`select v.fields->>'color' as color, v.fields#>>'{name,ar}' as name from app_private.branding_current_publications c join app_private.branding_published_versions v on v.id=c.version_id where c.workspace_id=${id}`;
    expect(b).toEqual({ color: '#123ABC', name: (await deal(id)).row.name });
    expect((await save(id, { logo: 99 })).status).toBe('changed_elsewhere');
    expect((await save(id, { look, logo: 'drop' })).status).toBe('ok');
  });
  it('is still there after it was stopped', async () => {
    const { id } = await make({
      packages: [pack()],
      owner: { id: ownerA.userId },
    });
    await call('po_set_workspace_lifecycle', {
      p_workspace_id: id,
      p_action: 'suspend',
    });
    expect((await deal(id)).row.life).toBe('suspended');
    expect((await save(id, { rate: 700, clients: 5 })).status).toBe('ok');
    expect(await save(id, { owner: { id: ownerB.userId } })).toEqual({
      status: 'workspace_stopped',
    });
    await call('po_set_workspace_lifecycle', {
      p_workspace_id: id,
      p_action: 'reactivate',
    });
    expect((await deal(id)).row).toMatchObject({
      life: 'live',
      share: 7,
      limit: 5,
    });
  });
  it('answers plainly to nonsense', async () => {
    expect(
      await call('po_workspace_deal', { p_workspace_id: randomUUID() }),
    ).toEqual({ status: 'not_found' });
    expect(
      await call('po_workspace_save', {
        p_workspace_id: randomUUID(),
        p_seen: {},
        p_change: { clients: 1 },
      }),
    ).toEqual({ status: 'not_found' });
    const { id } = await make();
    for (const c of [
      {},
      { price: 1 },
      { clients: 'many' },
      { clients: 1.5 },
      { rate: '5' },
      { packages: [pack({ offer: 'x' })] },
      { owner: 'me' },
    ])
      expect((await save(id, c)).status, JSON.stringify(c)).toBe(
        'invalid_input',
      );
  });
});

describe('its owner', () => {
  const invited = (email = `hana-${randomUUID()}@example.test`) => ({
    name: 'Hana Adel',
    email,
  });
  const newcomer = async (email: string, joined: boolean) => {
    const u = await admin().auth.admin.createUser({
      email,
      password: `Aa1!${randomUUID()}`,
      email_confirm: joined,
    });
    if (u.error) throw new Error(u.error.message);
    await db`insert into public.staff_profiles(user_id,role,display_name) values(${u.data.user.id},'workspace_owner','Hana Adel')`;
    return { userId: u.data.user.id } as Staff;
  };
  const member = (ws: string, user: string) =>
    db`insert into public.workspace_memberships(workspace_id,user_id,granted_by) values(${ws},${user},${f.po.userId})`;
  const runs = async (id: string) =>
    (
      await db`select user_id from public.workspace_memberships m where workspace_id=${id} and revoked_at is null order by granted_at`
    ).map((r) => r.user_id as string);

  it('one that is known takes over at once', async () => {
    const { id } = await make({ owner: { id: ownerA.userId } });
    expect((await save(id, { owner: { id: ownerB.userId } })).status).toBe(
      'ok',
    );
    expect(await runs(id)).toEqual([ownerB.userId]);
    /* Written by email instead of picked from the list. */
    expect(
      (
        await save(id, {
          owner: { name: 'Anybody', email: ` ${ownerA.email.toUpperCase()} ` },
        })
      ).status,
    ).toBe('ok');
    expect(await runs(id)).toEqual([ownerA.userId]);
  });
  it('an invitation waits for the workspace, is carried out once and can be tried again', async () => {
    const who = invited();
    const { id } = await make({ owner: who });
    expect((await deal(id)).next).toMatchObject({
      state: 'waiting',
      email: who.email,
      name: 'Hana Adel',
    });
    const takes = await Promise.all(
      [1, 2, 3].map(() =>
        call('po_owner_request_take', { p_workspace_id: id }),
      ),
    );
    expect(takes.map((t) => t.status).sort()).toEqual(['busy', 'busy', 'ok']);
    const t = takes.find((x) => x.status === 'ok')!;
    await call('po_owner_request_settle', {
      p_request: t.request,
      p_user_id: null,
      p_problem: 'unavailable',
    });
    expect((await deal(id)).next).toMatchObject({
      state: 'failed',
      problem: 'unavailable',
    });
    const user = await newcomer(who.email, false);
    await member(id, user.userId);
    expect((await settleOwner(id, user)).s).toEqual({ status: 'ok' });
    const d = await deal(id);
    expect(d).toMatchObject({
      next: null,
      owner: { id: user.userId, invite: { sentAt: null, times: 0 } },
      row: { owner: { joined: false } },
    });
    expect(await call('po_owner_request_take', { p_workspace_id: id })).toEqual(
      { status: 'nothing' },
    );
  });
  it('the one before stays until the new one is in', async () => {
    const { id } = await make({ owner: { id: ownerA.userId } });
    const who = invited();
    await save(id, { owner: who });
    const user = await newcomer(who.email, false);
    await member(id, user.userId);
    await settleOwner(id, user);
    expect(await deal(id)).toMatchObject({
      owner: { id: ownerA.userId },
      next: { state: 'invited', id: user.userId },
    });
    expect(await runs(id)).toHaveLength(2);
    await db`update auth.users set email_confirmed_at=now() where id=${user.userId}`;
    expect(await runs(id)).toEqual([user.userId]);
    expect(await deal(id)).toMatchObject({
      owner: { id: user.userId, invite: null },
      next: null,
    });
    const [log] =
      await db`select details from public.audit_events where workspace_id=${id} and action='staff.membership_revoked' order by id desc limit 1`;
    expect(log!.details).toMatchObject({ replaced_by: user.userId });
  });
  it('an invitation can be taken back, or go to somebody else', async () => {
    const { id } = await make({ owner: { id: ownerA.userId } });
    const who = invited();
    await save(id, { owner: who });
    const user = await newcomer(who.email, false);
    await member(id, user.userId);
    await settleOwner(id, user);
    expect((await save(id, { owner: 'keep' })).status).toBe('ok');
    expect(await runs(id)).toEqual([ownerA.userId]);
    await save(id, { owner: invited() });
    expect((await save(id, { owner: { id: ownerB.userId } })).status).toBe(
      'ok',
    );
    expect(await runs(id)).toEqual([ownerB.userId]);
    expect((await deal(id)).next).toBeNull();
    /* Joining later changes nothing any more. */
    await db`update auth.users set email_confirmed_at=now() where id=${user.userId}`;
    expect(await runs(id)).toEqual([ownerB.userId]);
  });
  it('an email that became an owner meanwhile is simply added', async () => {
    const who = invited();
    const { id } = await make({ owner: who });
    const user = await newcomer(who.email, true);
    expect((await settleOwner(id, null, 'email_taken')).s).toEqual({
      status: 'ok',
    });
    expect(await runs(id)).toEqual([user.userId]);
    /* One that belongs to somebody else stays a question for the owner. */
    const other = invited();
    const b = await make({ owner: other });
    await admin().auth.admin.createUser({
      email: other.email,
      email_confirm: true,
    });
    await settleOwner(b.id, null, 'email_taken');
    expect((await deal(b.id)).next).toMatchObject({
      state: 'failed',
      problem: 'email_taken',
    });
  });
  it('finds them by name and by email, and says what they run', async () => {
    const r = await call('po_workspace_owners', { p_query: ownerB.email });
    expect(r.people).toMatchObject([{ id: ownerB.userId, joined: true }]);
    expect((r.people as { many: number }[])[0]!.many).toBeGreaterThan(0);
    expect(
      (await call('po_workspace_owners', { p_query: f.trainerA.email })).people,
    ).toEqual([]);
  });
});

describe('drafts', () => {
  it('are kept, belong to whoever wrote them, and never overwrite each other', async () => {
    const id = randomUUID();
    const put = (rev: number, sketch: Json) =>
      call('po_workspace_draft_save', {
        p_id: id,
        p_revision: rev,
        p_sketch: sketch,
      });
    expect(await put(0, { name: 'a' })).toEqual({ status: 'ok', revision: 1 });
    expect(await put(1, { name: 'b' })).toEqual({ status: 'ok', revision: 2 });
    expect(await put(1, { name: 'c' })).toEqual({
      status: 'changed_elsewhere',
      revision: 2,
      sketch: { name: 'b' },
    });
    expect(await put(1, { name: 'b' })).toEqual({ status: 'ok', revision: 2 });
    const [row] =
      await db`select written_by from app_private.workspace_drafts where id=${id}`;
    expect(row!.written_by).toBe(f.po.userId);
    /* Written by somebody else: not there, not to be changed and not to be thrown away. */
    await db`update app_private.workspace_drafts set written_by=(select user_id from public.staff_profiles where role='platform_owner' and user_id<>${f.po.userId} limit 1) where id=${id} and exists (select 1 from public.staff_profiles where role='platform_owner' and user_id<>${f.po.userId})`;
    const [mine] =
      await db`select written_by=${f.po.userId} as mine from app_private.workspace_drafts where id=${id}`;
    if (!mine!.mine) {
      expect(
        ((await call('po_workspace_drafts')).drafts as { id: string }[]).some(
          (d) => d.id === id,
        ),
      ).toBe(false);
      expect(await put(2, { name: 'z' })).toEqual({ status: 'invalid_input' });
      await call('po_workspace_draft_drop', { p_id: id });
      const [still] =
        await db`select count(*)::int as n from app_private.workspace_drafts where id=${id}`;
      expect(still!.n).toBe(1);
    }
  });
  it('are gone once they are opened, and cannot come back', async () => {
    const id = randomUUID();
    await call('po_workspace_draft_save', {
      p_id: id,
      p_revision: 0,
      p_sketch: { name: 'a' },
    });
    await make({}, id);
    expect(
      ((await call('po_workspace_drafts')).drafts as { id: string }[]).some(
        (d) => d.id === id,
      ),
    ).toBe(false);
    expect(
      await call('po_workspace_draft_save', {
        p_id: id,
        p_revision: 1,
        p_sketch: { name: 'b' },
      }),
    ).toEqual({ status: 'opened' });
  });
  it('stay small', async () => {
    expect(
      await call('po_workspace_draft_save', {
        p_id: randomUUID(),
        p_revision: 0,
        p_sketch: { logo: 'x'.repeat(700_000) },
      }),
    ).toEqual({ status: 'invalid_input' });
  });
});
