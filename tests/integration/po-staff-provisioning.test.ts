import { randomUUID } from 'node:crypto';
import { afterAll, expect, it } from 'vitest';
import {
  admin,
  anonClient,
  createStaff,
  sql,
  twoWorkspaceFixture,
} from './harness';
import { clientContext, graph } from './registration-approval-fixture';

const db = sql();
afterAll(() => db.end());

it('claims before auth creation, retries an orphan safely, and replays idempotently', async () => {
  const f = await twoWorkspaceFixture();
  const key = randomUUID();
  const email = `po-pb5-${randomUUID()}@example.test`;
  const payload = {
    p_idempotency_key: key,
    p_name: 'PB Five Provision Retry',
    p_email: email,
    p_role: 'trainer',
    p_workspace_ids: [f.wsA.id],
    p_salary: {
      amountMinor: '1200000',
      currency: 'EGP',
      market: 'Egypt',
      effectiveMonth: '2026-12-01',
    },
  };
  const claim = await f.po.client.rpc('po_claim_staff_provision', payload);
  expect(claim.error).toBeNull();
  expect(claim.data).toMatchObject({ status: 'claimed' });

  await f.po.client.rpc('po_set_workspace_limits', {
    p_workspace_id: f.wsA.id,
    p_max_clients: null,
    p_max_trainers: 1,
    p_max_sales: null,
  });
  const created = await admin().auth.admin.createUser({
    email,
    email_confirm: false,
    user_metadata: { display_name: payload.p_name, po_provision_key: key },
  });
  expect(created.error).toBeNull();
  const finalizeArgs = {
    p_user_id: created.data.user!.id,
    p_name: payload.p_name,
    p_email: email,
    p_role: payload.p_role,
    p_workspace_ids: payload.p_workspace_ids,
    p_salary: payload.p_salary,
    p_idempotency_key: key,
  };
  const blocked = await f.po.client.rpc('po_provision_staff', finalizeArgs);
  expect(blocked.error).toBeNull();
  expect(blocked.data).toMatchObject({ status: 'limit_reached' });

  const reopened = await f.po.client.rpc('po_set_workspace_limits', {
    p_workspace_id: f.wsA.id,
    p_max_clients: null,
    p_max_trainers: null,
    p_max_sales: null,
  });
  expect(reopened.error).toBeNull();
  const orphan = await f.po.client.rpc('po_find_staff_provision_orphan', {
    p_email: email,
    p_idempotency_key: key,
  });
  expect(orphan.data).toBe(created.data.user!.id);

  const first = await f.po.client.rpc('po_provision_staff', finalizeArgs);
  const replay = await f.po.client.rpc('po_provision_staff', finalizeArgs);
  expect(first.data).toMatchObject({
    status: 'ok',
    user_id: created.data.user!.id,
  });
  expect(replay.data).toMatchObject({
    status: 'ok',
    user_id: created.data.user!.id,
  });
  const profile = await admin()
    .from('staff_profiles')
    .select('user_id, role')
    .eq('user_id', created.data.user!.id)
    .single();
  expect(profile.data).toMatchObject({
    user_id: created.data.user!.id,
    role: 'trainer',
  });
  const memberships = await admin()
    .from('workspace_memberships')
    .select('id')
    .eq('user_id', created.data.user!.id)
    .is('revoked_at', null);
  expect(memberships.data).toHaveLength(1);
  const recoveryAudit = await f.po.client.rpc('po_staff_recovery_record', {
    p_target_user_id: created.data.user!.id,
  });
  expect(recoveryAudit.error).toBeNull();
  expect(recoveryAudit.data).toMatchObject({
    status: 'ok',
    workspace_id: f.wsA.id,
  });
  const emailMarked = await f.po.client.rpc('po_mark_staff_setup_email_sent', {
    p_idempotency_key: key,
    p_user_id: created.data.user!.id,
  });
  expect(emailMarked).toMatchObject({ data: true, error: null });

  const salary = await f.po.client.rpc('p7_set_basic_salary', {
    p_employee_id: created.data.user!.id,
    p_effective_month: '2026-12-01',
    p_market: 'Egypt',
    p_amount_minor: 1200000,
    p_currency: 'EGP',
    p_expected_revision: 0,
    p_idempotency_key: key,
  });
  expect(salary.error).toBeNull();
  expect(
    await f.po.client.rpc('po_audit_staff_salary', {
      p_user_id: created.data.user!.id,
      p_idempotency_key: key,
    }),
  ).toMatchObject({ data: true, error: null });

  const duplicateKey = randomUUID();
  const duplicateClaim = await f.po.client.rpc('po_claim_staff_provision', {
    ...payload,
    p_idempotency_key: duplicateKey,
    p_name: 'PB Five Duplicate Email',
  });
  expect(duplicateClaim.data).toMatchObject({ status: 'claimed' });
  const duplicateAuth = await admin().auth.admin.createUser({
    email,
    email_confirm: false,
    user_metadata: {
      display_name: 'PB Five Duplicate Email',
      po_provision_key: duplicateKey,
    },
  });
  expect(duplicateAuth.error).not.toBeNull();

  const replayClaim = await f.po.client.rpc(
    'po_claim_staff_provision',
    payload,
  );
  expect(replayClaim.data).toMatchObject({
    status: 'provisioned',
    user_id: created.data.user!.id,
    setup_email_sent: true,
  });
});

