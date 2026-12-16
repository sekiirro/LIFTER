import { afterAll, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { anonClient, createStaff, sql, twoWorkspaceFixture } from './harness';
import { loadActorRows } from '../../lib/auth/actor';
import {
  call as approveRegistration,
  clientContext,
  registered,
  request as approvalRequest,
} from './registration-approval-operations-fixture';

const db = sql();
afterAll(() => db.end());

it('previews an empty overage and denies each PB4b PO operation to non-PO actors', async () => {
  const f = await twoWorkspaceFixture();
  const preview = await f.po.client.rpc('po_preview_client_overage', {
    p_workspace_id: f.wsA.id,
    p_new_limit: 1,
  });
  expect(preview.error).toBeNull();
  expect(preview.data).toMatchObject({
    status: 'ok',
    overage: 0,
    selected_ids: [],
    shortfall: 0,
  });
  const confirm = await f.po.client.rpc('po_confirm_workspace_limits', {
    p_workspace_id: f.wsA.id,
    p_max_clients: 1,
    p_max_trainers: null,
    p_max_sales: null,
    p_reviewed_ids: [],
  });
  expect(confirm.data).toMatchObject({ status: 'ok', queued_deletions: 0 });
  const changed = await f.po.client.rpc('po_confirm_workspace_limits', {
    p_workspace_id: f.wsA.id,
    p_max_clients: 1,
    p_max_trainers: null,
    p_max_sales: null,
    p_reviewed_ids: [randomUUID()],
  });
  expect(changed.data).toMatchObject({ status: 'changed' });

  const actors = [
    f.woA,
    f.trainerA,
    await createStaff(null, 'pb4b-client'),
    { client: anonClient() },
  ];
  for (const actor of actors) {
    expect(
      (
        await actor.client.rpc('po_preview_client_overage', {
          p_workspace_id: f.wsA.id,
          p_new_limit: 1,
        })
      ).error,
    ).not.toBeNull();
    expect(
      (
        await actor.client.rpc('po_set_workspace_lifecycle', {
          p_workspace_id: f.wsA.id,
          p_action: 'suspend',
        })
      ).error,
    ).not.toBeNull();
    expect(
      (
        await actor.client.rpc('po_confirm_client_limit', {
          p_workspace_id: f.wsA.id,
          p_new_limit: 1,
          p_reviewed_ids: [],
        })
      ).error,
    ).not.toBeNull();
    expect(
      (
        await actor.client.rpc('po_confirm_workspace_limits', {
          p_workspace_id: f.wsA.id,
          p_max_clients: 1,
          p_max_trainers: null,
          p_max_sales: null,
          p_reviewed_ids: [],
        })
      ).error,
    ).not.toBeNull();
  }
});

it('suspension blocks workspace staff operations, reactivation restores them, and archive stays operational', async () => {
  const f = await twoWorkspaceFixture();
  const suspend = await f.po.client.rpc('po_set_workspace_lifecycle', {
    p_workspace_id: f.wsA.id,
    p_action: 'suspend',
  });
  expect(suspend.data).toMatchObject({ status: 'ok' });

  const actor = await loadActorRows(f.woA.client, f.woA.userId);
  expect(actor?.activeWorkspaceIds).not.toContain(f.wsA.id);
  expect(actor?.suspendedWorkspaceIds).toContain(f.wsA.id);
  const skippedNotice = await db<{ id: string }[]>`
    insert into app_private.staff_inbox_notices(workspace_id,recipient_user_id,notice_kind,source_key,source_revision)
    values (${f.wsA.id},${f.woA.userId},'subscription_expired',${randomUUID()},'2026-12-15') returning id
  `;
  expect(skippedNotice).toHaveLength(0);
  expect(
    (
      await f.woA.client.rpc('staff_client_directory', {
        p_workspace_id: f.wsA.id,
        p_limit: 10,
        p_offset: 0,
      })
    ).error,
  ).not.toBeNull();

  const reactivate = await f.po.client.rpc('po_set_workspace_lifecycle', {
    p_workspace_id: f.wsA.id,
    p_action: 'reactivate',
  });
  expect(reactivate.data).toMatchObject({ status: 'ok' });
  expect(
    (
      await f.woA.client.rpc('staff_client_directory', {
        p_workspace_id: f.wsA.id,
        p_limit: 10,
        p_offset: 0,
      })
    ).error,
  ).toBeNull();

  const archive = await f.po.client.rpc('po_set_workspace_lifecycle', {
    p_workspace_id: f.wsA.id,
    p_action: 'archive',
  });
  expect(archive.data).toMatchObject({ status: 'ok', suspended_at: null });
  expect(
    (
      await f.woA.client.rpc('staff_client_directory', {
        p_workspace_id: f.wsA.id,
        p_limit: 10,
        p_offset: 0,
      })
    ).error,
  ).toBeNull();

  const unarchive = await f.po.client.rpc('po_set_workspace_lifecycle', {
    p_workspace_id: f.wsA.id,
    p_action: 'unarchive',
  });
  expect(unarchive.data).toMatchObject({ status: 'ok', archived_at: null });
});

it('counts activated clients from the F22 subscription projection', async () => {
  const f = await clientContext();
  const [clock] = await db`
    select (clock_timestamp() at time zone 'Africa/Cairo')::date::text as today
  `;

  for (let index = 0; index < 2; index += 1) {
    const client = await registered(f);
    const approved = await approveRegistration(
      f.po.client,
      'approve',
      approvalRequest(f, client, 'approve', { collected_on: clock!.today }),
    );
    expect(approved.status).toBe('ok');
    const subscriptionId = approved.receipt?.subscription_id;
    expect(subscriptionId).toEqual(expect.any(String));
    await db`
      insert into public.subscription_activations(
        workspace_id, subscription_id, activated_at, delivery_event_id, activation_source
      ) values (
        ${f.wsA.id}, ${subscriptionId as string}, clock_timestamp(), ${randomUUID()}, 'po_override'
      )
    `;
  }

  const capacity = await f.po.client.rpc('po_workspace_capacity', {
    p_workspace_id: f.wsA.id,
  });
  expect(capacity.data).toMatchObject({
    seats: expect.arrayContaining([{ kind: 'clients', used: 2, limit: null }]),
  });
  const preview = await f.po.client.rpc('po_preview_client_overage', {
    p_workspace_id: f.wsA.id,
    p_new_limit: 1,
  });
  expect(preview.data).toMatchObject({
    status: 'ok',
    used: 2,
    overage: 1,
    selected_ids: [],
    shortfall: 1,
  });
});
