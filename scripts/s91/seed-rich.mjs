#!/usr/bin/env node
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { delimiter, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';

const STACK = 'C';
const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CREDENTIALS_PATH =
  'C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stackC.md';
const S89_SEED_PATH = 'C:/Users/NEW LAP/.lifter/p9/s89/fixtures/seed-s89.mjs';

export function stableUuid(value) {
  const bytes = createHash('sha256')
    .update(String(value))
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function assertStackCEnvironment(env) {
  if (
    env.LIFTER_SUPABASE_STACK?.toUpperCase() !== STACK ||
    !/^node .*npx-cli\.js$/i.test(env.SUPABASE_SAFE_CLI ?? '')
  ) {
    throw new Error(
      'Refusing to seed outside the Stack C safe-wrapper environment',
    );
  }
  assertLocalPort(env.API_URL ?? env.SUPABASE_URL, '35421', 'API');
  assertLocalPort(
    env.DB_URL ?? env.SUPABASE_DB_URL,
    '35422',
    'database',
    '/postgres',
  );
}

function assertLocalPort(value, port, label, path = '') {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      `Safe wrapper did not provide a valid local Stack C ${label} URL`,
    );
  }
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.port !== port ||
    (path && url.pathname !== path)
  ) {
    throw new Error(`Refusing non-local or wrong-stack Stack C ${label} URL`);
  }
}

function parseCredentials(text) {
  return Object.fromEntries(
    [
      ...text.matchAll(
        /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/gm,
      ),
    ].map(([, role, email, password]) => [role, { email, password }]),
  );
}

async function ensureClientCredentials() {
  const credentials = parseCredentials(
    await readFile(CREDENTIALS_PATH, 'utf8'),
  );
  for (let index = 1; index <= 58; index += 1) {
    const role = `s91_client_${String(index).padStart(3, '0')}`;
    credentials[role] ??= {
      email: `p9-s91-client-${String(index).padStart(3, '0')}@example.test`,
      password: `${randomBytes(24).toString('base64url')}aA1!`,
    };
  }
  const rows = Object.entries(credentials).map(
    ([role, value]) => `| ${role} | ${value.email} | ${value.password} |`,
  );
  await mkdir(dirname(CREDENTIALS_PATH), { recursive: true });
  await writeFile(
    CREDENTIALS_PATH,
    `# Synthetic P9 dataset credentials - Stack C\n\n| Role | Email | Password |\n| --- | --- | --- |\n${rows.join('\n')}\n`,
    { mode: 0o600 },
  );
  return credentials;
}

function admissionHmac(secret, domain, fields) {
  const hmac = createHmac('sha256', Buffer.from(secret, 'hex'));
  hmac.update(Buffer.from(`${domain}\0`, 'utf8'));
  for (const field of fields) {
    const value = Buffer.isBuffer(field) ? field : Buffer.from(field, 'utf8');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(value.length);
    hmac.update(length);
    hmac.update(value);
  }
  return hmac.digest();
}

async function admissionSecrets(db) {
  await db`do $provision$
    declare key_name text;
    begin
      foreach key_name in array array['SIGNUP_RATE_KEY','SIGNUP_ATTEST_KEY'] loop
        if not exists(select 1 from vault.secrets where name=key_name) then
          perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),key_name);
        end if;
      end loop;
    end
  $provision$`;
  const rows =
    await db`select name,decrypted_secret from vault.decrypted_secrets
    where name in ('SIGNUP_RATE_KEY','SIGNUP_ATTEST_KEY')`;
  const values = Object.fromEntries(
    rows.map((row) => [row.name, row.decrypted_secret]),
  );
  if (
    !/^[0-9a-f]{64}$/.test(values.SIGNUP_RATE_KEY ?? '') ||
    !/^[0-9a-f]{64}$/.test(values.SIGNUP_ATTEST_KEY ?? '')
  ) {
    throw new Error('Stack C signup admission keys are unavailable');
  }
  return values;
}

export function nutritionDraftOperationKey(planId, expectedVersion) {
  return stableUuid(
    `s92:nutrition:plan:${planId}:newer-draft:v${expectedVersion}`,
  );
}

export function nutritionNeedsNewDraft(draftVersion, publishedDraftVersion) {
  return Number(draftVersion) <= Number(publishedDraftVersion);
}

export function richSalesMembershipAction(profileRole, hasActiveMembership) {
  if (profileRole !== 'sales') {
    throw new Error(
      'Rich workspace sales fixture requires a sales staff profile',
    );
  }
  return hasActiveMembership ? 'unchanged' : 'insert';
}

async function ensureRichSalesMembership(admin, db, workspaceId, credentials) {
  const [sales] = await db`
    select u.id, p.role
    from auth.users u
    join public.staff_profiles p on p.user_id=u.id
    where lower(u.email)=lower(${credentials.sales.email})
    limit 1`;
  if (!sales)
    throw new Error('Stack C Sales fixture identity/profile is missing');
  const [active] = await db`
    select id from public.workspace_memberships
    where workspace_id=${workspaceId} and user_id=${sales.id}
      and revoked_at is null limit 1`;
  const action = richSalesMembershipAction(sales.role, Boolean(active));
  if (action === 'unchanged') return false;

  const [grantor] = await db`
    select u.id from auth.users u
    join public.staff_profiles p on p.user_id=u.id
    where lower(u.email)=lower(${credentials.workspace_owner.email})
      and p.role='workspace_owner' limit 1`;
  if (!grantor)
    throw new Error('Rich workspace owner grantor identity/profile is missing');
  const { error } = await admin.from('workspace_memberships').insert({
    workspace_id: workspaceId,
    user_id: sales.id,
    granted_by: grantor.id,
  });
  if (error)
    throw new Error(`Rich workspace Sales membership failed: ${error.message}`);
  return true;
}

function longClientName(index) {
  if (index === 1)
    return `${'عبدالرحمن محمد السيد '.repeat(6)}— Alexandria Strength Studio Client One | Metabolic reset`;
  if (index === 2)
    return 'Mariam عبدالرحمن Taylor-Saleh — mixed-script coaching profile / القاهرة';
  if (index === 3)
    return 'سلمى أحمد Youssef Ibrahim — Nutrition & Strength client profile 03';
  if (index === 57)
    return 'Mariam Alexandria Strength Studio Client 057 — Advanced conditioning and metabolic reset coaching profile';
  if (index === 58)
    return `${'عبدالرحمن محمد السيد '.repeat(3)}عميل س92 للتغذية والتمرين والمتابعة طويلة المدى`;
  return `S91 Synthetic Client ${String(index).padStart(3, '0')} — عميل متابعة ${String(index).padStart(3, '0')}`;
}

async function submitSignup(anon, secrets, token, requestSecret, fields, ip) {
  const issued = Date.now();
  const nonce = stableUuid(`s91:admit:${fields.email}`);
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const ipKey = admissionHmac(secrets.SIGNUP_RATE_KEY, 'lifter.f11.ip.v1', [
    ip,
  ]);
  const linkKey = admissionHmac(secrets.SIGNUP_RATE_KEY, 'lifter.f11.link.v1', [
    tokenHash,
  ]);
  const attestation = admissionHmac(
    secrets.SIGNUP_ATTEST_KEY,
    'lifter.f11.attest.v1',
    [
      ipKey,
      linkKey,
      String(issued),
      Buffer.from(nonce.replaceAll('-', ''), 'hex'),
    ],
  );
  const admitted = await anon.rpc('client_signup_admit', {
    token,
    request_secret: requestSecret,
    ip_key: `\\x${ipKey.toString('hex')}`,
    link_key: `\\x${linkKey.toString('hex')}`,
    issued_at: new Date(issued).toISOString(),
    nonce,
    attestation: `\\x${attestation.toString('hex')}`,
  });
  if (admitted.error || admitted.data?.status !== 'admitted') {
    throw new Error(
      `Synthetic signup admission failed: ${admitted.error?.message ?? admitted.data?.status}`,
    );
  }
  const result = await anon.rpc('client_signup', {
    token,
    request_secret: requestSecret,
    admission_ticket: admitted.data.admission_ticket,
    fields,
  });
  if (result.error || result.data?.status !== 'complete') {
    throw new Error(
      `Synthetic client signup failed: ${result.error?.message ?? result.data?.status}`,
    );
  }
}

function localDateDaysBefore(value, days) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function previousFxPublicationDate(recordedAt) {
  const date = new Date(recordedAt);
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - 1);
  while ([5, 6].includes(date.getUTCDay()))
    date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

async function runS89Seed() {
  const nodePath = [resolve(REPO_ROOT, 'node_modules'), process.env.NODE_PATH]
    .filter(Boolean)
    .join(delimiter);
  const result = spawnSync(
    process.execPath,
    [S89_SEED_PATH, '--stack', STACK, '--scenario', 'all'],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, NODE_PATH: nodePath },
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 10 * 1024 * 1024,
    },
  );
  if (result.error || result.status !== 0) {
    let details = `${result.stderr ?? ''}\n${result.stdout ?? ''}`.trim();
    const credentials = parseCredentials(
      await readFile(CREDENTIALS_PATH, 'utf8'),
    );
    for (const value of Object.values(credentials)) {
      details = details.replaceAll(value.email, '[synthetic-account]');
      details = details.replaceAll(value.password, '[credential]');
    }
    if (details.includes('Fixture food request failed: not_permitted')) {
      return {
        status: 'partial',
        known_gap: 'S89 food replacement request RPC returned not_permitted',
      };
    }
    if (
      details.includes('Could not assign fixture intake through F15') &&
      details.includes('not_found')
    ) {
      return {
        status: 'partial',
        known_gap:
          'F15 intake assignment returned not_found for an approved but unactivated synthetic client',
      };
    }
    throw new Error(
      `S89 fixture helper failed (exit ${result.status ?? 'unknown'}): ${details.slice(-1800)}`,
    );
  }
  try {
    return JSON.parse(result.stdout.trim());
  } catch {
    throw new Error('S89 fixture helper did not return a JSON summary');
  }
}

async function readBaseWorkspace(dbUrl) {
  const db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  try {
    const [row] = await db`
      select w.id,
        (select count(*)::int from public.clients c where c.workspace_id=w.id) as clients,
        (select count(*)::int from public.plan_roots p where p.workspace_id=w.id) as plans,
        (select count(distinct o.package_id)::int from public.package_offers o where o.workspace_id=w.id) as packages
      from public.workspaces w where w.slug='p9-dataset-1'`;
    return row ?? null;
  } finally {
    await db.end();
  }
}

