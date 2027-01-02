import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import type { TransactionSql } from 'postgres';
import { admin, anonClient } from './harness';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sql } from './harness';
import {
  checked,
  backdated,
  issue,
  registrationFixture,
} from './registration-links-fixture';
export { registrationFixture } from './registration-links-fixture';
export { sql } from './harness';

export async function installedRecoveryTargetDefinition(
  connection: ReturnType<typeof sql>,
) {
  const [row] =
    await connection`select pg_catalog.pg_get_functiondef('app_private.recovery_target_workspace(uuid)'::regprocedure) as definition`;
  if (!row) throw new Error('Installed recovery target helper is missing');
  return row.definition as string;
}

export async function restoreRecoveryTargetFixture(
  connection: ReturnType<typeof sql>,
  installedDefinition: string,
) {
  await connection.unsafe(installedDefinition);
}

export const modelTables = [
  'public.clients',
  'app_private.account_identifier_claims',
  'app_private.client_signup_operations',
  'app_private.client_signup_attempts',
  'app_private.signup_admission_tickets',
] as const;
export const rollback = new Error('U2 synthetic rollback');
export async function probe(body: (tx: TransactionSql) => Promise<void>) {
  const db = sql();
  try {
    await db.begin(async (tx) => {
      await body(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  } finally {
    await db.end();
  }
}
export async function identity(
  tx: TransactionSql,
  patch: Record<string, unknown> = {},
) {
  const row = {
    id: randomUUID(),
    email: `u2-${randomUUID()}@example.test`,
    ...patch,
  };
  await tx`insert into auth.users ${tx(row)}`;
  return row;
}
export async function ticket(tx: TransactionSql) {
  const binding = randomBytes(32);
  const request = randomBytes(32);
  const [row] =
    await tx`insert into app_private.signup_admission_tickets(link_key,request_secret_hash) values(${binding},${request}) returning id`;
  return { id: row!.id as string, binding, request };
}

export async function clientContext() {
  const f = await registrationFixture();
  const link = checked(await issue(f)) as string;
  return { ...f, link };
}
export type ClientContext = Awaited<ReturnType<typeof clientContext>>;
export async function pending(
  tx: TransactionSql,
  f: ClientContext,
  patch: Record<string, unknown> = {},
  userId?: string,
) {
  const registrationLinkId = patch.registration_link_id ?? f.link;
  if (typeof registrationLinkId !== 'string')
    throw new Error('Pending fixture registration link id must be a string');
  const user = userId ? { id: userId } : await identity(tx);
  await tx`select set_config('request.jwt.claims','{}',true)`;
  const [row] = await tx`insert into public.clients ${tx({
    workspace_id: f.p.offer.workspace_id,
    auth_user_id: user.id,
    registration_link_id: registrationLinkId,
    package_version_id: f.p.versionId,
    email_normalized: 'IGNORED@example.test',
    phone_e164:
      '+201' +
      BigInt('0x' + randomBytes(5).toString('hex'))
        .toString()
        .padStart(13, '0')
        .slice(-11),
    name: 'U2 synthetic',
    ...patch,
  })} returning *`;
  await tx`update public.registration_links set consumed_at=now() where id=${registrationLinkId}`;
  return row!;
}

// U3 synthetic pre-admission only; U5 owns public issuance.
export async function signupFixture(f: ClientContext, executor = sql()) {
  const request = randomBytes(32).toString('base64url');
  const {
    token,
    hash,
    id: link,
  } = await backdated(f, new Date(Date.now() + 86_400_000).toISOString());
  try {
    const [t] =
      await executor`insert into app_private.signup_admission_tickets(link_key,request_secret_hash,workspace_id,link_id)
      select extensions.hmac(convert_to('lifter.f11.link.v1','UTF8')||decode('00','hex')||int4send(octet_length(${hash}::text))||convert_to(${hash},'UTF8'),decode(decrypted_secret,'hex'),'sha256'),extensions.digest(${request},'sha256'),${f.p.offer.workspace_id},${link}
      from vault.decrypted_secrets where name='SIGNUP_RATE_KEY' returning id`;
    if (!t) throw new Error('Synthetic admission unavailable');
    return {
      token,
      request,
      hash,
      link,
      ticket: t.id as string,
      fields: {
        name: 'U3 synthetic client',
        email: `u3-${randomUUID()}@example.test`,
        phone:
          '+201' +
          BigInt('0x' + randomBytes(5).toString('hex'))
            .toString()
            .padStart(11, '0')
            .slice(-11),
        password: 'Synthetic9!' + randomUUID().replaceAll('-', ''),
        date_of_birth: '1990-04-12',
        username: `u3_${randomUUID().replaceAll('-', '').slice(0, 17)}`,
        telegram_username: '',
      },
    };
  } finally {
    await executor.end();
  }
}
export type SignupFixture = Awaited<ReturnType<typeof signupFixture>>;
export async function signup(
  tx: TransactionSql | ReturnType<typeof sql>,
  f: SignupFixture,
  fields: Record<string, string | null | undefined> = f.fields,
) {
  // Never let a provider diagnostic print statement parameters or credentials.
  try {
    const [row] =
      await tx`select public.client_signup(${f.token},${f.request},${f.ticket},${tx.json(fields)}) as result`;
    return row!.result;
  } catch (error) {
    throw new Error(
      'Signup SQL failed: client_signup status=SQL_ERROR code=' +
        String((error as { code?: string }).code),
    );
  }
}

export type RecoveryClientTarget = {
  userId: string;
  clientId: string;
  workspaceId: string;
  email: string;
  password: string;
  client: ReturnType<typeof anonClient>;
};

export async function createRecoveryClientTarget(
  context: ClientContext,
): Promise<RecoveryClientTarget> {
  const fixture = await signupFixture(context);
  const connection = sql();
  try {
    const result = await signup(connection, fixture);
    if (result.status !== 'complete')
      throw new Error(
        `Committed recovery client fixture failed: client_signup status=${String(result.status ?? 'missing')}`,
      );
    const [row] =
      await connection`select id,auth_user_id,workspace_id,approval_state from public.clients where registration_link_id=${fixture.link}`;
    if (
      !row ||
      row.workspace_id !== context.p.offer.workspace_id ||
      row.approval_state !== 'pending-approval'
    )
      throw new Error('Committed recovery client fixture was not found');
    const client = anonClient();
    const signedIn = await client.auth.signInWithPassword({
      email: fixture.fields.email,
      password: fixture.fields.password,
    });
    if (signedIn.error)
      throw new Error('Recovery client sign-in fixture failed');
    return {
      userId: row.auth_user_id as string,
      clientId: row.id as string,
      workspaceId: row.workspace_id as string,
      email: fixture.fields.email,
      password: fixture.fields.password,
      client,
    };
  } finally {
    await connection.end();
  }
}

// Only identity-specific values are erased; NULL and empty-string semantics survive.
export function normalizeAuthValue(
  value: unknown,
  key: string,
  type = '',
): unknown {
  if (value === null) return null;
  if (
    type === 'timestamptz' ||
    [
      'id',
      'user_id',
      'sub',
      'provider_id',
      'email',
      'phone',
      'encrypted_password',
    ].includes(key)
  )
    return '<normalized>';
  if (Array.isArray(value)) return value.map((v) => normalizeAuthValue(v, ''));
  if (typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort()
        .map(([k, v]) => [k, normalizeAuthValue(v, k)]),
    );
  return value;
}

// Admin authority is confined to the official control creation, never signup.
export async function authReference(password: string) {
  const result = await admin().auth.admin.createUser({
    email: `u4-${randomUUID()}@example.test`,
    password,
    email_confirm: true,
  });
  if (result.error || !result.data.user)
    throw new Error('Official Auth reference creation failed');
  return result.data.user;
}
export async function anonSignup(s: SignupFixture) {
  const result = await anonClient().rpc('client_signup', {
    token: s.token,
    request_secret: s.request,
    admission_ticket: s.ticket,
    fields: s.fields,
  });
  assert.equal(result.error, null, 'anon signup transport');
  assert.deepEqual(result.data, { status: 'complete' });
}

// F12 RPC denials need well-shaped requests: invalid JSON is not authorization proof.
export const approvalRpcNames = [
  'registration_approve',
  'registration_reject',
  'registration_reconsider',
  'installment_collect',
  'collection_correct',
] as const;

async function inBatches<T>(
  items: readonly T[],
  run: (item: T) => Promise<void>,
  batchSize = 6,
) {
  for (let start = 0; start < items.length; start += batchSize) {
    const results = await Promise.allSettled(
      items.slice(start, start + batchSize).map(run),
    );
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    if (failed) throw failed.reason;
  }
}
export function approvalDenialRequest(
  context: ClientContext,
  name: string,
  clientId: string,
) {
  if (name === 'installment_collect' || name === 'collection_correct')
    return {
      workspace_id: context.p.offer.workspace_id,
      client_id: clientId,
      request_key: randomUUID(),
      subscription_id: randomUUID(),
      obligation_id: randomUUID(),
      expected_installment_seq: 1,
      expected_revision: 1,
      expected_previous_event_id: randomUUID(),
      ...(name === 'collection_correct'
        ? { original_event_id: randomUUID(), correction_confirmed: true }
        : {
            expected_amount_minor: '1200',
            currency: 'USD',
            collected_on: '1900-01-01',
            payment_confirmed: true,
          }),
    };
  return {
    workspace_id: context.p.offer.workspace_id,
    client_id: clientId,
    request_key: randomUUID(),
    expected_state:
      name === 'registration_reconsider' ? 'rejected' : 'pending-approval',
    ...(name === 'registration_reject'
      ? { reason_code: 'registration_rejected' }
      : {
          expected_installment_seq: 1,
          expected_amount_minor: '1200',
          currency: 'USD',
          collected_on: '1900-01-01',
          payment_confirmed: true,
        }),
  };
}

export function manualClientCreateDenialRequest(context: ClientContext) {
  const suffix = randomUUID();
  return {
    workspace_id: context.p.offer.workspace_id,
    package_version_id: context.p.versionId,
    fields: {
      name: 'Pending Probe Client',
      date_of_birth: '1990-04-12',
      username: `probe_${suffix.replaceAll('-', '').slice(0, 12)}`,
      telegram_username: '',
      email: `pending-probe-${suffix}@example.test`,
      phone: `+2010${suffix.replaceAll('-', '').slice(0, 8)}`,
      password: 'Probe9!SyntheticPassword',
    },
    installments: null,
  };
}

// Shared U2 catalog probes, now also applied to the signup-created real session.
export async function pendingHttpAccess(
  client: SupabaseClient,
  context: ClientContext,
) {
  const db = sql();
  try {
    const tables =
      await db`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity`;
    await inBatches(tables, async (table) => {
      if (table.relname === 'audit_events') {
        const probes: Array<{ error: unknown; data?: unknown[] | null }> = [];
        probes.push(
          await client
            .from('audit_events')
            .select('*')
            .eq('workspace_id', context.p.offer.workspace_id)
            .limit(5),
        );
        probes.push(
          await client
            .from('audit_events')
            .select('*')
            .eq('workspace_id', context.wsB.id)
            .limit(5),
        );
        probes.push(
          await client
            .from('audit_events')
            .select('*')
            .is('workspace_id', null)
            .limit(5),
        );
        for (const result of probes)
          assert.ok(
            result.error !== null || result.data?.length === 0,
            table.relname,
          );
        return;
      }
      const result = await client.from(table.relname).select('*');
      assert.ok(
        result.error !== null || result.data?.length === 0,
        table.relname,
      );
    });
    const functions =
      await db`select p.proname,p.proargnames,to_jsonb(array(select format_type(t,null) from unnest(p.proargtypes) t)) as types from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f'`;
    await inBatches(functions, async (fn) => {
      // Only the name of the workspace they registered with, for the header of the page they wait on.
      if (fn.proname === 'client_workspace_name_read') {
        const result = await client.rpc('client_workspace_name_read');
        assert.equal(result.error, null, fn.proname);
        assert.deepEqual(Object.keys(result.data as object).sort(), [
          'ar',
          'en',
          'name',
          'status',
        ]);
        return;
      }
      if (fn.proname === 'client_self_status') {
        const result = await client.rpc('client_self_status');
        assert.equal(result.error, null, fn.proname);
        assert.deepEqual(result.data, {
          status: 'ok',
          approval_state: 'pending-approval',
        });
        return;
      }
      if (
        fn.proname === 'actor_suspended_workspaces' ||
        fn.proname === 'my_stopped_gyms'
      ) {
        // These client-callable auth helpers may reveal only the caller's empty
        // staff suspension set; pending clients are not staff actors.
        const result = await client.rpc(fn.proname);
        assert.equal(result.error, null, fn.proname);
        assert.deepEqual(result.data, [], fn.proname);
        return;
      }
      if (fn.proname === 'po_login_entry_read') {
        // The public login entry accepts tokens; an unknown synthetic token
        // returns only the fixed, non-workspace fallback.
        const result = await client.rpc(fn.proname, {
          token: 'synthetic-invalid',
        });
        assert.equal(result.error, null, fn.proname);
        assert.deepEqual(result.data, {
          workspaceName: null,
          color: '#0071E3',
          art: null,
        });
        return;
      }
      if (fn.proname === 'workspace_theme_assets_read') {
        // Unknown/pending principals receive no asset rows or object metadata.
        const result = await client.rpc(fn.proname, {
          workspace_id: context.p.offer.workspace_id,
        });
        assert.equal(result.error, null, fn.proname);
        assert.deepEqual(result.data, {}, fn.proname);
        return;
      }
      if ((approvalRpcNames as readonly string[]).includes(fn.proname)) {
        const [target] =
          await db`select id from public.clients where workspace_id=${context.p.offer.workspace_id} order by created_at,id limit 1`;
        if (!target)
          throw new Error(
            'Pending HTTP approval probe needs a committed target',
          );
        const denied = await client.rpc(fn.proname, {
          request: approvalDenialRequest(context, fn.proname, target.id),
        });
        assert.equal(denied.error, null, fn.proname);
        assert.deepEqual(denied.data, { status: 'not_permitted' }, fn.proname);
        return;
      }
      if (
        [
          'registration_approval_queue',
          'registration_approval_review',
          'registration_approval_correction',
          // S93 inbox reads (20270109100000) deny with the same status envelope.
          'registration_approval_inbox',
          'registration_approval_detail',
          'registration_approval_page', // 20270227000000
          'registration_approval_story',
          'registration_review_context', // 20270321000000
          'wo_registration_review', // 20270330003000
          'workspace_payments_ledger', // 20270113100000
          'staff_subscription_state', // TP-PO-1 (20270119100200)
          'workspace_payment_queue',
          'subscription_payment_status',
          'subscription_commission',
        ].includes(fn.proname)
      ) {
        const args: Record<string, unknown> = {};
        fn.types.forEach((type: string, i: number) => {
          args[fn.proargnames[i]] =
            type === 'integer' ? 1 : context.p.offer.workspace_id;
        });
        const result = await client.rpc(fn.proname, args);
        assert.equal(result.error, null, fn.proname);
        assert.deepEqual(result.data, { status: 'not_permitted' }, fn.proname);
        return;
      }
      if (fn.proname === 'manual_client_create') {
        const denied = await client.rpc('manual_client_create', {
          request: manualClientCreateDenialRequest(context),
        });
        assert.equal(denied.error, null, fn.proname);
        assert.deepEqual(denied.data, { status: 'not_permitted' }, fn.proname);
        return;
      }
      if (fn.proname === 'manual_client_create_once') {
        // 20270330021000: strangers are refused before what they sent is looked at.
        const denied = await client.rpc('manual_client_create_once', {
          p_request_key: '00000000-0000-4000-8000-000000000021',
          request: {},
        });
        assert.equal(denied.error, null, fn.proname);
        assert.deepEqual(denied.data, { status: 'not_permitted' }, fn.proname);
        return;
      }
      const args: Record<string, unknown> = {};
      fn.types.forEach((type: string, i: number) => {
        const values: Record<string, unknown> = {
          uuid: context.p.offer.workspace_id,
          text: 'synthetic-invalid',
          staff_role: 'trainer',
          jsonb: null,
          integer: 1,
          smallint: 1,
          bigint: 1,
          boolean: false,
          bytea: '\\x00',
          numeric: 1,
          date: '2050-01-01',
          'timestamp with time zone': new Date().toISOString(),
          'uuid[]': [],
          'text[]': [],
        };
        if (!(type in values))
          throw new Error(
            'Uncovered HTTP RPC type ' + type + ' for ' + fn.proname,
          );
        args[fn.proargnames[i]] = values[type];
      });
      if (fn.proname === 'activate_configured_form_sending_rule') {
        const result = await client.rpc(fn.proname, args);
        assert.equal(result.error, null, fn.proname);
        assert.equal(result.data, null, fn.proname);
        return;
      }
      const result = await client.rpc(fn.proname, args);
      assert.ok(
        result.error !== null ||
          result.data === null ||
          result.data === false ||
          (Array.isArray(result.data) && result.data.length === 0) ||
          (fn.proname === 'search_client_intake_suggestions' &&
            Array.isArray(result.data) &&
            result.data.length === 0) ||
          result.data?.status === 'invalid' ||
          result.data?.status === 'not_found' ||
          ([
            'record_refund',
            'record_renewal',
            'record_subscription_upgrade',
            'record_subscription_date_adjustment',
            'override_activate_subscription',
            'close_client',
            'ready_and_publish_plan',
            'publish_nutrition_revision',
            'select_nutrition_alternative',
            'assign_client_responsible_trainer',
            'client_responsible_trainer',
            'unassigned_clients',
            // F24: a pending client is neither an approved client nor staff/PO.
            'client_update_username',
            'client_leaderboard_opt_out',
            'client_leaderboard_dashboard_notice',
            'client_leaderboard_read',
            'client_leaderboard_self',
            'workspace_leaderboard_read',
            'staff_workspace_leaderboard_read',
            'leaderboard_candidate_pool',
            'create_leaderboard_candidate',
            'leaderboard_pending_read',
            'decide_leaderboard_candidate',
            'set_client_goal_type',
            'client_goal_read',
            'client_leaderboard_my_rank',
            'find_client_by_code',
            'p7_finalize_month',
            'reattribute_workforce_plan_delay',
            'p7_list_open_refund_fault_reviews',
            'p7_resolve_refund_fault_review',
            'get_workforce_strike_correction_history',
            // S93 reads and priorities (20270107100300, 20270108110000): status-envelope denial.
            'read_priorities',
            'mark_all_priorities_read',
            // Older reads that check the reader first and answer only with the status.
            'read_priorities_summary',
            'read_priorities_filtered',
            'read_priority_client_facts',
            'wo_home_payments_page',
            'workspace_payments_ledger_page',
            'wo_home_summary',
            'wo_home_turns',
            'wo_home_month',
            'wo_home_clients',
            'wo_leaderboard_month',
            'registration_approval_payment_context',
            // PB9 theme read is intentionally callable, with a not_permitted envelope for pending clients.
            'client_workspace_look_read',
            'workspace_theme_current_read',
            // PB9: callable by workspace members, PO, and active clients; pending clients must be denied.
            'workspace_theme_current_read',
          ].includes(fn.proname)
            ? result.data?.status === 'not_permitted'
            : ['subscription_freeze_operation'].includes(fn.proname) &&
              result.data?.status === 'invalid_input') ||
          ((fn.proname === 'read_client_form_draft' ||
            fn.proname === 'configure_form_draft_sending_rule' ||
            fn.proname === 'remove_form_sending_rule') &&
            result.data?.status === 'not_found') ||
          ([
            // F15 platform Master Intake RPCs return their documented forbidden envelope.
            'save_platform_master_intake_draft',
            'publish_platform_master_intake',
          ].includes(fn.proname) &&
            result.data?.status === 'forbidden') ||
          ([
            'select_intake_form',
            'submit_form_assignment',
            'read_forms_studio',
            'read_forms_studio_clients',
            'read_form_replies',
            'save_form_sending',
            'use_form_for_new_clients',
            'replace_weekly_checkin_form',
            'send_form_now',
            'configure_intake_assignment_policy',
            'materialize_intake_assignment_occurrence',
          ].includes(fn.proname) &&
            result.data?.status === 'not_found'),
        fn.proname +
          (result.data?.status
            ? ` returned ${String(result.data.status)}`
            : ''),
      );
    });
  } finally {
    await db.end();
  }
}

export class PendingRlsAccessDenied extends Error {
  constructor(target: string) {
    super(`Pending client unexpectedly accessed ${target}`);
    this.name = 'PendingRlsAccessDenied';
  }
}

// Safe fixture grants ensure RLS denials cannot be masked by missing privileges.
export async function pendingRlsAccess(
  tx: TransactionSql,
  context: ClientContext,
  claims: object,
  seededClientId?: string,
) {
  if (
    seededClientId !== undefined &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
      seededClientId,
    )
  )
    throw new Error('RLS probe requires the caller-seeded client UUID');
  const tables = await tx`
    select n.nspname,c.relname from pg_class c
    join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' and c.relrowsecurity
      and (c.relname='clients' or ${seededClientId !== undefined})
  `;
  if (!tables.some((table) => table.relname === 'clients'))
    throw new Error('F11 RLS probe expected the public.clients policy target');
  if (seededClientId === undefined && tables.length !== 1)
    throw new Error('F11 RLS probe expected the public.clients policy target');
  await tx`select set_config('request.jwt.claims',${JSON.stringify(claims)},true)`;
  await tx`set local statement_timeout = '5s'`;
  for (const table of tables) {
    try {
      await tx.savepoint(async (tableTx) => {
        await tableTx`select set_config('request.jwt.claims',${JSON.stringify(claims)},true)`;
        // The selected constant exposes no protected field. Grant SELECT on a
        // safe UUID column to prevent missing privileges from hiding bad RLS.
        const [column] =
          await tableTx`select attname from pg_attribute where attrelid=to_regclass(${table.nspname + '.' + table.relname}) and attnum>0 and atttypid='uuid'::regtype and attnotnull order by attnum limit 1`;
        if (!column) throw new Error('RLS probe needs a safe UUID column');
        const quote = (identifier: string) =>
          `"${identifier.replaceAll('"', '""')}"`;
        const target = `${quote(table.nspname)}.${quote(table.relname)}`;
        const uuidColumn = quote(column.attname);
        const seedFilter =
          table.relname === 'clients' && seededClientId
            ? ` where ${uuidColumn}='${seededClientId}'::uuid`
            : '';
        const before = await tableTx.unsafe(
          `select ${uuidColumn} from ${target}${seedFilter} limit 1`,
        );
        if (
          table.relname === 'clients' &&
          seededClientId &&
          before.length !== 1
        )
          throw new Error(
            'RLS probe cannot see the caller-seeded pending client',
          );
        if (before.length === 0) throw rollback;
        const targetId = String(before[0]![column.attname]);
        if (
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(
            targetId,
          )
        )
          throw new Error(
            `RLS probe selected an invalid UUID target from ${table.relname}.${column.attname}: ${targetId}`,
          );
        const rowFilter = ` where ${uuidColumn}='${targetId}'::uuid`;
        await tableTx.unsafe(
          `grant select (${uuidColumn}) on ${target} to authenticated`,
        );
        await tableTx.unsafe(
          `grant update (${uuidColumn}) on ${target} to authenticated`,
        );
        await tableTx`set local role authenticated`;
        const selected = await tableTx.unsafe(
          `select ${uuidColumn} from ${target}${rowFilter}`,
        );
        if (selected.length !== 0)
          throw new PendingRlsAccessDenied(`${table.relname} SELECT`);
        const changed = await tableTx.unsafe(
          `update ${target} set ${uuidColumn}=${uuidColumn}${rowFilter}`,
        );
        if (changed.count !== 0)
          throw new PendingRlsAccessDenied(`${table.relname} UPDATE`);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }
  await tx`set local role authenticated`;
  const [access] =
    await tx`select app_private.has_workspace_access(${context.wsA.id},null) as own,app_private.has_workspace_access(${context.wsB.id},null) as foreign`;
  if (!access) throw new Error('Workspace access probe returned no row');
  if (access.own || access.foreign)
    throw new PendingRlsAccessDenied('workspace access');
  await tx`reset role`;
}
