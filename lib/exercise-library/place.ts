import 'server-only';
import type { Actor } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';

/** Which workspace the library opens in: the one that was asked for, or the person's first by name, as the shell lists them. */
export async function readLibraryPlace(
  actor: Actor,
  requested: string | null,
): Promise<{ id: string; name: string } | 'not_permitted' | 'unavailable'> {
  const every = actor.role === 'platform_owner';
  if (
    requested
      ? !every && !actor.activeWorkspaceIds.includes(requested)
      : every || !actor.activeWorkspaceIds.length
  )
    return 'not_permitted';
  const client = await createSessionClient();
  if (!client) return 'unavailable';
  const { data, error } = await client
    .from('workspaces')
    .select('id,name')
    .in('id', requested ? [requested] : [...actor.activeWorkspaceIds])
    .order('name')
    .limit(1);
  if (error) return 'unavailable';
  return (
    (data?.[0] as { id: string; name: string } | undefined) ?? 'not_permitted'
  );
}