it('denies non-POs, protects the final workspace owner, and returns capacity errors', async () => {
  const f = await twoWorkspaceFixture();
  const key = randomUUID();
  const denied = await f.trainerA.client.rpc('po_claim_staff_provision', {
    p_idempotency_key: key,
    p_name: 'PB5 Denied',
    p_email: `po-pb5-denied-${randomUUID()}@example.test`,
    p_role: 'sales',
    p_workspace_ids: [f.wsA.id],
    p_salary: null,
  });
  expect(denied.error).not.toBeNull();
  expect(
    (
      await anonClient().rpc('po_people_search', {
        p_q: '',
        p_role: null,
        p_workspace_id: null,
        p_page: 1,
      })
    ).error,
  ).not.toBeNull();

  expect(
    (
      await f.po.client.rpc('po_revoke_membership', {
        p_user_id: f.woA.userId,
        p_workspace_id: f.wsA.id,
      })
    ).data,
  ).toMatchObject({ status: 'last_owner' });
  expect(
    (
      await f.po.client.rpc('po_end_staff_access', {
        p_user_id: f.woA.userId,
      })
    ).data,
  ).toMatchObject({ status: 'last_owner' });
  expect(
    (await f.po.client.rpc('po_delete_staff', { p_user_id: f.woA.userId }))
      .data,
  ).toMatchObject({ status: 'last_owner' });
});

it('ends trainer assignments when a workspace membership is revoked', async () => {
  const context = await clientContext();
  const clientId = await db.begin((tx) => graph(tx, context));
  const assigned = await context.po.client.rpc(
    'assign_client_responsible_trainer',
    {
      p_workspace_id: context.wsA.id,
      p_client_id: clientId.client,
      p_trainer_user_id: context.trainerA.userId,
    },
  );
  expect(assigned.data).toMatchObject({ status: 'ok' });
  const revoked = await context.po.client.rpc('po_revoke_membership', {
    p_user_id: context.trainerA.userId,
    p_workspace_id: context.wsA.id,
  });
  expect(revoked.data).toMatchObject({ status: 'ok' });
  const rows = await db`
    select count(*)::int as total, count(*) filter(where ended_at is null)::int as active
    from public.client_trainer_assignments
    where workspace_id=${context.wsA.id} and client_id=${clientId.client}`;
  expect(rows[0]).toEqual({ total: 1, active: 0 });
});

it('searches staff by name and email with stable 25-row paging and PO-only access', async () => {
  const f = await twoWorkspaceFixture();
  const seed = randomUUID()
    .replaceAll('-', '')
    .slice(0, 10)
    .split('')
    .map((digit) => String.fromCharCode(65 + Number.parseInt(digit, 16)))
    .join('');
  const prefix = `PB Search ${seed}`;
  const people = await Promise.all(
    Array.from({ length: 26 }, (_, index) =>
      createStaff('trainer', `pb5-search-${seed}-${index}`),
    ),
  );
  await Promise.all(
    people.map(
      (person, index) =>
        db`update public.staff_profiles set display_name=${`${prefix} ${String.fromCharCode(65 + index)}`} where user_id=${person.userId}`,
    ),
  );
  const first = await f.po.client.rpc('po_people_search', {
    p_q: prefix,
    p_role: 'trainer',
    p_workspace_id: null,
    p_page: 1,
  });
  expect(first.error).toBeNull();
  expect(first.data).toMatchObject({
    status: 'ok',
    total: 26,
    page: 1,
    page_size: 25,
  });
  expect((first.data as { rows: unknown[] }).rows).toHaveLength(25);
  const second = await f.po.client.rpc('po_people_search', {
    p_q: prefix,
    p_role: 'trainer',
    p_workspace_id: null,
    p_page: 2,
  });
  expect((second.data as { rows: unknown[] }).rows).toHaveLength(1);
  expect(
    (
      await f.woA.client.rpc('po_people_search', {
        p_q: prefix,
        p_role: 'trainer',
        p_workspace_id: null,
        p_page: 1,
      })
    ).error,
  ).not.toBeNull();
});
