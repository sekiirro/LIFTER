import 'server-only';
import { cache } from 'react';
import { getCachedActor } from '../../lib/auth/actor';
import type { Actor } from '../../lib/auth/authorize';
import { createSessionClient } from '../../lib/supabase/server';

export type Gym = { id: string; name: string };

/** Only the reader's own. An empty name is one that could not be read, and the page then names nothing. */
export const stoppedGyms = cache(async (actor: Actor): Promise<Gym[]> => {
  const ids = actor.suspendedWorkspaceIds ?? [];
  if (!ids.length) return [];
  let names = new Map<string, string>();
  try {
    const client = await createSessionClient();
    const read = await client?.rpc('my_stopped_gyms');
    if (Array.isArray(read?.data))
      names = new Map(
        (read.data as Gym[]).map((gym) => [gym.id, gym.name.trim()]),
      );
  } catch {
    // The page stands without the name.
  }
  return ids.map((id) => ({ id, name: names.get(id) ?? '' }));
});

/** The gym an address asks for, when it is one of the reader's own and stopped. Everything else is one silence. */
export async function stoppedAt(
  workspace: string | null,
): Promise<{ stopped: Gym; open: Gym } | null> {
  if (!workspace) return null;
  const actor = await getCachedActor();
  if (
    !actor ||
    (actor.role !== 'workspace_owner' && actor.role !== 'trainer') ||
    !actor.suspendedWorkspaceIds?.includes(workspace) ||
    !actor.activeWorkspaceIds.length
  )
    return null;
  const [stopped, client] = await Promise.all([
    stoppedGyms(actor),
    createSessionClient(),
  ]);
  const read = await client
    ?.from('workspaces')
    .select('id,name')
    .in('id', [...actor.activeWorkspaceIds])
    .order('name')
    .order('id')
    .limit(1);
  const open = (read?.data?.[0] as Gym | undefined) ?? {
    id: actor.activeWorkspaceIds[0]!,
    name: '',
  };
  return { stopped: stopped.find((gym) => gym.id === workspace)!, open };
}
