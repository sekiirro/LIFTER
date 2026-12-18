import { randomUUID } from 'node:crypto';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { omitApiKeyBearer } from '../../lib/supabase/api-key-fetch';
import postgres from 'postgres';
import type { Role } from '../../lib/auth/capabilities';
import { testStaffDisplayName } from '../helpers/staff-display-name';
import {
  assertLocalStackTarget,
  loadSelectedStackEnv,
  localSupabaseContainer,
  selectStack,
} from '../../scripts/local-stack.mjs';
import { hardenDbUrl } from './support/safety';

// Docker log capture runs through spawnSync in auth integration tests. The default
// 1 MiB buffer truncates legitimate local service logs before the password scan,
// on every local stack (CI uses stack a).
// The default import is the mutable CommonJS module object, so this works when the
// harness is loaded as ESM (Vitest) and as CommonJS (Playwright test collection).
const nativeSpawnSync = childProcess.spawnSync;
childProcess.spawnSync = ((
  command: string,
  args?: readonly string[],
  options?: import('node:child_process').SpawnSyncOptions,
) => {
  const isLocalStackLogCapture =
    (command === 'docker' || command.endsWith('docker.exe')) &&
    args?.[0] === 'logs' &&
    Boolean(process.env.LIFTER_SUPABASE_STACK) &&
    (['auth', 'db', 'kong'] as const)
      .map((service) => localSupabaseContainer(service))
      .includes(args[3] ?? '') &&
    options?.maxBuffer === undefined;
  return nativeSpawnSync(
    command,
    args,
    isLocalStackLogCapture
      ? { ...options, maxBuffer: 8 * 1024 * 1024 }
      : { ...options },
  );
}) as typeof childProcess.spawnSync;
syncBuiltinESMExports();

export function loadEnv() {
  const stack = selectStack();
  loadSelectedStackEnv();
  const apiUrl = process.env.API_URL || process.env.SUPABASE_URL;
  const anonKey =
    process.env.PUBLISHABLE_KEY ||
    process.env.ANON_KEY ||
    process.env.SUPABASE_ANON_KEY;
  const serviceRoleKey =
    process.env.SECRET_KEY ||
    process.env.SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (anonKey) process.env.SUPABASE_ANON_KEY = anonKey;
  if (serviceRoleKey) process.env.SUPABASE_SERVICE_ROLE_KEY = serviceRoleKey;
  const rawDbUrl = process.env.DB_URL || process.env.SUPABASE_DB_URL;
  // Every connection, including tests that read DB_URL directly, inherits the
  // server-side statement, lock and idle-transaction timeouts.
  const dbUrl = rawDbUrl && hardenDbUrl(rawDbUrl);
  if (dbUrl) process.env.DB_URL = process.env.SUPABASE_DB_URL = dbUrl;
  const hasCompleteEnvironment = Boolean(
    apiUrl && anonKey && serviceRoleKey && dbUrl,
  );
  if (stack === 'c' && !hasCompleteEnvironment)
    throw new Error(
      'Integration env missing: inject Stack C status environment',
    );
  if (!apiUrl || !anonKey || !serviceRoleKey || !dbUrl) {
    throw new Error(
      'Integration env missing: run `supabase start` and export `supabase status -o env`',
    );
  }
  assertLocalStackTarget({ stack, apiUrl, dbUrl });
  return { apiUrl, anonKey, serviceRoleKey, dbUrl };
}

// Fail before opening any sockets when the local stack environment is missing.
const env = loadEnv();
const options = {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
};

export function admin(): SupabaseClient {
  return createClient(env.apiUrl, env.serviceRoleKey, {
    ...options,
    global: { fetch: omitApiKeyBearer(env.serviceRoleKey) },
  });
}

export function anonClient(): SupabaseClient {
  return createClient(env.apiUrl, env.anonKey, {
    ...options,
    global: { fetch: omitApiKeyBearer(env.anonKey) },
  });
}

export function sql(): postgres.Sql {
  return postgres(env.dbUrl, { max: 1, connect_timeout: 10 });
}

export function checked<T>(result: {
  data: T;
  error: { message: string } | null;
}): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export async function createStaff(
  role: Role | null,
  label: string,
  initialPassword?: string,
) {
  const email = `f3+${label}-${randomUUID()}@example.test`;
  const password = initialPassword ?? `F3-${randomUUID()}-aA1!`;
  const created = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error) throw new Error(created.error.message);
  const { user } = created.data;
  if (!user) throw new Error('Staff fixture auth user missing');
  if (role !== null)
    checked(
      await admin().from('staff_profiles').insert({
        user_id: user.id,
        role,
        display_name: testStaffDisplayName(),
      }),
    );
  const client = anonClient();
  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) throw new Error(signedIn.error.message);
  return { userId: user.id, email, client };
}

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  created_by: string;
};

export async function twoWorkspaceFixture() {
  const po = await createStaff('platform_owner', 'po');
  const woA = await createStaff('workspace_owner', 'wo-a');
  const trainerA = await createStaff('trainer', 'trainer-a');
  const salesA = await createStaff('sales', 'sales-a');
  const trainerB = await createStaff('trainer', 'trainer-b');
  const makeWorkspace = async (label: string): Promise<Workspace> =>
    checked(
      await admin()
        .from('workspaces')
        .insert({
          name: `Fixture ${label}`,
          slug: `f3-${label}-${randomUUID()}`,
          created_by: po.userId,
        })
        .select()
        .single(),
    ) as Workspace;
  const wsA = await makeWorkspace('a');
  const wsB = await makeWorkspace('b');
  checked(
    await admin()
      .from('workspace_memberships')
      .insert([
        ...[woA, trainerA, salesA].map((staff) => ({
          workspace_id: wsA.id,
          user_id: staff.userId,
          granted_by: po.userId,
        })),
        {
          workspace_id: wsB.id,
          user_id: trainerB.userId,
          granted_by: po.userId,
        },
      ]),
  );
  return {
    wsA,
    wsB,
    po,
    woA,
    trainerA,
    salesA,
    trainerB,
    cleanupNote:
      'Synthetic fixtures remain in the disposable local stack; supabase stop --no-backup removes them.',
  };
}
