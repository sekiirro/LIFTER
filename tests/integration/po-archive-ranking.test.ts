import { afterAll, expect, it } from 'vitest';
import {
  call as approveRegistration,
  clientContext,
  registered,
  request as approvalRequest,
} from './registration-approval-operations-fixture';
import { sql } from './harness';

const db = sql();
afterAll(() => db.end());

it('hides archived workspaces from client rankings while retaining totals', async () => {
  const f = await clientContext();
  const client = await registered(f);
  const [clock] = await db`
    select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today
  `;
  const approved = await approveRegistration(
    f.po.client,
    'approve',
    approvalRequest(f, client, 'approve', { collected_on: clock!.today }),
  );
  expect(approved.status).toBe('ok');

  const before = await f.po.client.rpc('po_platform_client_counts', {
    p_month_start: null,
    p_workspace_limit: 100,
    p_workspace_id: f.wsA.id,
    p_expiring_hours: 336,
  });
  expect(before.error).toBeNull();
  expect(before.data?.workspaces).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ workspace_id: f.wsA.id }),
    ]),
  );

  const archived = await f.po.client.rpc('po_set_workspace_lifecycle', {
    p_workspace_id: f.wsA.id,
    p_action: 'archive',
  });
  expect(archived.data).toMatchObject({ status: 'ok' });

  const after = await f.po.client.rpc('po_platform_client_counts', {
    p_month_start: null,
    p_workspace_limit: 100,
    p_workspace_id: f.wsA.id,
    p_expiring_hours: 336,
  });
  expect(after.error).toBeNull();
  expect(after.data).toMatchObject({
    status: 'ok',
    workspace_total: 0,
    totals: before.data!.totals,
    workspaces: [],
  });
});
