import { randomBytes, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { anonClient, createStaff, sql, twoWorkspaceFixture } from './harness';

it('publishes attached draft slots to members only and guards asset writes', async () => {
  const f = await twoWorkspaceFixture();
  const uploadId = randomUUID();
  const objectName = `${f.wsA.id}/validated/banner/${randomBytes(32).toString('hex')}-${uploadId}.webp`;
  const db = sql();
  try {
    await db`
      insert into app_private.po_theme_asset_drafts
        (workspace_id,slot,bucket,object_name,content_type,byte_size,width,height,updated_by)
      values (${f.wsA.id},'mascot','branding-validated',${objectName},'image/webp',1000,640,794,${f.po.userId})
    `;
  } finally {
    await db.end();
  }

  const published = await f.po.client.rpc('po_theme_assets_publish', {
    workspace_id: f.wsA.id,
  });
  expect(published.error).toBeNull();
  expect(published.data).toBe(1);

  const memberRead = await f.woA.client.rpc('workspace_theme_assets_read', {
    workspace_id: f.wsA.id,
  });
  expect(memberRead.error).toBeNull();
  expect(memberRead.data).toMatchObject({
    mascot: {
      bucket: 'branding-validated',
      object: objectName,
      contentType: 'image/webp',
    },
  });
  const foreignRead = await f.trainerB.client.rpc(
    'workspace_theme_assets_read',
    {
      workspace_id: f.wsA.id,
    },
  );
  expect(foreignRead.data).toEqual({});

  const clientIdentity = await createStaff(null, 'pb6-assets-client');
  for (const actor of [
    f.woA,
    f.trainerA,
    f.salesA,
    clientIdentity,
    { client: anonClient() },
  ]) {
    const denied = await actor.client.rpc('po_theme_assets_reset', {
      workspace_id: f.wsA.id,
    });
    expect(denied.error?.code).toBe('42501');
  }

  const unauthenticatedAttach = await f.woA.client.rpc(
    'po_theme_asset_attach',
    {
      upload_id: randomUUID(),
      workspace_id: f.wsA.id,
      slot: 'mascot',
      bucket: 'branding-validated',
      object_name: objectName,
      content_type: 'image/webp',
      byte_size: 1000,
      width: 640,
      height: 794,
    },
  );
  expect(unauthenticatedAttach.error?.code).toBe('42501');

  const reset = await f.po.client.rpc('po_theme_assets_reset', {
    workspace_id: f.wsA.id,
  });
  expect(reset.error).toBeNull();
  const defaultRead = await f.woA.client.rpc('workspace_theme_assets_read', {
    workspace_id: f.wsA.id,
  });
  expect(defaultRead.data).toEqual({});
});