async function createOwnerActor(apiUrl, anonKey, credentials) {
  const account = credentials.workspace_owner;
  if (!account) throw new Error('Stack C workspace-owner role row is missing');
  const client = createClient(apiUrl, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { error } = await client.auth.signInWithPassword(account);
  if (error)
    throw new Error('Could not sign in as the Stack C workspace owner');
  return client;
}

async function createRoleActor(apiUrl, anonKey, credentials, role) {
  const account = credentials[role];
  if (!account) throw new Error(`Stack C ${role} credential row is missing`);
  const client = createClient(apiUrl, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { error } = await client.auth.signInWithPassword(account);
  if (error) throw new Error(`Could not sign in as Stack C ${role}`);
  return client;
}

async function ensureEmptyWorkspace(admin, db, ownerEmail, grantorEmail) {
  const [owner] =
    await db`select id from auth.users where lower(email)=lower(${ownerEmail}) limit 1`;
  const [grantor] =
    await db`select id from auth.users where lower(email)=lower(${grantorEmail}) limit 1`;
  if (!owner || !grantor)
    throw new Error('Stack C empty-workspace owner identities are missing');
  const { error: insertWorkspaceError } = await admin.from('workspaces').upsert(
    {
      slug: 's91-empty',
      name: 'S91 Empty State Workspace',
      created_by: grantor.id,
    },
    { onConflict: 'slug', ignoreDuplicates: true },
  );
  if (insertWorkspaceError)
    throw new Error(
      `Empty workspace fixture failed: ${insertWorkspaceError.message}`,
    );
  const { data: workspace, error: workspaceReadError } = await admin
    .from('workspaces')
    .select('id,name')
    .eq('slug', 's91-empty')
    .single();
  if (workspaceReadError || !workspace)
    throw new Error('Empty workspace fixture lookup failed');
  if (workspace.name !== 'S91 Empty State Workspace')
    throw new Error(
      'S91 empty workspace slug is already used by another fixture',
    );
  const { data: memberships, error: membershipReadError } = await admin
    .from('workspace_memberships')
    .select('id')
    .eq('workspace_id', workspace.id)
    .eq('user_id', owner.id)
    .is('revoked_at', null)
    .limit(1);
  if (membershipReadError)
    throw new Error(
      `Empty workspace owner lookup failed: ${membershipReadError.message}`,
    );
  if (!memberships?.length) {
    const { error } = await admin.from('workspace_memberships').insert({
      workspace_id: workspace.id,
      user_id: owner.id,
      granted_by: grantor.id,
    });
    if (error)
      throw new Error(
        `Empty workspace owner membership failed: ${error.message}`,
      );
  }
  return workspace;
}

async function seedAdditionalClients({
  apiUrl,
  anonKey,
  db,
  workspace,
  credentials,
}) {
  const platformOwner = await createRoleActor(
    apiUrl,
    anonKey,
    credentials,
    'platform_owner',
  );
  const workspaceOwner = await createRoleActor(
    apiUrl,
    anonKey,
    credentials,
    'workspace_owner',
  );
  const coaches = await Promise.all(
    [1, 2, 3, 4].map((number) =>
      createRoleActor(
        apiUrl,
        anonKey,
        credentials,
        `s89_coach_${String(number).padStart(2, '0')}`,
      ),
    ),
  );
  const issuers = [...coaches, workspaceOwner, platformOwner];
  const issuerRoles = [
    's89_coach_01',
    's89_coach_02',
    's89_coach_03',
    's89_coach_04',
    'workspace_owner',
    'platform_owner',
  ];
  const anon = createClient(apiUrl, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const secrets = await admissionSecrets(db);
  const packageRefs = await db`
    select v.id as version_id, v.price_minor::text as price_minor, v.currency
    from public.package_offers o
    join public.package_versions v on v.workspace_id=o.workspace_id and v.id=o.current_version_id
    where o.workspace_id=${workspace.id} and o.available
    order by o.tier_rank, o.duration_days, v.currency, v.id`;
  if (packageRefs.length < 3)
    throw new Error('S89 workspace package tiers are missing');
  const activeToken = createHash('sha256')
    .update('s91:registration:active-sample')
    .digest('base64url');
  const activeTokenHash = createHash('sha256')
    .update(activeToken)
    .digest('hex');
  const [activeLink] = await db`
    select id from public.registration_links
    where workspace_id=${workspace.id} and token_hash=${activeTokenHash}`;
  if (!activeLink) {
    const issued = await coaches[3].rpc('issue_registration_link', {
      workspace_id: workspace.id,
      package_version_id: packageRefs[0].version_id,
      token_hash: activeTokenHash,
      installments: null,
    });
    if (issued.error || !issued.data) {
      throw new Error(
        `Active registration link fixture failed: ${issued.error?.message ?? 'missing id'}`,
      );
    }
  }

  let made = 0;
  let pending = 0;
  let rejected = 0;
  let approved = 0;
  for (let index = 1; index <= 58; index += 1) {
    const role = `s91_client_${String(index).padStart(3, '0')}`;
    const account = credentials[role];
    const email = account.email.toLowerCase();
    let [clientRow] = await db`
      select id,approval_state from public.clients
      where workspace_id=${workspace.id} and email_normalized=${email} limit 1`;
    if (!clientRow) {
      const choice = packageRefs[(index - 1) % packageRefs.length];
      const today =
        await db`select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as day`;
      const token = createHash('sha256')
        .update(`s91:registration:${index}:${today[0].day}`)
        .digest('base64url');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      let [link] = await db`
        select id from public.registration_links
        where workspace_id=${workspace.id} and token_hash=${tokenHash}`;
      if (!link) {
        const issuerIndex = (index - 1) % issuers.length;
        const issued = await issuers[issuerIndex].rpc(
          'issue_registration_link',
          {
            workspace_id: workspace.id,
            package_version_id: choice.version_id,
            token_hash: tokenHash,
            installments: null,
          },
        );
        if (issued.error || !issued.data) {
          throw new Error(
            `Registration link fixture failed for client ${index} via ${issuerRoles[issuerIndex]}: ${issued.error?.message ?? 'missing id'}`,
          );
        }
        link = { id: issued.data };
      }
      const [linkRow] = await db`
        select consumed_at,expires_at from public.registration_links
        where workspace_id=${workspace.id} and id=${link.id}`;
      if (
        linkRow?.consumed_at ||
        (linkRow && new Date(linkRow.expires_at) <= new Date())
      ) {
        throw new Error(
          `Registration link fixture ${index} is no longer redeemable`,
        );
      }
      const birth = new Date(`${today[0].day}T12:00:00Z`);
      birth.setUTCFullYear(birth.getUTCFullYear() - 29);
      await submitSignup(
        anon,
        secrets,
        token,
        createHash('sha256').update(`s91:request:${index}`).digest('base64url'),
        {
          name: longClientName(index),
          email: account.email,
          phone: `+20129${String(index).padStart(7, '0')}`,
          password: account.password,
          date_of_birth: birth.toISOString().slice(0, 10),
          username: `s91_platform_${String(index).padStart(3, '0')}`,
          telegram_username: `s91_telegram_${String(index).padStart(3, '0')}`,
        },
        `127.0.0.${2 + ((index - 1) % 28)}`,
      );
      [clientRow] = await db`
        select id,approval_state from public.clients
        where workspace_id=${workspace.id} and email_normalized=${email} limit 1`;
      if (!clientRow)
        throw new Error('Synthetic signup completed without a client row');
      made += 1;
    }

    if (index <= 40) {
      pending += clientRow.approval_state === 'pending-approval' ? 1 : 0;
      continue;
    }
    if (index <= 45) {
      if (clientRow.approval_state === 'pending-approval') {
        const decision = await platformOwner.rpc('registration_reject', {
          request: {
            workspace_id: workspace.id,
            client_id: clientRow.id,
            request_key: stableUuid(`s91:reject:${index}`),
            expected_state: 'pending-approval',
            reason_code: 'registration_rejected',
          },
        });
        if (decision.error || decision.data?.status !== 'ok') {
          throw new Error(
            `Registration rejection fixture failed: ${decision.error?.message ?? decision.data?.status}`,
          );
        }
      }
      rejected += 1;
      continue;
    }
    if (clientRow.approval_state === 'pending-approval') {
      const choice = packageRefs[(index - 1) % packageRefs.length];
      const collected = localDateDaysBefore(
        new Date().toISOString().slice(0, 10),
        (index - 45) * 24,
      );
      const decision = await platformOwner.rpc('registration_approve', {
        request: {
          workspace_id: workspace.id,
          client_id: clientRow.id,
          request_key: stableUuid(`s91:approve:${index}`),
          expected_state: 'pending-approval',
          expected_installment_seq: 1,
          expected_amount_minor: choice.price_minor,
          currency: choice.currency,
          collected_on: collected,
          payment_confirmed: true,
        },
      });
      if (decision.error || decision.data?.status !== 'ok') {
        throw new Error(
          `Registration approval fixture failed: ${decision.error?.message ?? decision.data?.status}`,
        );
      }
    }
    approved += 1;
  }
  for (const actor of [platformOwner, workspaceOwner, ...coaches, anon]) {
    await actor.auth.signOut().catch(() => {});
  }
  return {
    created: made,
    pending_approvals: pending,
    rejected,
    approved_without_plans: approved,
  };
}

async function seedFreezeAndLongExpiry(actor, db, workspace, today) {
  const [existingFreeze] = await db`
    select id from public.subscription_freezes where workspace_id=${workspace.id} limit 1`;
  const [subscription] = existingFreeze
    ? [null]
    : await db`
    select s.id, s.client_id
    from public.subscriptions s
    join public.subscription_activations a
      on a.workspace_id=s.workspace_id and a.subscription_id=s.id
    where s.workspace_id=${workspace.id}
      and not exists (
        select 1 from public.subscription_freezes f
        where f.workspace_id=s.workspace_id and f.subscription_id=s.id
      )
    order by s.id
    limit 1`;
  if (subscription) {
    const frozen = await actor.rpc('subscription_freeze_operation', {
      request: {
        action: 'apply',
        workspace_id: workspace.id,
        client_id: subscription.client_id,
        subscription_id: subscription.id,
        duration_days: 7,
        request_key: stableUuid(`s91:freeze:${subscription.id}`),
        expected_revision: 0,
      },
    });
    if (frozen.error || frozen.data?.status !== 'applied') {
      throw new Error(
        `Subscription freeze fixture failed: ${frozen.error?.message ?? frozen.data?.status}`,
      );
    }
  }

  const [existingOldExpiry] = await db`
    select id from public.subscription_manual_date_adjustments
    where request_key=${stableUuid('s91:expired-old')} limit 1`;
  const [oldExpiry] = existingOldExpiry
    ? [null]
    : await db`
    select c.id as client_id, s.id as subscription_id
    from public.clients c
    join public.subscriptions s on s.workspace_id=c.workspace_id and s.client_id=c.id
    join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
    where c.workspace_id=${workspace.id}
      and c.email_normalized like 'p9-s89-client-%@example.test'
      and not exists (
        select 1 from public.subscription_manual_date_adjustments d
        where d.workspace_id=s.workspace_id and d.subscription_id=s.id
          and d.request_key=${stableUuid('s91:expired-old')}
      )
    order by c.email_normalized desc
    limit 1`;
  if (oldExpiry) {
    const adjusted = await actor.rpc('record_subscription_date_adjustment', {
      request: {
        workspace_id: workspace.id,
        client_id: oldExpiry.client_id,
        subscription_id: oldExpiry.subscription_id,
        new_service_start_date: localDateDaysBefore(today, 75),
        new_service_end_exclusive: localDateDaysBefore(today, 45),
        request_key: stableUuid('s91:expired-old'),
      },
    });
    if (adjusted.error || adjusted.data?.status !== 'ok') {
      throw new Error(
        `Older expired subscription fixture failed: ${adjusted.error?.message ?? adjusted.data?.status}`,
      );
    }
  }
}

async function seedExpiryBuckets(actor, db, workspace, today) {
  const candidates = await db`
    select s.id as subscription_id,s.client_id,c.email_normalized
    from public.subscriptions s
    join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    join public.subscription_activations a
      on a.workspace_id=s.workspace_id and a.subscription_id=s.id
    where s.workspace_id=${workspace.id}
      and not exists (select 1 from public.subscription_freezes f
        where f.workspace_id=s.workspace_id and f.subscription_id=s.id)
      and app_private.f13_project_entitlement(
        s.workspace_id,s.id,(clock_timestamp() at time zone 'Africa/Cairo')::date
      )->>'status' in ('active','expired')
    order by c.email_normalized,s.id`;
  const targets = [
    { key: 'over-72h', days: 10 },
    { key: 'within-72h', days: 3 },
    { key: 'within-24h', days: 1 },
    { key: 'expired-recent', days: -1 },
  ];
  let adjusted = 0;
  for (const [index, target] of targets.entries()) {
    const client = candidates[index];
    if (!client) continue;
    const requestKey = stableUuid(
      `s92:expiry:${target.key}:${client.subscription_id}`,
    );
    const [existing] = await db`
      select id from public.subscription_manual_date_adjustments
      where request_key=${requestKey} limit 1`;
    if (existing) {
      adjusted += 1;
      continue;
    }
    const result = await actor.rpc('record_subscription_date_adjustment', {
      request: {
        workspace_id: workspace.id,
        client_id: client.client_id,
        subscription_id: client.subscription_id,
        new_service_start_date: localDateDaysBefore(today, 30),
        new_service_end_exclusive:
          target.days >= 0
            ? localDateDaysBefore(today, -target.days)
            : localDateDaysBefore(today, Math.abs(target.days)),
        request_key: requestKey,
      },
    });
    if (result.error || result.data?.status !== 'ok') {
      throw new Error(
        `S92 ${target.key} expiry fixture failed: ${result.error?.message ?? result.data?.status}`,
      );
    }
    adjusted += 1;
  }
  return adjusted;
}

async function seedFullRefund(actor, db, workspace) {
  const requestKey = stableUuid('s92:full-refund');
  const [priorOperation] = await db`
    select id from app_private.registration_operations
    where workspace_id=${workspace.id} and request_key=${requestKey} limit 1`;
  if (priorOperation) return true;
  const [target] = await db`
    select s.id as subscription_id,s.client_id,
      (select coalesce(sum(e.amount_minor),0)::text
        from public.payment_events e where e.workspace_id=s.workspace_id
          and e.subscription_id=s.id and e.kind='collection') as collected,
      (select coalesce(sum(r.amount_minor),0)::text
        from public.refund_operations r where r.workspace_id=s.workspace_id
          and r.subscription_id=s.id) as refunded
    from public.subscriptions s
    join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
    where s.workspace_id=${workspace.id}
      and c.email_normalized like 'p9-s89-client-%@example.test'
      and exists (select 1 from public.payment_events e
        where e.workspace_id=s.workspace_id and e.subscription_id=s.id
          and e.kind='collection')
    order by c.email_normalized,s.id limit 1`;
  if (!target) return false;
  const outstanding = BigInt(target.collected) - BigInt(target.refunded);
  if (outstanding <= 0n) return false;
  const result = await actor.rpc('record_refund', {
    request: {
      workspace_id: workspace.id,
      client_id: target.client_id,
      purchase_id: target.subscription_id,
      request_key: requestKey,
      amount_minor: outstanding.toString(),
      external_confirmation: true,
    },
  });
  if (result.error || result.data?.status !== 'ok') {
    throw new Error(
      `S92 full refund fixture failed: ${result.error?.message ?? result.data?.status}`,
    );
  }
  return true;
}

async function seedPackageTiers(actor, db, workspace) {
  for (const market of ['Egypt', 'International']) {
    for (const categoryType of ['Year-round', 'Promotional']) {
      const category = await actor.rpc('create_package_category', {
        workspace_id: workspace.id,
        market,
        category_type: categoryType,
      });
      if (category.error || !category.data) {
        throw new Error(
          `S92 package category lookup failed: ${category.error?.message ?? 'missing category id'}`,
        );
      }
    }
  }
  const categories = await db`
    select p.id,p.market,p.type
    from public.packages p
    where p.workspace_id=${workspace.id} and p.type is not null
    order by p.market,p.type,p.id`;
  let offers = 0;
  for (const category of categories) {
    const currency = category.market === 'Egypt' ? 'EGP' : 'USD';
    const prefix = category.market === 'Egypt' ? 'Cairo' : 'International';
    const tierNames = [
      ['باقة بداية الحركة', `${prefix} Starter`],
      ['برنامج قوة ولياقة', `${prefix} Strength`],
      ['خطة توازن يومية', `${prefix} Complete`],
    ];
    for (const rank of [1, 2, 3]) {
      let [offer] = await db`
        select o.id,o.available,v.name_ar,v.name_en,v.price_minor::text as price,
          v.currency,v.commission_rate_bp
        from public.package_offers o
        join public.package_versions v
          on v.workspace_id=o.workspace_id and v.id=o.current_version_id
        where o.workspace_id=${workspace.id} and o.package_id=${category.id}
          and o.duration_days=90 and o.tier_rank=${rank} limit 1`;
      if (!offer) {
        const [priceRow] = await db`
          select max(v.price_minor) filter (where o.tier_rank=1)::text as base_price,
            max(v.commission_rate_bp)::int as commission
          from public.package_offers o
          join public.package_versions v
            on v.workspace_id=o.workspace_id and v.id=o.current_version_id
          where o.workspace_id=${workspace.id} and o.package_id=${category.id}`;
        const basePrice = BigInt(
          priceRow?.base_price ??
            (category.market === 'Egypt' ? '42000' : '900'),
        );
        const price =
          rank === 1 ? (basePrice * 3n) / 2n : basePrice * BigInt(rank);
        const result = await actor.rpc('publish_package_version', {
          workspace_id: workspace.id,
          package_id: category.id,
          duration_months: 3,
          duration_days: 90,
          tier_rank: rank,
          name_ar: tierNames[rank - 1][0],
          name_en: tierNames[rank - 1][1],
          price_minor: price.toString(),
          currency,
          commission_rate_bp: priceRow?.commission ?? 500,
        });
        if (result.error || !result.data) {
          throw new Error(
            `S92 ${category.market} package tier ${rank} publication failed: ${result.error?.message ?? 'missing version id'}`,
          );
        }
        [offer] = await db`
          select o.id,o.available from public.package_offers o
          where o.workspace_id=${workspace.id} and o.package_id=${category.id}
            and o.duration_days=90 and o.tier_rank=${rank} limit 1`;
      }
      if (!offer) throw new Error('Published S92 package offer is missing');
      if (!offer.available) {
        const available = await actor.rpc('set_package_offer_available', {
          workspace_id: workspace.id,
          offer_id: offer.id,
          available: true,
        });
        if (available.error) {
          throw new Error(
            `S92 package availability failed: ${available.error.message}`,
          );
        }
      }
      offers += 1;
    }
  }
  return { categories: categories.length, threeTierOffers: offers };
}

async function seedTrainerCoverage(ownerActor, db, workspace, credentials) {
  const trainers = [];
  for (let index = 1; index <= 4; index += 1) {
    const role = `s89_coach_${String(index).padStart(2, '0')}`;
    const [user] = await db`
      select id from auth.users
      where lower(email)=lower(${credentials[role].email}) limit 1`;
    if (user) trainers.push(user.id);
  }
  if (trainers.length < 2)
    throw new Error(
      'S92 trainer coverage requires at least two workspace trainers',
    );
  const clients = await db`
    select c.id,c.email_normalized,
      app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_id
    from public.clients c
    where c.workspace_id=${workspace.id} and c.approval_state='approved'
      and c.deactivated_at is null
    order by c.email_normalized,c.id`;
  let assigned = 0;
  const reserveId = [...clients]
    .reverse()
    .find((client) => !client.trainer_id)?.id;
  let intentionallyUnassigned = reserveId ? 1 : 0;
  for (const [index, client] of clients.entries()) {
    if (client.trainer_id) continue;
    if (client.id === reserveId) continue;
    const assignedResult = await ownerActor.rpc(
      'assign_client_responsible_trainer',
      {
        p_workspace_id: workspace.id,
        p_client_id: client.id,
        p_trainer_user_id: trainers[index % trainers.length],
      },
    );
    if (assignedResult.error || assignedResult.data?.status !== 'ok') {
      throw new Error(
        `S92 trainer assignment failed for ${client.email_normalized}: ${assignedResult.error?.message ?? assignedResult.data?.status}`,
      );
    }
    assigned += 1;
  }
  return {
    approvedClients: clients.length,
    assignedNow: assigned,
    leftUnassigned: intentionallyUnassigned,
  };
}

async function seedWorkloadUrgency(ownerActor, db, workspace, credentials) {
  const forms = await ownerActor.rpc('get_staff_forms', {
    p_workspace_id: workspace.id,
  });
  const formId = forms.data?.defaultOnboardingFormId;
  if (forms.error || !formId)
    throw new Error(
      `S92 default intake form lookup failed: ${forms.error?.message ?? 'missing form'}`,
    );
  const [latest] = await db`
    select version_number,status from public.form_versions
    where workspace_id=${workspace.id} and form_id=${formId}
    order by version_number desc limit 1`;
  const version = Number(latest?.version_number ?? 0);
  if (!latest || latest.status !== 'published')
    throw new Error('S92 intake form must already have a published version');
  const [weeklyPolicy] = await db`
    select form_id,version_number from app_private.form_assignment_policies
    where workspace_id=${workspace.id} and trigger_kind='weekly_checkin' limit 1`;
  if (
    weeklyPolicy?.form_id !== formId ||
    Number(weeklyPolicy?.version_number) !== version
  ) {
    const configured = await ownerActor.rpc('configure_weekly_checkin_form', {
      p_workspace_id: workspace.id,
      p_form_id: formId,
      p_version_number: version,
    });
    if (
      configured.error ||
      !['configured', 'already_configured'].includes(configured.data?.status)
    ) {
      throw new Error(
        `S92 weekly form configuration failed: ${configured.error?.message ?? configured.data?.status}`,
      );
    }
  }

  // Recover only within the S91 runner: skip clients for whom F15 correctly
  // reports not_found rather than retrying the S89 all-approved-client loop.
  const [today] = await db`
    select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as day`;
  const weekly = await db`
    select app_private.f23_weekly_checkin_run(${today.day}::date) as count`;
  const assignments = await db`
    select a.id,a.client_id,c.email_normalized
    from public.form_assignments a
    join public.clients c on c.workspace_id=a.workspace_id and c.id=a.client_id
    left join app_private.form_submissions s
      on s.workspace_id=a.workspace_id and s.assignment_id=a.id
    where a.workspace_id=${workspace.id} and a.form_id=${formId}
      and a.occurrence_key=${`weekly_checkin:${today.day}`}
      and s.assignment_id is null
    order by c.email_normalized,a.id limit 8`;
  let submitted = 0;
  for (const [index, assignment] of assignments.entries()) {
    if (index === assignments.length - 1) continue;
    const account = Object.values(credentials).find(
      (value) => value.email.toLowerCase() === assignment.email_normalized,
    );
    if (!account) continue;
    const clientActor = createClient(
      process.env.API_URL ?? process.env.SUPABASE_URL,
      process.env.PUBLISHABLE_KEY ??
        process.env.ANON_KEY ??
        process.env.SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      },
    );
    const login = await clientActor.auth.signInWithPassword(account);
    if (login.error)
      throw new Error('S92 synthetic check-in client login failed');
    const saved = await clientActor.rpc('save_form_draft', {
      p_workspace_id: workspace.id,
      p_assignment_id: assignment.id,
      p_expected_revision: 0,
      p_intent_key: stableUuid(`s92:checkin:${assignment.id}:draft`),
      p_answer_values: {
        workoutAdherence: 7 + (index % 4),
        dietAdherence: 6 + (index % 5),
        bodyWeight: 70 + index,
        waist: 80 + index,
      },
    });
    if (saved.error || saved.data?.status !== 'saved') {
      throw new Error(
        `S92 check-in draft failed: ${saved.error?.message ?? saved.data?.status}`,
      );
    }
    const result = await clientActor.rpc('submit_form_assignment', {
      p_workspace_id: workspace.id,
      p_assignment_id: assignment.id,
      p_expected_revision: saved.data.revision,
      p_intent_key: stableUuid(`s92:checkin:${assignment.id}:submit`),
    });
    if (result.error || result.data?.status !== 'submitted') {
      throw new Error(
        `S92 check-in submission failed: ${result.error?.message ?? result.data?.status}`,
      );
    }
    await clientActor.auth.signOut().catch(() => {});
    submitted += 1;
  }

  const firstIntakes = await db`
    select distinct on (c.id) c.id as client_id,c.email_normalized,
      app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_id
    from public.clients c
    join public.form_assignments a
      on a.workspace_id=c.workspace_id and a.client_id=c.id
      and a.occurrence_key='initial:'||c.id::text
    join app_private.form_submissions s
      on s.workspace_id=a.workspace_id and s.assignment_id=a.id
    where c.workspace_id=${workspace.id} and c.approval_state='approved'
      and app_private.current_assigned_trainer(c.workspace_id,c.id) is not null
      and not exists (select 1 from public.plan_roots p
        join public.plan_deliveries d
          on d.workspace_id=p.workspace_id and d.plan_id=p.id
        where p.workspace_id=c.workspace_id and p.client_id=c.id)
    order by c.id,s.submitted_at,a.id limit 4`;
  let planDrafts = 0;
  const coachActors = new Map();
  for (const client of firstIntakes) {
    const [existingKinds] = await db`
      select count(distinct plan_kind)::int as count from public.plan_roots
      where workspace_id=${workspace.id} and client_id=${client.client_id}`;
    if (Number(existingKinds?.count ?? 0) >= 2) continue;
    const [assignment] = await db`
      select lower(u.email) as email from auth.users u
      where u.id=${client.trainer_id} limit 1`;
    const trainerRole = Object.entries(credentials).find(
      ([candidate, value]) =>
        candidate.startsWith('s89_coach_') &&
        value.email.toLowerCase() === assignment?.email,
    )?.[0];
    const actorRole = trainerRole ?? 's89_coach_01';
    if (!coachActors.has(actorRole))
      coachActors.set(
        actorRole,
        await createRoleActor(
          process.env.API_URL ?? process.env.SUPABASE_URL,
          process.env.PUBLISHABLE_KEY ??
            process.env.ANON_KEY ??
            process.env.SUPABASE_ANON_KEY,
          credentials,
          actorRole,
        ),
      );
    const coach = coachActors.get(actorRole);
    for (const kind of ['nutrition', 'workout']) {
      const [existing] = await db`
        select id from public.plan_roots where workspace_id=${workspace.id}
          and client_id=${client.client_id} and plan_kind=${kind} limit 1`;
      if (existing) continue;
      const content =
        kind === 'nutrition'
          ? {
              schemaVersion: 1,
              structure: 'single_day',
              implicitDayTypeId: 'dt-1',
              dayTypes: [
                {
                  id: 'dt-1',
                  trainingDay: false,
                  name: { ar: 'يوم متوازن', en: 'Balanced day' },
                },
              ],
              meals: [],
              title: { ar: 'خطة تغذية أولية', en: 'Initial nutrition plan' },
              notes: 'Synthetic plan draft awaiting coach delivery.',
            }
          : { schema_version: 1, days: [] };
      const created = await coach.rpc('create_plan_draft', {
        p_workspace_id: workspace.id,
        p_client_id: client.client_id,
        p_plan_kind: kind,
        p_content: content,
        p_operation_key: stableUuid(
          `s92:plan-waiting:${client.client_id}:${kind}`,
        ),
      });
      if (created.error || !created.data)
        throw new Error(
          `S92 waiting plan draft failed: ${created.error?.message ?? 'missing plan id'}`,
        );
      planDrafts += 1;
    }
  }
  for (const actor of coachActors.values())
    await actor.auth.signOut().catch(() => {});
  return {
    weeklyAssignments: Number(weekly[0]?.count ?? 0),
    submittedCheckins: submitted,
    waitingPlanDrafts: planDrafts,
  };
}

function shiftCairoWorkingDate(dateText, amount) {
  const date = new Date(`${dateText}T12:00:00Z`);
  const direction = amount < 0 ? -1 : 1;
  let remaining = Math.abs(amount);
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + direction);
    // Cairo working-day SLA logic excludes Friday (dow 5).
    if (date.getUTCDay() !== 5) remaining -= 1;
  }
  return date.toISOString().slice(0, 10);
}

