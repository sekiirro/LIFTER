#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { seedDataset } from '../p9/seed-dataset.mjs';

const STACK = 'C';
const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const WORKSPACE_ID = '8c7b63e6-5cba-4948-b55e-cb76174b2f27';
const CREDENTIALS =
  'C:/Users/NEW LAP/.lifter/p9/datasets/credentials-stackC.md';
const WORKSPACE_NAME = 'P9 Cairo Studio';
const WORKSPACE_SLUG = 's89-rich-cairo';
const FIXTURE_ACTORS = {
  platform_owner: 'ce576953-cf57-4aff-b68e-2c774dc8cc39',
  workspace_owner: 'fa83acb8-fe75-476a-8bc8-28d884d1a3a0',
};

export function assertExistingWorkspace(
  workspace,
  expectedWorkspaceId = WORKSPACE_ID,
  expectedName = WORKSPACE_NAME,
) {
  if (!workspace)
    throw new Error(
      'Refusing to create BE-16 fixture workspace: target workspace is absent',
    );
  if (workspace.id !== expectedWorkspaceId || workspace.name !== expectedName)
    throw new Error('Refusing BE-16 fixture work: workspace identity mismatch');
}

export function assertFixtureActor(role, userId) {
  if (!Object.hasOwn(FIXTURE_ACTORS, role) || FIXTURE_ACTORS[role] !== userId)
    throw new Error('Refusing an unapproved BE-16 fixture actor');
}

