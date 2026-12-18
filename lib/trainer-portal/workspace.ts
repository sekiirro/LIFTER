import 'server-only';
import type { Actor } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';

/**
 * Trainer workspace resolution used by every trainer branch: `?workspace=` when it is one of the
 * trainer's active workspaces, otherwise the first by name. null → the caller renders notFound().
 */
export async function resolveTrainerWorkspace(
  actor: Actor,
  requested: string | string[] | undefined,
): Promise<string | null> {
  if (typeof requested === 'string')
    return actor.activeWorkspaceIds.includes(requested) ? requested : null;
  const client = await createSessionClient();
  if (!client) return null;
  const listed = await client
    .from('workspaces')
    .select('id,name')
    .in('id', actor.activeWorkspaceIds)
    .order('name');
  const first =
    ((listed.data ?? []) as { id: string }[])[0]?.id ??
    actor.activeWorkspaceIds[0];
  return first ?? null;
}
