import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  checked,
  registrationFixture,
  secret,
  sql,
  type RegistrationFixture,
} from './registration-links-fixture';

const db = sql();
let f: RegistrationFixture;
let version: string;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers are checked by value, not by type
type Json = Record<string, any>;

const TWO = [
  { seq: 1, amount_minor: '400', due_offset_days: 0 },
  { seq: 2, amount_minor: '800', due_offset_days: 30 },
];
const make = (patch: Json = {}, client = f.po.client) =>
  client.rpc('po_issue_registration_link', {
    p_workspace_id: f.wsA.id,
    p_package_version_id: version,
    p_token_hash: secret().hash,
    p_installments: null,
    p_note: '',
    p_request_key: randomUUID(),
    ...patch,
  });
const read = async (patch: Json = {}) =>
  checked(
    await f.po.client.rpc('po_registration_links_page', {
      p_workspace_id: f.wsA.id,
      ...patch,
    }),
  ) as Json;
const links = async () =>
  (
    await db`select count(*)::int as n from public.registration_links where workspace_id=${f.wsA.id}`
  )[0]!.n as number;

beforeAll(async () => {
  f = await registrationFixture();
  version = f.p.offer.current_version_id;
});
afterAll(() => db.end());

describe('making a link', () => {
  it('returns the link with its schedule and its trimmed note, and never an address', async () => {
    const made = checked(
      await make({ p_installments: TWO, p_note: '  Mona, from Instagram ' }),
    ) as Json;
    expect(made).toMatchObject({
      package_version_id: version,
      status: 'valid',
      price_minor: '1200',
      note: 'Mona, from Instagram',
      client: null,
      installments: TWO,
    });
    expect(JSON.stringify(made)).not.toMatch(/token|hash/i);
    const page = await read();
    expect(page.items[0]).toEqual(made);
    expect(page.next.id).toBe(made.id);
    expect(page.allowance).toMatchObject({ used: 1, limit: 50 });
  });

  it('makes one link for one request, however often it is asked', async () => {
    const key = randomUUID();
    const before = await links();
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => make({ p_request_key: key })),
    );
    expect(answers.filter((a) => !a.error)).toHaveLength(1);
    for (const a of answers.filter((x) => x.error))
      expect(a.error).toMatchObject({ message: 'duplicate_request' });
    expect(await links()).toBe(before + 1);
  });

  it('leaves nothing behind when the terms are refused', async () => {
    const before = await links();
    for (const [patch, message] of [
      [{ p_installments: [TWO[0]] }, 'invalid_input'],
      [{ p_installments: [] }, 'invalid_input'],
      [{ p_installments: {} }, 'invalid_input'],
      [
        { p_installments: TWO.map((x) => ({ ...x, amount_minor: '1' })) },
        'invalid_input',
      ],
      [
        { p_installments: [{ ...TWO[0], due_offset_days: 1 }, TWO[1]] },
        'invalid_input',
      ],
      [{ p_note: 'x'.repeat(121) }, 'invalid_input'],
      [{ p_request_key: null }, 'invalid_input'],
      [{ p_token_hash: 'nope' }, 'invalid_input'],
      [{ p_package_version_id: randomUUID() }, 'not_permitted'],
      [{ p_workspace_id: f.wsB.id }, 'not_permitted'],
    ] as const)
      expect((await make(patch)).error?.message, JSON.stringify(patch)).toBe(
        message,
      );
    expect(await links()).toBe(before);
    const [n] =
      await db`select count(*)::int as n from app_private.registration_link_notes where workspace_id=${f.wsA.id}`;
    expect(n!.n).toBe(1);
  });

  it('says that the workspace is full, and works again when it is not', async () => {
    await db`insert into public.workspace_limits(workspace_id,max_clients) values(${f.wsA.id},1)
      on conflict (workspace_id) do update set max_clients=1`;
    const page = await read();
    expect(page.room).toMatchObject({ limit: 1, used: 0, full: false });
    expect((await make()).error).toBeNull();
    await db`update public.workspace_limits set max_clients=null where workspace_id=${f.wsA.id}`;
    expect((await read()).room.limit).toBeNull();
  });

  it('is refused while links are switched off, and the page still reads', async () => {
    await db`insert into public.workspace_features(workspace_id,feature_id,enabled,updated_by) values(${f.wsA.id},'registration_links',false,${f.po.userId})
      on conflict (workspace_id,feature_id) do update set enabled=false`;
    expect((await make()).error).toMatchObject({ code: '42501' });
    const page = await read();
    expect(page).toMatchObject({
      status: 'ok',
      room: null,
      can: { links: false },
    });
    expect(page.items.length).toBeGreaterThan(0);
    await db`update public.workspace_features set enabled=true where workspace_id=${f.wsA.id}`;
  });
});