export function assertStackC(env, workspaceId = WORKSPACE_ID) {
  if (
    env.LIFTER_SUPABASE_STACK?.toUpperCase() !== STACK ||
    !/^node .*npx-cli\.js$/i.test(env.SUPABASE_SAFE_CLI ?? '')
  )
    throw new Error(
      'Refusing BE-16 fixture work outside the Stack C safe wrapper',
    );
  const url = new URL(env.API_URL ?? env.SUPABASE_URL);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.port !== '35421'
  )
    throw new Error('Refusing a non-Stack-C API URL');
  if (workspaceId !== WORKSPACE_ID)
    throw new Error('Refusing BE-16 fixture work outside P9 Cairo Studio');
}
export function assertBe16FixtureSqlEnvironment(env) {
  const stack = env.LIFTER_SUPABASE_STACK?.toUpperCase();
  const ports = {
    B: { api: '25421', db: '25422' },
    C: { api: '35421', db: '35422' },
  };
  const expected = ports[stack];
  if (!expected || !/^node .*npx-cli\.js$/i.test(env.SUPABASE_SAFE_CLI ?? ''))
    throw new Error(
      'Refusing BE-16 fixture SQL outside a Stack B/C safe wrapper',
    );
  for (const [value, port, label] of [
    [env.API_URL ?? env.SUPABASE_URL, expected.api, 'API'],
    [env.DB_URL ?? env.SUPABASE_DB_URL, expected.db, 'database'],
  ]) {
    let url;
    try {
      url = new URL(value);
    } catch {
      throw new Error(
        `Safe wrapper did not provide a valid local Stack ${stack} ${label} URL`,
      );
    }
    if (
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.port !== port ||
      (label === 'database' && url.pathname !== '/postgres')
    )
      throw new Error(
        `Refusing BE-16 fixture SQL for a non-local or wrong Stack ${stack} ${label} URL`,
      );
  }
  return stack;
}
export async function installBe16FixtureSql(env = process.env) {
  assertBe16FixtureSqlEnvironment(env);
  const connectionString = env.DB_URL ?? env.SUPABASE_DB_URL;
  const sql = await readFile(
    resolve(REPO_ROOT, 'supabase/fixtures/be16-cairo-fixture.sql'),
    'utf8',
  );
  const db = postgres(connectionString, { max: 1, connect_timeout: 10 });
  try {
    await db.unsafe(sql);
  } finally {
    await db.end();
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
function stableUuid(value) {
  const bytes = createHash('sha256').update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
async function actor(role, credentials, url, key) {
  if (!['platform_owner', 'workspace_owner'].includes(role))
    throw new Error('Refusing a non-fixture BE-16 actor role');
  const credential = credentials[role];
  if (!credential)
    throw new Error(`Missing Stack C fixture identity for ${role}`);
  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { error } = await client.auth.signInWithPassword(credential);
  if (error) throw new Error(`Could not sign in fixture role ${role}`);
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user?.id)
    throw new Error(`Could not verify fixture actor ${role}`);
  assertFixtureActor(role, authData.user.id);
  const { data: profile, error: profileError } = await client
    .from('staff_profiles')
    .select('role')
    .eq('user_id', authData.user.id)
    .maybeSingle();
  if (profileError || profile?.role !== role)
    throw new Error(`Fixture actor role mismatch for ${role}`);
  return client;
}
function cairoToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

async function checkinQueue(client, from, to) {
  const rows = [];
  for (let offset = 0; offset <= 10000; offset += 100) {
    const { data, error } = await client.rpc(
      'get_workforce_checkin_review_queue',
      {
        p_workspace_id: WORKSPACE_ID,
        p_from: from,
        p_to: to,
        p_limit: 100,
        p_offset: offset,
      },
    );
    if (error || !Array.isArray(data))
      return { rows: null, error: error?.code ?? 'invalid_response' };
    rows.push(...data);
    if (data.length < 100) break;
  }
  return { rows, error: null };
}

async function submitFixtureCheckin({
  clientId,
  assignmentId,
  credentials,
  url,
  key,
}) {
  const usernameIndex = clientId.slice('be16cairo'.length);
  const suffix = String(Number(usernameIndex)).padStart(2, '0');
  const credential = credentials[`be16_cairo_client_${suffix}`];
  if (!/^\d{3}$/u.test(usernameIndex) || !credential)
    throw new Error('Could not resolve the sanctioned Cairo check-in client');
  const client = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { error: signInError } =
    await client.auth.signInWithPassword(credential);
  if (signInError)
    throw new Error('Could not sign in the sanctioned Cairo check-in client');
  try {
    const saved = await client.rpc('save_form_draft', {
      p_workspace_id: WORKSPACE_ID,
      p_assignment_id: assignmentId,
      p_expected_revision: 0,
      p_intent_key: stableUuid(`be16:cairo:checkin:draft:${assignmentId}`),
      p_answer_values: {
        workoutAdherence: 6,
        dietAdherence: 7,
        bodyWeight: 82,
        waist: 90,
      },
    });
    if (saved.error || saved.data?.status !== 'saved')
      throw new Error('Could not prepare a Cairo weekly check-in draft');
    const submitted = await client.rpc('submit_form_assignment', {
      p_workspace_id: WORKSPACE_ID,
      p_assignment_id: assignmentId,
      p_expected_revision: saved.data.revision,
      p_intent_key: stableUuid(`be16:cairo:checkin:submit:${assignmentId}`),
    });
    if (submitted.error || submitted.data?.status !== 'submitted')
      throw new Error('Could not submit a Cairo weekly check-in fixture');
  } finally {
    await client.auth.signOut().catch(() => {});
  }
}

export async function seedBe16() {
  assertStackC(process.env);
  await installBe16FixtureSql(process.env);
  const url = process.env.API_URL ?? process.env.SUPABASE_URL;
  const key =
    process.env.PUBLISHABLE_KEY ??
    process.env.ANON_KEY ??
    process.env.SUPABASE_ANON_KEY;
  const serviceKey =
    process.env.SECRET_KEY ??
    process.env.SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !serviceKey)
    throw new Error('Stack C fixture API credentials are unavailable');
  const credentials = parseCredentials(await readFile(CREDENTIALS, 'utf8'));
  const wo = await actor('workspace_owner', credentials, url, key);
  const po = await actor('platform_owner', credentials, url, key);
  const admin = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { data: ownerAuth } = await wo.auth.getUser();
  const { error: fixtureClaimError } = await admin.auth.admin.updateUserById(
    FIXTURE_ACTORS.workspace_owner,
    {
      app_metadata: {
        ...ownerAuth.user.app_metadata,
        be16_fixture_stack: 'C',
      },
    },
  );
  if (fixtureClaimError)
    throw new Error('Could not scope the BE-16 fixture actor to Stack C');
  await wo.auth.signOut();
  const { error: refreshedOwnerError } = await wo.auth.signInWithPassword(
    credentials.workspace_owner,
  );
  if (refreshedOwnerError)
    throw new Error('Could not refresh the Stack C fixture actor session');
  const result = {
    workspace_id: WORKSPACE_ID,
    fixture_actor_ids: {},
    workspace_status: 'unchecked',
    workspace_owner_membership_status: 'unchecked',
    created_workspace_id: null,
    workspace_owner_membership_id: null,
    fixture_client_ids: [],
    dataset_seed_status: 'not_needed',
    followup_assignment_ids: [],
    followup_transition_ids: [],
    followup_submission_assignment_ids: [],
    late_fixture_assignment_id: null,
    followup_queue_counts: { open: 0, late: 0, followed_up: 0 },
    followup_status: 'pending',
    approved_publication_id: null,
    pending_publication_id: null,
    publication_client_ids: [],
    entry_keys: [],
    leaderboard_status: 'blocked',
  };
  try {
    for (const [role, client] of [
      ['platform_owner', po],
      ['workspace_owner', wo],
    ]) {
      const { data } = await client.auth.getUser();
      result.fixture_actor_ids[role] = data.user.id;
    }
    const { data: workspace, error: workspaceError } = await admin
      .from('workspaces')
      .select('id,name,slug')
      .eq('id', WORKSPACE_ID)
      .maybeSingle();
    if (workspaceError)
      throw new Error('Could not inspect the Cairo fixture workspace');
    assertExistingWorkspace(workspace);
    result.workspace_status = 'available';
    const { data: owner } = await wo.auth.getUser();
    const { data: membership, error: membershipError } = await admin
      .from('workspace_memberships')
      .select('id')
      .eq('workspace_id', WORKSPACE_ID)
      .eq('user_id', owner.user.id)
      .is('revoked_at', null)
      .maybeSingle();
    result.workspace_owner_membership_status = membershipError
      ? membershipError.code
      : membership
        ? 'available'
        : 'missing';
    if (membershipError)
      throw new Error('Could not inspect the Cairo fixture owner membership');
    if (!membership) {
      const { data: createdMembership, error: createMembershipError } =
        await admin
          .from('workspace_memberships')
          .insert({
            workspace_id: WORKSPACE_ID,
            user_id: owner.user.id,
            granted_by: result.fixture_actor_ids.platform_owner,
          })
          .select('id')
          .single();
      if (createMembershipError || !createdMembership)
        throw new Error('Could not create the scoped Cairo fixture membership');
      result.workspace_owner_membership_id = createdMembership.id;
      result.workspace_owner_membership_status = 'created';
    } else {
      result.workspace_owner_membership_id = membership.id;
    }

    let { data: fixturePool, error: fixturePoolError } = await po.rpc(
      'leaderboard_candidate_pool',
      { p_workspace_id: WORKSPACE_ID },
    );
    if (
      fixturePoolError ||
      fixturePool?.status !== 'ok' ||
      !Array.isArray(fixturePool.pool)
    ) {
      result.leaderboard_status = `blocked_candidate_pool_${fixturePoolError?.code ?? fixturePool?.status ?? 'invalid_response'}`;
      return result;
    }
    const today = cairoToday();
    const periodStart = `${today.slice(0, 8)}01`;
    const initialQueue = await checkinQueue(wo, periodStart, today);
    if (!initialQueue.rows) {
      result.followup_status = `blocked_queue_${initialQueue.error}`;
      return result;
    }
    const eligibleWithoutGoal = (row) =>
      row &&
      typeof row.client_id === 'string' &&
      row.opted_out === false &&
      row.entitlement_status === 'active' &&
      Number.isSafeInteger(row.active_days) &&
      row.active_days >= 14 &&
      row.has_username === true &&
      row.overdue === false;
    const hasBe16Checkins = initialQueue.rows.some((row) =>
      row.username_normalized?.startsWith('be16cairo'),
    );
    if (
      fixturePool.pool.filter(eligibleWithoutGoal).length < 5 ||
      !hasBe16Checkins
    ) {
      await seedDataset({
        stack: 'C',
        state: 'full',
        reset: false,
        fixtureWorkspace: {
          id: WORKSPACE_ID,
          name: WORKSPACE_NAME,
          slug: WORKSPACE_SLUG,
          clientOffset: 20,
        },
      });
      result.dataset_seed_status = 'prepared';
      const refreshed = await po.rpc('leaderboard_candidate_pool', {
        p_workspace_id: WORKSPACE_ID,
      });
      if (refreshed.error || refreshed.data?.status !== 'ok') {
        result.leaderboard_status = `blocked_candidate_pool_${refreshed.error?.code ?? refreshed.data?.status ?? 'invalid_response'}`;
        return result;
      }
      fixturePool = refreshed.data;
    }
    const eligibleForGoalSetup = fixturePool.pool.filter(eligibleWithoutGoal);
    result.fixture_client_ids = eligibleForGoalSetup.map(
      (client) => client.client_id,
    );
    for (const client of eligibleForGoalSetup) {
      if (client.goal_type !== null) continue;
      const { data: goal, error: goalError } = await po.rpc(
        'set_client_goal_type',
        {
          p_workspace_id: WORKSPACE_ID,
          p_client_id: client.client_id,
          p_goal_type: 'maintenance',
        },
      );
      if (goalError || !['updated', 'unchanged'].includes(goal?.status))
        throw new Error(
          'Could not prepare the Cairo leaderboard goal fixtures',
        );
    }

    const beforeQueue =
      result.dataset_seed_status === 'prepared'
        ? await checkinQueue(wo, periodStart, today)
        : initialQueue;
    if (!beforeQueue.rows) {
      result.followup_status = `blocked_queue_${beforeQueue.error}`;
    } else {
      const openCount = beforeQueue.rows.filter(
        (row) =>
          row.form_status === 'Submitted' && row.followup_status === 'Pending',
      ).length;
      const hasExistingLate = beforeQueue.rows.some(
        (row) =>
          row.form_status === 'Submitted' &&
          row.username_normalized?.startsWith('be16cairo') &&
          row.followup_status === 'Late',
      );
      const awaitingFixture =
        (openCount < 2 || (!hasExistingLate && openCount < 3)) &&
        beforeQueue.rows.find(
          (row) =>
            row.form_status === 'Awaiting Client' &&
            row.username_normalized?.startsWith('be16cairo'),
        );
      if (awaitingFixture) {
        await submitFixtureCheckin({
          clientId: awaitingFixture.username_normalized,
          assignmentId: awaitingFixture.assignment_id,
          credentials,
          url,
          key,
        });
        result.followup_submission_assignment_ids.push(
          awaitingFixture.assignment_id,
        );
      }
      const submittedQueue = awaitingFixture
        ? await checkinQueue(wo, periodStart, today)
        : beforeQueue;
      if (!submittedQueue.rows) {
        result.followup_status = `blocked_queue_${submittedQueue.error}`;
        return result;
      }
      const existingLate = submittedQueue.rows.find(
        (row) =>
          row.form_status === 'Submitted' &&
          row.username_normalized?.startsWith('be16cairo') &&
          row.followup_status === 'Late',
      );
      const lateFixture =
        existingLate ??
        submittedQueue.rows.find(
          (row) =>
            row.form_status === 'Submitted' &&
            row.username_normalized?.startsWith('be16cairo') &&
            row.assignment_id !==
              result.followup_submission_assignment_ids[0] &&
            ['Pending', 'Late'].includes(row.followup_status),
        );
      if (lateFixture) {
        result.late_fixture_assignment_id = lateFixture.assignment_id;
      }
      if (lateFixture && !existingLate) {
        const { data: aged, error: ageError } = await wo.rpc(
          'be16_fixture_backdate_cairo_checkin',
          {
            p_workspace_id: WORKSPACE_ID,
            p_assignment_id: lateFixture.assignment_id,
            p_age_hours: 26,
          },
        );
        if (ageError || !['late', 'already_late'].includes(aged?.status))
          throw new Error(
            `Could not prepare the scoped late Cairo check-in (${ageError?.code ?? aged?.status ?? 'invalid_response'})`,
          );
      }
      const currentQueue = await checkinQueue(wo, periodStart, today);
      if (!currentQueue.rows) {
        result.followup_status = `blocked_queue_${currentQueue.error}`;
      } else {
        for (const row of currentQueue.rows) {
          if (row.form_status !== 'Submitted') continue;
          if (row.username_normalized?.startsWith('be16cairo')) {
            result.followup_assignment_ids.push(row.assignment_id);
          }
          if (row.followup_status === 'Pending')
            result.followup_queue_counts.open += 1;
          if (row.followup_status === 'Late')
            result.followup_queue_counts.late += 1;
          if (row.followup_status === 'Followed Up')
            result.followup_queue_counts.followed_up += 1;
        }
        result.followup_status = 'checked';
      }
    }
    if (result.followup_status === 'pending')
      result.followup_status = 'checked';

    const { data: current, error: currentError } = await po.rpc(
      'workspace_leaderboard_read',
      { p_workspace_id: WORKSPACE_ID },
    );
    if (currentError)
      throw new Error(
        'Could not inspect the Cairo leaderboard through its authorized reader',
      );
    const { data: pool, error: poolError } = await po.rpc(
      'leaderboard_candidate_pool',
      { p_workspace_id: WORKSPACE_ID },
    );
    if (poolError || pool?.status !== 'ok' || !Array.isArray(pool.pool)) {
      result.leaderboard_status = `blocked_candidate_pool_${poolError?.code ?? pool?.status ?? 'invalid_response'}`;
      return result;
    }
    const eligible = pool.pool
      .filter(
        (row) =>
          row &&
          typeof row.client_id === 'string' &&
          row.opted_out === false &&
          row.entitlement_status === 'active' &&
          Number.isSafeInteger(row.active_days) &&
          row.active_days >= 14 &&
          row.has_username === true &&
          row.goal_type !== null &&
          row.overdue === false,
      )
      .map((row) => row.client_id)
      .slice(0, 5);
    if (!eligible.length) {
      result.leaderboard_status = 'blocked_no_eligible_non_opted_out_clients';
      return result;
    }
    result.publication_client_ids = eligible;
    const period = String(pool.period_month);
    const approvedKey = stableUuid(`be16:cairo:approved:${period}`);
    const createdApproved = await po.rpc('create_leaderboard_candidate', {
      p_workspace_id: WORKSPACE_ID,
      p_client_ids: eligible,
      p_operation_key: approvedKey,
    });
    if (
      createdApproved.error ||
      !['created', 'replayed'].includes(createdApproved.data?.status)
    ) {
      result.leaderboard_status = `blocked_approved_candidate_${createdApproved.data?.status ?? 'error'}`;
      return result;
    }
    result.approved_publication_id = createdApproved.data.publication_id;
    if (
      current?.status === 'available' &&
      createdApproved.data.status === 'created'
    ) {
      result.leaderboard_status = 'blocked_existing_publication_preserved';
      result.pending_publication_id = result.approved_publication_id;
      const preserved = await po.rpc('leaderboard_pending_read', {
        p_workspace_id: WORKSPACE_ID,
      });
      const preservedEntries = preserved.data?.entries;
      if (Array.isArray(preservedEntries))
        result.entry_keys.push(
          ...preservedEntries.map(
            (entry) => `${result.pending_publication_id}:${entry.rank}`,
          ),
        );
      return result;
    }
    const approved = await po.rpc('decide_leaderboard_candidate', {
      p_publication_id: result.approved_publication_id,
      p_decision: 'approve',
    });
    if (
      approved.error ||
      !['approved', 'already_decided'].includes(approved.data?.status)
    ) {
      result.leaderboard_status = `blocked_approval_${approved.data?.status ?? 'error'}`;
      return result;
    }
    const approvedRead = await po.rpc('workspace_leaderboard_read', {
      p_workspace_id: WORKSPACE_ID,
    });
    if (Array.isArray(approvedRead.data?.entries))
      result.entry_keys.push(
        ...approvedRead.data.entries.map(
          (entry) => `${result.approved_publication_id}:${entry.rank}`,
        ),
      );
    const pendingKey = stableUuid(`be16:cairo:pending:${period}`);
    const createdPending = await po.rpc('create_leaderboard_candidate', {
      p_workspace_id: WORKSPACE_ID,
      p_client_ids: eligible,
      p_operation_key: pendingKey,
    });
    if (
      createdPending.error ||
      !['created', 'replayed'].includes(createdPending.data?.status)
    ) {
      result.leaderboard_status = `blocked_pending_candidate_${createdPending.data?.status ?? 'error'}`;
      return result;
    }
    result.pending_publication_id = createdPending.data.publication_id;
    const pendingRead = await po.rpc('leaderboard_pending_read', {
      p_workspace_id: WORKSPACE_ID,
    });
    const entries = pendingRead.data?.entries;
    if (Array.isArray(entries))
      result.entry_keys.push(
        ...entries.map(
          (entry) => `${result.pending_publication_id}:${entry.rank}`,
        ),
      );
    result.leaderboard_status = 'seeded';
    return result;
  } finally {
    await po.auth.signOut().catch(() => {});
    await wo.auth.signOut().catch(() => {});
  }
}

if (process.argv[1] && process.argv[1].endsWith('seed-be16.mjs')) {
  try {
    if (process.argv[2] === '--install-fixture-sql') {
      const stack = assertBe16FixtureSqlEnvironment(process.env);
      await installBe16FixtureSql(process.env);
      process.stdout.write(
        `${JSON.stringify({ fixture_sql_status: 'installed', stack })}\n`,
      );
    } else {
      process.stdout.write(`${JSON.stringify(await seedBe16())}\n`);
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
