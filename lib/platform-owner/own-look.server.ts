import 'server-only';
/** The look of one workspace as its owner reads it: what is published, and this person's own draft. One small reading. */
import type { OwnReading } from '../../components/settings/OwnLook';
import type { Kept } from '../../components/po/studio/desk';
import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { isUuid } from '../registration-links/validation';
import { createSessionClient } from '../supabase/server';
import { OWN_PARTS } from './look-parts';
import { peopleNamed, pictureOf } from './look.server';
import { lookFrom, publishersOf } from './workspace-studio-model';

/** Only an owner, only for a workspace of theirs. The database checks the same again. */
export async function ownLookClient(id: string) {
  const actor = await getActor();
  if (
    !isUuid(id) ||
    !actor ||
    actor.deleted ||
    actor.role !== 'workspace_owner' ||
    !authorize(actor, 'manage_branding', id)
  )
    return null;
  return createSessionClient();
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

export function keptFrom(id: string, value: unknown): Kept {
  const kept: Record<string, { to: string | null; seen: number }> = {};
  if (!isRecord(value)) return kept;
  for (const [part, v] of Object.entries(value)) {
    if (!OWN_PARTS.has(part) || !isRecord(v) || !Number.isSafeInteger(v.seen))
      continue;
    const to = typeof v.to === 'string' ? v.to : null;
    kept[part] = {
      seen: v.seen as number,
      to:
        to !== null && part.startsWith('img:')
          ? `/api/branding/draft-image?workspace=${encodeURIComponent(id)}&role=${part.slice(4)}&v=${encodeURIComponent(to)}`
          : to,
    };
  }
  return kept;
}

export async function readOwnLook(id: string): Promise<OwnReading | null> {
  try {
    const client = await ownLookClient(id);
    if (!client) return null;
    const { data, error } = await client.rpc('workspace_look_open', {
      p_workspace_id: id,
    });
    if (error || !isRecord(data)) return null;
    const look = lookFrom(
      data,
      pictureOf(id),
      await peopleNamed(client, publishersOf(data)),
    );
    const now = Date.parse(String(data.at));
    return look && !Number.isNaN(now)
      ? { now, look, kept: keptFrom(id, data.draft) }
      : null;
  } catch {
    return null;
  }
}
