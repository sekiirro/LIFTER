import 'server-only';

import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';

export async function platformOwnerClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}

export type LoginPublicProjection = {
  workspaceName: string | null;
  color: string;
  style: 'smoke' | 'coach';
  art: string | null;
};

const DEFAULT_LOGIN_PROJECTION: LoginPublicProjection = {
  workspaceName: null,
  color: '#0071E3',
  style: 'smoke',
  art: null,
};

export async function readLoginPublicProjection(
  token: string,
): Promise<LoginPublicProjection> {
  try {
    const client = await createSessionClient();
    if (!client) return DEFAULT_LOGIN_PROJECTION;
    const { data, error } = await client.rpc('po_login_entry_read', { token });
    if (error || !data || typeof data !== 'object')
      return DEFAULT_LOGIN_PROJECTION;
    const row = data as Record<string, unknown>;
    const artRow =
      row.art && typeof row.art === 'object'
        ? (row.art as Record<string, unknown>)
        : null;
    const color =
      typeof row.color === 'string' && /^#[0-9a-f]{6}$/i.test(row.color)
        ? row.color.toUpperCase()
        : DEFAULT_LOGIN_PROJECTION.color;
    const art =
      artRow &&
      typeof artRow.object === 'string' &&
      /^[0-9a-f-]{36}\/validated\/banner\/[0-9a-f]{64}-[0-9a-f-]{36}\.(png|webp)$/i.test(
        artRow.object,
      )
        ? artRow.object
        : null;
    return {
      workspaceName:
        typeof row.workspaceName === 'string' ? row.workspaceName : null,
      color,
      style: art ? 'coach' : 'smoke',
      art,
    };
  } catch {
    return DEFAULT_LOGIN_PROJECTION;
  }
}
