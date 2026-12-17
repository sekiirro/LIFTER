import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { admin, anonClient, createStaff, sql } from './harness';
import { clientContext } from './client-accounts-fixture';

const db = sql();
let po: Awaited<ReturnType<typeof createStaff>>;
let wo: Awaited<ReturnType<typeof createStaff>>;
let trainer: Awaited<ReturnType<typeof createStaff>>;
let sales: Awaited<ReturnType<typeof createStaff>>;
let client: ReturnType<typeof anonClient>;
let prefix: string;

beforeAll(async () => {
  const f = await clientContext();
  const uniqueLetters = randomUUID()
    .replaceAll('-', '')
    .replace(/[0-9]/g, (digit) => 'abcdefghij'[Number(digit)]!);
  prefix = `Payroll PBone ${uniqueLetters}`;
  [po, wo, trainer, sales] = await Promise.all([
    createStaff('platform_owner', 'pb1-payroll-po'),
    createStaff('workspace_owner', 'pb1-payroll-wo'),
    createStaff('trainer', 'pb1-payroll-trainer'),
    createStaff('sales', 'pb1-payroll-sales'),
  ]);
  await db`update public.staff_profiles set display_name=${`${prefix} Owner`} where user_id=${po.userId}`;
  await db`update public.staff_profiles set display_name=${`${prefix} Manager`} where user_id=${wo.userId}`;
  await db`update public.staff_profiles set display_name=${`${prefix} A`} where user_id=${trainer.userId}`;
  await db`update public.staff_profiles set display_name=${`${prefix} B`} where user_id=${sales.userId}`;
  const email = `pb1-payroll-client-${randomUUID()}@example.test`;
  const password = `PB1-${randomUUID()}aA1!`;
  const created = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user)
    throw new Error('Payroll search client fixture unavailable');
  const phone = `+201${BigInt(`0x${randomUUID().replaceAll('-', '')}`)
    .toString()
    .padStart(11, '0')
    .slice(-11)}`;
  const codeAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const codeSeed = randomUUID().replaceAll('-', '');
  const clientCode = Array.from(
    { length: 8 },
    (_, index) =>
      codeAlphabet[parseInt(codeSeed[index]!, 16) % codeAlphabet.length],
  ).join('');
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`insert into public.clients(id,workspace_id,auth_user_id,registration_link_id,package_version_id,
      email_normalized,phone_e164,name,approval_state,client_code)
      values(${randomUUID()},${f.wsA.id},${created.data.user.id},${f.link},${f.p.versionId},
        ${email},${phone},${`${prefix} Client`},'approved',${clientCode})`;
  });
  client = anonClient();
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error)
    throw new Error('Payroll search client sign-in unavailable');
});

afterAll(async () => {
  await db.end();
});

it('allows PO name search with stable keyset paging and identity-only rows', async () => {
  const first = await po.client.rpc('po_search_payroll_employees', {
    p_text: prefix,
    p_after_name: null,
    p_after_user: null,
    p_limit: 1,
  });
  expect(first.error).toBeNull();
  expect(first.data).toHaveLength(1);
  expect(first.data[0]).toMatchObject({
    display_name: `${prefix} A`,
    role: 'trainer',
  });
  expect(Object.keys(first.data[0]).sort()).toEqual([
    'display_name',
    'role',
    'user_id',
  ]);

  const next = await po.client.rpc('po_search_payroll_employees', {
    p_text: prefix,
    p_after_name: first.data[0].display_name,
    p_after_user: first.data[0].user_id,
    p_limit: 50,
  });
  expect(next.error).toBeNull();
  expect(next.data).toHaveLength(1);
  expect(next.data[0]).toMatchObject({
    display_name: `${prefix} B`,
    role: 'sales',
  });
});

it.each([
  ['workspace_owner', () => wo.client],
  ['trainer', () => trainer.client],
  ['sales', () => sales.client],
  ['client', () => client],
  ['anonymous', () => anonClient()],
])('denies payroll employee search to %s', async (_role, getClient) => {
  const result = await getClient().rpc('po_search_payroll_employees', {
    p_text: prefix,
    p_after_name: null,
    p_after_user: null,
    p_limit: 50,
  });
  expect(result.error).not.toBeNull();
  expect(result.data).toBeNull();
});
