import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomInt, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { clientContext, type ClientContext } from './client-accounts-fixture';
import { admin, anonClient, checked, sql } from './harness';

/** Adding people once, however often it is asked (20270330021000). */
const db = sql();
let f: ClientContext;
const tag = () => randomUUID().replaceAll('-', '').slice(0, 12);
const phone = () =>
  `+2010${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
const person = () => {
  const t = tag();
  return {
    name: 'مريم عادل السيد',
    date_of_birth: '1990-04-12',
    username: `ba_${t}`,
    telegram_username: '',
    email: `ba-${t}@example.test`,
    phone: phone(),
    password: `Kamo-${t}`,
  };
};
type Person = ReturnType<typeof person>;
const parts = [
  { seq: 1, amount_minor: '400', due_offset_days: 0 },
  { seq: 2, amount_minor: '800', due_offset_days: 30 },
];
const request = (fields: Person, patch: Record<string, unknown> = {}) => ({
  workspace_id: f.wsA.id,
  package_version_id: f.p.versionId,
  fields,
  installments: null as unknown,
  ...patch,
});
type Answer = {
  status: string;
  client_id?: string;
  field?: string;
  again?: boolean;
  username?: string;
  password_kept?: boolean;
};
async function once(
  key: string,
  asked: ReturnType<typeof request>,
  who: SupabaseClient = f.po.client,
  spare?: string[],
) {
  const { data, error } = await who.rpc('manual_client_create_once', {
    p_request_key: key,
    request: asked,
    ...(spare ? { p_spare: spare } : {}),
  });
  expect(error).toBeNull();
  return data as Answer;
}
const people = async (email: string) =>
  (
    await db`select count(*)::int as n from public.clients where email_normalized = ${email}`
  )[0]!.n as number;
/** How many rows every table of the product holds. */
async function rows() {
  const tables =
    await db`select format('%I.%I', schemaname, tablename) as t from pg_tables where schemaname in ('public', 'app_private', 'auth') order by 1`;
  const [all] = await db.unsafe(
    `select ${tables.map(({ t }) => `(select count(*)::int from ${t}) as "${t}"`).join(', ')}`,
  );
  return all as Record<string, number>;
}

beforeAll(async () => {
  f = await clientContext();
});
afterAll(async () => {
  await db.end();
});

describe('one key, one client', () => {
  it('saves a person who waits for approval, with the price of the package and no money recorded', async () => {
    const p = person(),
      key = randomUUID();
    const before = await rows();
    const a = await once(
      key,
      request(p, { installments: parts }),
      f.woA.client,
    );
    const after = await rows();
    /* Everything that was written, anywhere. Nothing here is money, a subscription or a message. */
    expect(
      Object.fromEntries(
        Object.entries(after)
          .filter(([t, n]) => n !== before[t])
          .map(([t, n]) => [t, n - before[t]!]),
      ),
    ).toEqual({
      'app_private.account_identifier_claims': 1,
      'app_private.client_avatars': 1,
      'app_private.client_name_search': 1,
      'app_private.manual_client_installments': 2,
      'app_private.manual_client_requests': 1,
      'app_private.manual_client_terms': 1,
      'auth.identities': 1,
      'auth.users': 1,
      'public.audit_events': 2,
      'public.clients': 1,
    });
    expect(a).toMatchObject({
      status: 'ok',
      again: false,
      username: p.username,
      password_kept: true,
    });
    const [row] =
      await db`select c.approval_state, c.phone_e164, c.registration_link_id, t.price_minor::text as price, t.currency, t.created_by,
        (select price_minor::text from public.package_versions v where v.id = c.package_version_id) as sold,
        (select jsonb_agg(jsonb_build_object('seq', i.seq, 'amount_minor', i.amount_minor::text, 'due_offset_days', i.due_offset_days) order by i.seq)
          from app_private.manual_client_installments i where i.client_id = c.id) as parts,
        (select count(*)::int from app_private.client_avatars v where v.client_id = c.id) as drawings,
        (select count(*)::int from public.audit_events e where e.target_id = c.id and e.action = 'client.manual_created') as told
      from public.clients c join app_private.manual_client_terms t on t.client_id = c.id where c.id = ${a.client_id!}`;
    expect(row).toMatchObject({
      approval_state: 'pending-approval',
      phone_e164: p.phone,
      registration_link_id: null,
      price: '1200',
      sold: '1200',
      created_by: f.woA.userId,
      parts,
      drawings: 1,
      told: 1,
    });
    const signed = await anonClient().auth.signInWithPassword({
      email: p.email,
      password: p.password,
    });
    expect(signed.error).toBeNull();
  });

  it('gives the same client to the same question, and writes nothing more', async () => {
    const p = person(),
      key = randomUUID();
    const first = await once(key, request(p));
    const [before] =
      await db`select (select count(*)::int from public.audit_events) as told, (select count(*)::int from auth.users) as users`;
    const again = await once(key, request(p));
    expect(again).toMatchObject({
      status: 'ok',
      client_id: first.client_id,
      again: true,
      password_kept: true,
    });
    const [after] =
      await db`select (select count(*)::int from public.audit_events) as told, (select count(*)::int from auth.users) as users`;
    expect(after).toEqual(before);
    expect(await people(p.email)).toBe(1);
  });

  it('never hands over a password that does not sign in', async () => {
    const p = person(),
      key = randomUUID();
    await once(key, request(p));
    expect(
      await once(key, request({ ...p, password: 'Another-4821-one' })),
    ).toMatchObject({ status: 'ok', again: true, password_kept: false });
  });

  it('two presses at the same moment make one client', async () => {
    const p = person(),
      key = randomUUID();
    const got = await Promise.all(
      Array.from({ length: 4 }, () => once(key, request(p), f.woA.client)),
    );
    expect(new Set(got.map((x) => x.client_id)).size).toBe(1);
    expect(got.filter((x) => x.again === false)).toHaveLength(1);
    expect(await people(p.email)).toBe(1);
  });

  it('two people at two desks adding the same person: one is told that it is in use', async () => {
    const p = person();
    const got = await Promise.all([
      once(randomUUID(), request(p), f.woA.client),
      once(randomUUID(), request(p), f.po.client),
    ]);
    expect(got.map((x) => x.status).sort()).toEqual(['duplicate', 'ok']);
    expect(await people(p.email)).toBe(1);
  });

  it.each([
    ['name', (p: Person) => request({ ...p, name: 'منى عادل السيد' })],
    ['birthday', (p: Person) => request({ ...p, date_of_birth: '1991-04-12' })],
    ['email', (p: Person) => request({ ...p, email: `x${p.email}` })],
    ['phone', (p: Person) => request({ ...p, phone: phone() })],
    ['username', (p: Person) => request({ ...p, username: `z${tag()}` })],
    [
      'Telegram',
      (p: Person) => request({ ...p, telegram_username: 'mariam_1' }),
    ],
    ['payments', (p: Person) => request(p, { installments: parts })],
  ])('other details with the same key are refused: %s', async (_, other) => {
    const p = person(),
      key = randomUUID();
    await once(key, request(p));
    expect(await once(key, other(p))).toEqual({ status: 'key_used' });
    expect(await people(p.email)).toBe(1);
  });

  it('a key of somebody else, or for another gym, says nothing about anybody', async () => {
    const p = person(),
      key = randomUUID();
    await once(key, request(p), f.woA.client);
    expect(await once(key, request(p), f.po.client)).toEqual({
      status: 'key_used',
    });
    const [version] =
      await db`select v.id from public.package_versions v where v.workspace_id = ${f.wsB.id} limit 1`;
    expect(
      await once(
        key,
        request(p, {
          workspace_id: f.wsB.id,
          package_version_id: version?.id ?? f.p.versionId,
        }),
        f.po.client,
      ),
    ).toEqual({ status: 'key_used' });
  });

  it('a refused person can be corrected and saved with the same key', async () => {
    const taken = person(),
      p = person(),
      key = randomUUID();
    await once(randomUUID(), request(taken));
    /* A child with a parent's number: another person, who needs a number of their own. */
    expect(await once(key, request({ ...p, phone: taken.phone }))).toEqual({
      status: 'duplicate',
      field: 'phone',
    });
    expect(await people(p.email)).toBe(0);
    expect(await once(key, request(p))).toMatchObject({
      status: 'ok',
      again: false,
    });
  });

  it('takes another username only when one is offered', async () => {
    const a = person(),
      b = person(),
      key = randomUUID();
    await once(randomUUID(), request(a));
    const asked = request({ ...b, username: a.username });
    expect(await once(randomUUID(), asked)).toEqual({
      status: 'duplicate',
      field: 'username',
    });
    const spare = `${a.username.slice(0, 14)}4821`;
    const got = await once(key, asked, f.po.client, [a.username, spare]);
    expect(got).toMatchObject({ status: 'ok', username: spare });
    /* Asked again after a lost answer it is offered other names, and the first one stands. */
    expect(await once(key, asked, f.po.client, [`y${tag()}`])).toMatchObject({
      client_id: got.client_id,
      username: spare,
      again: true,
    });
  });

  it('finds the client although the package was withdrawn in between', async () => {
    const p = person(),
      key = randomUUID();
    const first = await once(key, request(p));
    const stop = (available: boolean) =>
      f.po.client.rpc('set_package_offer_available', {
        workspace_id: f.wsA.id,
        offer_id: f.p.offer.id,
        available,
      });
    checked(await stop(false));
    try {
      expect(await once(key, request(p))).toMatchObject({
        status: 'ok',
        client_id: first.client_id,
      });
      expect(await once(randomUUID(), request(person()))).toEqual({
        status: 'invalid_input',
      });
    } finally {
      checked(await stop(true));
    }
  });
});

describe('who may', () => {
  it('nobody but the Platform Owner and the owner of this gym', async () => {
    for (const who of [f.salesA, f.trainerA, f.trainerB]) {
      const p = person();
      expect(await once(randomUUID(), request(p), who.client)).toEqual({
        status: 'not_permitted',
      });
      expect(await people(p.email)).toBe(0);
      const known = await who.client.rpc('manual_client_known', {
        p_workspace_id: f.wsA.id,
        p_people: [{ email: p.email }],
      });
      expect(known.error?.code).toBe('42501');
    }
    const other = await f.woA.client.rpc('manual_client_known', {
      p_workspace_id: f.wsB.id,
      p_people: [{ email: 'a@example.test' }],
    });
    expect(other.error?.code).toBe('42501');
    expect(
      await once(
        randomUUID(),
        request(person(), { workspace_id: f.wsB.id }),
        f.woA.client,
      ),
    ).toEqual({ status: 'not_permitted' });
    const out = await anonClient().rpc('manual_client_create_once', {
      p_request_key: randomUUID(),
      request: request(person()),
    });
    expect(out.error).not.toBeNull();
  });

  it('a right taken away, or a suspended gym, also closes a key that was used', async () => {
    const p = person(),
      key = randomUUID();
    const first = await once(key, request(p), f.woA.client);
    await db`update public.workspace_memberships set revoked_at = now(), revoked_by = ${f.po.userId} where workspace_id = ${f.wsA.id} and user_id = ${f.woA.userId} and revoked_at is null`;
    try {
      expect(await once(key, request(p), f.woA.client)).toEqual({
        status: 'not_permitted',
      });
    } finally {
      checked(
        await admin().from('workspace_memberships').insert({
          workspace_id: f.wsA.id,
          user_id: f.woA.userId,
          granted_by: f.po.userId,
        }),
      );
    }
    expect(await once(key, request(p), f.woA.client)).toMatchObject({
      client_id: first.client_id,
    });
    await db`update public.workspaces set suspended_at = now() where id = ${f.wsA.id}`;
    try {
      expect(await once(key, request(p), f.woA.client)).toEqual({
        status: 'not_permitted',
      });
    } finally {
      await db`update public.workspaces set suspended_at = null where id = ${f.wsA.id}`;
    }
  });
});

describe('what is in use, before saving', () => {
  it('tells this gym from elsewhere, and never whose it is', async () => {
    const mine = person(),
      free = person();
    await once(randomUUID(), request(mine));
    const ask = (ws: string) =>
      f.po.client.rpc('manual_client_known', {
        p_workspace_id: ws,
        p_people: [
          {
            email: mine.email.toUpperCase(),
            phone: mine.phone,
            username: mine.username,
          },
          { email: free.email, phone: free.phone, username: free.username },
          {},
        ],
      });
    expect(checked(await ask(f.wsA.id))).toEqual([
      { email: 'here', phone: 'here', username: 'taken' },
      {},
      {},
    ]);
    expect(checked(await ask(f.wsB.id))).toEqual([
      { email: 'taken', phone: 'taken' },
      {},
      {},
    ]);
  });
  it('knows an address that belongs to staff, and the name of the gym as a username', async () => {
    const [staff] =
      await db`select email from auth.users where id = ${f.trainerB.userId}`;
    const got = checked(
      await f.woA.client.rpc('manual_client_known', {
        p_workspace_id: f.wsA.id,
        p_people: [{ email: staff!.email, username: 'fixture_a' }],
      }),
    );
    expect(got).toEqual([{ email: 'taken', username: 'taken' }]);
  });
  it('answers a whole sheet of 500 quickly', async () => {
    const rows = Array.from({ length: 500 }, person);
    const t = performance.now();
    const got = checked(
      await f.woA.client.rpc('manual_client_known', {
        p_workspace_id: f.wsA.id,
        p_people: rows.map(({ email, phone, username }) => ({
          email,
          phone,
          username,
        })),
      }),
    ) as unknown[];
    expect(got).toHaveLength(500);
    expect(performance.now() - t).toBeLessThan(1500);
    const many = await f.woA.client.rpc('manual_client_known', {
      p_workspace_id: f.wsA.id,
      p_people: Array.from({ length: 501 }, () => ({})),
    });
    expect(many.error?.code).toBe('22023');
  });
});

describe('what is kept about a request', () => {
  it('holds no name, number or password, is closed to everybody, and does not hold staff back', async () => {
    const p = person();
    const a = await once(randomUUID(), request(p));
    const [row] =
      await db`select to_jsonb(r) as r from app_private.manual_client_requests r where client_id = ${a.client_id!}`;
    const said = JSON.stringify(row!.r);
    for (const x of [p.name, p.email, p.phone, p.username, p.password])
      expect(said).not.toContain(x);
    const [table] = await db`select relrowsecurity, relforcerowsecurity,
        has_table_privilege('anon', oid, 'select,insert,update,delete') as anon,
        has_table_privilege('authenticated', oid, 'select,insert,update,delete') as auth,
        has_table_privilege('service_role', oid, 'select,insert,update,delete') as service
      from pg_class where oid = 'app_private.manual_client_requests'::regclass`;
    expect(table).toEqual({
      relrowsecurity: true,
      relforcerowsecurity: true,
      anon: false,
      auth: false,
      service: false,
    });
    const [key] =
      await db`select confdeltype from pg_constraint where conrelid = 'app_private.manual_client_requests'::regclass and confrelid = 'public.staff_profiles'::regclass`;
    expect(key!.confdeltype).toBe('c');
  });
  it('is dropped after a month', async () => {
    const a = await once(randomUUID(), request(person()));
    await db`update app_private.manual_client_requests set created_at = now() - interval '31 days' where client_id = ${a.client_id!}`;
    await once(randomUUID(), request(person()));
    expect(
      await db`select 1 from app_private.manual_client_requests where client_id = ${a.client_id!}`,
    ).toHaveLength(0);
  });
  it('is run by signed-in people only', async () => {
    for (const fn of [
      'public.manual_client_create_once(uuid,jsonb,text[])',
      'public.manual_client_known(uuid,jsonb)',
    ]) {
      const [p] =
        await db`select p.prosecdef, 'search_path=""' = any(p.proconfig) as path, pg_get_userbyid(p.proowner) as owner,
          has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth,
          has_function_privilege('service_role', p.oid, 'execute') as service
        from pg_proc p where p.oid = ${fn}::regprocedure`;
      expect(p).toEqual({
        prosecdef: true,
        path: true,
        owner: 'postgres',
        anon: false,
        auth: true,
        service: false,
      });
    }
  });
});
