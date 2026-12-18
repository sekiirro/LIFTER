#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import postgres from 'postgres';

export const STATES = ['empty', 'sparse', 'full', 'overflow'];
export const ROLES = [
  ['platform_owner', 'Platform Owner', 'owner'],
  ['workspace_owner', 'Workspace Owner', 'workspace-owner'],
  ['trainer', 'Trainer', 'trainer'],
  ['sales', 'Sales', 'sales'],
  ['client', 'Client', 'client'],
];

export function parseArgs(argv) {
  let stack;
  let state;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--stack' && !stack) stack = argv[++i]?.toUpperCase();
    else if (arg === '--state' && !state) state = argv[++i];
    else throw new Error(`Unexpected or duplicate argument: ${arg}`);
  }
  if (!stack || !/^[A-E]$/.test(stack))
    throw new Error('--stack must be A, B, C, D, or E');
  if (!state || !STATES.includes(state))
    throw new Error(`--state must be one of: ${STATES.join(', ')}`);
  return { stack, state };
}

export function assertLocalUrl(url, expectedStack) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Refusing non-local or invalid Supabase URL');
  }
  const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  if (
    !localHosts.has(parsed.hostname) ||
    (expectedStack &&
      parsed.port !==
        String(
          { A: 54321, B: 25421, C: 35421, D: 45421, E: 55421 }[expectedStack],
        ))
  ) {
    throw new Error('Refusing non-local or wrong-stack Supabase URL');
  }
}

export function assertLocalDatabaseUrl(url, expectedStack) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Refusing non-local or invalid database URL');
  }
  const dbPorts = { A: 54322, B: 25422, C: 35422, D: 45422, E: 55422 };
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) ||
    parsed.port !== String(dbPorts[expectedStack]) ||
    parsed.pathname !== '/postgres'
  ) {
    throw new Error('Refusing non-local or wrong-stack database URL');
  }
}

function clientOptions(apiKey) {
  return {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      fetch(input, init) {
        const headers = new Headers(
          init?.headers ??
            (input instanceof Request ? input.headers : undefined),
        );
        if (headers.get('Authorization') === `Bearer ${apiKey}`)
          headers.delete('Authorization');
        return fetch(input, { ...init, headers });
      },
    },
  };
}

async function credentialsFor(stack, fixtureWorkspace) {
  const path = `C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stack${stack}.md`;
  let credentials;
  try {
    const text = await readFile(path, 'utf8');
    credentials = Object.fromEntries(
      [
        ...text.matchAll(
          /^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/gm,
        ),
      ].map((m) => [m[1], { email: m[2], password: m[3] }]),
    );
  } catch {
    credentials = {};
  }
  for (const [role, , slug] of ROLES) {
    credentials[role] ??= {
      email: `p9-${slug}-stack-${stack.toLowerCase()}@example.test`,
      password: randomBytes(18).toString('base64url') + 'aA1!',
    };
  }
  credentials['multi_workspace_staff'] ??= {
    email: `p9-multi-workspace-stack-${stack.toLowerCase()}@example.test`,
    password: randomBytes(18).toString('base64url') + 'aA1!',
  };
  for (const [state, count] of [
    ['sparse', 1],
    ['full', 12],
    ['overflow', 250],
  ]) {
    for (let i = 1; i <= count; i += 1) {
      const key = `client_${state}_${String(i).padStart(2, '0')}`;
      credentials[key] ??= {
        email: `p9-client-${state}-${String(i).padStart(2, '0')}@example.test`,
        password: randomBytes(18).toString('base64url') + 'aA1!',
      };
    }
  }
  if (fixtureWorkspace) {
    const clientOffset = fixtureWorkspace.clientOffset ?? 0;
    for (let i = 1; i <= 12; i += 1) {
      const suffix = String(clientOffset + i).padStart(2, '0');
      const key = `be16_cairo_client_${suffix}`;
      credentials[key] ??= {
        email: `${key}@example.test`,
        password: randomBytes(18).toString('base64url') + 'aA1!',
      };
    }
  }
  const rows = Object.entries(credentials).map(
    ([role, value]) => `| ${role} | ${value.email} | ${value.password} |`,
  );
  await mkdir(dirname(path), { recursive: true });
  await writeFile(
    path,
    `# Synthetic P9 dataset credentials - Stack ${stack}\n\n| Role | Email | Password |\n| --- | --- | --- |\n${rows.join('\n')}\n`,
    { mode: 0o600 },
  );
  return credentials;
}

async function getOrCreateAuthUser(admin, credential, role) {
  let page = 1;
  let found;
  do {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) throw error;
    found = data.users.find(
      (user) => user.email?.toLowerCase() === credential.email.toLowerCase(),
    );
    page += 1;
    if (data.users.length < 1000) break;
  } while (!found);
  if (found) {
    const { error } = await admin.auth.admin.updateUserById(found.id, {
      password: credential.password,
      email_confirm: true,
    });
    if (error) throw error;
    return found.id;
  }
  const { data, error } = await admin.auth.admin.createUser({
    email: credential.email,
    password: credential.password,
    email_confirm: true,
  });
  if (error || !data.user)
    throw error ?? new Error(`Failed to create ${role} auth user`);
  return data.user.id;
}

function resetOwnedStack(stack) {
  if (
    process.env.LIFTER_SUPABASE_STACK?.toUpperCase() !== stack ||
    process.env.SUPABASE_SAFE_CLI !== 'node npx-cli.js'
  ) {
    throw new Error('Refusing to seed outside the Stack-matched safe wrapper');
  }
  const safe = 'C:/Users/NEW LAP/.lifter/tools/supabase-safe.mjs';
  const result = spawnSync(
    process.execPath,
    [safe, '--workdir', process.cwd(), '--stack', stack, 'db', 'reset'],
    {
      cwd: process.cwd(),
      env: process.env,
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
      windowsHide: true,
    },
  );
  if (result.error || result.status !== 0)
    throw new Error(
      `Safe-wrapper database reset failed (${result.error?.code ?? `exit=${result.status ?? 'unknown'} signal=${result.signal ?? 'none'}`}); no dataset was loaded`,
    );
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

function stableUuid(value) {
  const bytes = createHash('sha256').update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function ensureLocalAdmissionKeys(dbUrl) {
  const db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  try {
    await db`do $provision$
      declare key_name text;
      begin
        foreach key_name in array array['SIGNUP_RATE_KEY','SIGNUP_ATTEST_KEY'] loop
          if not exists (select 1 from vault.secrets where name=key_name) then
            perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),key_name);
          end if;
        end loop;
      end;
      $provision$`;
    const keys =
      await db`select count(*)::integer as count from vault.decrypted_secrets
      where name in ('SIGNUP_RATE_KEY','SIGNUP_ATTEST_KEY')
        and decrypted_secret ~ '^[0-9a-f]{64}$'`;
    if (keys[0]?.count !== 2)
      throw new Error('Synthetic app admission keys are not provisioned');
  } finally {
    await db.end();
  }
}

async function signupClientThroughApp({
  anon,
  db,
  token,
  fields,
  requestSecret,
  ip,
}) {
  const keys = await db`
    select name, decrypted_secret from vault.decrypted_secrets
    where name in ('SIGNUP_RATE_KEY','SIGNUP_ATTEST_KEY')`;
  const secrets = Object.fromEntries(
    keys.map((row) => [row.name, row.decrypted_secret]),
  );
  if (
    !/^[0-9a-f]{64}$/.test(secrets.SIGNUP_RATE_KEY ?? '') ||
    !/^[0-9a-f]{64}$/.test(secrets.SIGNUP_ATTEST_KEY ?? '')
  )
    throw new Error(
      'Synthetic client signup is unavailable: app admission keys are not configured',
    );
  const issuedMs = Date.now();
  const nonce = randomUUID();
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
      String(issuedMs),
      Buffer.from(nonce.replaceAll('-', ''), 'hex'),
    ],
  );
  const admitted = await anon.rpc('client_signup_admit', {
    token,
    request_secret: requestSecret,
    ip_key: `\\x${ipKey.toString('hex')}`,
    link_key: `\\x${linkKey.toString('hex')}`,
    issued_at: new Date(issuedMs).toISOString(),
    nonce,
    attestation: `\\x${attestation.toString('hex')}`,
  });
  if (admitted.error || admitted.data?.status !== 'admitted')
    throw new Error(
      `Synthetic client signup admission failed: ${admitted.error?.message ?? admitted.data?.status}`,
    );
  const completed = await anon.rpc('client_signup', {
    token,
    request_secret: requestSecret,
    admission_ticket: admitted.data.admission_ticket,
    fields,
  });
  if (completed.error || completed.data?.status !== 'complete')
    throw new Error(
      `Synthetic client registration failed: ${completed.error?.message ?? completed.data?.status}`,
    );
}

