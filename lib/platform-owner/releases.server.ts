import 'server-only';

import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import { toursUsed, troubles } from '../releases/model';
import { fromShown, inPrivate, MEDIA_BUCKET, toShown } from '../releases/media';
import {
  ANCHOR,
  HIGHLIGHT_ICONS,
  PORTALS,
  validateTour,
  type Release,
  type StoredRelease,
  type StoredTour,
  type Tour,
} from './releases';
import { TOUR_PAGES } from './tour-pages';

export type ReleaseStudioData = {
  releases: StoredRelease[];
  tours: StoredTour[];
};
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
const MAX_JSON = 400_000;

export async function poClient() {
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

/** Pictures live in the app or in the private place. Nothing people open may send them to somebody else's server. */
const validPicture = (value: string) =>
  value === '' ||
  inPrivate(value) !== null ||
  (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\'));
const validFilm = (value: string) =>
  value === '' ||
  /^https:\/\/[^\s"'<>\\]+$/i.test(value) ||
  (value.startsWith('/') && !value.startsWith('//') && !value.includes('\\'));
const share = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1;
const validLift = (value: unknown) =>
  value === undefined ||
  (isRecord(value) &&
    share(value.x) &&
    share(value.y) &&
    share(value.w) &&
    share(value.h));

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
        value.src.length <= 400 &&
        validPicture(value.src) &&
        validLift(value.lift) &&
        isBilingual(value.alt)
      );
    case 'compare':
      return (
        typeof value.before === 'string' &&
        typeof value.after === 'string' &&
        value.before.length <= 400 &&
        value.after.length <= 400 &&
        validPicture(value.before) &&
        validPicture(value.after) &&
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
        validFilm(value.src) &&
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

/** What the database has now, with pictures as addresses this app opens. */
async function catalog(client: Client): Promise<ReleaseStudioData | null> {
  const { data, error } = await client.rpc('po_release_catalog');
  const row = data as {
    status?: string;
    releases?: StoredRelease[];
    tours?: StoredTour[];
  } | null;
  if (
    error ||
    row?.status !== 'ok' ||
    !Array.isArray(row.releases) ||
    !Array.isArray(row.tours)
  )
    return null;
  return { releases: row.releases.map(toShown), tours: row.tours };
}
type Client = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

export async function loadReleaseStudio(): Promise<
  ReleaseStudioData | ReleaseResult
> {
  const auth = await poClient();
  if ('error' in auth) return { ok: false, code: auth.error ?? 'unavailable' };
  return (await catalog(auth.client)) ?? { ok: false, code: 'unavailable' };
}

/** Which window writes, how many times it has written, and the version it last saw. */
export type Hand = { revision: number; writer: string; seq: number };
type Answer = { status: string; [more: string]: unknown };

const targetsOf = (release: Release) =>
  release.portals.flatMap((portal) =>
    (release.audience.scope === 'workspaces'
      ? release.audience.workspaceIds
      : [null]
    ).map((workspaceId) => ({ portal, workspaceId })),
  );
const validHand = (h: Hand) =>
  UUID.test(h.writer) &&
  Number.isInteger(h.seq) &&
  h.seq > 0 &&
  Number.isInteger(h.revision) &&
  h.revision >= 0;
/** The tours its buttons start are read from the update itself, so the two can never disagree. */
const toStore = (release: Release) => {
  const clean = fromShown(release);
  return { ...clean, tourIds: toursUsed(clean) };
};

async function ask(
  fn: string,
  args: Record<string, unknown>,
  auth?: { client: Client },
): Promise<Answer> {
  const who = auth ?? (await poClient());
  if (!who.client)
    return { status: 'error' in who ? String(who.error) : 'unavailable' };
  const { data, error } = await who.client.rpc(fn, args);
  if (error)
    return {
      status: error.code === '42501' ? 'not_permitted' : 'unavailable',
    };
  return data as Answer;
}

/** A draft while it is being written. The database refuses it for anything that is not a draft any more. */
export async function saveDraft(release: Release, hand: Hand): Promise<Answer> {
  if (!validReleasePayload(release) || !validHand(hand))
    return { status: 'invalid' };
  return ask('po_save_release_draft', {
    p_release: toStore(release),
    p_targets: targetsOf(release),
    p_revision: hand.revision,
    p_writer: hand.writer,
    p_seq: hand.seq,
  });
}

/** Sends it out now, or plans it. Everything the page checks is checked again here, against what is true now. */
export async function publishRelease(
  release: Release,
  hand: Hand,
  key: string,
  at: string | null,
): Promise<Answer> {
  if (
    !validReleasePayload(release) ||
    !validHand(hand) ||
    !UUID.test(key) ||
    (at !== null && Number.isNaN(Date.parse(at)))
  )
    return { status: 'invalid' };
  const auth = await poClient();
  if (!auth.client) return { status: String(auth.error) };
  const now = await catalog(auth.client);
  if (!now) return { status: 'unavailable' };
  // Whether its number is free is answered by the database, which also says who has it.
  const stops = troubles(release, now.tours, {
    sendAt: at ? new Date(at) : null,
  });
  if (stops.length) return { status: 'blocked', stops: stops.length };
  const broken = now.tours.some(
    (tour) =>
      toursUsed(release).includes(tour.id) &&
      (!validTourPayload(tour, true) || !release.portals.includes(tour.portal)),
  );
  if (broken) return { status: 'tour_missing' };
  return ask(
    'po_publish_release',
    {
      p_release: toStore(release),
      p_targets: targetsOf(release),
      p_revision: hand.revision,
      p_writer: hand.writer,
      p_seq: hand.seq,
      p_key: key,
      p_at: at,
    },
    { client: auth.client },
  );
}

/** Reads what became of one press of Publish. After "draft", that press can never do anything any more. */
export async function checkPublish(id: string, key: string): Promise<Answer> {
  if (!UUID.test(id) || !UUID.test(key)) return { status: 'invalid' };
  return ask('po_check_release_publish', { p_id: id, p_key: key });
}

export async function moveRelease(
  id: string,
  to: 'draft' | 'archived',
  revision: number,
): Promise<Answer> {
  if (
    !UUID.test(id) ||
    !['draft', 'archived'].includes(to) ||
    !Number.isInteger(revision)
  )
    return { status: 'invalid' };
  return ask('po_move_release', { p_id: id, p_to: to, p_revision: revision });
}

/** Deletes a draft or one that was taken down, and the pictures nothing else shows. */
export async function removeRelease(id: string): Promise<Answer> {
  if (!UUID.test(id)) return { status: 'invalid' };
  const auth = await poClient();
  if (!auth.client) return { status: String(auth.error) };
  const before = await catalog(auth.client);
  const answer = await ask(
    'po_delete_release',
    { p_id: id },
    { client: auth.client },
  );
  const gone = before?.releases.find((r) => r.id === id);
  if (answer.status === 'ok' && before && gone) {
    const kept = new Set(
      before.releases.filter((r) => r.id !== id).flatMap(filesOf),
    );
    const files = [...new Set(filesOf(gone))].filter((f) => !kept.has(f));
    // A file left behind is private and harmless, so this never turns a delete that worked into a failure.
    if (files.length)
      await auth.client.storage
        .from(MEDIA_BUCKET)
        .remove(files)
        .catch(() => undefined);
  }
  return answer;
}
function filesOf(release: Release): string[] {
  const stored = JSON.stringify(fromShown(release));
  return [...stored.matchAll(/storage:\/\/po-release-media\/([\w.-]+)/g)].map(
    (m) => m[1]!,
  );
}

/** How many workspaces are in the audience, and which of them switched updates off for their clients. */
export async function releaseAudience(
  workspaceIds: string[] | null,
): Promise<Answer> {
  if (
    workspaceIds !== null &&
    (!Array.isArray(workspaceIds) ||
      workspaceIds.length > 2000 ||
      workspaceIds.some((id) => !UUID.test(id)))
  )
    return { status: 'invalid' };
  return ask('po_release_audience', { p_workspaces: workspaceIds });
}

/** Workspaces to choose an audience from, by name. Those that nobody can use now are left out, as they are in the counts. */
export async function releaseWorkspaces(text: string): Promise<Answer> {
  const auth = await poClient();
  if (!auth.client) return { status: String(auth.error) };
  const term = text
    .slice(0, 80)
    .replace(/[,()"\\%_*]/g, '')
    .trim();
  let q = auth.client
    .from('workspaces')
    .select('id, name')
    .is('archived_at', null)
    .is('suspended_at', null)
    .order('name')
    .limit(8);
  if (term) q = q.ilike('name', `%${term}%`);
  const { data, error } = await q;
  return error ? { status: 'unavailable' } : { status: 'ok', hits: data ?? [] };
}

export async function releaseHistory(id: string): Promise<Answer> {
  if (!UUID.test(id)) return { status: 'invalid' };
  return ask('po_release_history', { p_id: id });
}

const KINDS: Record<string, { ext: string; is: (b: Buffer) => boolean }> = {
  'image/png': {
    ext: 'png',
    is: (b) =>
      b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  },
  'image/jpeg': {
    ext: 'jpg',
    is: (b) => b[0] === 255 && b[1] === 216 && b[2] === 255,
  },
  'image/gif': {
    ext: 'gif',
    is: (b) =>
      ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('ascii')),
  },
  'image/webp': {
    ext: 'webp',
    is: (b) =>
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
};
export const MAX_PICTURE = 2 * 1024 * 1024;

/** Puts a picture in the private place. What it is, is read from the file itself, not from what it says it is. */
export async function savePicture(bytes: Buffer): Promise<Answer> {
  const auth = await poClient();
  if (!auth.client) return { status: String(auth.error) };
  const kind = Object.entries(KINDS).find(([, k]) => k.is(bytes));
  if (!kind || bytes.length > MAX_PICTURE) return { status: 'invalid' };
  const name = `${crypto.randomUUID()}.${kind[1].ext}`;
  const { error } = await auth.client.storage
    .from(MEDIA_BUCKET)
    .upload(name, bytes, {
      contentType: kind[0],
      cacheControl: '31536000',
      upsert: false,
    });
  return error
    ? { status: 'unavailable' }
    : { status: 'ok', src: `/api/release-media/${name}` };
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
