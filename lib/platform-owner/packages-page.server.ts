import 'server-only';
import type { Shop } from '../../components/po/packages/range/model';
import type { Reply, Why } from '../../components/po/packages/range/port';
import { getActor } from '../auth/actor';
import { authorize } from '../auth/authorize';
import { isUuid } from '../packages/validation';
import { createSessionClient } from '../supabase/server';
import { shopFrom } from './packages-page';

/** The signed-in Platform Owner's own database session, or null. The database checks again. */
async function owner(workspaceId: string) {
  const actor = await getActor();
  return actor &&
    !actor.deleted &&
    actor.role === 'platform_owner' &&
    authorize(actor, 'set_package_pricing', workspaceId)
    ? createSessionClient()
    : null;
}

/** Everything the page shows. null: it could not be read. */
export async function readPackages(workspaceId: string): Promise<Shop | null> {
  if (!isUuid(workspaceId)) return null;
  try {
    const client = await owner(workspaceId);
    if (!client) return null;
    const { data, error } = await client.rpc('po_packages_page', {
      p_workspace_id: workspaceId,
    });
    return error ? null : shopFrom(data);
  } catch {
    return null;
  }
}

const SAYS: Record<string, Why> = {
  changed_elsewhere: 'changed',
  taken: 'taken',
  invalid_input: 'refused',
};
/** One write, and the page as it is after it. */
export async function writePackages(
  workspaceId: string,
  name: string,
  args: Record<string, unknown>,
): Promise<Reply> {
  if (!isUuid(workspaceId)) return { ok: false, why: 'refused' };
  let said: { status?: string; offer?: string } | null;
  try {
    const client = await owner(workspaceId);
    if (!client) return { ok: false, why: 'denied' };
    const { data, error } = await client.rpc(name, {
      p_workspace_id: workspaceId,
      ...args,
    });
    /* The database said no: it wrote nothing. Without a code it is the line that broke, and nobody knows. */
    if (error)
      return {
        ok: false,
        why:
          error.code === '42501' ? 'denied' : error.code ? 'failed' : 'unsure',
      };
    said = data as typeof said;
  } catch {
    return { ok: false, why: 'unsure' };
  }
  const shop = (await readPackages(workspaceId)) ?? undefined;
  if (said?.status !== 'ok')
    return {
      ok: false,
      why: SAYS[said?.status ?? ''] ?? 'failed',
      shop,
      offer: said?.offer,
    };
  /* It went through. If it cannot be shown now, the page finds that out by reading again. */
  return shop
    ? { ok: true, shop, offer: said.offer }
    : { ok: false, why: 'unsure' };
}