describe('notes', () => {
  it('cannot be changed, removed or read around the page', async () => {
    await expect(
      db`update app_private.registration_link_notes set note='other' where workspace_id=${f.wsA.id}`,
    ).rejects.toThrow();
    await expect(
      db`delete from app_private.registration_link_notes where workspace_id=${f.wsA.id}`,
    ).rejects.toThrow();
    const roles = ['anon', 'authenticated', 'service_role', 'branding_definer'];
    for (const role of roles) {
      const [r] =
        await db`select has_table_privilege(${role}, 'app_private.registration_link_notes', 'select') as notes,
        has_table_privilege(${role}, 'app_private.registration_link_messages', 'select') as messages`;
      expect(r, role).toEqual({ notes: false, messages: false });
    }
  });

  it('are not part of what the public page is told', async () => {
    const s = secret();
    checked(await make({ p_token_hash: s.hash, p_note: 'Very private words' }));
    const { data } = await f.po.client.rpc('registration_link_open', {
      token: s.token,
    });
    expect(JSON.stringify(data)).not.toContain('Very private');
  });
});

describe('the list', () => {
  it('counts what every choice would leave, and finds by note', async () => {
    const all = await read();
    const split = all.facets.payment.installments as number;
    expect(split).toBe(1);
    const narrowed = await read({ p_payment: 'installments' });
    expect(narrowed.total).toBe(split);
    expect(narrowed.pool).toBe(all.total);
    /* Its own question is answered as if it had not been asked yet. */
    expect(narrowed.facets.payment).toEqual(all.facets.payment);
    expect(narrowed.facets.currency).toEqual({ [all.currencies[0]]: 1 });
    const day = Object.keys(all.days)[0]!;
    expect((await read({ p_created_on: day })).total).toBe(all.days[day]);
    expect((await read({ p_created_on: '2020-01-01' })).total).toBe(0);
    expect((await read({ p_search: 'instagram' })).total).toBe(1);
    expect((await read({ p_search: '100%_nobody' })).total).toBe(0);
    expect((await read({ p_tab: 'open' })).total).toBe(all.counts.open);
    expect((await read({ p_tab: 'expired' })).total).toBe(0);
  });

  it('keeps every link on exactly one page', async () => {
    const ids: string[] = [];
    let page = 1;
    for (;;) {
      const r = await read({ p_page: page, p_page_size: 3 });
      ids.push(...r.items.map((x: Json) => x.id));
      if (page * 3 >= r.total) break;
      page++;
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(await links());
    expect((await read({ p_page: 999, p_page_size: 3 })).page).toBe(page);
  });

  it('refuses questions it does not know', async () => {
    for (const patch of [
      { p_tab: 'x' },
      { p_sort: 'x' },
      { p_market: 'x' },
      { p_payment: 'x' },
      { p_search: 'x'.repeat(101) },
    ])
      expect(
        (
          await f.po.client.rpc('po_registration_links_page', {
            p_workspace_id: f.wsA.id,
            ...patch,
          })
        ).error?.message,
      ).toBe('invalid_input');
    expect(
      checked(
        await f.po.client.rpc('po_registration_links_page', {
          p_workspace_id: randomUUID(),
        }),
      ),
    ).toEqual({ status: 'not_found' });
  });
});

describe('client messages', () => {
  const body = (text: string) => [text, { v: 'package' }, '\n', { v: 'link' }];
  const save = (patch: Json = {}, client = f.po.client) =>
    client.rpc('po_save_link_message', {
      p_id: randomUUID(),
      p_name: 'Mine',
      p_ar: body('أهلًا '),
      p_en: body('Hi '),
      ...patch,
    });

  it('are kept for the person who wrote them, chosen, changed and dropped', async () => {
    const id = randomUUID();
    expect(checked(await save({ p_id: id }))).toBe('ok');
    expect(checked(await save({ p_id: id, p_name: 'Mine again' }))).toBe('ok');
    let kept = checked(await f.po.client.rpc('po_link_messages')) as Json;
    expect(kept).toEqual({
      chosen: id,
      list: [{ id, name: 'Mine again', ar: body('أهلًا '), en: body('Hi ') }],
    });
    expect(
      (await f.po.client.rpc('po_choose_link_message', { p_id: null })).error,
    ).toBeNull();
    kept = checked(await f.po.client.rpc('po_link_messages')) as Json;
    expect(kept.chosen).toBeNull();
    expect(
      (await f.po.client.rpc('po_choose_link_message', { p_id: id })).error,
    ).toBeNull();
    expect(
      (await f.po.client.rpc('po_drop_link_message', { p_id: id })).error,
    ).toBeNull();
    kept = checked(await f.po.client.rpc('po_link_messages')) as Json;
    expect(kept).toEqual({ chosen: null, list: [] });
  });

  it('never hold an address, a loose secret, an unknown detail or no link at all', async () => {
    const { token } = secret();
    for (const en of [
      [`https://app.example/register/${token}`, { v: 'link' }],
      [token.slice(0, 20), token.slice(20), { v: 'link' }],
      ['Hi ', { v: 'commission' }, { v: 'link' }],
      ['Hi ', { v: 'link', extra: 1 }],
      ['Hi '],
      [],
      'Hi',
      ['x '.repeat(2001), { v: 'link' }],
    ])
      expect(
        (await save({ p_en: en })).error?.message,
        JSON.stringify(en).slice(0, 60),
      ).toBe('invalid_input');
  });

  it('stop at twenty', async () => {
    const answers = await Promise.all(Array.from({ length: 22 }, () => save()));
    expect(answers.filter((a) => a.data === 'ok')).toHaveLength(20);
    expect(answers.filter((a) => a.data === 'too_many')).toHaveLength(2);
  });
});

it('answers neither coaches nor Sales', async () => {
  const others = { trainer: f.trainerA, sales: f.salesA };
  for (const [name, who] of Object.entries(others)) {
    const calls = [
      who.client.rpc('po_registration_links_page', {
        p_workspace_id: f.wsA.id,
      }),
      make({}, who.client),
      who.client.rpc('po_link_messages'),
      who.client.rpc('po_save_link_message', {
        p_id: randomUUID(),
        p_name: 'x',
        p_ar: [{ v: 'link' }],
        p_en: [{ v: 'link' }],
      }),
      who.client.rpc('po_choose_link_message', { p_id: null }),
      who.client.rpc('po_drop_link_message', { p_id: randomUUID() }),
      who.client.rpc('owner_offers', { p_workspace_id: f.wsA.id }),
    ];
    for (const r of await Promise.all(calls))
      expect(r.error?.code, name).toBe('42501');
  }
});

it('says by name that the day is over, and when it opens again', async () => {
  const { used } = (await read()).allowance as { used: number };
  const answers = await Promise.all(
    Array.from({ length: 50 - used + 5 }, () => make()),
  );
  expect(answers.filter((a) => !a.error)).toHaveLength(50 - used);
  for (const a of answers.filter((x) => x.error))
    expect(a.error).toMatchObject({ code: 'P0001', message: 'daily_limit' });
  const { allowance } = await read();
  expect(allowance.used).toBe(50);
  const [first] =
    await db`select min(created_at) + interval '24 hours' as at from public.registration_links where created_by=${f.po.userId}`;
  expect(Date.parse(allowance.free_at)).toBe(+(first!.at as Date));
}, 120_000);
