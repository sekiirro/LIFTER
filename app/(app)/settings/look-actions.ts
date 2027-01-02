'use server';

/** The look of a workspace, as its owner reads, keeps and publishes it. Seven parts; the rest is refused here and in the database. */
import type {
  LookAnswer,
  PartChange,
} from '../../../components/po/studio/look-port';
import type { OwnReading } from '../../../components/settings/OwnLook';
import {
  changesToSend,
  OWN_PARTS,
} from '../../../lib/platform-owner/look-parts';
import { publishLook } from '../../../lib/platform-owner/look.server';
import {
  ownLookClient,
  readOwnLook,
} from '../../../lib/platform-owner/own-look.server';
import { uploadBrandingAsset } from '../../(dashboard)/branding/upload-actions';

const own = (changes: unknown): changes is PartChange[] =>
  Array.isArray(changes) &&
  changes.every((c) => OWN_PARTS.has((c as PartChange | null)?.part ?? ''));

export async function readOwnLookAction(
  id: string,
): Promise<OwnReading | null> {
  return typeof id === 'string' ? readOwnLook(id) : null;
}

export async function publishOwnLookAction(
  id: string,
  changes: PartChange[],
  seen: Readonly<Record<string, number>>,
): Promise<LookAnswer> {
  const client = own(changes)
    ? await ownLookClient(id).catch(() => null)
    : null;
  if (!client) return { status: 'failed' };
  return publishLook(client, 'workspace_look_change', id, changes, seen);
}

/** Kept for this person alone. Nothing anybody else sees changes. */
export async function keepOwnLookAction(
  id: string,
  changes: PartChange[],
): Promise<boolean> {
  if (!own(changes)) return false;
  const ask = changes.length ? changesToSend(changes, {}) : EMPTY;
  if (!ask) return false;
  try {
    const client = await ownLookClient(id);
    if (!client) return false;
    const { data, error } = await client.rpc('workspace_look_keep', {
      p_workspace_id: id,
      p_changes: ask.changes,
      p_seen: ask.seen,
    });
    return !error && (data as { status?: unknown } | null)?.status === 'ok';
  } catch {
    return false;
  }
}
const EMPTY = { changes: {}, seen: {} };

/** One finished picture, checked and put into this person's own draft. */
export async function uploadOwnPictureAction(
  id: string,
  slot: string,
  file: File,
  identityOnly: boolean,
): Promise<boolean> {
  if ((slot !== 'logo' && slot !== 'banner') || !(file instanceof File))
    return false;
  try {
    const client = await ownLookClient(id);
    if (!client) return false;
    const { data, error } = await client.rpc('branding_draft_open', {
      p_workspace_id: id,
    });
    const revision = (data as { revision?: unknown } | null)?.revision;
    if (error || !Number.isSafeInteger(revision)) return false;
    return (
      await uploadBrandingAsset({
        workspaceId: id,
        expectedRevision: revision as number,
        assetRole: slot,
        file,
        identityOnlyConfirmed: identityOnly === true,
      })
    ).ok;
  } catch {
    return false;
  }
}
