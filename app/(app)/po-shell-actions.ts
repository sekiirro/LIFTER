'use server';

import { getActor } from '../../lib/auth/actor';
import { isUuid } from '../../lib/platform-owner/team';
import { createSessionClient } from '../../lib/supabase/server';

/**
 * PO shell: label for a workspace requested by URL (?workspace=) that is outside the first page of
 * switcher options, so the scope control always names the workspace the page is showing.
 */
export async function resolveWorkspaceLabelAction(
  id: string,
): Promise<{ id: string; label: string } | null> {
  if (!isUuid(id)) return null;
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner') return null;
  const client = await createSessionClient();
  if (!client) return null;
  const { data, error } = await client
    .from('workspaces')
    .select('id, name')
    .eq('id', id)
    .maybeSingle();
  if (error || !data) return null;
  return { id: data.id as string, label: data.name as string };
}
