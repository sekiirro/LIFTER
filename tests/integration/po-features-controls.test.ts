import { afterAll, afterEach, expect, it } from 'vitest';
import { anonClient, createStaff, sql, twoWorkspaceFixture } from './harness';

const db = sql();
let fixtureWorkspaceId: string | null = null;
afterAll(() => db.end());
afterEach(async () => {
  if (!fixtureWorkspaceId) return;
  await db`
    delete from public.workspace_features
    where workspace_id = ${fixtureWorkspaceId}
      and feature_id in ('registration_links', 'installments', 'leaderboard')
  `;
  fixtureWorkspaceId = null;
});

it('propagates dependencies server-side and denies non-PO feature changes', async () => {
  const f = await twoWorkspaceFixture();
  fixtureWorkspaceId = f.wsA.id;
  const saved = await f.po.client.rpc('po_set_workspace_feature', {
    p_workspace_id: f.wsA.id,
    p_feature_id: 'registration_links',
    p_enabled: false,
  });
  expect(saved.error).toBeNull();
  const read = await f.po.client.rpc('po_workspace_features_read', {
    p_workspace_id: f.wsA.id,
  });
  expect(
    (read.data as { features: Record<string, boolean> }).features,
  ).toMatchObject({
    registration_links: false,
    installments: false,
    freezes: true,
  });
  for (const actor of [
    f.woA,
    f.trainerA,
    await createStaff(null, 'pb4-feature-client'),
    { client: anonClient() },
  ]) {
    const denied = await actor.client.rpc('po_set_workspace_feature', {
      p_workspace_id: f.wsA.id,
      p_feature_id: 'leaderboard',
      p_enabled: false,
    });
    expect(denied.error).not.toBeNull();
  }
  const access = await db.begin(async (tx) => {
    await tx`set local role authenticated`;
    await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: f.woA.userId, role: 'authenticated' })}, true)`;
    const [row] =
      await tx`select app_private.has_workspace_access(${f.wsA.id}, 'generate_registration_link') as allowed`;
    return row!.allowed as boolean;
  });
  expect(access).toBe(false);
  const leaderboard = await f.po.client.rpc('po_set_workspace_feature', {
    p_workspace_id: f.wsA.id,
    p_feature_id: 'leaderboard',
    p_enabled: false,
  });
  expect(leaderboard.error).toBeNull();
  const hidden = await f.woA.client.rpc('workspace_leaderboard_read', {
    p_workspace_id: f.wsA.id,
  });
  expect(hidden.data).toMatchObject({ status: 'not_available' });
});
