import 'server-only';
import { createSessionClient } from '../supabase/server';
import type { Exercise } from '../../components/exercise-library-wo/model';

export type OwnerLibrary = {
  workspaces: { id: string; name: string }[];
  workspaceId: string;
  exercises: Exercise[];
};

/**
 * The owner's workspaces (named order, as the shell lists them) and the complete
 * exercise index of the selected one. 'not_permitted' for a foreign workspace.
 */
export async function readOwnerLibrary(
  workspaceIds: readonly string[],
  requested: string | null,
): Promise<OwnerLibrary | 'not_permitted' | 'unavailable'> {
  if (requested && !workspaceIds.includes(requested)) return 'not_permitted';
  try {
    const client = await createSessionClient();
    if (!client) return 'unavailable';
    const listed = await client
      .from('workspaces')
      .select('id,name')
      .in('id', [...workspaceIds])
      .order('name');
    if (listed.error || !listed.data) return 'unavailable';
    const workspaces = listed.data as { id: string; name: string }[];
    const workspaceId = requested ?? workspaces[0]?.id;
    if (!workspaceId) return 'not_permitted';
    const { data, error } = await client.rpc('workspace_exercise_index', {
      p_workspace_id: workspaceId,
    });
    if (error) return error.code === '42501' ? 'not_permitted' : 'unavailable';
    if (!Array.isArray(data)) return 'unavailable';
    return { workspaces, workspaceId, exercises: data as Exercise[] };
  } catch {
    return 'unavailable';
  }
}
