import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { TransactionSql } from 'postgres';
import { afterAll, expect, it } from 'vitest';
import manifest from '../fixtures/client-accounts-auth-schema.json';
import { loadEnv, sql } from './harness';
import { localSupabaseContainer } from '../../scripts/local-stack.mjs';

const db = sql();
afterAll(() => db.end());

async function rolledBack(body: (tx: TransactionSql) => Promise<void>) {
  const rollback = new Error('U1 rolled-back probe');
  try {
    await db.begin(async (tx) => {
      await body(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
}

function catalogProbe(mutation: string) {
  // Only the local platform owner may alter Auth-owned catalogs. The complete
  // perturbation and both assertions run in ONE transaction, always rolled back.
  const result = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      localSupabaseContainer('db'),
      'psql',
      '-U',
      'supabase_admin',
      '-d',
      'postgres',
      '-Atq',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      encoding: 'utf8',
      input: `begin;
      create temporary table f11_before as select
        (select count(*) from auth.users) as users,
        (select count(*) from auth.identities) as identities,
        (select count(*) from public.registration_links) as links,
        (select count(*) from public.registration_links where consumed_at is not null) as consumed,
        (select count(*) from public.audit_events) as audit;
      ${mutation};
      grant select on f11_before to postgres;
      set local role postgres;
      select app_private.signup_auth_schema_compatible() is false;
      select users=(select count(*) from auth.users)
        and identities=(select count(*) from auth.identities)
        and links=(select count(*) from public.registration_links)
        and consumed=(select count(*) from public.registration_links where consumed_at is not null)
        and audit=(select count(*) from public.audit_events) from f11_before;
      rollback;`,
    },
  );
  expect(result.status).toBe(0);
  expect(result.stdout.trim().split(/\r?\n/)).toEqual(['t', 't']);
}

it('C1 accepts the captured real local Auth schema', async () => {
  const [row] =
    await db`select app_private.signup_auth_schema_compatible() as compatible`;
  expect(row?.compatible).toBe(true);
  const columns =
    await db`select table_name as "table",column_name as name,udt_name as type,is_generated as generated
    from information_schema.columns where table_schema='auth' and table_name in ('users','identities') order by table_name,ordinal_position`;
  expect(columns).toEqual(
    manifest.columns.map(({ table, name, type, generated }) => ({
      table,
      name,
      type,
      generated,
    })),
  );
});

it('C1 rejects an unsupported latest migration without effects (rollback)', () => {
  catalogProbe(
    "insert into auth.schema_migrations(version) values ('99999999999999')",
  );
});

for (const column of manifest.columns.filter((column) => column.written)) {
  it(`C1 rejects missing written column ${column.table}.${column.name} without effects`, () => {
    catalogProbe(
      `alter table auth.${column.table} rename column ${column.name} to f11_missing_column`,
    );
  });
}

it('C1 rejects a wrong written-column type without effects (rollback)', () => {
  catalogProbe(
    'alter table auth.users alter column raw_user_meta_data type json using raw_user_meta_data::json',
  );
});

it('private definers have postgres ownership, empty search_path and no caller EXECUTE', async () => {
  for (const name of [
    'signup_auth_schema_compatible()',
    'signup_link_key_matches(text,bytea)',
  ]) {
    const [row] = await db`select p.prosecdef, r.rolname, p.proconfig,
      has_function_privilege('anon',p.oid,'execute') as anon,
      has_function_privilege('authenticated',p.oid,'execute') as authenticated,
      has_function_privilege('service_role',p.oid,'execute') as service
      from pg_proc p join pg_roles r on r.oid=p.proowner where p.oid=to_regprocedure(${'app_private.' + name})`;
    expect(row).toMatchObject({
      prosecdef: true,
      rolname: 'postgres',
      proconfig: ['search_path=""'],
      anon: false,
      authenticated: false,
      service: false,
    });
  }
});

it('Vault keys are provisioned for the definer owner', async () => {
  const [provisioned] =
    await db`select count(*)::int from vault.decrypted_secrets
    where name in ('SIGNUP_RATE_KEY','SIGNUP_ATTEST_KEY') and length(decrypted_secret)=64`;
  expect(provisioned?.count).toBe(2);
});

it('client API roles lack Vault privileges and the service_role grant is platform-managed', async () => {
  for (const role of ['anon', 'authenticated']) {
    const [schema] =
      await db`select has_schema_privilege(${role},'vault','usage') as usable`;
    expect(schema?.usable).toBe(false);
    for (const table of ['secrets', 'decrypted_secrets']) {
      const [row] =
        await db`select has_table_privilege(${role},${'vault.' + table},'select') as readable`;
      expect(row?.readable).toBe(false);
    }
    const [privilege] =
      await db`select exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='vault' and has_function_privilege(${role},p.oid,'execute')) as callable`;
    expect(privilege?.callable).toBe(false);
  }

  for (const table of ['secrets', 'decrypted_secrets']) {
    const [grant] = await db`
      select owner.rolname as owner,
        (select grantor.rolname
         from aclexplode(c.relacl) acl
         join pg_roles grantee on grantee.oid=acl.grantee
         join pg_roles grantor on grantor.oid=acl.grantor
         where grantee.rolname='service_role' and acl.privilege_type='SELECT'
         order by grantor.rolname limit 1) as grantor,
        has_table_privilege('service_role',c.oid,'select') as readable
      from pg_class c
      join pg_namespace n on n.oid=c.relnamespace
      join pg_roles owner on owner.oid=c.relowner
      where n.nspname='vault' and c.relname=${table}`;
    expect(grant).toMatchObject({
      owner: 'supabase_admin',
      grantor: 'supabase_admin',
      readable: true,
    });
  }
  const [schema] =
    await db`select has_schema_privilege('service_role','vault','usage') as usable`;
  expect(schema?.usable).toBe(true);
});

it('Vault is not a PostgREST profile for anon, authenticated, or service_role', async () => {
  const { apiUrl, anonKey, serviceRoleKey } = loadEnv();
  const jwtSecret = process.env.JWT_SECRET;
  expect(jwtSecret, 'local integration JWT secret is present').toBeTruthy();
  const header = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
  ).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      role: 'authenticated',
      sub: randomUUID(),
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60,
    }),
  ).toString('base64url');
  const unsigned = `${header}.${payload}`;
  const authenticatedToken = `${unsigned}.${createHmac('sha256', jwtSecret!)
    .update(unsigned)
    .digest('base64url')}`;
  const tokens = [
    ['anon', anonKey, anonKey],
    ['authenticated', authenticatedToken, anonKey],
    ['service_role', serviceRoleKey, serviceRoleKey],
  ] as const;
  for (const [role, token, apiKey] of tokens) {
    for (const relation of ['secrets', 'decrypted_secrets']) {
      const response = await fetch(
        `${apiUrl}/rest/v1/${relation}?select=name`,
        {
          headers: {
            apikey: apiKey,
            Authorization: `Bearer ${token}`,
            'Accept-Profile': 'vault',
          },
        },
      );
      expect(response.status, `${role} ${relation} status`).toBe(406);
      const body = (await response.json()) as { code?: string };
      expect(body.code, `${role} ${relation} PostgREST error`).toBe('PGRST106');
    }
  }
});

