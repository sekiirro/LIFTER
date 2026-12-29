'use server';

import { getActor } from '../../lib/auth/actor';
import type { Gym } from './gyms.server';

export type Standing = { open: string[]; stopped: string[] };

/** Which of the reader's own gyms open now. A read: asking again changes nothing. null: it could not be told. */
export async function askGyms(): Promise<Standing | null> {
  const actor = await getActor();
  if (!actor) return null;
  return {
    open: [...actor.activeWorkspaceIds],
    stopped: [...(actor.suspendedWorkspaceIds ?? [])],
  };
}

/**
 * For a page reached inside the app, whose frame is older than what happened since: the stopped gym this address asks for,
 * or that no gym opens any more. Always about the reader alone; every other address gets null.
 */
export async function askHere(
  workspace: string | null,
): Promise<{ stopped: Gym; open: Gym } | 'nowhere' | null> {
  const actor = await getActor();
  if (actor?.role !== 'workspace_owner' && actor?.role !== 'trainer')
    return null;
  if (!actor.activeWorkspaceIds.length) return 'nowhere';
  if (typeof workspace !== 'string') return null;
  return (await import('./gyms.server')).stoppedAt(workspace);
}