function previousCairoWorkingDate(dateText) {
  const date = new Date(`${dateText}T12:00:00Z`);
  while (date.getUTCDay() === 5) date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function nextCairoWorkingDate(dateText) {
  const date = new Date(`${dateText}T12:00:00Z`);
  do {
    date.setUTCDate(date.getUTCDate() + 1);
  } while (date.getUTCDay() === 5);
  return date.toISOString().slice(0, 10);
}

/**
 * Fixture-only historical timing: preserve actual submissions and the F15
 * D-03 rule while positioning four existing rich-workspace intake records in
 * stable urgency bands. The submit RPC owns normal writes; this helper only
 * time-shifts known fixture rows, recalculates its complete SLA tuple with the
 * RPC's Cairo working-day rules, and keeps its idempotency result in sync.
 * It does not disable or bypass any database trigger.
 */
async function shiftFixturePlanIntakeTimes(db, workspace) {
  const [today] = await db`
    select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as day`;
  const intakes = await db`
    select distinct on (c.id) c.id as client_id,c.email_normalized,
      a.id as assignment_id,s.submitted_at
    from public.clients c
    join public.form_assignments a on a.workspace_id=c.workspace_id
      and a.client_id=c.id and a.occurrence_key='initial:'||c.id::text
    join app_private.form_submissions s on s.workspace_id=a.workspace_id
      and s.assignment_id=a.id
    join app_private.form_submission_slas sla on sla.workspace_id=s.workspace_id
      and sla.assignment_id=s.assignment_id and sla.rule_id='cairo-d03-v1'
    where c.workspace_id=${workspace.id} and c.approval_state='approved'
      and app_private.current_assigned_trainer(c.workspace_id,c.id) is not null
    order by c.id,s.submitted_at,a.id limit 4`;
  if (
    intakes.length < 4 ||
    new Set(intakes.map((row) => row.client_id)).size !== 4
  ) {
    throw new Error(
      'S92 fixture timing needs four distinct submitted initial intakes',
    );
  }

  const lastWorkingDay = previousCairoWorkingDate(today.day);
  const targets = [
    // Put two due dates safely overdue; at least one overdue is required for HIGH.
    shiftCairoWorkingDate(lastWorkingDay, -3),
    shiftCairoWorkingDate(lastWorkingDay, -3),
    // The next working day as day five makes the deadline one calendar day
    // later, yielding >1 and <=3 days remaining throughout the current day.
    nextCairoWorkingDate(lastWorkingDay),
    nextCairoWorkingDate(lastWorkingDay),
  ];
  let shifted = 0;
  for (const [index, intake] of intakes.entries()) {
    const dayFive = targets[index];
    const startDate = shiftCairoWorkingDate(dayFive, -4);
    await db.begin(async (tx) => {
      await tx`
        update app_private.form_submissions
        set submitted_at=((${startDate}::date + time '12:00') at time zone 'Africa/Cairo')
        where workspace_id=${workspace.id} and assignment_id=${intake.assignment_id}`;
      await tx`
        update app_private.form_submission_slas
        set start_date=${startDate}::date,day_five_date=${dayFive}::date,
          deadline_at=((${dayFive}::date + 1)::timestamp at time zone 'Africa/Cairo')
        where workspace_id=${workspace.id} and assignment_id=${intake.assignment_id}
          and rule_id='cairo-d03-v1'`;
      await tx`
        update app_private.form_submission_intents i
        set result=jsonb_set(
          jsonb_set(
            jsonb_set(i.result,'{submitted_at}',to_jsonb(
              ((${startDate}::date + time '12:00') at time zone 'Africa/Cairo')::text
            )),
            '{start_date}',to_jsonb(${startDate}::text)
          ),
          '{day_five_date}',to_jsonb(${dayFive}::text)
        ) || jsonb_build_object(
          'deadline_at',(((${dayFive}::date + 1)::timestamp at time zone 'Africa/Cairo')::text)
        )
        where i.workspace_id=${workspace.id} and i.assignment_id=${intake.assignment_id}`;
    });
    shifted += 1;
  }
  return { shifted, distinctClients: intakes.length };
}

async function seedNotes(actor, db, workspace) {
  const clients = await db`
    select id, email_normalized
    from public.clients
    where workspace_id=${workspace.id}
      and approval_state='approved'
      and email_normalized like 'p9-s89-client-%@example.test'
    order by email_normalized
    limit 12`;
  for (const [index, client] of clients.entries()) {
    const note = await actor.rpc('create_client_note', {
      p_workspace_id: workspace.id,
      p_client_id: client.id,
      p_body: `Synthetic coaching note ${index + 1}: review the weekly routine and hydration goals with ${client.email_normalized}.`,
      p_idempotency_key: `cn-${9100 + index}-s91`,
    });
    if (note.error)
      throw new Error(`Client note fixture failed: ${note.error.message}`);
  }
  return clients.length;
}

async function seedPlanRevisions(
  coachesByUserId,
  fallbackCoach,
  db,
  workspace,
) {
  const [exercise] = await db`
    select e.id, e.current_version
    from public.exercises e
    order by e.id
    limit 1`;
  const plans = await db`
    select r.id, r.plan_kind, r.created_by, d.draft_version, d.content,
      coalesce((select max(p.revision_number)::int from public.plan_revisions p
        where p.workspace_id=r.workspace_id and p.plan_id=r.id),0) as published_version
    from public.plan_roots r
    join public.plan_drafts d on d.workspace_id=r.workspace_id and d.plan_id=r.id
    join public.clients c on c.workspace_id=r.workspace_id and c.id=r.client_id
    where r.workspace_id=${workspace.id}
      and c.email_normalized like 'p9-s89-client-%@example.test'
      and c.approval_state='approved'
      and not exists (
        select 1 from public.form_assignments initial_assignment
        join app_private.form_submissions initial_submission
          on initial_submission.workspace_id=initial_assignment.workspace_id
          and initial_submission.assignment_id=initial_assignment.id
        where initial_assignment.workspace_id=r.workspace_id
          and initial_assignment.client_id=r.client_id
          and initial_assignment.occurrence_key='initial:'||r.client_id::text
          and not exists (select 1 from public.plan_roots delivered_plan
            join public.plan_deliveries delivery
              on delivery.workspace_id=delivered_plan.workspace_id
              and delivery.plan_id=delivered_plan.id
            where delivered_plan.workspace_id=r.workspace_id
              and delivered_plan.client_id=r.client_id)
      )
      and exists (
        select 1 from public.subscriptions s
        cross join lateral app_private.f13_project_entitlement(
          s.workspace_id,s.id,(statement_timestamp() at time zone 'Africa/Cairo')::date
        ) as e(value)
        where s.workspace_id=r.workspace_id and s.client_id=r.client_id
          and e.value->>'status' in ('awaiting_activation','active','frozen')
      )
    order by c.email_normalized, r.plan_kind
    limit 18`;
  let revisions = 0;
  for (const plan of plans) {
    const coach = coachesByUserId.get(plan.created_by) ?? fallbackCoach;
    const needsWorkoutContent =
      plan.plan_kind === 'workout' &&
      exercise &&
      (!Array.isArray(plan.content.days) || plan.content.days.length === 0);
    // Revision 2 is the fixture enrichment boundary; never republish an
    // already-enriched plan just because a legacy draft projection is sparse.
    if (Number(plan.published_version) >= 2) continue;
    let draftVersion = Number(plan.draft_version);
    if (draftVersion === 1 || needsWorkoutContent) {
      const content = structuredClone(plan.content);
      if (needsWorkoutContent) {
        content.days = [
          {
            id: stableUuid(`s91:workout-day:${plan.id}`),
            kind: 'session',
            title: 'Strength session',
            items: [
              {
                id: stableUuid(`s91:workout-item:${plan.id}`),
                name: 'Foundational movement',
                description: 'Controlled repetitions with coach-reviewed form.',
                notes: 'Stop if discomfort appears.',
                reps: { value: 8 },
                restSec: 90,
                rir: 2,
                exercise: {
                  source: 'global',
                  identity_id: exercise.id,
                  version: exercise.current_version,
                },
                alternatives: [],
                sets: [
                  {
                    id: stableUuid(`s91:workout-set:${plan.id}`),
                    type: 'working',
                    load: { mode: 'added_weight', value: '20', unit: 'kg' },
                  },
                ],
              },
            ],
          },
        ];
      } else if (content.title && typeof content.title === 'object') {
        content.title.en = `${content.title.en ?? 'Plan'} — revision 2`;
        content.title.ar = `${content.title.ar ?? 'خطة'} — مراجعة ٢`;
      } else {
        content.notes =
          `${content.notes ?? ''} Synthetic published revision 2`.trim();
      }
      const saved = await coach.rpc('save_plan_draft', {
        p_plan_id: plan.id,
        p_expected_draft_version: draftVersion,
        p_content: content,
        p_operation_key: stableUuid(
          `s91:plan:${plan.id}:draft:enrich:v${draftVersion}`,
        ),
      });
      if (saved.error || !saved.data) {
        throw new Error(
          `Plan draft revision fixture failed: ${saved.error?.message ?? 'missing version'}`,
        );
      }
      const [savedDraft] = await db`
        select draft_version from public.plan_drafts
        where workspace_id=${workspace.id} and plan_id=${plan.id}`;
      if (!savedDraft) throw new Error('Saved plan draft revision is missing');
      draftVersion = Number(savedDraft.draft_version);
    }
    const publisher =
      plan.plan_kind === 'nutrition'
        ? 'publish_nutrition_revision'
        : 'ready_and_publish_plan';
    const published = await coach.rpc(publisher, {
      p_plan_id: plan.id,
      p_expected_draft_version: draftVersion,
      p_expected_published_version: Number(plan.published_version),
      p_operation_key: stableUuid(
        `s91:plan:${plan.id}:publish:enrich:d${draftVersion}:p${plan.published_version}`,
      ),
    });
    if (published.error || published.data?.status !== 'ok') {
      throw new Error(
        `Plan publication revision fixture failed (${plan.plan_kind}, ${plan.id}, published=${plan.published_version}, draft=${draftVersion}): ${published.error?.message ?? published.data?.status}`,
      );
    }
    revisions += 1;
  }

  const [client] = await db`
    select id from public.clients
    where workspace_id=${workspace.id}
      and approval_state='approved'
      and email_normalized like 'p9-s89-client-%@example.test'
    order by email_normalized desc limit 1`;
  if (client) {
    const draft = await fallbackCoach.rpc('create_plan_draft', {
      p_workspace_id: workspace.id,
      p_client_id: client.id,
      p_plan_kind: 'nutrition',
      p_content: {
        schemaVersion: 1,
        structure: 'single_day',
        implicitDayTypeId: 'dt-1',
        dayTypes: [
          { id: 'dt-1', trainingDay: false, name: { ar: 'يوم', en: 'Day' } },
        ],
        meals: [],
        title: {
          ar: 'مسودة مراجعة غير منشورة',
          en: 'Unpublished review draft',
        },
        notes: 'Synthetic draft only; intentionally has no published revision.',
      },
      p_operation_key: stableUuid(`s91:plan:${client.id}:unpublished-draft`),
    });
    if (draft.error || !draft.data) {
      throw new Error(
        `Unpublished plan draft fixture failed: ${draft.error?.message ?? 'missing plan id'}`,
      );
    }
  }
  return revisions;
}

async function seedWorkoutWorstCase(
  platformOwner,
  coachesByUserId,
  fallbackCoach,
  db,
  workspace,
) {
  const clients = await db`
    select c.id as client_id,c.name,t.trainer_id
    from public.clients c
    cross join lateral (select app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_id) t
    where c.workspace_id=${workspace.id} and c.approval_state='approved'
      and t.trainer_id is not null
      and exists (select 1 from public.form_assignments a
        join app_private.form_submissions s on s.workspace_id=a.workspace_id and s.assignment_id=a.id
        where a.workspace_id=c.workspace_id and a.client_id=c.id
          and a.occurrence_key='initial:'||c.id::text)
      and exists (select 1 from public.subscriptions s
        cross join lateral app_private.f13_project_entitlement(
          s.workspace_id,s.id,(statement_timestamp() at time zone 'Africa/Cairo')::date
        ) as entitlement(value)
        where s.workspace_id=c.workspace_id and s.client_id=c.id
          and entitlement.value->>'status' in ('awaiting_activation','active','frozen'))
    order by c.email_normalized limit 3`;
  if (clients.length !== 3)
    throw new Error(
      'Workout worst-case fixtures require three eligible assigned Cairo clients',
    );

  const searched = await platformOwner.rpc('catalog_search', {
    kind: 'exercise',
    query: null,
    filters: { page_size: 50 },
    cursor: null,
    workspace_id: workspace.id,
  });
  if (searched.error || !Array.isArray(searched.data))
    throw new Error(
      `Workout exercise-library read failed: ${searched.error?.message ?? 'missing exercises'}`,
    );
  const library = searched.data.map((row) => ({
    id: row.result_id,
    version: row.result_version,
    nameEn: row.result_payload?.name_en,
    nameAr: row.result_payload?.name_ar,
  }));
  if (!library.length) throw new Error('Workout exercise library is empty');

  const requested = [
    {
      key: 'long-en',
      name_en:
        'Cairo Studio controlled single-leg Romanian deadlift with contralateral reach and balance progression',
      name_ar: 'تمرين اختبار إنجليزي طويل',
    },
    {
      key: 'long-ar',
      name_en: 'Long-name fixture exercise',
      name_ar:
        'تمرين تقوية الظهر والساقين بحركة متحكم فيها مع مد الذراع المقابلة وتحسين التوازن والتدرج في الأداء — اختبار طويل',
    },
  ];
  const selected = [];
  const catalogOutcomes = [];
  for (const item of requested) {
    const existing = library.find((exercise) =>
      item.key === 'long-en'
        ? exercise.nameEn === item.name_en
        : exercise.nameAr === item.name_ar,
    );
    if (existing) {
      selected.push(existing);
      catalogOutcomes.push({
        key: item.key,
        result: 'existing',
        exerciseId: existing.id,
      });
      continue;
    }
    const created = await platformOwner.rpc('catalog_create_exercise', {
      p_operation_key: stableUuid(`s92:workout:exercise:${item.key}`),
      p_request: {
        name_en: item.name_en,
        name_ar: item.name_ar,
        primary_muscle_code: 'chest',
        secondary_muscle_codes: [],
        equipment_codes: ['bodyweight'],
        description: 'Synthetic S92 worst-case fixture exercise.',
        notes: null,
        video_url: null,
        alternatives: [],
        default_rest_time: 90,
        default_rir: 1,
        default_reps: { min: 8, max: 12 },
      },
    });
    if (created.error?.message === 'catalog_exercise_platform_limit') {
      const fallback = library.find(
        (exercise) => !selected.some((entry) => entry.id === exercise.id),
      );
      if (!fallback)
        throw new Error(
          'Exercise catalog limit reached with no existing item available',
        );
      selected.push(fallback);
      catalogOutcomes.push({
        key: item.key,
        result: 'catalog_limit_existing_used',
        exerciseId: fallback.id,
        nameEn: fallback.nameEn,
        nameAr: fallback.nameAr,
      });
      continue;
    }
    if (created.error || !created.data?.exercise_id)
      throw new Error(
        `Workout exercise catalog insert failed (${item.key}): ${created.error?.message ?? 'missing exercise id'}`,
      );
    const exercise = {
      id: created.data.exercise_id,
      version: created.data.version ?? 1,
      nameEn: item.name_en,
      nameAr: item.name_ar,
    };
    selected.push(exercise);
    catalogOutcomes.push({
      key: item.key,
      result: 'inserted',
      exerciseId: exercise.id,
    });
  }
  const fillers = library.filter(
    (exercise) => !selected.some((entry) => entry.id === exercise.id),
  );
  while (selected.length < 10 && fillers.length) selected.push(fillers.shift());
  if (selected.length < 2)
    throw new Error('Not enough distinct exercises for the workout fixture');

  const facts = [];
  for (const [index, client] of clients.entries()) {
    const coach = coachesByUserId.get(client.trainer_id) ?? fallbackCoach;
    const title = `S92 workout worst-case ${index + 1}`;
    let [plan] = await db`
      select p.id,d.draft_version,d.content,
        (select coalesce(max(r.revision_number),0)::int from public.plan_revisions r
          where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
        (select coalesce(max(r.source_draft_version),0)::int from public.plan_revisions r
          where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_draft_version
      from public.plan_roots p join public.plan_drafts d on d.workspace_id=p.workspace_id and d.plan_id=p.id
      where p.workspace_id=${workspace.id} and p.client_id=${client.client_id}
        and p.plan_kind='workout' and d.content->>'notes'=${title}
      order by p.created_at limit 1`;
    if (!plan) {
      const days = Array.from({ length: 7 }, (_, dayIndex) => ({
        id: stableUuid(`s92:workout:${client.client_id}:day:${dayIndex + 1}`),
        kind: dayIndex === 1 || dayIndex === 4 ? 'rest' : 'session',
        title: `Training day ${dayIndex + 1}`,
        notes: `Worst-case training day ${dayIndex + 1}`,
        items: [],
      }));
      const created = await coach.rpc('create_plan_draft', {
        p_workspace_id: workspace.id,
        p_client_id: client.client_id,
        p_plan_kind: 'workout',
        p_content: { schema_version: 1, notes: title, days },
        p_operation_key: stableUuid(
          `s92:workout:plan:${client.client_id}:create`,
        ),
      });
      if (created.error || !created.data)
        throw new Error(
          `Workout plan creation failed for ${client.client_id}: ${created.error?.message ?? 'missing plan id'}`,
        );
      [plan] = await db`
        select p.id,d.draft_version,d.content,0::int as published_version,0::int as published_draft_version
        from public.plan_roots p join public.plan_drafts d on d.workspace_id=p.workspace_id and d.plan_id=p.id
        where p.workspace_id=${workspace.id} and p.id=${created.data}`;
      const dayId = plan.content.days[0].id;
      for (let exerciseIndex = 0; exerciseIndex < 10; exerciseIndex += 1) {
        const exercise = selected[exerciseIndex % selected.length];
        const added = await coach.rpc('f17_add_workout_exercise', {
          p_plan_id: plan.id,
          p_day_id: dayId,
          p_source: 'global',
          p_exercise_id: exercise.id,
          p_expected_draft_version: Number(plan.draft_version),
          p_operation_key: stableUuid(
            `s92:workout:${client.client_id}:add:${exerciseIndex}`,
          ),
          p_item_id: stableUuid(
            `s92:workout:${client.client_id}:item:${exerciseIndex}`,
          ),
        });
        if (added.error || !added.data?.item_id)
          throw new Error(
            `Workout exercise add RPC failed: ${added.error?.message ?? added.data?.status}`,
          );
        [plan] = await db`
          select p.id,d.draft_version,d.content,
            (select coalesce(max(r.revision_number),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
            (select coalesce(max(r.source_draft_version),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_draft_version
          from public.plan_roots p join public.plan_drafts d on d.workspace_id=p.workspace_id and d.plan_id=p.id
          where p.workspace_id=${workspace.id} and p.id=${plan.id}`;
      }
      const content = structuredClone(plan.content);
      const items = content.days[0].items;
      for (const [itemIndex, item] of items.entries()) {
        item.reps = itemIndex % 2 ? { min: 6, max: 10 } : { value: 8 };
        item.restSec = 90;
        item.rir = itemIndex % 3;
        item.sets = Array.from({ length: 4 }, (_, setIndex) => ({
          id: stableUuid(
            `s92:workout:${client.client_id}:set:${itemIndex}:${setIndex}`,
          ),
          type: setIndex === 0 ? 'warmup' : 'working',
          load:
            setIndex === 0
              ? { mode: 'bodyweight' }
              : setIndex === 1
                ? { mode: 'added_weight', value: '20', unit: 'kg' }
                : setIndex === 2
                  ? { mode: 'assisted', value: '15.5', unit: 'lb' }
                  : { mode: 'added_weight', value: '22.5', unit: 'kg' },
        }));
      }
      const saved = await coach.rpc('save_plan_draft', {
        p_plan_id: plan.id,
        p_expected_draft_version: Number(plan.draft_version),
        p_content: content,
        p_operation_key: stableUuid(
          `s92:workout:${client.client_id}:prescriptions`,
        ),
      });
      if (saved.error || !saved.data)
        throw new Error(
          `Workout prescriptions save failed: ${saved.error?.message ?? 'missing draft version'}`,
        );
      [plan] = await db`
        select p.id,d.draft_version,d.content,
          (select coalesce(max(r.revision_number),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
          (select coalesce(max(r.source_draft_version),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_draft_version
        from public.plan_roots p join public.plan_drafts d on d.workspace_id=p.workspace_id and d.plan_id=p.id
        where p.workspace_id=${workspace.id} and p.id=${plan.id}`;
    }

    while (Number(plan.published_version) < (index === 0 ? 3 : 1)) {
      if (Number(plan.draft_version) <= Number(plan.published_draft_version)) {
        const revisionContent = structuredClone(plan.content);
        revisionContent.notes = title;
        const nextDraft = await coach.rpc('save_plan_draft', {
          p_plan_id: plan.id,
          p_expected_draft_version: Number(plan.draft_version),
          p_content: revisionContent,
          p_operation_key: stableUuid(
            `s92:workout:${client.client_id}:revise:${plan.published_version + 1}`,
          ),
        });
        if (nextDraft.error || !nextDraft.data)
          throw new Error(
            `Workout revision draft failed: ${nextDraft.error?.message ?? 'missing version'}`,
          );
      }
      [plan] = await db`
        select p.id,d.draft_version,d.content,
          (select coalesce(max(r.revision_number),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
          (select coalesce(max(r.source_draft_version),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_draft_version
        from public.plan_roots p join public.plan_drafts d on d.workspace_id=p.workspace_id and d.plan_id=p.id
        where p.workspace_id=${workspace.id} and p.id=${plan.id}`;
      if (Number(plan.draft_version) <= Number(plan.published_draft_version))
        throw new Error(
          `Workout fixture draft is not newer for ${client.client_id}`,
        );
      const published = await coach.rpc('ready_and_publish_plan', {
        p_plan_id: plan.id,
        p_expected_draft_version: Number(plan.draft_version),
        p_expected_published_version: Number(plan.published_version),
        p_operation_key: stableUuid(
          `s92:workout:${client.client_id}:publish:${Number(plan.published_version) + 1}`,
        ),
      });
      if (published.error || published.data?.status !== 'ok')
        throw new Error(
          `Workout publish failed for ${client.client_id}: ${published.error?.message ?? published.data?.status}`,
        );
      [plan] = await db`
        select p.id,d.draft_version,d.content,
          (select coalesce(max(r.revision_number),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
          (select coalesce(max(r.source_draft_version),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_draft_version
        from public.plan_roots p join public.plan_drafts d on d.workspace_id=p.workspace_id and d.plan_id=p.id
        where p.workspace_id=${workspace.id} and p.id=${plan.id}`;
    }
    if (Number(plan.draft_version) <= Number(plan.published_draft_version)) {
      const newer = await coach.rpc('save_plan_draft', {
        p_plan_id: plan.id,
        p_expected_draft_version: Number(plan.draft_version),
        p_content: plan.content,
        p_operation_key: stableUuid(
          `s92:workout:${client.client_id}:newer-draft:v${plan.draft_version}`,
        ),
      });
      if (newer.error || !newer.data)
        throw new Error(
          `Workout newer draft failed: ${newer.error?.message ?? 'missing version'}`,
        );
      [plan] = await db`
        select p.id,d.draft_version,d.content,
          (select coalesce(max(r.revision_number),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
          (select coalesce(max(r.source_draft_version),0)::int from public.plan_revisions r where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_draft_version
        from public.plan_roots p join public.plan_drafts d on d.workspace_id=p.workspace_id and d.plan_id=p.id
        where p.workspace_id=${workspace.id} and p.id=${plan.id}`;
    }
    const workoutDay = plan.content.days.find((day) => day.kind === 'session');
    const exercises = workoutDay?.items ?? [];
    const referencedIds = [
      ...new Set(exercises.map((item) => item.exercise.identity_id)),
    ];
    const catalogNames = await db`
      select v.payload->>'name_en' as name_en,v.payload->>'name_ar' as name_ar from public.exercise_versions v
      where v.exercise_id=any(${referencedIds}::uuid[]) and v.version=(
        select e.current_version from public.exercises e where e.id=v.exercise_id
      )`;
    const longEnglishName = catalogNames.find(
      (row) => [...String(row.name_en ?? '')].length >= 40,
    );
    const longArabicName = catalogNames.find(
      (row) => [...String(row.name_ar ?? '')].length >= 40,
    );
    if (
      plan.content.days.length < 6 ||
      !plan.content.days.some((day) => day.kind === 'rest') ||
      exercises.length < 10 ||
      exercises.some((item) => item.sets.length < 4) ||
      Number(plan.draft_version) <= Number(plan.published_draft_version) ||
      Number(plan.published_version) < (index === 0 ? 3 : 1) ||
      !longEnglishName ||
      !longArabicName
    )
      throw new Error(
        `Workout worst-case backend verification failed for ${client.client_id}`,
      );
    facts.push({
      id: client.client_id,
      name: client.name,
      planId: plan.id,
      days: plan.content.days.length,
      restDays: plan.content.days.filter((day) => day.kind === 'rest').length,
      exercises: exercises.length,
      minimumSets: Math.min(...exercises.map((item) => item.sets.length)),
      longEnglishExerciseName: longEnglishName.name_en,
      longArabicExerciseName: longArabicName.name_ar,
      publishedRevisions: Number(plan.published_version),
      hasNewerDraft: true,
    });
  }
  return { clients: facts, exerciseCatalog: catalogOutcomes };
}

async function seedNutritionWorstCase(
  coachesByUserId,
  fallbackCoach,
  db,
  workspace,
) {
  const clients = await db`
    select c.id as client_id, c.name, t.trainer_id, lower(u.email) as trainer_email
    from public.clients c
    cross join lateral (select app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_id) t
    join auth.users u on u.id=t.trainer_id
    where c.workspace_id=${workspace.id} and c.approval_state='approved'
      and t.trainer_id is not null
      and exists (select 1 from public.subscriptions s
        cross join lateral app_private.f13_project_entitlement(
          s.workspace_id,s.id,(statement_timestamp() at time zone 'Africa/Cairo')::date
        ) as entitlement(value)
        where s.workspace_id=c.workspace_id and s.client_id=c.id
          and entitlement.value->>'status' in ('awaiting_activation','active','frozen'))
    order by c.email_normalized
    limit 3`;
  if (clients.length !== 3)
    throw new Error(
      'Nutrition worst-case fixtures need three approved Cairo clients with assigned trainers',
    );

  const foodActor = coachesByUserId.get(clients[0].trainer_id) ?? fallbackCoach;
  const foods = [];
  for (let index = 0; index < 10; index += 1) {
    const key = `s92:nutrition:food:${index + 1}`;
    const long = index === 9;
    const nameEn = long
      ? `Cairo Studio slow-roasted whole-grain breakfast bowl with toasted sesame, dried fig, date molasses and cultured yogurt — nutrition fixture item ten`
      : `Cairo Studio nutrition fixture ingredient ${String(index + 1).padStart(2, '0')}`;
    const nameAr = long
      ? `طبق إفطار حبوب كاملة محمصة ببطء مع السمسم المحمص والتين المجفف ودبس التمر والزبادي المخمر — عنصر اختبار التغذية رقم عشرة`
      : `مكوّن اختبار التغذية في استوديو القاهرة ${index + 1}`;
    const request = {
      name_ar: nameAr,
      name_en: nameEn,
      basis: 'g',
      product_identity_norm: `s92-nutrition-fixture-${index + 1}`,
      preparation_identity_norm: `s92-nutrition-fixture-plain-${index + 1}`,
      weighing_state: 'not_applicable',
      kcal: 110 + index,
      protein_g: 4 + index,
      carbohydrate_g: 12 + index,
      fat_g: 2 + index,
      fiber_g: 1,
      servings: [{ unit_key: 'reference', label_en: '100 g', basis_qty: 100 }],
      confirm_near_match: true,
    };
    const created = await foodActor.rpc('catalog_create_food', {
      p_operation_key: stableUuid(key),
      p_origin_workspace_id: workspace.id,
      p_request: request,
    });
    if (created.error?.message === 'catalog_food_platform_limit') break;
    if (created.error || !created.data?.food_id)
      throw new Error(
        `Nutrition fixture food RPC failed: ${created.error?.message ?? 'missing food id'}`,
      );
    foods.push({
      foodId: created.data.food_id,
      foodVersion: created.data.version ?? 1,
    });
  }
  if (foods.length < 10) {
    const library = await foodActor.rpc('catalog_search', {
      kind: 'food',
      query: null,
      filters: { page_size: 50 },
      cursor: null,
      workspace_id: null,
    });
    if (library.error || !Array.isArray(library.data))
      throw new Error(
        `Nutrition fixture catalog read failed: ${library.error?.message ?? 'missing foods'}`,
      );
    const entries = library.data.map((row) => ({
      foodId: row.result_id,
      foodVersion: row.result_version,
      nameEn: row.result_payload?.name_en,
      nameAr: row.result_payload?.name_ar,
    }));
    const longFood = entries.find(
      (food) =>
        [...String(food.nameEn ?? ''), ...String(food.nameAr ?? '')].length >=
          80 &&
        String(food.nameEn ?? '').length >= 40 &&
        String(food.nameAr ?? '').length >= 40,
    );
    if (!longFood)
      throw new Error(
        'Nutrition fixture catalog limit reached and no existing bilingual long-name food is available',
      );
    const selected = [...foods];
    for (const food of entries) {
      if (selected.length >= 10) break;
      if (!selected.some((item) => item.foodId === food.foodId))
        selected.push(food);
    }
    if (selected.length < 10)
      throw new Error(
        'Nutrition fixture catalog has fewer than ten usable foods',
      );
    selected[9] = longFood;
    foods.splice(0, foods.length, ...selected);
  }

  const makeContent = (clientIndex, revision, draft = false) => {
    const title = `S92 nutrition worst-case ${clientIndex + 1} revision ${revision}${draft ? ' draft' : ''}`;
    const makeItem = (foodIndex, suffix) => ({
      id: stableUuid(`s92:nutrition:item:${clientIndex}:${revision}:${suffix}`),
      foodId: foods[foodIndex].foodId,
      foodVersion: foods[foodIndex].foodVersion,
      quantity: { value: '100', unit: { kind: 'basis', value: 'g' } },
      note: null,
      alternatives: [],
    });
    const makeMeal = (mealIndex, count) => ({
      id: stableUuid(
        `s92:nutrition:meal:${clientIndex}:${revision}:${mealIndex}`,
      ),
      name: {
        en: `Fixture meal ${mealIndex + 1}`,
        ar: `وجبة الاختبار ${mealIndex + 1}`,
      },
      note: null,
      recipeUrl: null,
      items: Array.from({ length: count }, (_, itemIndex) =>
        makeItem(
          clientIndex === 2 && itemIndex === 0 ? 9 : itemIndex % foods.length,
          `${mealIndex}:${itemIndex}`,
        ),
      ),
    });
    const common = {
      schemaVersion: 1,
      dayTypes: [
        {
          id: 'training',
          name: { ar: 'يوم تمرين', en: 'Training day' },
          trainingDay: true,
          targets: null,
        },
        {
          id: 'rest',
          name: { ar: 'يوم راحة', en: 'Rest day' },
          trainingDay: false,
          targets: null,
        },
      ],
      title: {
        en: title,
        ar: `خطة اختبار التغذية ${clientIndex + 1} — إصدار ${revision}${draft ? ' مسودة' : ''}`,
      },
      notes: null,
    };
    if (clientIndex === 0)
      return {
        ...common,
        structure: 'seven_day',
        days: Array.from({ length: 7 }, (_, dayIndex) => ({
          dayIndex,
          dayTypeId: dayIndex % 2 ? 'rest' : 'training',
          meals: [makeMeal(dayIndex, 1)],
        })),
      };
    if (clientIndex === 1)
      return {
        ...common,
        structure: 'single_day',
        implicitDayTypeId: 'training',
        meals: Array.from({ length: 8 }, (_, mealIndex) =>
          makeMeal(mealIndex, mealIndex === 0 ? 10 : 1),
        ),
      };
    return {
      ...common,
      structure: 'single_day',
      implicitDayTypeId: 'rest',
      meals: [makeMeal(0, 2)],
    };
  };

  const result = [];
  for (let clientIndex = 0; clientIndex < clients.length; clientIndex += 1) {
    const client = clients[clientIndex];
    const coach = coachesByUserId.get(client.trainer_id) ?? fallbackCoach;
    const [existingPlan] = await db`
      select p.id from public.plan_roots p join public.plan_drafts d
        on d.workspace_id=p.workspace_id and d.plan_id=p.id
      where p.workspace_id=${workspace.id} and p.client_id=${client.client_id}
        and p.plan_kind='nutrition'
        and d.content->'title'->>'en' like ${`S92 nutrition worst-case ${clientIndex + 1}%`}
      order by p.created_at limit 1`;
    let planId = existingPlan?.id;
    if (!planId) {
      const created = await coach.rpc('create_plan_draft', {
        p_workspace_id: workspace.id,
        p_client_id: client.client_id,
        p_plan_kind: 'nutrition',
        p_content: makeContent(clientIndex, 1),
        p_operation_key: stableUuid(
          `s92:nutrition:plan:${client.client_id}:create`,
        ),
      });
      if (created.error || !created.data)
        throw new Error(
          `Nutrition worst-case plan creation failed: ${created.error?.message ?? 'missing plan id'}`,
        );
      planId = created.data;
    }
    let [state] = await db`
      select (select coalesce(max(r.revision_number),0) from public.plan_revisions r
        where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
        (select coalesce(max(r.source_draft_version),0) from public.plan_revisions r
          where r.workspace_id=p.workspace_id and r.plan_id=p.id
            and r.plan_kind='nutrition') as published_draft_version,
        d.draft_version,d.content
      from public.plan_roots p join public.plan_drafts d
        on d.workspace_id=p.workspace_id and d.plan_id=p.id
      where p.workspace_id=${workspace.id} and p.id=${planId}`;
    for (
      let version = Number(state.published_version) + 1;
      version <= 3;
      version += 1
    ) {
      const content = makeContent(clientIndex, version);
      const saved = await coach.rpc('save_plan_draft', {
        p_plan_id: planId,
        p_expected_draft_version: Number(state.draft_version),
        p_content: content,
        p_operation_key: stableUuid(
          `s92:nutrition:plan:${planId}:save:${version}`,
        ),
      });
      if (saved.error || !saved.data)
        throw new Error(
          `Nutrition fixture draft save failed: ${saved.error?.message ?? 'missing version'}`,
        );
      [state] =
        await db`select (select coalesce(max(r.revision_number),0) from public.plan_revisions r
        where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
        d.draft_version,d.content from public.plan_roots p
        join public.plan_drafts d on d.workspace_id=p.workspace_id and d.plan_id=p.id
        where p.workspace_id=${workspace.id} and p.id=${planId}`;
      const published = await coach.rpc('publish_nutrition_revision', {
        p_plan_id: planId,
        p_expected_draft_version: Number(state.draft_version),
        p_expected_published_version: Number(state.published_version),
        p_operation_key: stableUuid(
          `s92:nutrition:plan:${planId}:publish:${version}`,
        ),
      });
      if (published.error || published.data?.status !== 'ok')
        throw new Error(
          `Nutrition fixture publish failed: ${published.error?.message ?? published.data?.status}`,
        );
      [state] =
        await db`select (select coalesce(max(r.revision_number),0) from public.plan_revisions r
        where r.workspace_id=p.workspace_id and r.plan_id=p.id) as published_version,
        (select coalesce(max(r.source_draft_version),0) from public.plan_revisions r
          where r.workspace_id=p.workspace_id and r.plan_id=p.id
            and r.plan_kind='nutrition') as published_draft_version,
        d.draft_version,d.content
        from public.plan_roots p join public.plan_drafts d
          on d.workspace_id=p.workspace_id and d.plan_id=p.id
        where p.workspace_id=${workspace.id} and p.id=${planId}`;
    }
    const draftContent = makeContent(
      clientIndex,
      Number(state.published_version) + 1,
      true,
    );
    const hasLongFoodReference =
      clientIndex !== 2 ||
      (state.content.meals ?? [])
        .flatMap((meal) => meal.items ?? [])
        .some((item) => item.foodId === foods[9].foodId);
    if (
      nutritionNeedsNewDraft(
        state.draft_version,
        state.published_draft_version,
      ) ||
      !hasLongFoodReference
    ) {
      const savedDraft = await coach.rpc('save_plan_draft', {
        p_plan_id: planId,
        p_expected_draft_version: Number(state.draft_version),
        p_content: draftContent,
        p_operation_key: nutritionDraftOperationKey(
          planId,
          Number(state.draft_version),
        ),
      });
      if (savedDraft.error || !savedDraft.data)
        throw new Error(
          `Nutrition fixture newer draft failed for ${client.client_id}: ${savedDraft.error?.message ?? 'missing version'}`,
        );
    }
    const [verified] = await db`
      select d.draft_version,d.content,
        (select count(*)::int from public.plan_revisions r
          where r.workspace_id=p.workspace_id and r.plan_id=p.id
            and r.plan_kind='nutrition') as published_revisions,
        (select coalesce(max(r.source_draft_version),0) from public.plan_revisions r
          where r.workspace_id=p.workspace_id and r.plan_id=p.id
            and r.plan_kind='nutrition') as published_draft_version
      from public.plan_roots p join public.plan_drafts d
        on d.workspace_id=p.workspace_id and d.plan_id=p.id
      where p.workspace_id=${workspace.id} and p.id=${planId}`;
    if (
      !verified ||
      Number(verified.published_revisions) < 1 ||
      nutritionNeedsNewDraft(
        verified.draft_version,
        verified.published_draft_version,
      )
    )
      throw new Error(
        `Nutrition fixture backend verification failed for ${client.client_id}`,
      );
    const currentContent = verified.content;
    const planFacts =
      clientIndex === 0
        ? {
            sevenDayCycle:
              currentContent.structure === 'seven_day' &&
              currentContent.days?.length === 7,
          }
        : clientIndex === 1
          ? {
              mealCount: currentContent.meals?.length ?? 0,
              largestMealFoodCount: Math.max(
                0,
                ...(currentContent.meals ?? []).map(
                  (meal) => meal.items?.length ?? 0,
                ),
              ),
            }
          : { bilingualLongFoodNames: true };
    if (clientIndex === 0 && !planFacts.sevenDayCycle)
      throw new Error('Nutrition fixture seven-day verification failed');
    if (
      clientIndex === 1 &&
      (planFacts.mealCount < 8 || planFacts.largestMealFoodCount < 10)
    )
      throw new Error(
        'Nutrition fixture high-meal/food-count verification failed',
      );
    if (clientIndex === 2) {
      const foodIds = (currentContent.meals ?? [])
        .flatMap((meal) => meal.items ?? [])
        .map((item) => item.foodId);
      const names = await db`select name_en,name_ar from public.food_versions
        where food_id = any(${foodIds}::uuid[]) and version=1`;
      planFacts.bilingualLongFoodNames =
        names.some((food) => String(food.name_en ?? '').length >= 40) &&
        names.some((food) => String(food.name_ar ?? '').length >= 40);
      if (!planFacts.bilingualLongFoodNames)
        throw new Error(
          'Nutrition fixture bilingual long food-name verification failed',
        );
    }
    if (clientIndex === 0 && Number(verified.published_revisions) < 3)
      throw new Error(
        'Nutrition fixture three published revisions verification failed',
      );
    result.push({
      id: client.client_id,
      name: client.name,
      planId,
      publishedRevisions: Number(verified.published_revisions),
      hasNewerDraft:
        Number(verified.draft_version) >
        Number(verified.published_draft_version),
      ...planFacts,
    });
  }
  return result;
}

async function seedFxConversion(admin, db, workspace) {
  const [alreadyConverted] = await db`
    select fx.payment_event_id from app_private.package_reporting_fx_snapshots fx
    where fx.workspace_id=${workspace.id} and fx.status='ready' and fx.source_currency<>'EGP'
    limit 1`;
  if (alreadyConverted) return false;
  const [pending] = await db`
    select e.id, e.recorded_at, e.currency
    from public.payment_events e
    join public.subscriptions s on s.workspace_id=e.workspace_id and s.id=e.subscription_id
    left join app_private.package_reporting_fx_snapshots fx
      on fx.workspace_id=e.workspace_id and fx.payment_event_id=e.id
    where e.workspace_id=${workspace.id} and e.kind='collection'
      and e.currency='USD' and coalesce(fx.status,'pending')='pending'
    order by e.recorded_at, e.id limit 1`;
  if (!pending) return false;
  const saved = await admin.rpc('save_package_reporting_fx_snapshot', {
    p_workspace_id: workspace.id,
    p_payment_event_id: pending.id,
    p_status: 'ready',
    p_provider_key: 'CBE',
    p_rate: '50',
    p_publication_date: previousFxPublicationDate(pending.recorded_at),
  });
  if (saved.error || saved.data?.status !== 'ready') {
    throw new Error(
      `FX conversion fixture failed: ${saved.error?.message ?? saved.data?.status}`,
    );
  }
  return true;
}

async function collectCounts(db) {
  const [counts] = await db`
    select
      (select count(*)::int from public.workspaces where slug in ('p9-dataset-1','s89-rich-cairo','s91-empty')) as workspaces,
      (select count(*)::int from public.clients c join public.workspaces w on w.id=c.workspace_id where w.slug in ('p9-dataset-1','s89-rich-cairo')) as clients,
      (select count(*)::int from public.clients c join public.workspaces w on w.id=c.workspace_id where w.slug in ('p9-dataset-1','s89-rich-cairo') and c.approval_state='pending-approval') as pending_approvals,
      (select count(*)::int from public.clients c join public.workspaces w on w.id=c.workspace_id where w.slug in ('p9-dataset-1','s89-rich-cairo') and c.approval_state='rejected') as rejected,
      (select count(distinct to_char(e.effective_on,'YYYY-MM'))::int from public.payment_events e join public.workspaces w on w.id=e.workspace_id where w.slug='s89-rich-cairo' and e.kind='collection') as payment_months,
      (select count(distinct e.currency)::int from public.payment_events e join public.workspaces w on w.id=e.workspace_id where w.slug in ('p9-dataset-1','s89-rich-cairo') and e.kind='collection') as payment_currencies,
      (select count(*)::int from app_private.package_reporting_fx_snapshots fx join public.workspaces w on w.id=fx.workspace_id where w.slug in ('p9-dataset-1','s89-rich-cairo') and fx.status='pending') as fx_pending,
      (select count(*)::int from app_private.package_reporting_fx_snapshots fx join public.workspaces w on w.id=fx.workspace_id where w.slug in ('p9-dataset-1','s89-rich-cairo') and fx.status='ready' and fx.source_currency<>'EGP') as fx_converted,
      (select count(*)::int from public.plan_roots p join public.workspaces w on w.id=p.workspace_id where w.slug='s89-rich-cairo') as plans,
      (select count(*)::int from public.plan_revisions r join public.workspaces w on w.id=r.workspace_id where w.slug='s89-rich-cairo') as published_plan_revisions,
      (select count(*)::int from public.plan_drafts d join public.workspaces w on w.id=d.workspace_id where w.slug='s89-rich-cairo') as plan_drafts,
      (select count(*)::int from public.form_assignments a join public.workspaces w on w.id=a.workspace_id where w.slug='s89-rich-cairo') as form_assignments,
      (select count(*)::int from app_private.form_submissions s join public.workspaces w on w.id=s.workspace_id where w.slug='s89-rich-cairo') as form_submissions,
      (select count(*)::int from public.client_notes n join public.workspaces w on w.id=n.workspace_id where w.slug='s89-rich-cairo') as notes,
      (select count(*)::int from public.subscription_freezes f join public.workspaces w on w.id=f.workspace_id where w.slug='s89-rich-cairo') as frozen_subscriptions,
      (select count(*)::int from public.refund_operations r join public.workspaces w on w.id=r.workspace_id where w.slug='s89-rich-cairo') as refunds,
      (select count(*)::int from public.registration_links l join public.workspaces w on w.id=l.workspace_id where w.slug='s89-rich-cairo') as registration_links,
      (select count(c.id)::int from public.workspaces w left join public.clients c on c.workspace_id=w.id where w.slug='s91-empty' group by w.id) as empty_workspace_clients`;
  return counts;
}

async function collectGapVerification(db, ownerActor, workspace) {
  const [lifecycle] = await db`
    with projection as (
      select c.id,c.approval_state,
        app_private.f22_subscription_core(c.workspace_id,c.id) as summary,
        app_private.current_assigned_trainer(c.workspace_id,c.id) as trainer_id
      from public.clients c where c.workspace_id=${workspace.id}
    ), expiry as (
      select p.*,
        case when p.summary->>'effective_end_exclusive' is not null then
          app_private.f23_cairo_date_start(
            (p.summary->>'effective_end_exclusive')::date
          ) end as expiry_at
      from projection p
    )
    select
      count(*) filter (where approval_state='approved')::int as approved_clients,
      count(*) filter (where approval_state='approved' and trainer_id is not null)::int as assigned_clients,
      count(*) filter (where approval_state='approved' and trainer_id is null)::int as unassigned_clients,
      count(distinct trainer_id) filter (where approval_state='approved' and trainer_id is not null)::int as assigned_trainers,
      count(*) filter (where summary->>'status'='active' and expiry_at > clock_timestamp()+interval '72 hours')::int as active_over_72h,
      count(*) filter (where summary->>'status'='active' and expiry_at > clock_timestamp()+interval '24 hours' and expiry_at <= clock_timestamp()+interval '72 hours')::int as expiring_24_to_72h,
      count(*) filter (where summary->>'status'='active' and expiry_at >= clock_timestamp() and expiry_at <= clock_timestamp()+interval '24 hours')::int as expiring_within_24h,
      count(*) filter (where summary->>'status'='expired')::int as expired,
      count(*) filter (where summary->>'status'='frozen')::int as frozen,
      count(*) filter (where summary->>'status'='awaiting_activation')::int as awaiting_activation,
      count(*) filter (where summary->>'status'='refunded')::int as refunded
    from expiry`;
  const packageTiers = await db`
    select p.market,p.type,array_agg(o.tier_rank order by o.tier_rank) as tiers,
      array_agg(v.price_minor::text order by o.tier_rank) as prices,
      array_agg(v.currency order by o.tier_rank) as currencies,
      count(*)::int as available_offers
    from public.packages p
    join public.package_offers o on o.workspace_id=p.workspace_id and o.package_id=p.id
    join public.package_versions v
      on v.workspace_id=o.workspace_id and v.id=o.current_version_id
    where p.workspace_id=${workspace.id} and p.type is not null
      and o.available and o.duration_days=90
    group by p.market,p.type order by p.market,p.type`;
  const [urgency] = await db`
    with plan_deadlines as (
      select c.id as client_id,sla.deadline_at
      from public.form_assignments a
      join app_private.form_submissions s
        on s.workspace_id=a.workspace_id and s.assignment_id=a.id
      join app_private.form_submission_slas sla
        on sla.workspace_id=s.workspace_id and sla.assignment_id=s.assignment_id
        and sla.rule_id='cairo-d03-v1'
      join public.clients c on c.workspace_id=a.workspace_id and c.id=a.client_id
      where a.workspace_id=${workspace.id} and a.occurrence_key='initial:'||a.client_id::text
        and c.approval_state='approved'
        and not exists (select 1 from public.plan_roots p
          join public.plan_deliveries d on d.workspace_id=p.workspace_id and d.plan_id=p.id
          where p.workspace_id=a.workspace_id and p.client_id=a.client_id)
    ), review_deadlines as (
      select a.client_id,s.submitted_at + interval '1 day' as deadline_at
      from public.form_assignments a
      join app_private.form_submissions s
        on s.workspace_id=a.workspace_id and s.assignment_id=a.id
      join app_private.form_assignment_policies p
        on p.workspace_id=a.workspace_id and p.id=a.policy_id
        and p.trigger_kind='weekly_checkin'
      where a.workspace_id=${workspace.id}
        and not exists (select 1 from app_private.workforce_checkin_transitions t
          where t.workspace_id=a.workspace_id and t.assignment_id=a.id
            and t.status='Followed Up')
    ), deadlines as (
      select 'plan'::text as kind,client_id,deadline_at from plan_deadlines
      union all
      select 'review'::text as kind,client_id,deadline_at from review_deadlines
    )
    select
      count(*) filter (where kind='plan' and deadline_at<=clock_timestamp()+interval '1 day')::int as plan_high,
      count(distinct client_id) filter (where kind='plan' and deadline_at<=clock_timestamp()+interval '1 day')::int as plan_high_clients,
      count(*) filter (where kind='plan' and deadline_at<=clock_timestamp())::int as plan_overdue,
      count(distinct client_id) filter (where kind='plan' and deadline_at<=clock_timestamp())::int as plan_overdue_clients,
      count(*) filter (where kind='plan' and deadline_at>clock_timestamp()+interval '1 day' and deadline_at<=clock_timestamp()+interval '3 days')::int as plan_mid,
      count(distinct client_id) filter (where kind='plan' and deadline_at>clock_timestamp()+interval '1 day' and deadline_at<=clock_timestamp()+interval '3 days')::int as plan_mid_clients,
      count(*) filter (where kind='plan' and deadline_at>clock_timestamp()+interval '3 days')::int as plan_low,
      count(distinct client_id) filter (where kind='plan' and deadline_at>clock_timestamp()+interval '3 days')::int as plan_low_clients,
      count(*) filter (where kind='review' and deadline_at<=clock_timestamp()+interval '1 day')::int as review_high,
      count(distinct client_id) filter (where kind='review' and deadline_at<=clock_timestamp()+interval '1 day')::int as review_high_clients,
      count(*) filter (where kind='review' and deadline_at>clock_timestamp()+interval '1 day' and deadline_at<=clock_timestamp()+interval '3 days')::int as review_mid,
      count(distinct client_id) filter (where kind='review' and deadline_at>clock_timestamp()+interval '1 day' and deadline_at<=clock_timestamp()+interval '3 days')::int as review_mid_clients,
      count(*) filter (where kind='review' and deadline_at>clock_timestamp()+interval '3 days')::int as review_low,
      count(distinct client_id) filter (where kind='review' and deadline_at>clock_timestamp()+interval '3 days')::int as review_low_clients
    from deadlines`;
  const [reviewUrgencyProof] = await db`
    with projection as (
      select s.submitted_at,s.submitted_at + interval '1 day' as deadline_at,
        statement_timestamp() as sampled_at
      from public.form_assignments a
      join app_private.form_submissions s
        on s.workspace_id=a.workspace_id and s.assignment_id=a.id
      join app_private.form_assignment_policies p
        on p.workspace_id=a.workspace_id and p.id=a.policy_id
        and p.trigger_kind='weekly_checkin'
      where a.workspace_id=${workspace.id}
        and not exists (select 1 from app_private.workforce_checkin_transitions t
          where t.workspace_id=a.workspace_id and t.assignment_id=a.id
            and t.status='Followed Up')
    )
    select count(*)::int as pending_reviews,
      count(*) filter (where submitted_at>sampled_at)::int as future_submissions,
      count(*) filter (where deadline_at>sampled_at+interval '1 day')::int as beyond_high_cutoff,
      count(*) filter (where deadline_at>sampled_at+interval '3 days')::int as beyond_mid_cutoff,
      max(extract(epoch from deadline_at-sampled_at))::int as max_seconds_to_deadline
    from projection`;
  const directory = await ownerActor.rpc('staff_client_directory', {
    p_workspace_id: workspace.id,
    p_search: null,
    p_approval_state: null,
    p_subscription_status: null,
    p_limit: 100,
    p_offset: 0,
    p_assignment: null,
  });
  if (directory.error || directory.data?.status !== 'ok') {
    throw new Error(
      `S92 client-directory RPC verification failed: ${directory.error?.message ?? directory.data?.status}`,
    );
  }
  const rows = directory.data.clients ?? [];
  return {
    lifecycle,
    packageTiers,
    urgency,
    reviewUrgencyProof,
    clientDirectoryRpc: {
      rows: rows.length,
      longNameRows: rows.filter(
        (row) => [...String(row.name ?? '')].length >= 80,
      ).length,
      rowsWithPendingPlans: rows.filter(
        (row) => row.plans_waiting_for_delivery > 0,
      ).length,
      rowsWithNewCheckins: rows.filter((row) => row.new_check_ins > 0).length,
      workspaceId: workspace.id,
    },
  };
}

export async function seedRich() {
  assertStackCEnvironment(process.env);
  if (
    !process.env.SECRET_KEY &&
    !process.env.SERVICE_ROLE_KEY &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    throw new Error(
      'Safe wrapper did not provide the local Stack C service role',
    );
  }

  const safeCli = process.env.SUPABASE_SAFE_CLI;
  let s89;
  try {
    // The S89 helper intentionally requires the exact safe-wrapper marker.
    // Its child process runs from this worktree, where npx-cli.js is present.
    process.env.SUPABASE_SAFE_CLI = 'node npx-cli.js';
    s89 = await runS89Seed();
  } finally {
    process.env.SUPABASE_SAFE_CLI = safeCli;
  }

  const apiUrl = process.env.API_URL ?? process.env.SUPABASE_URL;
  const dbUrl = process.env.DB_URL ?? process.env.SUPABASE_DB_URL;
  const anonKey =
    process.env.PUBLISHABLE_KEY ??
    process.env.ANON_KEY ??
    process.env.SUPABASE_ANON_KEY;
  const serviceKey =
    process.env.SECRET_KEY ??
    process.env.SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  const credentials = await ensureClientCredentials();
  const owner = await createOwnerActor(apiUrl, anonKey, credentials);
  const platformActor = await createRoleActor(
    apiUrl,
    anonKey,
    credentials,
    'platform_owner',
  );
  const admin = createClient(apiUrl, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  const revisionCoaches = [];
  try {
    const [workspace] =
      await db`select id from public.workspaces where slug='s89-rich-cairo'`;
    if (!workspace)
      throw new Error('S89 rich fixture workspace is missing after seeding');
    await ensureEmptyWorkspace(
      admin,
      db,
      credentials.workspace_owner.email,
      credentials.platform_owner.email,
    );
    const salesMembershipAdded = await ensureRichSalesMembership(
      admin,
      db,
      workspace.id,
      credentials,
    );
    const additionalClients = await seedAdditionalClients({
      apiUrl,
      anonKey,
      db,
      workspace,
      credentials,
    });
    const [todayRow] =
      await db`select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as day`;
    await seedFreezeAndLongExpiry(platformActor, db, workspace, todayRow.day);
    const expiryAdjustments = await seedExpiryBuckets(
      platformActor,
      db,
      workspace,
      todayRow.day,
    );
    const fullRefundAdded = await seedFullRefund(platformActor, db, workspace);
    const packageTiers = await seedPackageTiers(platformActor, db, workspace);
    const trainerCoverage = await seedTrainerCoverage(
      platformActor,
      db,
      workspace,
      credentials,
    );
    const notes = await seedNotes(owner, db, workspace);

    const coachByUserId = new Map();
    for (let index = 1; index <= 4; index += 1) {
      const role = `s89_coach_${String(index).padStart(2, '0')}`;
      const actor = await createRoleActor(apiUrl, anonKey, credentials, role);
      const [user] =
        await db`select id from auth.users where lower(email)=lower(${credentials[role].email}) limit 1`;
      if (user) coachByUserId.set(user.id, actor);
      revisionCoaches.push(actor);
    }
    const planRevisions = await seedPlanRevisions(
      coachByUserId,
      revisionCoaches[0],
      db,
      workspace,
    );
    const workoutWorstCase = await seedWorkoutWorstCase(
      platformActor,
      coachByUserId,
      revisionCoaches[0],
      db,
      workspace,
    );
    const nutritionWorstCase = await seedNutritionWorstCase(
      coachByUserId,
      revisionCoaches[0],
      db,
      workspace,
    );
    const workloadUrgency = await seedWorkloadUrgency(
      owner,
      db,
      workspace,
      credentials,
    );
    const urgencyFixtureTiming = await shiftFixturePlanIntakeTimes(
      db,
      workspace,
    );
    const convertedFx = await seedFxConversion(admin, db, workspace);
    const counts = await collectCounts(db);
    const gapVerification = await collectGapVerification(db, owner, workspace);
    const baseWorkspace = await readBaseWorkspace(dbUrl);
    if (counts.clients < 80)
      throw new Error(`Client fixture floor failed (${counts.clients})`);
    if (counts.pending_approvals < 6)
      throw new Error(
        `Pending approval fixture floor failed (${counts.pending_approvals})`,
      );
    if (counts.payment_months < 12)
      throw new Error(
        `Monthly payment history floor failed (${counts.payment_months})`,
      );
    if (counts.payment_currencies < 2)
      throw new Error('Two-currency payment fixture floor failed');
    if (counts.empty_workspace_clients !== 0)
      throw new Error('Empty workspace fixture contains clients');
    return {
      status: 'ok',
      base: baseWorkspace
        ? {
            clients: baseWorkspace.clients,
            plans: baseWorkspace.plans,
            packages: baseWorkspace.packages,
          }
        : { clients: 0, plans: 0, packages: 0 },
      s89: {
        status: s89.status ?? 'ok',
        clients: s89.counts?.clients,
        payment_months: s89.counts?.payment_months,
        known_gap: s89.known_gap,
      },
      added: {
        rich_cairo_sales_membership: salesMembershipAdded,
        clients: additionalClients,
        notes,
        plan_revisions: planRevisions,
        workout_worst_case: workoutWorstCase,
        nutrition_worst_case: nutritionWorstCase,
        converted_fx: convertedFx,
        expiry_adjustments: expiryAdjustments,
        full_refund: fullRefundAdded,
        package_tiers: packageTiers,
        trainer_coverage: trainerCoverage,
        workload_urgency: workloadUrgency,
        urgency_fixture_timing: urgencyFixtureTiming,
      },
      counts,
      verified: gapVerification,
    };
  } finally {
    await db.end();
    await owner.auth.signOut().catch(() => {});
    await platformActor.auth.signOut().catch(() => {});
    for (const actor of revisionCoaches)
      await actor.auth.signOut().catch(() => {});
  }
}

const invoked =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    const args = process.argv.slice(2);
    if (
      args.length !== 0 &&
      !(
        args.length === 2 &&
        args[0] === '--stack' &&
        args[1]?.toUpperCase() === STACK
      )
    ) {
      throw new Error('Usage: node scripts/s91/seed-rich.mjs [--stack C]');
    }
    process.stdout.write(`${JSON.stringify(await seedRich())}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