async function ensureProfile(admin, userId, role) {
  if (role === 'client') return;
  const { error } = await admin
    .from('staff_profiles')
    .insert({ user_id: userId, role, display_name: 'Test Staff Fixture' });
  if (error && !/duplicate key/i.test(error.message))
    throw new Error(`Staff fixture identity insert failed: ${error.message}`);
}

export async function seedDataset({
  stack,
  state,
  reset = true,
  fixtureWorkspace = null,
  includeReader = false,
  adminClient,
  authClientFactory,
  url = process.env.API_URL || process.env.SUPABASE_URL,
  dbUrl = process.env.DB_URL || process.env.SUPABASE_DB_URL,
  anonKey = process.env.PUBLISHABLE_KEY ||
    process.env.ANON_KEY ||
    process.env.SUPABASE_ANON_KEY,
  serviceKey = process.env.SECRET_KEY ||
    process.env.SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY,
}) {
  if (!url || !dbUrl || !anonKey || !serviceKey)
    throw new Error(
      'Missing local Stack environment; run through supabase-safe.mjs exec',
    );
  assertLocalUrl(url, stack);
  assertLocalDatabaseUrl(dbUrl, stack);
  if (
    process.env.LIFTER_SUPABASE_STACK?.toUpperCase() !== stack ||
    process.env.SUPABASE_SAFE_CLI !== 'node npx-cli.js'
  )
    throw new Error('Refusing to seed outside the Stack-matched safe wrapper');
  if (reset) resetOwnedStack(stack);
  await ensureLocalAdmissionKeys(dbUrl);
  const admin =
    adminClient ?? createClient(url, serviceKey, clientOptions(serviceKey));
  const credentials = await credentialsFor(stack, fixtureWorkspace);
  const datasetCredentials = { ...credentials };
  if (fixtureWorkspace) {
    const clientOffset = fixtureWorkspace.clientOffset ?? 0;
    for (let i = 1; i <= 12; i += 1) {
      const suffix = String(i).padStart(2, '0');
      const fixtureSuffix = String(clientOffset + i).padStart(2, '0');
      datasetCredentials[`client_full_${suffix}`] =
        credentials[`be16_cairo_client_${fixtureSuffix}`];
    }
  }
  const users = {};
  const actors = {};
  const signedClients = {};
  for (const [role] of ROLES) {
    try {
      users[role] = await getOrCreateAuthUser(admin, credentials[role], role);
      if (role !== 'client') await ensureProfile(admin, users[role], role);
      const auth =
        authClientFactory?.() ??
        createClient(url, anonKey, clientOptions(anonKey));
      const { error: signInError } = await auth.auth.signInWithPassword(
        credentials[role],
      );
      if (signInError) throw new Error(`Synthetic ${role} sign-in failed`);
      actors[role] = auth;
      signedClients[role] = auth;
    } catch (error) {
      throw new Error(`Role provisioning (${role}) failed: ${error.message}`);
    }
  }

  if (
    fixtureWorkspace &&
    (stack !== 'C' ||
      state !== 'full' ||
      fixtureWorkspace.id !== '8c7b63e6-5cba-4948-b55e-cb76174b2f27' ||
      fixtureWorkspace.name !== 'P9 Cairo Studio' ||
      fixtureWorkspace.slug !== 's89-rich-cairo')
  )
    throw new Error('Refusing an unapproved BE-16 fixture workspace scope');
  const workspaceCount = fixtureWorkspace
    ? 1
    : { empty: 0, sparse: 1, full: 2, overflow: 1 }[state];
  const workspaces = [];
  if (workspaceCount) {
    if (fixtureWorkspace) {
      const { data: existingWorkspace, error: lookupWorkspaceError } =
        await admin
          .from('workspaces')
          .select('id,name,slug')
          .eq('id', fixtureWorkspace.id)
          .maybeSingle();
      if (lookupWorkspaceError)
        throw new Error(
          `Synthetic workspace lookup failed: ${lookupWorkspaceError.message}`,
        );
      if (!existingWorkspace)
        throw new Error(
          'Refusing to create BE-16 fixture workspace: target workspace is absent',
        );
      if (existingWorkspace.name !== fixtureWorkspace.name)
        throw new Error(
          'Refusing BE-16 fixture work: workspace identity mismatch',
        );
      workspaces.push(existingWorkspace.id);
    } else {
      for (let i = 0; i < workspaceCount; i += 1) {
        const name =
          state === 'overflow'
            ? `نادي القاهرة الرياضي — مركز لياقة ورياضة متكامل وتجهيزات تدريب متقدمة | Cairo Performance Wellness Studio ${i + 1}`
            : `P9 ${i === 0 ? 'Cairo' : 'Alexandria'} Studio`;
        const { data, error } = await admin
          .from('workspaces')
          .upsert(
            {
              name,
              slug: `p9-dataset-${i + 1}`,
              created_by: users.platform_owner,
            },
            { onConflict: 'slug' },
          )
          .select('id')
          .single();
        if (error)
          throw new Error(
            `Synthetic workspace insert failed: ${error.message}`,
          );
        workspaces.push(data.id);
      }
    }
    const memberships = [
      ['workspace_owner', 0],
      ['trainer', 0],
      ['sales', 0],
      ...(workspaceCount > 1
        ? [
            ['multi_workspace_staff', 0],
            ['multi_workspace_staff', 1],
          ]
        : state === 'overflow'
          ? [['multi_workspace_staff', 0]]
          : []),
    ];
    if (workspaceCount > 1 || state === 'overflow') {
      users.multi_workspace_staff = await getOrCreateAuthUser(
        admin,
        credentials.multi_workspace_staff,
        'trainer',
      );
      await ensureProfile(admin, users.multi_workspace_staff, 'trainer');
      const multiClient =
        authClientFactory?.() ??
        createClient(url, anonKey, clientOptions(anonKey));
      const { error } = await multiClient.auth.signInWithPassword(
        credentials.multi_workspace_staff,
      );
      if (error)
        throw new Error('Synthetic multi-workspace trainer sign-in failed');
      actors.multi_workspace_staff = multiClient;
    }
    for (const [role, index] of memberships) {
      const match = { workspace_id: workspaces[index], user_id: users[role] };
      const { data: existing, error: lookupError } = await admin
        .from('workspace_memberships')
        .select('workspace_id')
        .match(match)
        .is('revoked_at', null)
        .limit(1);
      if (lookupError)
        throw new Error(
          `Synthetic workspace membership lookup failed: ${lookupError.message}`,
        );
      if (!existing?.length) {
        const { error } = await admin
          .from('workspace_memberships')
          .insert({ ...match, granted_by: users.platform_owner });
        if (error)
          throw new Error(
            `Synthetic workspace membership insert failed: ${error.message}`,
          );
      }
    }
  }
  const categories = new Set();
  const packageOffers = new Set();
  const packageVersions = new Set();
  const primaryVersionByWorkspace = [];
  const primaryCurrencyByWorkspace = [];
  const primaryPriceByWorkspace = [];
  if (workspaceCount) {
    const categoriesToSeed =
      state === 'sparse'
        ? [['International', 'Year-round']]
        : [
            ['Egypt', 'Year-round'],
            ['Egypt', 'Promotional'],
            ['International', 'Year-round'],
            ['International', 'Promotional'],
          ];
    const tiers =
      state === 'sparse' ? [1] : state === 'full' ? [1, 2] : [1, 2, 3];
    for (
      let workspaceIndex = 0;
      workspaceIndex < workspaceCount;
      workspaceIndex += 1
    ) {
      for (
        let categoryIndex = 0;
        categoryIndex < categoriesToSeed.length;
        categoryIndex += 1
      ) {
        const [market, categoryType] = categoriesToSeed[categoryIndex];
        const category = await actors.platform_owner.rpc(
          'create_package_category',
          {
            workspace_id: workspaces[workspaceIndex],
            market,
            category_type: categoryType,
          },
        );
        if (category.error)
          throw new Error(
            `Synthetic package creation failed: ${category.error.message}`,
          );
        categories.add(category.data);
        for (const tierRank of tiers) {
          const existing = await actors.platform_owner
            .from('package_offers')
            .select('id,current_version_id')
            .eq('workspace_id', workspaces[workspaceIndex])
            .eq('package_id', category.data)
            .eq('tier_rank', tierRank)
            .order('id', { ascending: true })
            .limit(1)
            .maybeSingle();
          if (existing.error)
            throw new Error(
              `Synthetic package offer lookup failed: ${existing.error.message}`,
            );
          let offerId = existing.data?.id;
          let versionId = existing.data?.current_version_id;
          if (!offerId || !versionId) {
            const nameAr =
              state === 'overflow'
                ? `برنامج ${'قوة وحركة ولياقة وصحة '.repeat(2)}باقة ${categoryIndex + 1} مستوى ${tierRank} - القاهرة ${workspaceIndex + 1} / Cairo · EGP ٩٠٠٠`
                : [
                    'باقة بداية الحركة',
                    'برنامج قوة ولياقة',
                    'خطة توازن يومية',
                    'باقة نشاط مستمر',
                  ][categoryIndex];
            const nameEn =
              state === 'overflow'
                ? `Cairo Strength & Mobility — Everyday wellness support, category ${categoryIndex + 1}, tier ${tierRank}, workspace ${workspaceIndex + 1} / القاهرة · EGP ٩٠٠٠`
                : [
                    'Move Better Starter',
                    'Strength and Fitness',
                    'Daily Balance Plan',
                    'Steady Activity',
                  ][categoryIndex];
            const published = await actors.platform_owner.rpc(
              'publish_package_version',
              {
                workspace_id: workspaces[workspaceIndex],
                package_id: category.data,
                duration_days: 30,
                duration_months: null,
                tier_rank: tierRank,
                name_ar: nameAr,
                name_en: nameEn,
                price_minor:
                  state === 'overflow'
                    ? '9007199254740993'
                    : String(120000 + tierRank * 5000),
                currency:
                  state === 'overflow' || market === 'Egypt' ? 'EGP' : 'USD',
                commission_rate_bp: 500,
              },
            );
            if (published.error)
              throw new Error(
                `Synthetic package publication failed: ${published.error.message}`,
              );
            versionId = published.data;
            const offer = await actors.platform_owner
              .from('package_offers')
              .select('id')
              .eq('workspace_id', workspaces[workspaceIndex])
              .eq('current_version_id', versionId)
              .single();
            if (offer.error)
              throw new Error(
                `Synthetic package offer lookup failed: ${offer.error.message}`,
              );
            offerId = offer.data.id;
          }
          const available = await actors.platform_owner.rpc(
            'set_package_offer_available',
            {
              workspace_id: workspaces[workspaceIndex],
              offer_id: offerId,
              available: true,
            },
          );
          if (available.error)
            throw new Error(
              `Synthetic package availability update failed: ${available.error.message}`,
            );
          packageOffers.add(offerId);
          packageVersions.add(versionId);
          if (
            tierRank === 1 &&
            market ===
              (state === 'sparse'
                ? 'International'
                : workspaceIndex === 0
                  ? 'Egypt'
                  : 'International')
          ) {
            const { data: versionMeta, error: versionMetaError } =
              await actors.platform_owner
                .from('package_versions')
                .select('price_minor,currency')
                .eq('workspace_id', workspaces[workspaceIndex])
                .eq('id', versionId)
                .single();
            if (versionMetaError || !versionMeta)
              throw new Error(
                `Synthetic package version lookup failed: ${versionMetaError?.message ?? 'missing version'}`,
              );
            primaryVersionByWorkspace[workspaceIndex] = versionId;
            primaryCurrencyByWorkspace[workspaceIndex] = versionMeta.currency;
            primaryPriceByWorkspace[workspaceIndex] = String(
              versionMeta.price_minor,
            );
          }
        }
      }
    }
  }
  const clientCount = { empty: 0, sparse: 1, full: 12, overflow: 250 }[state];
  let db;
  if (clientCount) {
    db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
    try {
      const formByWorkspace = [];
      const formVersionByWorkspace = [];
      const checkinFormByWorkspace = [];
      const terms = `p9-dataset-${stack.toLowerCase()}-${state}-terms`;
      await db`insert into app_private.terms_policy_versions(version,policy_kind,status)
        values(${terms},'terms','published') on conflict (version,policy_kind) do nothing`;
      const formDefinition = {
        title: { en: 'Getting started', ar: 'نبدأ إزاي؟' },
        sections: [
          {
            id: 'basics',
            title: { en: 'A little about you', ar: 'معلومات بسيطة عنك' },
          },
        ],
        questions: [
          {
            id: 'goal',
            sectionId: 'basics',
            type: 'shortText',
            required: false,
            charLimit: 150,
            label: {
              en: 'What would you like to work on?',
              ar: 'حابب نشتغل على إيه؟',
            },
          },
        ],
        deadlineDays: 3,
      };
      const checkinDefinition = {
        title: {
          en: 'Weekly progress check-in',
          ar: 'متابعة التقدم الأسبوعية',
        },
        sections: [
          {
            id: 'checkin',
            title: { en: 'Weekly check-in', ar: 'متابعة أسبوعية' },
          },
        ],
        questions: [
          {
            id: 'workoutAdherence',
            sectionId: 'checkin',
            type: 'number',
            required: false,
            validation: { min: 0, max: 10, step: 1 },
            label: { en: 'Workout adherence', ar: 'الالتزام بالتمرين' },
          },
          {
            id: 'dietAdherence',
            sectionId: 'checkin',
            type: 'number',
            required: false,
            validation: { min: 0, max: 10, step: 1 },
            label: { en: 'Nutrition adherence', ar: 'الالتزام بالتغذية' },
          },
          {
            id: 'bodyWeight',
            sectionId: 'checkin',
            type: 'number',
            required: false,
            validation: { min: 20, max: 400 },
            unit: { en: 'kg', ar: 'كجم' },
            label: { en: 'Body weight', ar: 'الوزن' },
          },
          {
            id: 'waist',
            sectionId: 'checkin',
            type: 'number',
            required: false,
            validation: { min: 30, max: 250 },
            unit: { en: 'cm', ar: 'سم' },
            label: { en: 'Waist', ar: 'محيط الوسط' },
          },
        ],
      };
      for (let i = 0; i < workspaceCount; i += 1) {
        const formName =
          state === 'overflow'
            ? `Welcome and goals — ${'long-form onboarding review '.repeat(3)}${i + 1} / نبدأ إزاي؟`
            : 'P9 onboarding — Getting started';
        const [existingForm] =
          await db`select id from public.forms where workspace_id=${workspaces[i]} and name=${formName} limit 1`;
        let formId = existingForm?.id;
        let formVersion;
        if (formId) {
          const [version] =
            await db`select version_number from public.form_versions where workspace_id=${workspaces[i]} and form_id=${formId} and status='published' order by version_number desc limit 1`;
          formVersion = version?.version_number;
        } else {
          const staffForms = await actors.platform_owner.rpc(
            'get_staff_forms',
            { p_workspace_id: workspaces[i] },
          );
          const defaultFormId = staffForms.data?.defaultOnboardingFormId;
          if (staffForms.error || !defaultFormId)
            throw new Error(
              `Synthetic onboarding form initialization failed: ${staffForms.error?.message ?? 'missing form id'}`,
            );
          if (fixtureWorkspace) {
            const copiedOnboarding = await actors.platform_owner.rpc(
              'copy_workspace_form',
              {
                p_workspace_id: workspaces[i],
                p_source_form_id: defaultFormId,
                p_request_id: randomUUID(),
              },
            );
            formId = copiedOnboarding.data?.formId;
            if (
              copiedOnboarding.error ||
              copiedOnboarding.data?.status !== 'ok' ||
              !formId
            )
              throw new Error(
                `Synthetic onboarding form copy failed: ${copiedOnboarding.error?.message ?? copiedOnboarding.data?.status}`,
              );
          } else {
            formId = defaultFormId;
          }
          const savedForm = await actors.platform_owner.rpc(
            'save_workspace_form_draft',
            {
              p_workspace_id: workspaces[i],
              p_form_id: formId,
              p_expected_revision: 1,
              p_definition: formDefinition,
              p_request_id: randomUUID(),
              p_name: formName,
            },
          );
          if (savedForm.error || savedForm.data?.status !== 'ok')
            throw new Error(
              `Synthetic onboarding form draft failed: ${savedForm.error?.message ?? savedForm.data?.status}`,
            );
          const publishedForm = await actors.platform_owner.rpc(
            'publish_workspace_form',
            {
              p_workspace_id: workspaces[i],
              p_form_id: formId,
              p_request_id: randomUUID(),
            },
          );
          if (publishedForm.error || publishedForm.data?.status !== 'ok')
            throw new Error(
              `Synthetic onboarding form publish failed: ${publishedForm.error?.message ?? publishedForm.data?.status}`,
            );
          formVersion = publishedForm.data.revision;
          if (!fixtureWorkspace) {
            const selectedDefault = await actors.platform_owner.rpc(
              'select_default_onboarding_form',
              {
                p_workspace_id: workspaces[i],
                p_form_id: formId,
              },
            );
            if (selectedDefault.error || selectedDefault.data?.status !== 'ok')
              throw new Error(
                `Synthetic onboarding default selection failed: ${selectedDefault.error?.message ?? selectedDefault.data?.status}`,
              );
          }
        }
        if (!formVersion)
          throw new Error('Synthetic published onboarding form has no version');
        formByWorkspace.push(formId);
        formVersionByWorkspace.push(formVersion);

        const [existingWeeklyPolicy] = fixtureWorkspace
          ? await db`
              select p.form_id, p.version_number, f.name as form_name, v.definition,
                app_private.f15_current_terms_policy(v.terms_policy_version) as terms_ok
              from app_private.form_assignment_policies p
              join public.forms f on f.workspace_id=p.workspace_id and f.id=p.form_id
              join public.form_versions v on v.workspace_id=p.workspace_id and v.form_id=p.form_id and v.version_number=p.version_number
              where p.workspace_id=${workspaces[i]} and p.trigger_kind='weekly_checkin'
              limit 1`
          : [];
        let checkinFormId = existingWeeklyPolicy?.form_id;
        let checkinVersion = existingWeeklyPolicy?.version_number;
        if (checkinFormId && !existingWeeklyPolicy.terms_ok) {
          const [latestVer] = await db`
            select version_number, status from public.form_versions
            where workspace_id=${workspaces[i]} and form_id=${checkinFormId}
            order by version_number desc limit 1`;
          if (latestVer && latestVer.status !== 'draft') {
            const savedExistingCheckin = await actors.platform_owner.rpc(
              'save_workspace_form_draft',
              {
                p_workspace_id: workspaces[i],
                p_form_id: checkinFormId,
                p_expected_revision: latestVer.version_number,
                p_definition: existingWeeklyPolicy.definition,
                p_request_id: randomUUID(),
                p_name: existingWeeklyPolicy.form_name,
              },
            );
            if (
              savedExistingCheckin.error ||
              savedExistingCheckin.data?.status !== 'ok'
            )
              throw new Error(
                `Synthetic weekly form refresh draft failed: ${savedExistingCheckin.error?.message ?? savedExistingCheckin.data?.status}`,
              );
          }
          const publishedExistingCheckin = await actors.platform_owner.rpc(
            'publish_workspace_form',
            {
              p_workspace_id: workspaces[i],
              p_form_id: checkinFormId,
              p_request_id: randomUUID(),
            },
          );
          if (
            publishedExistingCheckin.error ||
            publishedExistingCheckin.data?.status !== 'ok'
          )
            throw new Error(
              `Synthetic weekly form refresh publish failed: ${publishedExistingCheckin.error?.message ?? publishedExistingCheckin.data?.status}`,
            );
          checkinVersion = publishedExistingCheckin.data.revision;
          const trainer =
            i === 0 ? actors.trainer : actors.multi_workspace_staff;
          const configured = await trainer.rpc(
            'configure_weekly_checkin_form',
            {
              p_workspace_id: workspaces[i],
              p_form_id: checkinFormId,
              p_version_number: checkinVersion,
            },
          );
          if (
            configured.error ||
            !['configured', 'already_configured'].includes(
              configured.data?.status,
            )
          )
            throw new Error(
              `Synthetic weekly check-in reconfiguration failed: ${configured.error?.message ?? configured.data?.status}`,
            );
        } else if (!checkinFormId) {
          const checkinName =
            state === 'overflow'
              ? `Weekly progress review — ${'body weight, routine, and sustainable habits '.repeat(2)}${i + 1} / متابعة أسبوعية`
              : 'Weekly progress check-in';
          const [existingCheckin] =
            await db`select id from public.forms where workspace_id=${workspaces[i]} and name=${checkinName} limit 1`;
          checkinFormId = existingCheckin?.id;
          if (checkinFormId) {
            const [version] =
              await db`select version_number from public.form_versions where workspace_id=${workspaces[i]} and form_id=${checkinFormId} and status='published' order by version_number desc limit 1`;
            checkinVersion = version?.version_number;
          } else {
            const copiedForm = await actors.platform_owner.rpc(
              'copy_workspace_form',
              {
                p_workspace_id: workspaces[i],
                p_source_form_id: formId,
                p_request_id: randomUUID(),
              },
            );
            checkinFormId = copiedForm.data?.formId;
            if (
              copiedForm.error ||
              copiedForm.data?.status !== 'ok' ||
              !checkinFormId
            )
              throw new Error(
                `Synthetic weekly form copy failed: ${copiedForm.error?.message ?? copiedForm.data?.status}`,
              );
            const savedCheckin = await actors.platform_owner.rpc(
              'save_workspace_form_draft',
              {
                p_workspace_id: workspaces[i],
                p_form_id: checkinFormId,
                p_expected_revision: 1,
                p_definition: checkinDefinition,
                p_request_id: randomUUID(),
                p_name: checkinName,
              },
            );
            if (savedCheckin.error || savedCheckin.data?.status !== 'ok')
              throw new Error(
                `Synthetic weekly form draft failed: ${savedCheckin.error?.message ?? savedCheckin.data?.status}`,
              );
            const publishedCheckin = await actors.platform_owner.rpc(
              'publish_workspace_form',
              {
                p_workspace_id: workspaces[i],
                p_form_id: checkinFormId,
                p_request_id: randomUUID(),
              },
            );
            if (
              publishedCheckin.error ||
              publishedCheckin.data?.status !== 'ok'
            )
              throw new Error(
                `Synthetic weekly form publish failed: ${publishedCheckin.error?.message ?? publishedCheckin.data?.status}`,
              );
            checkinVersion = publishedCheckin.data.revision;
          }
          if (!checkinVersion)
            throw new Error('Synthetic published weekly form has no version');
          const trainer =
            i === 0 ? actors.trainer : actors.multi_workspace_staff;
          const configured = await trainer.rpc(
            'configure_weekly_checkin_form',
            {
              p_workspace_id: workspaces[i],
              p_form_id: checkinFormId,
              p_version_number: checkinVersion,
            },
          );
          if (
            configured.error ||
            !['configured', 'already_configured'].includes(
              configured.data?.status,
            )
          ) {
            throw new Error(
              `Synthetic weekly check-in configuration failed: ${configured.error?.message ?? configured.data?.status}`,
            );
          }
        }
        checkinFormByWorkspace.push(checkinFormId);
      }
      const [todayRow] =
        await db`select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today`;
      const today = todayRow.today;
      const checkinClients = [];
      const linkIssuers = [
        { role: 'platform_owner', client: actors.platform_owner },
        { role: 'workspace_owner', client: actors.workspace_owner },
        { role: 'sales', client: actors.sales },
        { role: 'trainer', client: actors.trainer },
        ...(actors.multi_workspace_staff
          ? [{ role: 'trainer', client: actors.multi_workspace_staff }]
          : []),
      ];
      const linkIssueCounts = new Map(
        linkIssuers.map((issuer) => [issuer.client, 0]),
      );
      for (let i = 1; i <= clientCount; i += 1) {
        const workspaceIndex = Math.floor(
          (i - 1) / Math.ceil(clientCount / workspaceCount),
        );
        const workspaceId = workspaces[workspaceIndex];
        const account =
          datasetCredentials[`client_${state}_${String(i).padStart(2, '0')}`];
        const clientEmail = account.email;
        const [found] =
          await db`select id, approval_state from public.clients where workspace_id=${workspaceId} and email_normalized=${clientEmail.toLowerCase()} limit 1`;
        if (found) {
          if (fixtureWorkspace && found.approval_state === 'approved') {
            checkinClients.push({
              client: found.id,
              email: account.email,
              password: account.password,
              workspaceId,
              workspaceIndex,
              index: i,
            });
          }
          continue;
        }

        const token = randomBytes(32).toString('base64url');
        const tokenHash = createHash('sha256').update(token).digest('hex');
        const hasInstallments = i % 4 === 0 && state !== 'sparse';
        const eligibleLinkIssuers = linkIssuers
          .filter(
            (issuer) =>
              issuer.role === 'platform_owner' ||
              (workspaceIndex === 0
                ? ['workspace_owner', 'sales', 'trainer'].includes(issuer.role)
                : issuer.client === actors.multi_workspace_staff),
          )
          .filter((issuer) => !hasInstallments || issuer.role !== 'trainer')
          .filter((issuer) => (linkIssueCounts.get(issuer.client) ?? 0) < 50)
          .sort(
            (left, right) =>
              (linkIssueCounts.get(left.client) ?? 0) -
              (linkIssueCounts.get(right.client) ?? 0),
          );
        const linkIssuer = eligibleLinkIssuers[0];
        if (!linkIssuer)
          throw new Error('Synthetic registration link issuer quota exhausted');
        const link = await linkIssuer.client.rpc('issue_registration_link', {
          workspace_id: workspaceId,
          package_version_id: primaryVersionByWorkspace[workspaceIndex],
          token_hash: tokenHash,
          installments: hasInstallments
            ? [
                {
                  seq: 1,
                  amount_minor: (
                    BigInt(primaryPriceByWorkspace[workspaceIndex]) / 2n
                  ).toString(),
                  due_offset_days: 0,
                },
                {
                  seq: 2,
                  amount_minor: (
                    BigInt(primaryPriceByWorkspace[workspaceIndex]) -
                    BigInt(primaryPriceByWorkspace[workspaceIndex]) / 2n
                  ).toString(),
                  due_offset_days: 30,
                },
              ]
            : null,
        });
        if (link.error)
          throw new Error(
            `Synthetic registration link issuance failed: ${link.error.message}`,
          );
        linkIssueCounts.set(
          linkIssuer.client,
          (linkIssueCounts.get(linkIssuer.client) ?? 0) + 1,
        );
        const name =
          state === 'overflow'
            ? `محمود عبد الرحمن السيد ${'التميمي '.repeat(5)}— Cairo Performance Client ${String(i).padStart(2, '0')}`
            : `أحمد محمود السيد P9 ${String(i).padStart(2, '0')}`;
        const fixtureIndex = (fixtureWorkspace?.clientOffset ?? 0) + i;
        const statePhoneCode = { sparse: '1', full: '2', overflow: '3' }[state];
        const clientPhone = fixtureWorkspace
          ? `+20119${String(fixtureIndex).padStart(7, '0')}`
          : `+2010${statePhoneCode}${String(i).padStart(7, '0')}`;
        const birthDate = new Date(`${today}T12:00:00Z`);
        birthDate.setUTCFullYear(birthDate.getUTCFullYear() - 30);
        await signupClientThroughApp({
          anon:
            authClientFactory?.() ??
            createClient(url, anonKey, clientOptions(anonKey)),
          db,
          token,
          requestSecret: randomBytes(32).toString('base64url'),
          ip: `127.0.0.${2 + ((i - 1) % 28)}`,
          fields: {
            name,
            email: account.email,
            phone: clientPhone,
            password: account.password,
            date_of_birth: birthDate.toISOString().slice(0, 10),
            username: fixtureWorkspace
              ? `be16cairo${String(fixtureIndex).padStart(3, '0')}`
              : `p9${state}${String(i).padStart(3, '0')}`,
            telegram_username: fixtureWorkspace
              ? `be16_cairo_${String(fixtureIndex).padStart(3, '0')}`
              : `p9_${state}_${String(i).padStart(3, '0')}`,
          },
        });
        const [clientRow] =
          await db`select id from public.clients where workspace_id=${workspaceId} and email_normalized=${account.email.toLowerCase()} limit 1`;
        if (!clientRow)
          throw new Error(
            'Synthetic client registration returned no client record',
          );
        const client = clientRow.id;
        const selectedForm = await actors.platform_owner.rpc(
          'select_intake_form',
          {
            p_workspace_id: workspaceId,
            p_client_id: client,
            p_form_id: formByWorkspace[workspaceIndex],
            p_version_number: formVersionByWorkspace[workspaceIndex],
          },
        );
        if (
          selectedForm.error ||
          !['waiting_for_approval', 'assigned'].includes(
            selectedForm.data?.status,
          )
        )
          throw new Error(
            `Synthetic intake form selection failed: ${selectedForm.error?.message ?? selectedForm.data?.status}`,
          );
        const approvalRole = actors.platform_owner;
        const statusRoll =
          state === 'sparse'
            ? 'approved'
            : i % 12 === 0
              ? 'rejected'
              : i % 5 === 0
                ? 'pending'
                : 'approved';
        let activationDaysAgo;
        if (statusRoll === 'rejected') {
          const rejected = await approvalRole.rpc('registration_reject', {
            request: {
              workspace_id: workspaceId,
              client_id: client,
              request_key: randomUUID(),
              expected_state: 'pending-approval',
              reason_code: 'registration_rejected',
            },
          });
          if (rejected.error || rejected.data?.status !== 'ok')
            throw new Error(
              `Synthetic registration rejection failed: ${rejected.error?.message ?? rejected.data?.status}`,
            );
        } else if (statusRoll === 'approved') {
          activationDaysAgo =
            state === 'sparse' ? 7 : [7, 14, 21, 28, 35, 42][i % 6];
          const collectedOn = new Date(`${today}T12:00:00Z`);
          collectedOn.setUTCDate(
            collectedOn.getUTCDate() - Math.min(59, activationDaysAgo),
          );
          const collectedDate = collectedOn.toISOString().slice(0, 10);
          const approved = await approvalRole.rpc('registration_approve', {
            request: {
              workspace_id: workspaceId,
              client_id: client,
              request_key: randomUUID(),
              expected_state: 'pending-approval',
              expected_installment_seq: 1,
              expected_amount_minor:
                i % 4 === 0 && state !== 'sparse'
                  ? (
                      BigInt(primaryPriceByWorkspace[workspaceIndex]) / 2n
                    ).toString()
                  : primaryPriceByWorkspace[workspaceIndex],
              currency: primaryCurrencyByWorkspace[workspaceIndex],
              collected_on: collectedDate,
              payment_confirmed: true,
            },
          });
          if (approved.error || approved.data?.status !== 'ok')
            throw new Error(
              `Synthetic registration approval failed: ${approved.error?.message ?? approved.data?.status}`,
            );
          const subscriptionId = approved.data.receipt.subscription_id;
          await db`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source)
            values(${workspaceId},${subscriptionId},(((${today}::date - ${activationDaysAgo}::int)::timestamp + interval '9 hours') at time zone 'Africa/Cairo'),${randomUUID()},'po_override')`;
        }
        let onboardingAssignmentId;
        if (statusRoll === 'approved') {
          const [assignment] =
            await db`select id from public.form_assignments where workspace_id=${workspaceId} and client_id=${client} and form_id=${formByWorkspace[workspaceIndex]} limit 1`;
          onboardingAssignmentId = assignment?.id;
          if (!onboardingAssignmentId)
            throw new Error(
              'Synthetic approval did not materialize the selected intake assignment',
            );
          checkinClients.push({
            client,
            email: account.email,
            password: account.password,
            workspaceId,
            workspaceIndex,
            index: i,
          });
        }
        const trainer =
          workspaceIndex === 0 ? actors.trainer : actors.multi_workspace_staff;
        const titleAr =
          state === 'overflow'
            ? `خطة تغذية يومية طويلة للعميل ${'اختيارات بسيطة ومتوازنة '.repeat(3)}${i}`
            : `خطة يومية ${i}`;
        const titleEn =
          state === 'overflow'
            ? `Nutrition and daily routine plan for Cairo client ${i} — القاهرة · mixed locale`
            : `Daily nutrition plan ${i}`;
        if (statusRoll === 'approved' && activationDaysAgo < 30) {
          const draft = await trainer.rpc('create_plan_draft', {
            p_workspace_id: workspaceId,
            p_client_id: client,
            p_plan_kind: 'nutrition',
            p_content: {
              schemaVersion: 1,
              structure: 'single_day',
              implicitDayTypeId: 'dt-1',
              dayTypes: [
                {
                  id: 'dt-1',
                  trainingDay: false,
                  name: { ar: 'يوم', en: 'Day' },
                },
              ],
              meals: [],
              title: { ar: titleAr, en: titleEn },
              notes: null,
            },
            p_operation_key: randomUUID(),
          });
          if (draft.error)
            throw new Error(
              `Synthetic nutrition plan draft failed: ${draft.error.message}`,
            );
          const publishedPlan = await trainer.rpc(
            'publish_nutrition_revision',
            {
              p_plan_id: draft.data,
              p_expected_draft_version: 1,
              p_expected_published_version: 0,
              p_operation_key: randomUUID(),
            },
          );
          if (publishedPlan.error || publishedPlan.data?.status !== 'ok')
            throw new Error('Synthetic nutrition plan publication failed');
        }
        const clientAuth =
          authClientFactory?.() ??
          createClient(url, anonKey, clientOptions(anonKey));
        const signedIn = await clientAuth.auth.signInWithPassword({
          email: account.email,
          password: account.password,
        });
        if (signedIn.error) throw new Error('Synthetic client sign-in failed');
        if (onboardingAssignmentId && i % 3 !== 0) {
          const savedOnboarding = await clientAuth.rpc('save_form_draft', {
            p_workspace_id: workspaceId,
            p_assignment_id: onboardingAssignmentId,
            p_expected_revision: 0,
            p_intent_key: randomUUID(),
            p_answer_values: {
              goal:
                state === 'overflow'
                  ? 'عايز أظبط صحتي وروتيني اليومي وأحسن لياقتي مع خطة عملية تناسب الشغل — I want a sustainable routine and measurable progress.'
                  : 'عايز أظبط أكلي ولياقتي',
            },
          });
          if (savedOnboarding.error || savedOnboarding.data?.status !== 'saved')
            throw new Error(
              `Synthetic onboarding draft failed: ${savedOnboarding.error?.message ?? savedOnboarding.data?.status}`,
            );
        }
        if (statusRoll === 'approved' && activationDaysAgo < 30) {
          const measurement = await clientAuth.rpc(
            'record_progress_measurement',
            {
              p_workspace_id: workspaceId,
              p_client_id: client,
              p_measurement_type: 'bodyWeight',
              p_value:
                state === 'overflow' ? 125.5 + (i % 70) : 82.5 + (i % 25),
              p_recorded_on: today,
            },
          );
          if (measurement.error || measurement.data?.status !== 'recorded') {
            throw new Error(
              `Synthetic progress check-in failed: ${measurement.error?.message ?? measurement.data?.status}`,
            );
          }
        }
      }
      await db`select app_private.f23_weekly_checkin_run(${today}::date)`;
      for (const entry of checkinClients) {
        if (state === 'full' && entry.index % 2 !== 0) continue;
        const [assignment] = await db`
          select a.id from public.form_assignments a
          join app_private.form_assignment_policies p on p.workspace_id=a.workspace_id and p.id=a.policy_id and p.trigger_kind='weekly_checkin'
          where a.workspace_id=${entry.workspaceId} and a.client_id=${entry.client}
            and a.form_id=${checkinFormByWorkspace[entry.workspaceIndex]}
            and a.occurrence_key=${`weekly_checkin:${today}`} limit 1`;
        if (!assignment) continue;
        const [existingSubmission] = await db`
          select 1 from app_private.form_submissions
          where workspace_id=${entry.workspaceId} and assignment_id=${assignment.id}
          limit 1`;
        if (existingSubmission) continue;
        const clientAuth =
          authClientFactory?.() ??
          createClient(url, anonKey, clientOptions(anonKey));
        const signedIn = await clientAuth.auth.signInWithPassword({
          email: entry.email,
          password: entry.password,
        });
        if (signedIn.error)
          throw new Error('Synthetic check-in client sign-in failed');
        const answerValues = {
          workoutAdherence: entry.index % 10,
          dietAdherence: (entry.index + 3) % 10,
          bodyWeight: 80 + entry.index,
          waist: 90 + (entry.index % 100),
        };
        const saved = await clientAuth.rpc('save_form_draft', {
          p_workspace_id: entry.workspaceId,
          p_assignment_id: assignment.id,
          p_expected_revision: 0,
          p_intent_key: randomUUID(),
          p_answer_values: answerValues,
        });
        if (saved.error || saved.data?.status !== 'saved') {
          const context = await clientAuth.rpc('read_form_assignment_context', {
            p_assignment_id: assignment.id,
          });
          const questionIds = Array.isArray(
            context.data?.version_snapshot?.questions,
          )
            ? context.data.version_snapshot.questions.map(
                (question) => question?.id,
              )
            : [];
          throw new Error(
            `Synthetic weekly check-in draft failed: ${saved.error?.message ?? saved.data?.status}; answer ids=${Object.keys(answerValues).join(',')}; snapshot ids=${questionIds.join(',')}`,
          );
        }
        const submitted = await clientAuth.rpc('submit_form_assignment', {
          p_workspace_id: entry.workspaceId,
          p_assignment_id: assignment.id,
          p_expected_revision: saved.data.revision,
          p_intent_key: randomUUID(),
        });
        if (submitted.error || submitted.data?.status !== 'submitted')
          throw new Error(
            `Synthetic weekly check-in submission failed: ${submitted.error?.message ?? submitted.data?.status}`,
          );
        if (entry.index % 4 === 0) {
          const trainer =
            entry.workspaceIndex === 0
              ? actors.trainer
              : actors.multi_workspace_staff;
          const reviewed = await trainer.rpc(
            'confirm_trainer_checkin_followup',
            {
              p_workspace_id: entry.workspaceId,
              p_assignment_id: assignment.id,
            },
          );
          if (reviewed.error || reviewed.data?.status !== 'ok')
            throw new Error(
              `Synthetic weekly check-in review failed: ${reviewed.error?.message ?? reviewed.data?.status}`,
            );
        }
      }
      const exerciseCount = fixtureWorkspace
        ? 0
        : { empty: 0, sparse: 1, full: 1, overflow: 51 }[state];
      const exerciseRows = exerciseCount
        ? await db`
            select e.id, v.payload->>'name_en' as name_en from public.exercises e
            join public.exercise_versions v on v.exercise_id=e.id and v.version=e.current_version
            where v.payload->>'name_en' like 'P9 Dataset Exercise %'
            order by v.payload->>'name_en'`
        : [];
      const exerciseIds = exerciseRows.map((row) => row.id);
      for (let i = exerciseIds.length; i < exerciseCount; i += 1) {
        const number = String(i + 1).padStart(2, '0');
        const created = await actors.platform_owner.rpc(
          'catalog_create_exercise',
          {
            p_operation_key: randomUUID(),
            p_request: {
              name_en: `P9 Dataset Exercise ${number}`,
              name_ar: `تمرين بيانات P9 ${number}`,
              primary_muscle_code: ['chest', 'lats', 'quads'][i % 3],
              secondary_muscle_codes: [],
              equipment_codes: [['barbell'], ['dumbbell'], ['bodyweight']][
                i % 3
              ],
              description: `Synthetic catalog record ${number} for route coverage.`,
              notes: null,
              video_url: null,
              alternatives: [],
              default_rest_time: 60,
              default_rir: 2,
              default_reps: 8,
            },
          },
        );
        const id = created.data?.exercise_id;
        if (created.error || typeof id !== 'string')
          throw new Error(
            `Synthetic exercise creation failed: ${created.error?.message ?? 'missing exercise id'}`,
          );
        exerciseIds.push(id);
      }
      const variationCount = fixtureWorkspace
        ? 0
        : { empty: 0, sparse: 1, full: 1, overflow: 51 }[state];
      for (
        let workspaceIndex = 0;
        workspaceIndex < workspaceCount;
        workspaceIndex += 1
      ) {
        const workspaceId = workspaces[workspaceIndex];
        for (const [index, exerciseId] of exerciseIds
          .slice(0, variationCount)
          .entries()) {
          const [existing] = await db`
            select current_version from public.exercise_overrides
            where workspace_id=${workspaceId} and exercise_id=${exerciseId}`;
          if (existing) {
            continue;
          }
          const trainer =
            workspaceIndex === 0
              ? actors.trainer
              : actors.multi_workspace_staff;
          const variation = await trainer.rpc(
            'catalog_write_exercise_override',
            {
              p_workspace_id: workspaceId,
              p_exercise_id: exerciseId,
              p_expected_version: 0,
              p_operation_key: randomUUID(),
              p_request: {
                video_url: `https://youtu.be/p9${String(index + 1).padStart(9, '0')}`,
                notes: `P9 workspace variation ${workspaceIndex + 1}`,
              },
            },
          );
          if (variation.error || !variation.data?.version)
            throw new Error(
              `Synthetic exercise variation failed: ${variation.error?.message ?? 'missing version'}`,
            );
        }
      }
    } finally {
      await db.end();
    }
  }
  const workforceCounts = fixtureWorkspace
    ? {
        payrollSalaries: 0,
        payrollSnapshots: 0,
        payrollApprovals: 0,
        qualityRows: 0,
      }
    : await seedWorkforceRecords({
        state,
        actors,
        users,
        workspaces,
        dbUrl,
      });
  const approvedClients = { empty: 0, sparse: 1, full: 9, overflow: 184 }[
    state
  ];
  const pendingClients = { empty: 0, sparse: 0, full: 2, overflow: 46 }[state];
  const rejectedClients = { empty: 0, sparse: 0, full: 1, overflow: 20 }[state];
  const submittedCheckins = { empty: 0, sparse: 1, full: 3, overflow: 119 }[
    state
  ];
  return {
    state,
    users: Object.keys(users).length,
    workspaces: workspaces.length,
    packages: categories.size,
    offers: packageOffers.size,
    versions: packageVersions.size,
    exercises: { empty: 0, sparse: 1, full: 1, overflow: 51 }[state],
    variations: { empty: 0, sparse: 1, full: 2, overflow: 51 }[state],
    clients: clientCount,
    plans: { empty: 0, sparse: 1, full: 7, overflow: 119 }[state],
    subscriptions: approvedClients,
    payments: approvedClients,
    forms: clientCount ? workspaceCount * 2 : 0,
    assignments: { empty: 0, sparse: 2, full: 16, overflow: 303 }[state],
    draftAnswers: { empty: 0, sparse: 2, full: 9, overflow: 252 }[state],
    approvalStatuses: {
      'pending-approval': pendingClients,
      approved: approvedClients,
      rejected: rejectedClients,
    },
    subscriptionStatuses: {
      active: { empty: 0, sparse: 1, full: 5, overflow: 85 }[state],
      expiring: { empty: 0, sparse: 0, full: 2, overflow: 34 }[state],
      expired: { empty: 0, sparse: 0, full: 2, overflow: 65 }[state],
      unpaid: { empty: 0, sparse: 0, full: 1, overflow: 17 }[state],
      overdue: { empty: 0, sparse: 0, full: 1, overflow: 17 }[state],
    },
    submittedCheckins,
    awaitingCheckinReview:
      submittedCheckins - { empty: 0, sparse: 0, full: 1, overflow: 17 }[state],
    reviewedCheckins: { empty: 0, sparse: 0, full: 1, overflow: 17 }[state],
    ...workforceCounts,
    domainRows:
      categories.size +
      packageOffers.size +
      packageVersions.size +
      approvedClients * 5 +
      (clientCount ? workspaceCount : 0),
    ...(includeReader ? { reader: actors.platform_owner } : {}),
  };
}

