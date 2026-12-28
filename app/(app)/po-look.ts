'use server';

/**
 * The look of a workspace, part by part. What is sent is only what was changed, each with the version the page was
 * showing. Whatever somebody else published since stays; if it is the same part, nothing is written and the page asks.
 */
import { revalidatePath } from 'next/cache';
import type {
  LookAnswer,
  Other,
  PartChange,
} from '../../components/po/studio/look-port';
import { uploadThemeAsset } from '../../lib/platform-owner/assets.server';
import {
  lookClient,
  peopleNamed,
  readLook,
  readLooks,
} from '../../lib/platform-owner/look.server';
import { changesToSend } from '../../lib/platform-owner/look-parts';
import { THEME_ASSET_SLOTS } from '../../lib/platform-owner/themes';
import { isUuid } from '../../lib/registration-links/validation';
import { uploadBrandingAsset } from '../(dashboard)/branding/upload-actions';

const SIZE = 10;

export async function looksAction(ask: {
  q: string;
  page: number;
  first: string | null;
}) {
  if (
    typeof ask?.q !== 'string' ||
    !Number.isSafeInteger(ask.page) ||
    ask.page < 1 ||
    ask.page > 5000 ||
    !(ask.first === null || typeof ask.first === 'string')
  )
    return null;
  return readLooks({
    q: ask.q.slice(0, 100),
    page: ask.page,
    size: SIZE,
    first: ask.first && isUuid(ask.first) ? ask.first : null,
  }).catch(() => null);
}

export async function lookAction(id: string) {
  return readLook(id).catch(() => null);
}

/** One finished picture, checked and stored in this person's own draft. Nobody sees it until it is published. */
export async function uploadLookPictureAction(
  id: string,
  slot: string,
  file: File,
  identityOnly: boolean,
): Promise<boolean> {
  if (!isUuid(id) || !(file instanceof File)) return false;
  try {
    if (THEME_ASSET_SLOTS.some((s) => s.id === slot))
      return (await uploadThemeAsset({ workspaceId: id, slotId: slot, file }))
        .ok;
    if (slot !== 'logo' && slot !== 'banner') return false;
    const client = await lookClient();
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

type RawOther = { part?: unknown; by?: unknown; at?: unknown };
export async function publishLookPartsAction(
  id: string,
  changes: PartChange[],
  seen: Readonly<Record<string, number>>,
): Promise<LookAnswer> {
  const failed = { status: 'failed' } as const;
  const ask = isUuid(id) ? changesToSend(changes, seen) : null;
  if (!ask) return failed;
  try {
    const client = await lookClient();
    if (!client) return failed;
    const { data, error } = await client.rpc('po_workspace_look_change', {
      p_workspace_id: id,
      p_changes: ask.changes,
      p_seen: ask.seen,
    });
    const got = data as {
      status?: unknown;
      kept?: RawOther[];
      parts?: RawOther[];
    } | null;
    if (error || !got) return failed;
    const others = async (list: RawOther[] | undefined): Promise<Other[]> => {
      const known = (list ?? []).filter((o) => typeof o.part === 'string');
      const nameOf = await peopleNamed(client, [
        ...new Set(
          known.flatMap((o) => (typeof o.by === 'string' ? [o.by] : [])),
        ),
      ]);
      return known.map((o) => ({
        part: o.part as string,
        name: nameOf(String(o.by)),
        at: String(o.at),
      }));
    };
    if (got.status === 'clash')
      return { status: 'clash', parts: await others(got.parts) };
    if (got.status !== 'ok') return failed;
    revalidatePath('/settings');
    revalidatePath('/branding');
    return { status: 'ok', kept: await others(got.kept) };
  } catch {
    return failed;
  }
}
