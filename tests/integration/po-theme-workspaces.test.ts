import { expect, it } from 'vitest';
import {
  anonClient,
  admin,
  createStaff,
  sql,
  twoWorkspaceFixture,
} from './harness';
import { clientContext, pending } from './client-accounts-fixture';
import { randomUUID } from 'node:crypto';

const theme = {
  preset_id: 'nile',
  color: '#0F766E',
  corner_style: 'soft',
  background_tone: 'warm',
};

it('saves, publishes, scopes reads, resets, and denies non-PO theme writes', async () => {
  const f = await twoWorkspaceFixture();
  const saved = await f.po.client.rpc('po_theme_draft_save', {
    workspace_id: f.wsA.id,
    expected_revision: 0,
    ...theme,
  });
  expect(saved.error).toBeNull();
  expect(saved.data).toBe(1);

  const stale = await f.po.client.rpc('po_theme_draft_save', {
    workspace_id: f.wsA.id,
    expected_revision: 0,
    ...theme,
  });
  expect(stale.error?.code).toBe('40001');

  const published = await f.po.client.rpc('po_theme_publish', {
    workspace_id: f.wsA.id,
    expected_revision: 1,
  });
  expect(published.error).toBeNull();

  const memberRead = await f.woA.client.rpc('workspace_theme_current_read', {
    workspace_id: f.wsA.id,
  });
  expect(memberRead.error).toBeNull();
  expect(memberRead.data).toMatchObject({
    published: true,
    presetId: 'nile',
    color: '#0F766E',
    cornerStyle: 'soft',
    backgroundTone: 'warm',
  });
  const foreignRead = await f.trainerB.client.rpc(
    'workspace_theme_current_read',
    {
      workspace_id: f.wsA.id,
    },
  );
  expect(foreignRead.error).toBeNull();
  expect(foreignRead.data).toEqual({ status: 'not_permitted' });

  const clientContextFixture = await clientContext();
  const email = `pb9-theme-client-${randomUUID()}@example.test`;
  const password = `PB9-${randomUUID()}!`;
  const created = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  expect(created.error).toBeNull();
  expect(created.data.user).toBeTruthy();
  const db = sql();
  const clientRow = await db.begin(async (tx) => {
    const row = await pending(
      tx,
      clientContextFixture,
      {},
      created.data.user!.id,
    );
    await tx`set local session_replication_role = replica`;
    await tx`update public.clients set approval_state='approved' where id=${row.id}`;
    await tx`set local session_replication_role = origin`;
    return row;
  });
  const signedInClient = anonClient();
  const signedIn = await signedInClient.auth.signInWithPassword({
    email,
    password,
  });
  expect(signedIn.error).toBeNull();
  const clientRead = await signedInClient.rpc('workspace_theme_current_read', {
    workspace_id: clientContextFixture.p.offer.workspace_id,
  });
  expect(clientRead.error).toBeNull();
  expect(clientRead.data).toMatchObject({
    published: false,
    presetId: 'lifter',
  });
  expect(clientRow.auth_user_id).toBe(created.data.user!.id);
  await db.end();
  await signedInClient.auth.signOut();

  const signedOutRead = await anonClient().rpc('workspace_theme_current_read', {
    workspace_id: f.wsA.id,
  });
  expect(signedOutRead.error?.code).toBe('42501');

  const clientIdentity = await createStaff(null, 'pb6-theme-client');
  for (const actor of [
    f.woA,
    f.trainerA,
    f.salesA,
    clientIdentity,
    { client: anonClient() },
  ]) {
    const denied = await actor.client.rpc('po_theme_reset', {
      workspace_id: f.wsA.id,
    });
    expect(denied.error?.code).toBe('42501');
  }

  const reset = await f.po.client.rpc('po_theme_reset', {
    workspace_id: f.wsA.id,
  });
  expect(reset.error).toBeNull();
  const defaultTheme = await f.woA.client.rpc('workspace_theme_current_read', {
    workspace_id: f.wsA.id,
  });
  expect(defaultTheme.data).toMatchObject({
    published: true,
    presetId: 'lifter',
    color: '#0071E3',
    cornerStyle: 'standard',
    backgroundTone: 'neutral',
  });
});
