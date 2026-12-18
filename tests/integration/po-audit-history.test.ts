import { expect, it } from 'vitest';
import { anonClient, createStaff, twoWorkspaceFixture } from './harness';

it('returns scoped, paged PO change history and denies non-PO actors', async () => {
  const f = await twoWorkspaceFixture();
  const changed = await f.po.client.rpc('po_set_workspace_limits', {
    p_workspace_id: f.wsA.id,
    p_max_clients: 25,
    p_max_trainers: null,
    p_max_sales: null,
  });
  expect(changed.error).toBeNull();
  const page = await f.po.client.rpc('po_workspace_audit_history', {
    p_workspace_id: f.wsA.id,
    p_before: null,
    p_before_id: null,
    p_limit: 10,
  });
  expect(page.error).toBeNull();
  expect(
    (page.data as { rows: { action: string; workspace_id: string }[] }).rows,
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        action: 'workspace_limits.changed',
        workspace_id: f.wsA.id,
      }),
    ]),
  );
  for (const actor of [
    f.woA,
    f.trainerA,
    await createStaff(null, 'pb4-audit-client'),
    { client: anonClient() },
  ]) {
    const denied = await actor.client.rpc('po_workspace_audit_history', {
      p_workspace_id: f.wsA.id,
      p_limit: 10,
    });
    expect(denied.error).not.toBeNull();
  }
});
