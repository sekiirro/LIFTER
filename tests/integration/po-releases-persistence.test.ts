import { afterAll, beforeAll, expect, it } from 'vitest';
import { admin, anonClient, sql, twoWorkspaceFixture } from './harness';

const db = sql();
let fx: Awaited<ReturnType<typeof twoWorkspaceFixture>>;
const releaseId = crypto.randomUUID();
const targetedReleaseId = crypto.randomUUID();
const tourId = crypto.randomUUID();

beforeAll(async () => {
  fx = await twoWorkspaceFixture();
});

afterAll(async () => {
  // The published trainer release targets every workspace; left behind it
  // auto-opens as a modal for every trainer in later e2e runs on this DB.
  try {
    await db`delete from public.po_releases where id = any(${[
      releaseId,
      targetedReleaseId,
    ]}::uuid[]) or version = ${`pb3-${releaseId.slice(0, 8)}`}`;
    await db`delete from public.po_tours where id = ${tourId}::uuid`;
  } finally {
    await db.end();
  }
});

const release = (status: string, id = releaseId) => ({
  id,
  version: `pb3-${id.slice(0, 8)}`,
  status,
  publishAt: new Date(Date.now() - 60_000).toISOString(),
  updatedAt: new Date().toISOString(),
  title: { en: 'PB3 synthetic announcement', ar: 'إعلان اختبار' },
  summary: { en: 'Fixture', ar: 'اختبار' },
  portals: ['trainer'],
  contentMode: 'shared',
  screens: [{ id: 's1', blocks: [] }],
  screensByPortal: {},
  audience: { scope: 'all' },
  presentation: 'modal',
  delivery: 'automatic',
  dismissal: 'once',
  tourIds: [tourId],
  template: 'simple',
});