it('anon/authenticated-callable signup RPCs have no key-material result columns', async () => {
  const rows = await db`
    select p.proname, pg_get_function_result(p.oid) as result_type,
      t.typtype as result_type_kind,
      coalesce((select array_agg(a.attname::text order by a.attnum)
        from pg_attribute a where a.attrelid=p.prorettype
          and a.attnum>0 and not a.attisdropped), array[]::text[]) as result_columns,
      has_function_privilege('anon',p.oid,'execute') as anon_callable,
      has_function_privilege('authenticated',p.oid,'execute') as authenticated_callable
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    join pg_type t on t.oid=p.prorettype
    where n.nspname='public' and p.proname in ('client_signup','client_signup_admit')
    order by p.proname`;
  expect(rows).toEqual([
    expect.objectContaining({
      proname: 'client_signup',
      result_type: 'jsonb',
      result_type_kind: 'b',
      result_columns: [],
      anon_callable: true,
      authenticated_callable: true,
    }),
    expect.objectContaining({
      proname: 'client_signup_admit',
      result_type: 'jsonb',
      result_type_kind: 'b',
      result_columns: [],
      anon_callable: true,
      authenticated_callable: true,
    }),
  ]);
});

it('DB link_key verification binds canonical token_hash independently of attestation', async () => {
  // Synthetic random values remain in memory and never enter assertion output.
  const tokenHash = randomBytes(32).toString('hex');
  const [secret] =
    await db`select decrypted_secret as key from vault.decrypted_secrets where name='SIGNUP_RATE_KEY'`;
  const length = Buffer.alloc(4);
  length.writeUInt32BE(64);
  const linkKey = createHmac('sha256', Buffer.from(secret?.key ?? '', 'hex'))
    .update(
      Buffer.concat([
        Buffer.from('lifter.f11.link.v1\0'),
        length,
        Buffer.from(tokenHash),
      ]),
    )
    .digest();
  const [row] =
    await db`select app_private.signup_link_key_matches(${tokenHash},${linkKey}) as matches`;
  expect(row?.matches).toBe(true);
  for (const [hash, supplied] of [
    [tokenHash, randomBytes(32)],
    [tokenHash, randomBytes(31)],
    [tokenHash.toUpperCase(), linkKey],
    ['invalid', linkKey],
    [null, linkKey],
    [tokenHash, null],
  ] as const) {
    const [negative] =
      await db`select app_private.signup_link_key_matches(${hash},${supplied}) as matches`;
    expect(negative?.matches).toBe(false);
  }
  await rolledBack(async (tx) => {
    await tx`delete from vault.secrets where name='SIGNUP_RATE_KEY'`;
    const [missing] =
      await tx`select app_private.signup_link_key_matches(${tokenHash},${linkKey}) as matches`;
    expect(missing?.matches).toBe(false);
  });
});

it('C1 fails closed when the migration catalog is empty', () => {
  catalogProbe('delete from auth.schema_migrations');
});
