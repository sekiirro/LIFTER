import 'server-only';
import type { Actor } from '../../../lib/auth/authorize';
import { createSessionClient } from '../../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../../lib/workspaces/switcher';

export type WorkspaceOption = { id: string; name: string };

/** Workspaces the actor may view; RLS on public.workspaces applies as well. */
export async function loadViewableWorkspaces(
  actor: Actor,
  requested?: string | string[],
): Promise<WorkspaceOption[] | null> {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const query = client.from('workspaces').select('id,name').order('name');
    const result =
      actor.role === 'platform_owner'
        ? await query
        : await query.in('id', [...actor.activeWorkspaceIds]);
    if (result.error || !result.data) return null;
    return await ensureRequestedWorkspace(
      client,
      actor,
      result.data as WorkspaceOption[],
      requested,
    );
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * The Platform Owner's list is read through PostgREST and capped at 1000 rows, so a workspace past the cap is missing
 * from it (BACKEND-GAP-P15W-1). A requested id that is absent is looked up on its own: RLS still applies and the
 * app-layer wall (`canViewWorkspaceLeaderboard`) and the RPCs still gate every read.
 */
export async function includeRequestedWorkspace(
  actor: Actor,
  workspaces: WorkspaceOption[],
  requested: string | string[] | undefined,
): Promise<WorkspaceOption[]> {
  if (
    actor.role !== 'platform_owner' ||
    typeof requested !== 'string' ||
    !UUID.test(requested) ||
    workspaces.some((workspace) => workspace.id === requested)
  )
    return workspaces;
  try {
    const client = await createSessionClient();
    const result = await client
      ?.from('workspaces')
      .select('id,name')
      .eq('id', requested)
      .maybeSingle();
    return result?.data
      ? [...workspaces, result.data as WorkspaceOption]
      : workspaces;
  } catch {
    return workspaces;
  }
}