it('restricts PO catalog and writes, then serves only published eligible releases', async () => {
  const savedTour = await fx.po.client.rpc('po_save_tour', {
    p_tour: {
      id: tourId,
      name: `PB3 ${tourId}`,
      portal: 'trainer',
      steps: [
        {
          id: 'step',
          path: '/',
          anchor: null,
          title: { en: 'Step', ar: 'خطوة' },
          body: { en: '', ar: '' },
          placement: 'auto',
          spotlight: false,
          waitForClick: false,
          optional: true,
        },
      ],
      updatedAt: new Date().toISOString(),
    },
  });
  expect(savedTour.error).toBeNull();

  const saved = await fx.po.client.rpc('po_save_release', {
    p_release: release('published'),
    p_targets: [{ portal: 'trainer', workspaceId: null }],
  });
  expect(saved.error).toBeNull();
  expect(saved.data).toMatchObject({ status: 'ok' });
  const targeted = await fx.po.client.rpc('po_save_release', {
    p_release: release('published', targetedReleaseId),
    p_targets: [{ portal: 'trainer', workspaceId: fx.wsB.id }],
  });
  expect(targeted.data).toMatchObject({ status: 'ok' });
  const duplicateVersion = await fx.po.client.rpc('po_save_release', {
    p_release: {
      ...release('scheduled', crypto.randomUUID()),
      version: `pb3-${releaseId.slice(0, 8)}`,
    },
    p_targets: [{ portal: 'trainer', workspaceId: null }],
  });
  expect(duplicateVersion.data).toMatchObject({ status: 'version_conflict' });

  const catalog = await fx.po.client.rpc('po_release_catalog');
  expect(catalog.error).toBeNull();
  expect(catalog.data).toMatchObject({ status: 'ok' });
  expect(
    (catalog.data as { releases: { id: string }[] }).releases.some(
      (r) => r.id === releaseId,
    ),
  ).toBe(true);

  const trainerRead = await fx.trainerA.client.rpc(
    'po_read_eligible_releases',
    {
      p_portal: 'trainer',
      p_workspace: fx.wsA.id,
    },
  );
  expect(trainerRead.error).toBeNull();
  expect(
    (trainerRead.data as { releases: { id: string }[] }).releases.map(
      (r) => r.id,
    ),
  ).toContain(releaseId);
  expect(
    (trainerRead.data as { releases: { id: string }[] }).releases.map(
      (r) => r.id,
    ),
  ).not.toContain(targetedReleaseId);
  const trainerBRead = await fx.trainerB.client.rpc(
    'po_read_eligible_releases',
    { p_portal: 'trainer', p_workspace: fx.wsB.id },
  );
  expect(
    (trainerBRead.data as { releases: { id: string }[] }).releases.map(
      (r) => r.id,
    ),
  ).toContain(targetedReleaseId);
  expect(
    (
      trainerRead.data as {
        releases: { id: string; audience: { scope: string } }[];
      }
    ).releases.find((r) => r.id === releaseId)?.audience.scope,
  ).toBe('all');

  const otherPortal = await fx.woA.client.rpc('po_read_eligible_releases', {
    p_portal: 'trainer',
    p_workspace: fx.wsA.id,
  });
  expect(otherPortal.error).toBeTruthy();
  expect((await fx.woA.client.rpc('po_release_catalog')).error).toBeTruthy();
  expect(
    (
      await fx.trainerA.client.rpc('po_save_release', {
        p_release: release('draft'),
        p_targets: [{ portal: 'trainer', workspaceId: null }],
      })
    ).error,
  ).toBeTruthy();
  expect((await anonClient().rpc('po_release_catalog')).error).toBeTruthy();
  expect(
    await fx.trainerA.client
      .from('po_releases')
      .select('id')
      .eq('id', releaseId),
  ).toMatchObject({ data: [] });

  expect(
    (
      await fx.trainerA.client.rpc('po_record_release_state', {
        p_release: releaseId,
        p_event: 'seen',
        p_step: null,
      })
    ).error,
  ).toBeNull();
  const ownState = await fx.trainerA.client
    .from('po_release_views')
    .select('user_id,release_id')
    .eq('release_id', releaseId);
  expect(ownState.error).toBeNull();
  expect(ownState.data).toHaveLength(1);
  const otherState = await fx.trainerB.client
    .from('po_release_views')
    .select('user_id,release_id')
    .eq('release_id', releaseId);
  expect(otherState.error).toBeNull();
  expect(otherState.data).toEqual([]);
  expect(
    (
      await fx.trainerA.client.rpc('po_record_release_state', {
        p_release: releaseId,
        p_event: 'dismissed',
        p_step: null,
      })
    ).error,
  ).toBeNull();
  const trainerAStateRead = await fx.trainerA.client.rpc(
    'po_read_eligible_releases',
    { p_portal: 'trainer', p_workspace: fx.wsA.id },
  );
  const aReleaseState = (
    trainerAStateRead.data as {
      releases: { id: string; viewerState: { dismissedAt: string | null } }[];
    }
  ).releases.find((row) => row.id === releaseId)?.viewerState;
  expect(aReleaseState?.dismissedAt).toEqual(expect.any(String));
  const trainerBStateRead = await fx.trainerB.client.rpc(
    'po_read_eligible_releases',
    { p_portal: 'trainer', p_workspace: fx.wsB.id },
  );
  const bReleaseState = (
    trainerBStateRead.data as {
      releases: { id: string; viewerState: { dismissedAt: string | null } }[];
    }
  ).releases.find((row) => row.id === releaseId)?.viewerState;
  expect(bReleaseState?.dismissedAt).toBeNull();
  expect(
    (
      await fx.trainerA.client.rpc('po_record_release_state', {
        p_release: crypto.randomUUID(),
        p_event: 'dismissed',
        p_step: null,
      })
    ).error,
  ).toBeTruthy();
  const reach = await fx.po.client.rpc('po_release_reach', { p_id: releaseId });
  expect(reach.error).toBeNull();
  expect(reach.data).toMatchObject({ views: 1, dismissals: 1, completions: 0 });
  expect(
    (await fx.trainerA.client.rpc('po_release_reach', { p_id: releaseId }))
      .error,
  ).toBeTruthy();
});

it('keeps the media bucket private, size limited, and authenticated-read only', async () => {
  const bucket = await db<
    { id: string; public: boolean; file_size_limit: number }[]
  >`
    select id, public, file_size_limit from storage.buckets where id='po-release-media'
  `;
  expect(bucket).toHaveLength(1);
  expect(bucket[0]).toMatchObject({ id: 'po-release-media', public: false });
  expect(Number(bucket[0]!.file_size_limit)).toBe(2_097_152);
  const anonRead = await anonClient().storage.from('po-release-media').list();
  expect(anonRead.error || !anonRead.data?.length).toBe(true);
  const ownerPath = `${crypto.randomUUID()}.png`;
  const ownerWrite = await fx.po.client.storage
    .from('po-release-media')
    .upload(ownerPath, Buffer.from('synthetic image bytes'), {
      contentType: 'image/png',
    });
  expect(ownerWrite.error).toBeNull();
  const authenticatedRead = await fx.trainerA.client.storage
    .from('po-release-media')
    .download(ownerPath);
  expect(authenticatedRead.error).toBeNull();
  const woWrite = await fx.woA.client.storage
    .from('po-release-media')
    .upload(
      `${crypto.randomUUID()}.png`,
      Buffer.from('synthetic image bytes'),
      { contentType: 'image/png' },
    );
  expect(woWrite.error).toBeTruthy();
  await admin().storage.from('po-release-media').remove([ownerPath]);
});
