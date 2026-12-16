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

  const saved = await f.po.client.rpc('po_login_draft_save', {
    workspace_id: f.wsA.id,
    expected_revision: 0,
    style: 'smoke',
  });
  expect(saved.error).toBeNull();
  const published = await f.po.client.rpc('po_login_publish', {
    workspace_id: f.wsA.id,
  });
  expect(published.error).toBeNull();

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
    const denied = await actor.client.rpc('po_login_publish', {
      workspace_id: f.wsA.id,
    });
    expect(denied.error?.code).toBe('42501');
  }

  const coachSave = await f.po.client.rpc('po_login_draft_save', {
    workspace_id: f.wsA.id,
    expected_revision: 1,
    style: 'coach',
  });
  expect(coachSave.error).toBeNull();
  const missingCoach = await f.po.client.rpc('po_login_publish', {
    workspace_id: f.wsA.id,
  });
  expect(missingCoach.error?.code).toBe('22023');
  const reset = await f.po.client.rpc('po_login_reset', {
    workspace_id: f.wsA.id,
  });
  expect(reset.error).toBeNull();
});
