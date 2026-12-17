import 'server-only';

import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import {
  ANCHOR,
  HIGHLIGHT_ICONS,
  PORTALS,
  validateRelease,
  validateTour,
  type Release,
  type Tour,
} from './releases';
import { TOUR_PAGES } from './tour-pages';

export type ReleaseStudioData = { releases: Release[]; tours: Tour[] };
export type ReleaseResult = { ok: true } | { ok: false; code: string };
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BLOCKS = new Set([
  'heading',
  'text',
  'image',
  'compare',
  'video',
  'highlights',
  'divider',
  'buttons',
]);
const MAX_JSON = 2_500_000;

async function poClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner')
    return { error: 'not_permitted' as const };
  const client = await createSessionClient();
  return client ? { client } : { error: 'unavailable' as const };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isBilingual(value: unknown): value is { en: string; ar: string } {
  return (
    isRecord(value) &&
    typeof value.en === 'string' &&
    typeof value.ar === 'string' &&
    value.en.length <= 8000 &&
    value.ar.length <= 8000
  );
}

function validMediaReference(value: string, allowData = true): boolean {
  if (!value) return true;
  if (allowData && /^data:image\/(png|jpeg|webp|gif);base64,/.test(value))
    return true;
  if (value.startsWith('storage://po-release-media/'))
    return /^[A-Za-z0-9._/-]+$/.test(
      value.slice('storage://po-release-media/'.length),
    );
  return (
    /^https:\/\/[^\s]+$/i.test(value) ||
    (value.startsWith('/') && !value.startsWith('//'))
  );
}

const MEDIA_PREFIX = 'storage://po-release-media/';
function storedMediaPath(reference: string): string | null {
  if (reference.startsWith(MEDIA_PREFIX))
    return reference.slice(MEDIA_PREFIX.length);
  try {
    const path = new URL(reference).pathname;
    const marker = '/object/sign/po-release-media/';
    const offset = path.indexOf(marker);
    return offset < 0
      ? null
      : decodeURIComponent(path.slice(offset + marker.length));
  } catch {
    return null;
  }
}

function mapReleaseMedia(
  release: Release,
  rewrite: (value: string) => string,
): Release {
  const mapScreens = (screens: Release['screens']) =>
    screens.map((screen) => ({
      ...screen,
      blocks: screen.blocks.map((block) => {
        if (block.type === 'image')
          return { ...block, src: rewrite(block.src) };
        if (block.type === 'compare')
          return {
            ...block,
            before: rewrite(block.before),
            after: rewrite(block.after),
          };
        return block;
      }),
    }));
  return {
    ...release,
    screens: mapScreens(release.screens),
    screensByPortal: Object.fromEntries(
      Object.entries(release.screensByPortal).flatMap(([portal, screens]) =>
        screens ? [[portal, mapScreens(screens)]] : [],
      ),
    ) as Release['screensByPortal'],
  };
}

async function signReleaseMedia(
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  release: Release,
): Promise<Release> {
  const refs = new Set<string>();
  for (const screen of [
    ...release.screens,
    ...Object.values(release.screensByPortal).flat(),
  ]) {
    for (const block of screen.blocks) {
      if (block.type === 'image') refs.add(block.src);
      if (block.type === 'compare') {
        refs.add(block.before);
        refs.add(block.after);
      }
    }
  }
  const urls = new Map<string, string>();
  await Promise.all(
    [...refs].map(async (reference) => {
      const path = storedMediaPath(reference);
      if (!path) return;
      const signed = await client.storage
        .from('po-release-media')
        .createSignedUrl(path, 3600);
      if (!signed.error && signed.data?.signedUrl)
        urls.set(reference, signed.data.signedUrl);
    }),
  );
  return mapReleaseMedia(release, (value) => urls.get(value) ?? value);
}

function canonicalReleaseMedia(release: Release): Release {
  return mapReleaseMedia(release, (reference) => {
    const path = storedMediaPath(reference);
    return path ? `${MEDIA_PREFIX}${path}` : reference;
  });
}

