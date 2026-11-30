import { describe, expect, it } from 'vitest';
import { admin, anonClient, sql } from './harness';
import { seedDataset } from '../../scripts/p9/seed-dataset.mjs';

const expected = {
  empty: {
    users: 5,
    profiles: 0,
    workspaces: 0,
    memberships: 0,
    packages: 0,
    offers: 0,
    versions: 0,
    clients: 0,
    plans: 0,
    subscriptions: 0,
    payments: 0,
    forms: 0,
    assignments: 0,
    draftAnswers: 0,
    progressMeasurements: 0,
  },
  sparse: {
    users: 6,
    profiles: 4,
    workspaces: 1,
    memberships: 3,
    packages: 1,
    offers: 1,
    versions: 1,
    clients: 1,
    plans: 1,
    subscriptions: 1,
    payments: 1,
    forms: 2,
    assignments: 2,
    draftAnswers: 1,
    progressMeasurements: 1,
  },
  full: {
    users: 18,
    profiles: 5,
    workspaces: 2,
    memberships: 5,
    packages: 8,
    offers: 16,
    versions: 16,
    clients: 12,
    plans: 12,
    subscriptions: 12,
    payments: 12,
    forms: 4,
    assignments: 24,
    draftAnswers: 8,
    progressMeasurements: 12,
  },
  overflow: {
    users: 42,
    profiles: 5,
    workspaces: 2,
    memberships: 5,
    packages: 8,
    offers: 24,
    versions: 24,
    clients: 36,
    plans: 36,
    subscriptions: 36,
    payments: 36,
    forms: 4,
    assignments: 72,
    draftAnswers: 24,
    progressMeasurements: 36,
  },
} as const;

async function counts(client: ReturnType<typeof anonClient>) {
  const elevated = admin();
  const { data: users, error: userError } = await elevated.auth.admin.listUsers(
    { page: 1, perPage: 1000 },
  );
  if (userError) throw userError;
  const { data: profiles, error: profileError } = await elevated
    .from('staff_profiles')
    .select('user_id')
    .eq('display_name', 'Test Staff Fixture');
  if (profileError) throw profileError;
  const { data: workspaces, error: workspaceError } = await client
    .from('workspaces')
    .select('id')
    .like('slug', 'p9-%');
  if (workspaceError) throw workspaceError;
  const ids = (workspaces ?? []).map((row) => row.id);
  let memberships = 0;
  if (ids.length) {
    const { count, error } = await client
      .from('workspace_memberships')
      .select('user_id', { count: 'exact', head: true })
      .in('workspace_id', ids);
    if (error) throw error;
    memberships = count ?? 0;
  }
  const countForWorkspaces = async (table: string) => {
    if (!ids.length) return 0;
    const { count, error } = await client
      .from(table)
      .select('id', { count: 'exact', head: true })
      .in('workspace_id', ids);
    if (error) throw error;
    return count ?? 0;
  };
  const db = sql();
  let clients: number;
  let plans: number;
  let subscriptions: number;
  let payments: number;
  let forms: number;
  let progressMeasurements: number;
  let assignments: number;
  let draftAnswers: number;
  try {
    const [row] =
      await db`select count(*)::integer as count from public.clients where email_normalized like 'p9-client-%'`;
    clients = row?.count ?? 0;
    const [planRow] =
      await db`select count(*)::integer as count from public.plan_roots where client_id in (select id from public.clients where email_normalized like 'p9-client-%')`;
    plans = planRow?.count ?? 0;
    const [subscriptionRow] =
      await db`select count(*)::integer as count from public.subscriptions where client_id in (select id from public.clients where email_normalized like 'p9-client-%')`;
    subscriptions = subscriptionRow?.count ?? 0;
    const [paymentRow] =
      await db`select count(*)::integer as count from public.payment_events where subscription_id in (select id from public.subscriptions where client_id in (select id from public.clients where email_normalized like 'p9-client-%'))`;
    payments = paymentRow?.count ?? 0;
    const [assignmentRow] =
      await db`select count(*)::integer as count from public.form_assignments where client_id in (select id from public.clients where email_normalized like 'p9-client-%')`;
    assignments = assignmentRow?.count ?? 0;
    const [draftRow] =
      await db`select count(*)::integer as count from public.form_answer_drafts where assignment_id in (select id from public.form_assignments where client_id in (select id from public.clients where email_normalized like 'p9-client-%'))`;
    draftAnswers = draftRow?.count ?? 0;
    const [formRow] =
      await db`select count(*)::integer as count from public.forms where workspace_id in (select id from public.workspaces where slug like 'p9-dataset-%')`;
    forms = formRow?.count ?? 0;
    const [measurementRow] =
      await db`select count(*)::integer as count from public.progress_measurements where client_id in (select id from public.clients where email_normalized like 'p9-client-%')`;
    progressMeasurements = measurementRow?.count ?? 0;
  } finally {
    await db.end();
  }
  return {
    users: (users.users ?? []).filter((user) => user.email?.startsWith('p9-'))
      .length,
    profiles: profiles?.length ?? 0,
    workspaces: workspaces?.length ?? 0,
    memberships,
    packages: await countForWorkspaces('packages'),
    offers: await countForWorkspaces('package_offers'),
    versions: await countForWorkspaces('package_versions'),
    clients,
    plans,
    subscriptions,
    payments,
    forms,
    assignments,
    draftAnswers,
    progressMeasurements,
  };
}

// This test resets its selected local stack four times. CI shares Stack A across
// integration shards, so run this destructive loader check only on owned Stack C.
describe.skipIf(process.env.LIFTER_SUPABASE_STACK?.toUpperCase() !== 'C')(
  'P9 T007 synthetic datasets on Stack C',
  () => {
    it('loads all four states in order, idempotently, with documented counts', async () => {
      for (const state of ['empty', 'sparse', 'full', 'overflow'] as const) {
        let first: Awaited<ReturnType<typeof seedDataset>>;
        let firstCounts: Awaited<ReturnType<typeof counts>>;
        let secondCounts: Awaited<ReturnType<typeof counts>>;
        let phase = 'first seed';
        try {
          first = await seedDataset({
            stack: 'C',
            state,
            reset: true,
            includeReader: true,
            adminClient: admin(),
            authClientFactory: anonClient,
          });
          phase = 'first count';
          firstCounts = await counts(first.reader);
          phase = 'repeat seed';
          const second = await seedDataset({
            stack: 'C',
            state,
            reset: false,
            includeReader: true,
            adminClient: admin(),
            authClientFactory: anonClient,
          });
          phase = 'repeat count';
          secondCounts = await counts(second.reader);
        } catch (error) {
          const details =
            error instanceof Error
              ? `${error.name}: ${error.message}${'code' in error ? ` [${String(error.code)}]` : ''}`
              : JSON.stringify(error);
          throw new Error(`State ${state}, ${phase}: ${details}`);
        }
        expect(first.workspaces, `${state} seed workspaces`).toBe(
          expected[state].workspaces,
        );
        expect(first.packages).toBe(expected[state].packages);
        expect(first.offers).toBe(expected[state].offers);
        expect(first.versions).toBe(expected[state].versions);
        expect(first.clients).toBe(expected[state].clients);
        expect(first.plans).toBe(expected[state].plans);
        expect(first.payments).toBe(expected[state].payments);
        expect(secondCounts, `${state} repeat counts`).toEqual(expected[state]);
        expect(firstCounts, `${state} initial counts`).toEqual(expected[state]);
        expect(secondCounts, `${state} idempotence`).toEqual(firstCounts);
      }
    }, 480_000);
  },
);
