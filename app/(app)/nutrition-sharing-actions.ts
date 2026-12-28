'use server';

/** Sending a nutrition template to other workspaces. Only the platform owner; the database checks it again in every call. */
import { getActor } from '../../lib/auth/actor';
import { isUuid } from '../../lib/client-notes/validation';
import { sharingFrom, type Sharing } from '../../lib/plan-discovery/sharing';
import { createSessionClient } from '../../lib/supabase/server';

async function owner() {
  const [actor, session] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  return actor?.role === 'platform_owner' && session ? session : null;
}

export async function readTemplateSharing(input: {
  workspaceId: string;
  templateId: string;
}): Promise<Sharing | 'denied' | 'gone' | 'failed'> {
  if (!isUuid(input?.workspaceId) || !isUuid(input.templateId)) return 'gone';
  const session = await owner();
  if (!session) return 'denied';
  const { data, error } = await session.rpc('po_template_sharing', {
    p_workspace_id: input.workspaceId,
    p_template_id: input.templateId,
  });
  if (error) return error.code === '42501' ? 'denied' : 'failed';
  if ((data as { status?: string } | null)?.status === 'not_found')
    return 'gone';
  return sharingFrom(data) ?? 'failed';
}

export type Shared =
  | { status: 'ok'; sent: string[]; left: number }
  | { status: 'stale' | 'denied' | 'private' | 'archived' | 'failed' };
/** All the chosen workspaces get their copy, or none does. The same key sent again gives the same answer. */
export async function shareTemplate(input: {
  workspaceId: string;
  templateId: string;
  version: number;
  to: string[];
  operationKey: string;
}): Promise<Shared> {
  if (
    !isUuid(input?.workspaceId) ||
    !isUuid(input.templateId) ||
    !isUuid(input.operationKey) ||
    !Number.isSafeInteger(input.version) ||
    input.version < 1 ||
    !Array.isArray(input.to) ||
    !input.to.length ||
    input.to.length > 500 ||
    !input.to.every(isUuid)
  )
    return { status: 'failed' };
  const session = await owner();
  if (!session) return { status: 'denied' };
  const { data, error } = await session.rpc('po_share_template', {
    p_workspace_id: input.workspaceId,
    p_template_id: input.templateId,
    p_expected_version: input.version,
    p_workspaces: input.to,
    p_operation_key: input.operationKey,
  });
  if (error)
    return {
      status: error.message.includes('stale_version')
        ? 'stale'
        : error.message.includes('private_nutrition_template_fields')
          ? 'private'
          : error.code === '55000'
            ? 'archived'
            : error.code === '42501'
              ? 'denied'
              : 'failed',
    };
  const places = ((data as { places?: unknown } | null)?.places ?? []) as {
    id: string;
    state: string;
  }[];
  if (!Array.isArray(places)) return { status: 'failed' };
  const sent = places.filter((p) => p.state === 'sent').map((p) => p.id);
  return { status: 'ok', sent, left: input.to.length - sent.length };
}