async function seedWorkforceRecords({
  state,
  actors,
  users,
  workspaces,
  dbUrl,
}) {
  if (!['full', 'overflow'].includes(state))
    return {
      payrollSalaries: 0,
      payrollSnapshots: 0,
      payrollApprovals: 0,
      qualityRows: 0,
    };

  const db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
  try {
    const [monthRow] = await db`
      select to_char((clock_timestamp() at time zone 'Africa/Cairo')::date, 'YYYY-MM') as month`;
    const month = monthRow.month;
    const employees = [users.trainer, users.sales, users.multi_workspace_staff];
    let payrollSalaries = 0;
    let payrollSnapshots = 0;
    let payrollApprovals = 0;
    for (const employeeId of employees) {
      if (!employeeId) continue;
      const salary = await actors.platform_owner.rpc('p7_set_basic_salary', {
        p_employee_id: employeeId,
        p_effective_month: `${month}-01`,
        p_market: 'Egypt',
        p_amount_minor: 4_500_00,
        p_currency: 'EGP',
        p_expected_revision: 0,
        p_idempotency_key: stableUuid(
          `p9-salary:${state}:${employeeId}:${month}`,
        ),
      });
      if (salary.error || !salary.data?.id)
        throw new Error(
          `Synthetic payroll salary failed: ${salary.error?.message ?? 'missing id'}`,
        );
      payrollSalaries += 1;

      const snapshot = await actors.platform_owner.rpc(
        'p7_create_payroll_snapshot',
        {
          p_employee_id: employeeId,
          p_effective_month: `${month}-01`,
          p_idempotency_key: stableUuid(
            `p9-payroll-snapshot:${state}:${employeeId}:${month}`,
          ),
        },
      );
      if (snapshot.error || !snapshot.data?.id)
        throw new Error(
          `Synthetic payroll snapshot failed: ${snapshot.error?.message ?? 'missing id'}`,
        );
      payrollSnapshots += 1;

      const approval = await actors.platform_owner.rpc(
        'p7_approve_external_payroll',
        {
          p_employee_id: employeeId,
          p_effective_month: `${month}-01`,
          p_snapshot_id: snapshot.data.id,
          p_snapshot_version: snapshot.data.version,
          p_amount_minor: snapshot.data.amount_minor,
          p_currency: snapshot.data.currency,
          p_idempotency_key: stableUuid(
            `p9-payroll-approval:${state}:${employeeId}:${month}`,
          ),
        },
      );
      if (approval.error || !approval.data)
        throw new Error(
          `Synthetic payroll approval failed: ${approval.error?.message ?? 'missing id'}`,
        );
      payrollApprovals += 1;
    }

    let qualityRows = 0;
    for (let index = 0; index < workspaces.length; index += 1) {
      const trainerId =
        index === 0 ? users.trainer : users.multi_workspace_staff;
      const quality = await actors.platform_owner.rpc(
        'record_monthly_quality',
        {
          p_workspace_id: workspaces[index],
          p_trainer_id: trainerId,
          p_month: month,
          p_category: 'transformation',
          p_positive_count: 2,
          p_negative_count: 0,
          p_positive_weight: null,
          p_negative_weight: null,
          p_idempotency_key: `p9-${state}-${index}-${month}`,
          p_expected_revision: 0,
        },
      );
      if (quality.error || !quality.data?.id)
        throw new Error(
          `Synthetic monthly quality record failed: ${quality.error?.message ?? 'missing id'}`,
        );
      qualityRows += 1;
    }
    return { payrollSalaries, payrollSnapshots, payrollApprovals, qualityRows };
  } finally {
    await db.end();
  }
}

const invoked =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const result = await seedDataset(args);
    process.stdout.write(`${JSON.stringify(result)}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
