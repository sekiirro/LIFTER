import { afterAll, expect, it } from 'vitest';
import {
  admin,
  anonClient,
  createStaff,
  sql,
  twoWorkspaceFixture,
} from './harness';

const db = sql();
afterAll(() => db.end());

it('reads capacity for the PO and denies non-PO actors', async () => {
  const f = await twoWorkspaceFixture();
  const result = await f.po.client.rpc('po_workspace_capacity', {
    p_workspace_id: f.wsA.id,
  });
  expect(result.error).toBeNull();
  expect(
    (result.data as { seats: { kind: string; used: number }[] }).seats,
  ).toMatchObject([
    { kind: 'clients' },
    { kind: 'trainers', used: 1 },
    { kind: 'sales', used: 1 },
  ]);
  for (const actor of [
    f.woA,
    f.trainerA,
    await createStaff(null, 'pb4-client-role'),
    { client: anonClient() },
  ]) {
    const denied = await actor.client.rpc('po_workspace_capacity', {
      p_workspace_id: f.wsA.id,
    });
    expect(denied.error).not.toBeNull();
  }
});

it('serializes two simultaneous trainer additions at limit minus one', async () => {
  const f = await twoWorkspaceFixture();
  const newcomer = await createStaff('trainer', 'pb4-capacity-concurrent');
  const set = await f.po.client.rpc('po_set_workspace_limits', {
    p_workspace_id: f.wsA.id,
    p_max_clients: null,
    p_max_trainers: 2,
    p_max_sales: null,
  });
  expect(set.error).toBeNull();
  const contenders = [f.trainerB, newcomer];
  const results = await Promise.all(
    contenders.map((staff) =>
      admin().from('workspace_memberships').insert({
        workspace_id: f.wsA.id,
        user_id: staff.userId,
        granted_by: f.po.userId,
      }),
    ),
  );
  expect(results.filter((result) => !result.error)).toHaveLength(1);
  expect(
    results.filter((result) =>
      result.error?.message.includes('capacity_reached'),
    ),
  ).toHaveLength(1);
  const rows = await db<{ count: number }[]>`
    select count(*)::int as count from public.workspace_memberships m join public.staff_profiles p using(user_id)
    where m.workspace_id=${f.wsA.id} and m.revoked_at is null and p.role='trainer'
  `;
  expect(rows[0]?.count).toBe(2);
  const lowered = await f.po.client.rpc('po_set_workspace_limits', {
    p_workspace_id: f.wsA.id,
    p_max_clients: null,
    p_max_trainers: 1,
    p_max_sales: null,
  });
  expect(lowered.error).toBeNull();
  const capacity = await f.po.client.rpc('po_workspace_capacity', {
    p_workspace_id: f.wsA.id,
  });
  expect(
    (
      capacity.data as {
        seats: { kind: string; used: number; limit: number | null }[];
      }
    ).seats,
  ).toContainEqual({ kind: 'trainers', used: 2, limit: 1 });
  expect(
    await db`select 1 from public.workspace_memberships where workspace_id=${f.wsA.id} and revoked_at is null`,
  ).toHaveLength(4);
  const blocked = await admin()
    .from('workspace_memberships')
    .insert({
      workspace_id: f.wsA.id,
      user_id: (await createStaff('trainer', 'pb4-capacity-over')).userId,
      granted_by: f.po.userId,
    });
  expect(blocked.error?.message).toContain('capacity_reached');
});
