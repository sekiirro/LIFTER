import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { anonClient, createStaff, twoWorkspaceFixture } from './harness';

it('returns the same public projection shape for a published entry and unknown token', async () => {
  const f = await twoWorkspaceFixture();
  const draft = await f.po.client.rpc('po_login_draft_read', {
    workspace_id: f.wsA.id,
  });
  expect(draft.error).toBeNull();
  const entryToken = (draft.data as { entryToken: string }).entryToken;
  expect(entryToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

  // The name and the colour follow the workspace before its sign-in page was ever changed.
  const early = await anonClient().rpc('po_login_entry_read', {
    token: entryToken,
  });
  expect(early.data).toEqual({
    workspaceName: f.wsA.name,
    color: '#0071E3',
    art: null,
  });
  const change = (signin: string) =>
    f.po.client.rpc('po_workspace_look_change', {
      p_workspace_id: f.wsA.id,
      p_changes: { signin },
      p_seen: {},
    });
  expect((await change('smoke')).data).toMatchObject({ status: 'ok' });

  const anon = anonClient();
  const valid = await anon.rpc('po_login_entry_read', { token: entryToken });
  const invalid = await anon.rpc('po_login_entry_read', {
    token: randomBytes(32).toString('base64url'),
  });
  expect(valid.error).toBeNull();
  expect(invalid.error).toBeNull();
  expect(Object.keys(valid.data as object).sort()).toEqual(
    Object.keys(invalid.data as object).sort(),
  );
  expect(valid.data).toEqual({
    workspaceName: f.wsA.name,
    color: '#0071E3',
    art: null,
  });
  expect(invalid.data).toEqual({
    workspaceName: null,
    color: '#0071E3',
    art: null,
  });

  const clientIdentity = await createStaff(null, 'pb6-login-client');
  for (const actor of [
    f.woA,
    f.trainerA,
    f.salesA,
    clientIdentity,
    { client: anon },
  ]) {
    const denied = await actor.client.rpc('po_workspace_look_change', {
      p_workspace_id: f.wsA.id,
      p_changes: { signin: 'smoke' },
      p_seen: {},
    });
    expect(denied.error?.code).toBe('42501');
  }

  // Their own coach needs a picture first. Nothing is written without it.
  expect((await change('coach')).data).toMatchObject({
    status: 'login_coach_asset_required',
  });
});