function validAction(value: unknown): boolean {
  if (!isRecord(value) || typeof value.kind !== 'string') return false;
  if (value.kind === 'next' || value.kind === 'close') return true;
  if (value.kind === 'open')
    return (
      typeof value.path === 'string' && /^\/[a-z0-9/_-]*$/i.test(value.path)
    );
  return (
    value.kind === 'tour' &&
    typeof value.tourId === 'string' &&
    UUID.test(value.tourId)
  );
}

function validBlock(value: unknown): boolean {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    typeof value.type !== 'string' ||
    !BLOCKS.has(value.type)
  )
    return false;
  switch (value.type) {
    case 'heading':
    case 'text':
      return isBilingual(value.text);
    case 'image':
      return (
        typeof value.src === 'string' &&
        value.src.length <= 2_900_000 &&
        validMediaReference(value.src) &&
        isBilingual(value.alt)
      );
    case 'compare':
      return (
        typeof value.before === 'string' &&
        typeof value.after === 'string' &&
        value.before.length <= 2_900_000 &&
        value.after.length <= 2_900_000 &&
        validMediaReference(value.before) &&
        validMediaReference(value.after) &&
        isBilingual(value.beforeLabel) &&
        isBilingual(value.afterLabel) &&
        isBilingual(value.alt) &&
        typeof value.position === 'number' &&
        value.position >= 0 &&
        value.position <= 100
      );
    case 'video':
      return (
        typeof value.src === 'string' &&
        value.src.length <= 4000 &&
        validMediaReference(value.src, false) &&
        isBilingual(value.caption)
      );
    case 'highlights':
      return (
        Array.isArray(value.items) &&
        value.items.length <= 20 &&
        value.items.every(
          (item) =>
            isRecord(item) &&
            typeof item.id === 'string' &&
            typeof item.icon === 'string' &&
            HIGHLIGHT_ICONS.includes(
              item.icon as (typeof HIGHLIGHT_ICONS)[number],
            ) &&
            isBilingual(item.title) &&
            isBilingual(item.body),
        )
      );
    case 'divider':
      return true;
    case 'buttons':
      return (
        isRecord(value.primary) &&
        isBilingual(value.primary.label) &&
        validAction(value.primary.action) &&
        (value.secondary === null ||
          (isRecord(value.secondary) &&
            isBilingual(value.secondary.label) &&
            validAction(value.secondary.action)))
      );
    default:
      return false;
  }
}

function validBlocks(screens: unknown): boolean {
  if (!Array.isArray(screens) || screens.length > 40) return false;
  return screens.every(
    (screen) =>
      isRecord(screen) &&
      Array.isArray(screen.blocks) &&
      screen.blocks.length <= 50 &&
      screen.blocks.every(validBlock),
  );
}

function hasInlineMedia(release: Release): boolean {
  const screens = [
    ...release.screens,
    ...Object.values(release.screensByPortal).flat(),
  ];
  return screens.some((screen) =>
    screen.blocks.some((block) => {
      if (block.type === 'image' || block.type === 'video')
        return block.src.startsWith('data:');
      if (block.type === 'compare')
        return (
          block.before.startsWith('data:') || block.after.startsWith('data:')
        );
      return false;
    }),
  );
}

