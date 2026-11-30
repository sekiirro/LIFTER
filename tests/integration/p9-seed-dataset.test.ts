import { describe, expect, it } from 'vitest';
import { admin, anonClient, sql } from './harness';
import { seedDataset } from '../../scripts/p9/seed-dataset.mjs';
import { loadActorRows } from '../../lib/auth/actor';

const expected = {
  empty: {
    users: 5,
    profiles: 4,
    workspaces: 0,
    memberships: 0,
    packages: 0,
    offers: 0,
    versions: 0,
    exercises: 0,
    variations: 0,
    clients: 0,
    plans: 0,
    subscriptions: 0,
    payments: 0,
    forms: 0,
    assignments: 0,
    draftAnswers: 0,
    progressMeasurements: 0,
    approvalStatuses: { 'pending-approval': 0, approved: 0, rejected: 0 },
    subscriptionStatuses: {
      active: 0,
      expiring: 0,
      expired: 0,
      unpaid: 0,
      overdue: 0,
    },
    submittedCheckins: 0,
    awaitingCheckinReview: 0,
    reviewedCheckins: 0,
    payrollSalaries: 0,
    payrollSnapshots: 0,
    payrollApprovals: 0,
    qualityRows: 0,
  },
  sparse: {
    users: 6,
    profiles: 4,
    workspaces: 1,
    memberships: 3,
    packages: 1,
    offers: 1,
    versions: 1,
    exercises: 1,
    variations: 1,
    clients: 1,
    plans: 1,
    subscriptions: 1,
    payments: 1,
    forms: 2,
    assignments: 2,
    draftAnswers: 2,
    progressMeasurements: 2,
    approvalStatuses: { 'pending-approval': 0, approved: 1, rejected: 0 },
    subscriptionStatuses: {
      active: 1,
      expiring: 0,
      expired: 0,
      unpaid: 0,
      overdue: 0,
    },
    submittedCheckins: 1,
    awaitingCheckinReview: 1,
    reviewedCheckins: 0,
    payrollSalaries: 0,
    payrollSnapshots: 0,
    payrollApprovals: 0,
    qualityRows: 0,
  },
  full: {
    users: 18,
    profiles: 5,
    workspaces: 2,
    memberships: 5,
    packages: 8,
    offers: 16,
    versions: 16,
    exercises: 1,
    variations: 2,
    clients: 12,
    plans: 7,
    subscriptions: 9,
    payments: 9,
    forms: 4,
    assignments: 16,
    draftAnswers: 9,
    progressMeasurements: 10,
    approvalStatuses: { 'pending-approval': 2, approved: 9, rejected: 1 },
    subscriptionStatuses: {
      active: 5,
      expiring: 2,
      expired: 2,
      unpaid: 1,
      overdue: 1,
    },
    submittedCheckins: 3,
    awaitingCheckinReview: 2,
    reviewedCheckins: 1,
    payrollSalaries: 3,
    payrollSnapshots: 3,
    payrollApprovals: 3,
    qualityRows: 2,
  },
  overflow: {
    users: 256,
    profiles: 5,
    workspaces: 1,
    memberships: 4,
    packages: 4,
    offers: 12,
    versions: 12,
    exercises: 51,
    variations: 51,
    clients: 250,
    plans: 119,
    subscriptions: 184,
    payments: 184,
    forms: 2,
    assignments: 303,
    draftAnswers: 252,
    progressMeasurements: 238,
    approvalStatuses: { 'pending-approval': 46, approved: 184, rejected: 20 },
    subscriptionStatuses: {
      active: 85,
      expiring: 34,
      expired: 65,
      unpaid: 17,
      overdue: 17,
    },
    submittedCheckins: 119,
    awaitingCheckinReview: 102,
    reviewedCheckins: 17,
    payrollSalaries: 3,
    payrollSnapshots: 3,
    payrollApprovals: 3,
    qualityRows: 1,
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
  let exercises: number;
  let variations: number;
  let progressMeasurements: number;
  let assignments: number;
  let draftAnswers: number;
  let approvalStatuses: {
    'pending-approval': number;
    approved: number;
    rejected: number;
  };
  let subscriptionStatuses: {
    active: number;
    expiring: number;
    expired: number;
    unpaid: number;
    overdue: number;
  };
  let submittedCheckins: number;
  let reviewedCheckins: number;
  let payrollSalaries: number;
  let payrollSnapshots: number;
  let payrollApprovals: number;
  let qualityRows: number;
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
    const [exerciseRow] = await db`
      select count(*)::integer as count from public.exercises e
      join public.exercise_versions v on v.exercise_id=e.id and v.version=e.current_version
      where v.payload->>'name_en' like 'P9 Dataset Exercise %'`;
    exercises = exerciseRow?.count ?? 0;
    const [variationRow] = await db`
      select count(*)::integer as count from public.exercise_overrides
      where workspace_id in (select id from public.workspaces where slug like 'p9-dataset-%')`;
    variations = variationRow?.count ?? 0;
    const [measurementRow] =
      await db`select count(*)::integer as count from public.progress_measurements where client_id in (select id from public.clients where email_normalized like 'p9-client-%')`;
    progressMeasurements = measurementRow?.count ?? 0;
    const [approvalRow] = await db`
      select count(*) filter(where approval_state='pending-approval')::integer as pending,
        count(*) filter(where approval_state='approved')::integer as approved,
        count(*) filter(where approval_state='rejected')::integer as rejected
      from public.clients where email_normalized like 'p9-client-%'`;
    const [subscriptionStatusRow] = await db`
      with rows as (
        select s.id, s.workspace_id, s.client_id,
          ((a.activated_at at time zone 'Africa/Cairo')::date + s.duration_days) as expires_on
        from public.subscriptions s
        join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
        join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
        where c.email_normalized like 'p9-client-%'
      ), installments as (
        select i.id, i.workspace_id, i.subscription_id,
          ((a.activated_at at time zone 'Africa/Cairo')::date + i.issued_day_offset) as due_on,
          latest.kind as latest_kind
        from public.subscription_installments i
        join public.subscriptions s on s.workspace_id=i.workspace_id and s.id=i.subscription_id
        join public.clients c on c.workspace_id=s.workspace_id and c.id=s.client_id
        join public.subscription_activations a on a.workspace_id=s.workspace_id and a.subscription_id=s.id
        left join lateral (select e.kind from public.payment_events e where e.workspace_id=i.workspace_id and e.obligation_id=i.id order by e.revision desc limit 1) latest on true
        where c.email_normalized like 'p9-client-%'
      )
      select count(*) filter(where expires_on > (clock_timestamp() at time zone 'Africa/Cairo')::date + 7)::integer as active,
        count(*) filter(where expires_on between (clock_timestamp() at time zone 'Africa/Cairo')::date and (clock_timestamp() at time zone 'Africa/Cairo')::date + 7)::integer as expiring,
        count(*) filter(where expires_on < (clock_timestamp() at time zone 'Africa/Cairo')::date)::integer as expired,
        (select count(*) filter(where latest_kind is null and due_on >= (clock_timestamp() at time zone 'Africa/Cairo')::date)::integer from installments) as unpaid,
        (select count(*) filter(where latest_kind is null and due_on < (clock_timestamp() at time zone 'Africa/Cairo')::date)::integer from installments) as overdue
      from rows`;
    const [submissionRow] = await db`
      select count(*)::integer as count from app_private.form_submissions s
      join public.form_assignments a on a.workspace_id=s.workspace_id and a.id=s.assignment_id
      join public.forms f on f.workspace_id=a.workspace_id and f.id=a.form_id
      join public.clients c on c.workspace_id=a.workspace_id and c.id=a.client_id
      join app_private.form_assignment_policies p on p.workspace_id=f.workspace_id and p.form_id=f.id and p.trigger_kind='weekly_checkin'
      where c.email_normalized like 'p9-client-%'`;
    const [reviewRow] = await db`
      select count(*)::integer as count from app_private.workforce_checkin_transitions t
      join public.form_assignments a on a.workspace_id=t.workspace_id and a.id=t.assignment_id
      join public.clients c on c.workspace_id=a.workspace_id and c.id=a.client_id
      where c.email_normalized like 'p9-client-%' and t.status='Followed Up'`;
    const [payrollSalaryRow] = await db`
      select count(*)::integer as count from public.p7_salary_revisions`;
    const [payrollSnapshotRow] = await db`
      select count(*)::integer as count from public.p7_payroll_snapshots`;
    const [payrollApprovalRow] = await db`
      select count(*)::integer as count from public.p7_payroll_approvals`;
    const [qualityRow] = await db`
      select count(*)::integer as count from public.p7_monthly_quality_revisions
      where workspace_id in (select id from public.workspaces where slug like 'p9-dataset-%')`;
    const [oldDateRow] = await db`
      select count(*)::integer as count from (
        select created_at::date as d from public.clients where email_normalized like 'p9-client-%'
        union all select collected_on from public.payment_events where subscription_id in (select id from public.subscriptions where client_id in (select id from public.clients where email_normalized like 'p9-client-%'))
        union all select effective_on from public.payment_events where subscription_id in (select id from public.subscriptions where client_id in (select id from public.clients where email_normalized like 'p9-client-%'))
        union all select activated_at::date from public.subscription_activations where subscription_id in (select id from public.subscriptions where client_id in (select id from public.clients where email_normalized like 'p9-client-%'))
        union all select submitted_at::date from app_private.form_submissions where assignment_id in (select id from public.form_assignments where client_id in (select id from public.clients where email_normalized like 'p9-client-%'))
      ) dates where d < (clock_timestamp() at time zone 'Africa/Cairo')::date - 400`;
    if (oldDateRow && oldDateRow.count > 0)
      throw new Error(
        `Found ${oldDateRow.count} synthetic dates older than load date minus 400 days`,
      );
    if (!approvalRow || !subscriptionStatusRow)
      throw new Error('Status aggregate queries returned no rows');
    approvalStatuses = {
      'pending-approval': approvalRow.pending,
      approved: approvalRow.approved,
      rejected: approvalRow.rejected,
    };
    subscriptionStatuses = {
      active: subscriptionStatusRow.active,
      expiring: subscriptionStatusRow.expiring,
      expired: subscriptionStatusRow.expired,
      unpaid: subscriptionStatusRow.unpaid,
      overdue: subscriptionStatusRow.overdue,
    };
    submittedCheckins = submissionRow?.count ?? 0;
    reviewedCheckins = reviewRow?.count ?? 0;
    payrollSalaries = payrollSalaryRow?.count ?? 0;
    payrollSnapshots = payrollSnapshotRow?.count ?? 0;
    payrollApprovals = payrollApprovalRow?.count ?? 0;
    qualityRows = qualityRow?.count ?? 0;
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
    exercises,
    variations,
    assignments,
    draftAnswers,
    progressMeasurements,
    approvalStatuses,
    subscriptionStatuses,
    submittedCheckins,
    awaitingCheckinReview: submittedCheckins - reviewedCheckins,
    reviewedCheckins,
    payrollSalaries,
    payrollSnapshots,
    payrollApprovals,
    qualityRows,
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
        expect(first.exercises).toBe(expected[state].exercises);
        expect(first.variations).toBe(expected[state].variations);
        expect(first.clients).toBe(expected[state].clients);
        expect(first.plans).toBe(expected[state].plans);
        expect(first.payments).toBe(expected[state].payments);
        if (state === 'empty') {
          const elevated = admin();
          const { data: authUsers, error: listError } =
            await elevated.auth.admin.listUsers({ page: 1, perPage: 1000 });
          if (listError) throw listError;
          const staffRoleMap = {
            'p9-owner-': 'platform_owner',
            'p9-workspace-owner-': 'workspace_owner',
            'p9-trainer-': 'trainer',
            'p9-sales-': 'sales',
          } as const;
          for (const [prefix, expectedRole] of Object.entries(staffRoleMap)) {
            const user = (authUsers?.users ?? []).find((u) =>
              u.email?.includes(prefix),
            );
            expect(
              user,
              `user with email matching ${prefix} exists`,
            ).toBeDefined();
            const actor = await loadActorRows(elevated, user!.id);
            expect(actor?.role, `role for ${prefix}`).toBe(expectedRole);
            expect(
              actor?.activeWorkspaceIds,
              `active workspaces for ${prefix} in empty state`,
            ).toEqual([]);
          }
        }
        expect(secondCounts, `${state} repeat counts`).toEqual(expected[state]);
        expect(firstCounts, `${state} initial counts`).toEqual(expected[state]);
        expect(secondCounts, `${state} idempotence`).toEqual(firstCounts);
      }
    }, 900_000);
  },
);
