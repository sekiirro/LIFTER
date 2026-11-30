#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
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

async function credentialsFor(stack) {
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
    ['overflow', 36],
  ]) {
    for (let i = 1; i <= count; i += 1) {
      const key = `client_${state}_${String(i).padStart(2, '0')}`;
      credentials[key] ??= {
        email: `p9-client-${state}-${String(i).padStart(2, '0')}@example.test`,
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
      windowsHide: true,
    },
  );
  if (result.error || result.status !== 0)
    throw new Error(
      'Safe-wrapper database reset failed; no dataset was loaded',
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
  const admin =
    adminClient ?? createClient(url, serviceKey, clientOptions(serviceKey));
  const credentials = await credentialsFor(stack);
  const users = {};
  const actors = {};
  const signedClients = {};
  for (const [role] of ROLES) {
    try {
      users[role] = await getOrCreateAuthUser(admin, credentials[role], role);
      if (role !== 'client' && state !== 'empty')
        await ensureProfile(admin, users[role], role);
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

  const workspaceCount = { empty: 0, sparse: 1, full: 2, overflow: 2 }[state];
  const workspaces = [];
  if (workspaceCount) {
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
        throw new Error(`Synthetic workspace insert failed: ${error.message}`);
      workspaces.push(data.id);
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
        : []),
    ];
    if (workspaceCount > 1) {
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
                duration_days: 61,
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
          if (tierRank === 1) {
            primaryVersionByWorkspace[workspaceIndex] = versionId;
            primaryCurrencyByWorkspace[workspaceIndex] =
              state === 'overflow' || market === 'Egypt' ? 'EGP' : 'USD';
            primaryPriceByWorkspace[workspaceIndex] =
              state === 'overflow'
                ? '9007199254740993'
                : String(120000 + tierRank * 5000);
          }
        }
      }
    }
  }
  const clientCount = { empty: 0, sparse: 1, full: 12, overflow: 36 }[state];
  let db;
  if (clientCount) {
    db = postgres(dbUrl, { max: 1, connect_timeout: 10 });
    try {
      const formByWorkspace = [];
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
        questions: [
          {
            id: 'workoutAdherence',
            sectionId: 'checkin',
            type: 'number',
            required: false,
            validation: { min: 0, max: 10, step: 1 },
          },
          {
            id: 'dietAdherence',
            sectionId: 'checkin',
            type: 'number',
            required: false,
            validation: { min: 0, max: 10, step: 1 },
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
            : 'Getting started';
        const [existingForm] =
          await db`select id from public.forms where workspace_id=${workspaces[i]} and name=${formName} limit 1`;
        const formId = existingForm?.id ?? randomUUID();
        if (!existingForm) {
          await db`insert into public.forms(id,workspace_id,name)
            values(${formId},${workspaces[i]},${formName})`;
          await db`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status,published_at)
            values(${workspaces[i]},${formId},1,${terms},${db.json(formDefinition)},'published',clock_timestamp())`;
        }
        formByWorkspace.push(formId);

        const checkinName =
          state === 'overflow'
            ? `Weekly progress review — ${'body weight, routine, and sustainable habits '.repeat(2)}${i + 1} / متابعة أسبوعية`
            : 'Weekly progress check-in';
        const [existingCheckin] =
          await db`select id from public.forms where workspace_id=${workspaces[i]} and name=${checkinName} limit 1`;
        const checkinFormId = existingCheckin?.id ?? randomUUID();
        if (!existingCheckin) {
          await db`insert into public.forms(id,workspace_id,name) values(${checkinFormId},${workspaces[i]},${checkinName})`;
          await db`insert into public.form_versions(workspace_id,form_id,version_number,terms_policy_version,definition,status,published_at)
            values(${workspaces[i]},${checkinFormId},1,${terms},${db.json(checkinDefinition)},'published',clock_timestamp())`;
        }
        const trainer = i === 0 ? actors.trainer : actors.multi_workspace_staff;
        const configured = await trainer.rpc('configure_weekly_checkin_form', {
          p_workspace_id: workspaces[i],
          p_form_id: checkinFormId,
          p_version_number: 1,
        });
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
        checkinFormByWorkspace.push(checkinFormId);
      }
      const [todayRow] =
        await db`select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today`;
      const today = todayRow.today;
      for (let i = 1; i <= clientCount; i += 1) {
        const workspaceIndex = Math.floor(
          (i - 1) / Math.ceil(clientCount / workspaceCount),
        );
        const workspaceId = workspaces[workspaceIndex];
        const clientEmail =
          credentials[`client_${state}_${String(i).padStart(2, '0')}`].email;
        const [found] =
          await db`select id from public.clients where workspace_id=${workspaceId} and email_normalized=${clientEmail.toLowerCase()} limit 1`;
        if (found) continue;

        const token = randomBytes(32).toString('base64url');
        const tokenHash = createHash('sha256').update(token).digest('hex');
        const link = await signedClients.platform_owner.rpc(
          'issue_registration_link',
          {
            workspace_id: workspaceId,
            package_version_id: primaryVersionByWorkspace[workspaceIndex],
            token_hash: tokenHash,
            installments: null,
          },
        );
        if (link.error)
          throw new Error(
            `Synthetic registration link issuance failed: ${link.error.message}`,
          );
        const account =
          credentials[`client_${state}_${String(i).padStart(2, '0')}`];
        const name =
          state === 'overflow'
            ? `محمود عبد الرحمن السيد ${'التميمي '.repeat(5)}— Cairo Performance Client ${String(i).padStart(2, '0')}`
            : `أحمد محمود السيد P9 ${String(i).padStart(2, '0')}`;
        const authUser = await admin.auth.admin.createUser({
          email: account.email,
          password: account.password,
          email_confirm: true,
        });
        if (authUser.error || !authUser.data.user)
          throw new Error('Synthetic client auth fixture failed');
        const statePhoneCode = { sparse: '1', full: '2', overflow: '3' }[state];
        const clientPhone = `+2010${statePhoneCode}${String(i).padStart(7, '0')}`;
        const client = await db.begin(async (tx) => {
          await tx`select set_config('request.jwt.claims','{}',true)`;
          const [clientRow] = await tx`insert into public.clients ${tx({
            workspace_id: workspaceId,
            auth_user_id: authUser.data.user.id,
            registration_link_id: link.data,
            package_version_id: primaryVersionByWorkspace[workspaceIndex],
            email_normalized: account.email.toLowerCase(),
            phone_e164: clientPhone,
            name,
          })} returning id`;
          await tx`update public.registration_links set consumed_at=now() where id=${link.data}`;
          await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: users.platform_owner, role: 'authenticated' })},true)`;
          const subscriptionId = randomUUID();
          const obligationId = randomUUID();
          const paymentEventId = randomUUID();
          const operationId = randomUUID();
          const decisionId = randomUUID();
          const factId = randomUUID();
          const price = primaryPriceByWorkspace[workspaceIndex];
          const currency = primaryCurrencyByWorkspace[workspaceIndex];
          const commission = (
            (BigInt(price) * 500n + 5000n) /
            10000n
          ).toString();
          await tx`insert into app_private.registration_operations(id,workspace_id,actor_user_id,request_key,operation,client_id,subscription_id,obligation_id,event_id,expected_installment_seq,expected_revision,canonical_args_hash,result_receipt)
            values(${operationId},${workspaceId},${users.platform_owner},${randomUUID()},'approve',${clientRow.id},${subscriptionId},${obligationId},${paymentEventId},1,0,decode(repeat('ab',32),'hex'),'{}')`;
          await tx`insert into app_private.registration_decisions(id,workspace_id,client_id,operation_id,actor_user_id,kind,from_state,to_state)
            values(${decisionId},${workspaceId},${clientRow.id},${operationId},${users.platform_owner},'approve','pending-approval','approved')`;
          await tx`insert into public.subscriptions(id,workspace_id,client_id,registration_link_id,package_version_id,price_minor,currency,commission_rate_bp,duration_days,duration_months,created_by)
            values(${subscriptionId},${workspaceId},${clientRow.id},${link.data},${primaryVersionByWorkspace[workspaceIndex]},${price},${currency},500,61,null,${users.platform_owner})`;
          await tx`insert into public.subscription_installments(id,workspace_id,subscription_id,seq,amount_minor,currency,issued_day_offset,source_kind)
            values(${obligationId},${workspaceId},${subscriptionId},1,${price},${currency},0,'single_payment')`;
          await tx`insert into public.payment_events(id,workspace_id,subscription_id,obligation_id,installment_seq,revision,kind,amount_minor,currency,commission_minor,collected_on,effective_on,recorded_by,operation_id)
            values(${paymentEventId},${workspaceId},${subscriptionId},${obligationId},1,1,'collection',${price},${currency},${commission},'1900-01-01','1900-01-01',${users.platform_owner},${operationId})`;
          await tx`insert into public.subscription_activations(workspace_id,subscription_id,activated_at,delivery_event_id,activation_source)
            values(${workspaceId},${subscriptionId},((${today}::date - 1)::timestamp + interval '9 hours') at time zone 'Africa/Cairo',${randomUUID()},'po_override')`;
          await tx`insert into app_private.registration_approval_events(id,workspace_id,client_id,subscription_id) values(${factId},${workspaceId},${clientRow.id},${subscriptionId})`;
          await tx`update public.clients set approval_state='approved' where id=${clientRow.id}`;
          const assignmentId = randomUUID();
          await tx`insert into public.form_assignments(id,workspace_id,client_id,form_id,version_number,terms_policy_version,version_snapshot)
            values(${assignmentId},${workspaceId},${clientRow.id},${formByWorkspace[workspaceIndex]},1,${terms},${tx.json(formDefinition)})`;
          if (i % 3 !== 0) {
            await tx`insert into public.form_answer_drafts(workspace_id,assignment_id,revision,answer_values)
              values(${workspaceId},${assignmentId},1,${tx.json({
                goal:
                  state === 'overflow'
                    ? 'عايز أظبط صحتي وروتيني اليومي وأحسن لياقتي مع خطة عملية تناسب الشغل — I want a sustainable routine and measurable progress.'
                    : 'عايز أظبط أكلي ولياقتي',
              })})`;
          }
          const checkinAssignmentId = randomUUID();
          await tx`insert into public.form_assignments(id,workspace_id,client_id,form_id,version_number,terms_policy_version,version_snapshot)
            values(${checkinAssignmentId},${workspaceId},${clientRow.id},${checkinFormByWorkspace[workspaceIndex]},1,${terms},${tx.json(checkinDefinition)})`;
          return clientRow.id;
        });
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
        const publishedPlan = await trainer.rpc('publish_nutrition_revision', {
          p_plan_id: draft.data,
          p_expected_draft_version: 1,
          p_expected_published_version: 0,
          p_operation_key: randomUUID(),
        });
        if (publishedPlan.error || publishedPlan.data?.status !== 'ok')
          throw new Error('Synthetic nutrition plan publication failed');
        const clientAuth =
          authClientFactory?.() ??
          createClient(url, anonKey, clientOptions(anonKey));
        const signedIn = await clientAuth.auth.signInWithPassword({
          email: account.email,
          password: account.password,
        });
        if (signedIn.error) throw new Error('Synthetic client sign-in failed');
        const measurement = await clientAuth.rpc(
          'record_progress_measurement',
          {
            p_workspace_id: workspaceId,
            p_client_id: client,
            p_measurement_type: 'bodyWeight',
            p_value: state === 'overflow' ? 125.5 + (i % 70) : 82.5 + (i % 25),
            p_recorded_on: today,
          },
        );
        if (measurement.error || measurement.data?.status !== 'recorded') {
          throw new Error(
            `Synthetic progress check-in failed: ${measurement.error?.message ?? measurement.data?.status}`,
          );
        }
      }
    } finally {
      await db.end();
    }
  }
  return {
    state,
    users: Object.keys(users).length,
    workspaces: workspaces.length,
    packages: categories.size,
    offers: packageOffers.size,
    versions: packageVersions.size,
    clients: clientCount,
    plans: clientCount,
    subscriptions: clientCount,
    payments: clientCount,
    forms: clientCount ? workspaceCount * 2 : 0,
    assignments: clientCount * 2,
    draftAnswers: clientCount - Math.floor(clientCount / 3),
    domainRows:
      categories.size +
      packageOffers.size +
      packageVersions.size +
      clientCount * 5 +
      (clientCount ? workspaceCount : 0),
    ...(includeReader ? { reader: actors.platform_owner } : {}),
  };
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