export function validReleasePayload(r: Release): boolean {
  if (
    !isRecord(r) ||
    !UUID.test(r.id) ||
    typeof r.version !== 'string' ||
    r.version.length > 80 ||
    !isBilingual(r.title) ||
    !isBilingual(r.summary) ||
    !['draft', 'scheduled', 'published', 'archived'].includes(
      String(r.status),
    ) ||
    !['shared', 'per_portal'].includes(String(r.contentMode)) ||
    !isRecord(r.screensByPortal) ||
    !isRecord(r.audience) ||
    !['modal', 'sheet', 'spotlight'].includes(String(r.presentation)) ||
    !['automatic', 'history'].includes(String(r.delivery)) ||
    !['once', 'until_finished'].includes(String(r.dismissal)) ||
    !(
      r.publishAt === null ||
      (typeof r.publishAt === 'string' &&
        !Number.isNaN(Date.parse(r.publishAt)))
    ) ||
    !(r.audience.scope === 'all' || r.audience.scope === 'workspaces') ||
    !Array.isArray(r.portals) ||
    !r.portals.length ||
    r.portals.some((p) => !PORTALS.includes(p))
  )
    return false;
  if (
    !validBlocks(r.screens) ||
    Object.values(r.screensByPortal).some((s) => !validBlocks(s))
  )
    return false;
  if (JSON.stringify(r).length > MAX_JSON) return false;
  if (
    !Array.isArray(r.tourIds) ||
    r.tourIds.some((id) => typeof id !== 'string' || !UUID.test(id))
  )
    return false;
  if (
    r.audience.scope === 'workspaces' &&
    (!Array.isArray(r.audience.workspaceIds) ||
      r.audience.workspaceIds.some((id) => !UUID.test(id)))
  )
    return false;
  return true;
}

export function validTourPayload(t: Tour, publishable = false): boolean {
  if (
    !t ||
    typeof t !== 'object' ||
    !UUID.test(t.id) ||
    !PORTALS.includes(t.portal) ||
    !Array.isArray(t.steps) ||
    t.steps.length > 40
  )
    return false;
  const paths = new Set(
    TOUR_PAGES.filter((p) => p.portal === t.portal).map((p) => p.path),
  );
  return (
    t.steps.every(
      (s) =>
        isRecord(s) &&
        paths.has(String(s.path)) &&
        (s.anchor === null || ANCHOR.test(s.anchor)) &&
        isBilingual(s.title) &&
        isBilingual(s.body) &&
        s.title.en.length <= 300 &&
        s.title.ar.length <= 300 &&
        s.body.en.length <= 4000 &&
        s.body.ar.length <= 4000,
    ) &&
    (!publishable ||
      (typeof t.name === 'string' &&
        t.name.trim().length > 0 &&
        validateTour(t).length === 0))
  );
}

export async function loadReleaseStudio(): Promise<
  ReleaseStudioData | ReleaseResult
> {
  const auth = await poClient();
  if ('error' in auth) return { ok: false, code: auth.error ?? 'unavailable' };
  const { data, error } = await auth.client.rpc('po_release_catalog');
  if (error || !data || typeof data !== 'object')
    return { ok: false, code: 'unavailable' };
  const row = data as { status?: string; releases?: Release[]; tours?: Tour[] };
  if (
    row.status !== 'ok' ||
    !Array.isArray(row.releases) ||
    !Array.isArray(row.tours)
  )
    return { ok: false, code: 'unavailable' };
  const releases = await Promise.all(
    row.releases.map((release) => signReleaseMedia(auth.client, release)),
  );
  return { releases, tours: row.tours };
}

