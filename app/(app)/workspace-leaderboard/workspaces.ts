import 'server-only';
import type { Actor } from '../../../lib/auth/authorize';
import { createSessionClient } from '../../../lib/supabase/server';

export type WorkspaceOption = { id: string; name: string };

/** Workspaces a staff member works in; RLS on public.workspaces applies as well. The Platform Owner has their own page. */
export async function loadViewableWorkspaces(
  actor: Actor,
): Promise<WorkspaceOption[] | null> {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const result = await client
      .from('workspaces')
      .select('id,name')
      .order('name')
      .in('id', [...actor.activeWorkspaceIds]);
    if (result.error || !result.data) return null;
    return result.data as WorkspaceOption[];
  } catch {
    return null;
  }
}

/** A requested workspace is honored only when it is in the viewable list. */
export function selectWorkspace(
  workspaces: readonly WorkspaceOption[],
  requested: string | string[] | undefined,
): WorkspaceOption | null {
  if (Array.isArray(requested)) return null;
  if (requested === undefined) return workspaces[0] ?? null;
  return workspaces.find((workspace) => workspace.id === requested) ?? null;
}
