import { randomInt, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { clientContext } from './registration-approval-operations-fixture';
import {
  call,
  request,
  sql,
  state,
  type Context,
  type Target,
} from './registration-approval-operations-fixture';
import { approver } from './registration-approval-operations-fixture';

const db = sql();
let f: Context;
beforeAll(async () => {
  f = await clientContext();
});
afterAll(() => db.end());

async function manualClient(): Promise<Target> {
  const email = `f01006-${randomUUID()}@example.test`;
  const phone = `+2010${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
  const result = await f.actors.woA.client.rpc('manual_client_create', {
    request: {
      workspace_id: f.wsA.id,
      package_version_id: f.p.versionId,
      fields: {
        name: 'F01-006 synthetic client',
        date_of_birth: '1990-04-12',
        username: `f01006_${randomUUID().replaceAll('-', '').slice(0, 12)}`,
        telegram_username: '',
        email,
        phone,
        password: 'Manual9!SyntheticPassword',
      },
      installments: [
        { seq: 1, amount_minor: '400', due_offset_days: 0 },
        { seq: 2, amount_minor: '800', due_offset_days: 30 },
      ],
    },
  });
  expect(result.error).toBeNull();
  expect(result.data).toMatchObject({ status: 'ok' });
  const clientId = (result.data as { client_id: string }).client_id;
  return {
    id: clientId,
    userId: '',
    link: '',
    rows: [{ seq: 1, amount_minor: '400', due_offset_days: 0 }],
  };
}

async function rejectTarget(target: Target) {
  expect(
    (await call(f.actors.woA.client, 'reject', request(f, target, 'reject')))
      .status,
  ).toBe('ok');
  expect(await state(db, target)).toMatchObject({
    approval_state: 'rejected',
    decisions: 1,
    audits: 1,
  });
}

it('F01-006 authorized PO and workspace owners can reconsider another creator’s manual registration; other roles cannot', async () => {
  const poTarget = await manualClient();
  await rejectTarget(poTarget);
  expect(
    (await call(f.po.client, 'reconsider', request(f, poTarget, 'reconsider')))
      .status,
  ).toBe('ok');
  expect(await state(db, poTarget)).toMatchObject({
    approval_state: 'approved',
    subscriptions: 1,
    payments: 1,
    decisions: 2,
    audits: 3,
  });
  const [poAudit] =
    await db`select count(*)::int as n from public.audit_events where target_id=${poTarget.id} and action='client.reconsidered'`;
  expect(poAudit?.n).toBe(1);

  const woTarget = await manualClient();
  await rejectTarget(woTarget);
  const secondWo = await approver(f);
  await db`select set_config('request.jwt.claims',${JSON.stringify({ sub: secondWo.userId, role: 'authenticated' })},false)`;
  const [authz] = await db`
    select s.role::text as role, m.revoked_at is null as active_membership,
      app_private.role_has_capability(s.role,'approve_registration') as capability,
      app_private.has_workspace_access(${f.wsA.id},'approve_registration') as workspace_access,
      app_private.f12_actor_allowed(${f.wsA.id},'approve_registration',false) as f12_allowed
    from public.staff_profiles s join public.workspace_memberships m on m.user_id=s.user_id
    where s.user_id=${secondWo.userId} and m.workspace_id=${f.wsA.id}`;
  expect(authz).toEqual({
    role: 'workspace_owner',
    active_membership: true,
    capability: true,
    workspace_access: true,
    f12_allowed: true,
  });
  for (const role of ['woB', 'trainerA', 'salesA'] as const) {
    expect(
      await call(
        f.actors[role].client,
        'reconsider',
        request(f, woTarget, 'reconsider'),
      ),
    ).toEqual({ status: 'not_permitted' });
  }
  expect(await state(db, woTarget)).toMatchObject({
    approval_state: 'rejected',
    subscriptions: 0,
    decisions: 1,
    audits: 1,
  });
  expect(
    (
      await call(
        secondWo.client,
        'reconsider',
        request(f, woTarget, 'reconsider'),
      )
    ).status,
  ).toBe('ok');
  expect(await state(db, woTarget)).toMatchObject({
    approval_state: 'approved',
    subscriptions: 1,
    decisions: 2,
    audits: 3,
  });
});