export async function saveRelease(release: Release): Promise<ReleaseResult> {
  const auth = await poClient();
  if ('error' in auth) return { ok: false, code: auth.error ?? 'unavailable' };
  if (!validReleasePayload(release)) return { ok: false, code: 'invalid' };
  const catalog = await loadReleaseStudio();
  if (!('releases' in catalog)) return catalog;
  const issues = validateRelease(release, new Date(), catalog.tours);
  if (release.status === 'published' || release.status === 'scheduled') {
    if (release.status === 'scheduled' && !release.publishAt)
      return { ok: false, code: 'invalid' };
    if (
      release.status === 'published' &&
      release.publishAt &&
      Date.parse(release.publishAt) > Date.now()
    )
      return { ok: false, code: 'invalid' };
    if (issues.length)
      return {
        ok: false,
        code: issues.includes('tour_missing') ? 'tour_missing' : 'invalid',
      };
    if (
      catalog.tours
        .filter((tour) => release.tourIds.includes(tour.id))
        .some(
          (tour) =>
            !validTourPayload(tour, true) ||
            !release.portals.includes(tour.portal),
        )
    )
      return { ok: false, code: 'tour_invalid' };
    if (hasInlineMedia(release))
      return { ok: false, code: 'media_not_uploaded' };
  }
  const workspaceIds =
    release.audience.scope === 'workspaces'
      ? release.audience.workspaceIds
      : [null];
  const targets = release.portals.flatMap((portal) =>
    workspaceIds.map((workspaceId) => ({ portal, workspaceId })),
  );
  const { data, error } = await auth.client.rpc('po_save_release', {
    p_release: canonicalReleaseMedia(release),
    p_targets: targets,
  });
  if (error)
    return {
      ok: false,
      code: error.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  const status = (data as { status?: string } | null)?.status;
  return status === 'ok'
    ? { ok: true }
    : {
        ok: false,
        code: status === 'version_conflict' ? 'version' : 'invalid',
      };
}

export async function getRelease(
  id: string,
): Promise<{ ok: true; release: Release } | { ok: false; code: string }> {
  if (!UUID.test(id)) return { ok: false as const, code: 'invalid' };
  const catalog = await loadReleaseStudio();
  if (!('releases' in catalog))
    return {
      ok: false,
      code: 'code' in catalog ? catalog.code : 'unavailable',
    };
  const release = catalog.releases.find((item) => item.id === id);
  return release
    ? { ok: true as const, release }
    : { ok: false as const, code: 'not_found' };
}

export async function saveReleaseDraft(
  release: Release,
): Promise<ReleaseResult> {
  return saveRelease({ ...release, status: 'draft', publishAt: null });
}

export async function publishRelease(release: Release): Promise<ReleaseResult> {
  return saveRelease({
    ...release,
    status: 'published',
    publishAt: new Date().toISOString(),
  });
}

export async function scheduleRelease(
  release: Release,
  publishAt: string,
): Promise<ReleaseResult> {
  return saveRelease({ ...release, status: 'scheduled', publishAt });
}

export async function archiveRelease(id: string): Promise<ReleaseResult> {
  const result = await getRelease(id);
  return result.ok
    ? saveRelease({ ...result.release, status: 'archived' })
    : { ok: false, code: result.code };
}

export async function duplicateReleaseDraft(
  release: Release,
): Promise<ReleaseResult> {
  return saveRelease({
    ...release,
    id: crypto.randomUUID(),
    version: '',
    status: 'draft',
    publishAt: null,
    updatedAt: new Date().toISOString(),
  });
}

export async function removeRelease(id: string): Promise<ReleaseResult> {
  const auth = await poClient();
  if ('error' in auth) return { ok: false, code: auth.error ?? 'unavailable' };
  if (!UUID.test(id)) return { ok: false, code: 'invalid' };
  const { data, error } = await auth.client.rpc('po_delete_release', {
    p_id: id,
  });
  if (error)
    return {
      ok: false,
      code: error.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  const status = (data as { status?: string } | null)?.status;
  return status === 'ok'
    ? { ok: true }
    : {
        ok: false,
        code:
          status === 'must_archive'
            ? 'must_archive'
            : status === 'not_found'
              ? 'not_found'
              : 'unavailable',
      };
}

export async function saveTour(tour: Tour): Promise<ReleaseResult> {
  const auth = await poClient();
  if ('error' in auth) return { ok: false, code: auth.error ?? 'unavailable' };
  if (!validTourPayload(tour)) return { ok: false, code: 'invalid' };
  const { data, error } = await auth.client.rpc('po_save_tour', {
    p_tour: tour,
  });
  if (error)
    return {
      ok: false,
      code: error.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  return (data as { status?: string } | null)?.status === 'ok'
    ? { ok: true }
    : { ok: false, code: 'invalid' };
}

export async function deleteTour(id: string): Promise<ReleaseResult> {
  const auth = await poClient();
  if ('error' in auth) return { ok: false, code: auth.error ?? 'unavailable' };
  if (!UUID.test(id)) return { ok: false, code: 'invalid' };
  const { data, error } = await auth.client.rpc('po_delete_tour', { p_id: id });
  if (error) return { ok: false, code: 'unavailable' };
  const status = (data as { status?: string } | null)?.status;
  return status === 'ok'
    ? { ok: true }
    : { ok: false, code: status === 'in_use' ? 'tour_in_use' : 'unavailable' };
}

export async function eligibleReleases(
  portal: string,
  workspaceId: string | null,
) {
  const client = await createSessionClient();
  if (
    !client ||
    !PORTALS.includes(portal as (typeof PORTALS)[number]) ||
    (workspaceId && !UUID.test(workspaceId))
  )
    return { ok: false as const, code: 'invalid' };
  const { data, error } = await client.rpc('po_read_eligible_releases', {
    p_portal: portal,
    p_workspace: workspaceId,
  });
  if (error)
    return {
      ok: false as const,
      code: error.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  const row = data as {
    status?: string;
    releases?: Release[];
    tours?: Tour[];
  } | null;
  return row?.status === 'ok' &&
    Array.isArray(row.releases) &&
    Array.isArray(row.tours)
    ? {
        ok: true as const,
        releases: await Promise.all(
          row.releases.map((release) => signReleaseMedia(client, release)),
        ),
        tours: row.tours,
      }
    : { ok: false as const, code: 'unavailable' };
}

export async function recordReleaseState(
  id: string,
  event: 'seen' | 'dismissed' | 'finished' | 'tour_completed' | 'last_step',
  step?: number,
) {
  const client = await createSessionClient();
  if (
    !client ||
    !UUID.test(id) ||
    (event === 'last_step' && (!Number.isInteger(step) || (step ?? -1) < 0))
  )
    return { ok: false as const, code: 'invalid' };
  const { error } = await client.rpc('po_record_release_state', {
    p_release: id,
    p_event: event,
    p_step: step ?? null,
  });
  return error
    ? {
        ok: false as const,
        code: error.code === '42501' ? 'not_permitted' : 'unavailable',
      }
    : { ok: true as const };
}

export async function releaseReach(id: string) {
  const auth = await poClient();
  if ('error' in auth)
    return { ok: false as const, code: auth.error ?? 'unavailable' };
  if (!UUID.test(id)) return { ok: false as const, code: 'invalid' };
  const { data, error } = await auth.client.rpc('po_release_reach', {
    p_id: id,
  });
  return error || !data
    ? { ok: false as const, code: 'unavailable' }
    : {
        ok: true as const,
        reach: data as {
          views: number;
          dismissals: number;
          completions: number;
          tour_completions: number;
          drop_off_step: number | null;
        },
      };
}

export async function uploadReleaseMedia(dataUrl: string) {
  const auth = await poClient();
  if ('error' in auth)
    return { ok: false as const, code: auth.error ?? 'unavailable' };
  const match =
    /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
      dataUrl,
    );
  if (!match) return { ok: false as const, code: 'invalid' };
  const bytes = Buffer.from(match[2]!, 'base64');
  if (!bytes.length || bytes.length > 2 * 1024 * 1024)
    return { ok: false as const, code: 'invalid' };
  const signatureValid =
    (match[1] === 'png' &&
      bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (match[1] === 'jpeg' &&
      bytes[0] === 255 &&
      bytes[1] === 216 &&
      bytes[2] === 255) ||
    (match[1] === 'gif' &&
      ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('ascii'))) ||
    (match[1] === 'webp' &&
      bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
      bytes.subarray(8, 12).toString('ascii') === 'WEBP');
  if (!signatureValid) return { ok: false as const, code: 'invalid' };
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1]!;
  const path = `${crypto.randomUUID()}.${ext}`;
  const uploaded = await auth.client.storage
    .from('po-release-media')
    .upload(path, bytes, {
      contentType: `image/${match[1]}`,
      cacheControl: '31536000',
      upsert: false,
    });
  if (uploaded.error) return { ok: false as const, code: 'unavailable' };
  const signed = await auth.client.storage
    .from('po-release-media')
    .createSignedUrl(path, 3600);
  if (signed.error || !signed.data?.signedUrl)
    return { ok: false as const, code: 'unavailable' };
  return { ok: true as const, url: signed.data.signedUrl };
}
