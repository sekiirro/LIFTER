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

it('publishes a look, scopes reads, puts it back, and denies everybody else', async () => {
  const f = await twoWorkspaceFixture();
  const change = (changes: object) =>
    f.po.client.rpc('po_workspace_look_change', {
      p_workspace_id: f.wsA.id,
      p_changes: changes,
      p_seen: {},
    });
  const published = await change({
    colour: '#0F766E',
    corners: 'soft',
    tone: 'warm',
  });
  expect(published.error).toBeNull();
  expect(published.data).toMatchObject({ status: 'ok' });
  // The writes this replaced would go around the one published look, so they are gone.
  expect(
    (
      await f.po.client.rpc('po_theme_publish', {
        workspace_id: f.wsA.id,
        expected_revision: 0,
      })
    ).error?.code,
  ).toBe('PGRST202');

  const memberRead = await f.woA.client.rpc('workspace_theme_current_read', {
    workspace_id: f.wsA.id,
  });
  expect(memberRead.error).toBeNull();
  expect(memberRead.data).toMatchObject({
    published: true,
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
  // The app never says which workspace: the database knows whose client is asking.
  const own = () => signedInClient.rpc('client_workspace_look_read');
  const home = clientContextFixture.p.offer.workspace_id;
  expect((await own()).data).toMatchObject({
    status: 'ok',
    workspaceId: home,
    cornerStyle: 'standard',
    backgroundTone: 'neutral',
    slots: [],
  });
  await f.po.client.rpc('po_workspace_look_change', {
    p_workspace_id: home,
    p_changes: { colour: '#7A3E9D', corners: 'tight', tone: 'cool' },
    p_seen: {},
  });
  expect((await own()).data).toMatchObject({
    workspaceId: home,
    color: '#7A3E9D',
    cornerStyle: 'tight',
    backgroundTone: 'cool',
  });
  for (const nobody of [f.woA, f.po])
    expect(
      (await nobody.client.rpc('client_workspace_look_read')).data,
    ).toEqual({ status: 'not_permitted' });
  await db.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`update public.clients set approval_state='rejected' where id=${clientRow.id}`;
  });
  expect((await own()).data).toEqual({ status: 'not_permitted' });
  expect(
    (await anonClient().rpc('client_workspace_look_read')).error?.code,
  ).toBe('42501');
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
    const denied = await actor.client.rpc('po_workspace_look_change', {
      p_workspace_id: f.wsA.id,
      p_changes: { colour: '#111111' },
      p_seen: {},
    });
    expect(denied.error?.code).toBe('42501');
  }

  const reset = await change({
    colour: '#0071E3',
    corners: 'standard',
    tone: 'neutral',
  });
  expect(reset.data).toMatchObject({ status: 'ok' });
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
