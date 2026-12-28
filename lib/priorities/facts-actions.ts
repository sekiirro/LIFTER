'use server';

/*
 * Trainer and package names for ONLY the clients currently visible in the Priorities feed.
 * Uses the targeted `read_priority_client_facts` RPC (<=200 IDs per call) instead of scanning
 * up to 3,000 clients via `loadClientDirectoryV2`.
 */
import { requireActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';

export type ClientFact = { trainer: string | null; packageName: string | null };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_IDS = 200;

export async function readPriorityClientFactsAction(
  workspaceId: string,
  clientIds?: readonly string[],
): Promise<Record<string, ClientFact>> {
  const facts: Record<string, ClientFact> = {};
  if (!UUID.test(workspaceId)) return facts;
  const uniqueIds = Array.isArray(clientIds)
    ? [...new Set(clientIds.filter((id) => UUID.test(id)))].slice(0, MAX_IDS)
    : [];
  if (uniqueIds.length === 0) return facts;

  try {
    const actor = await requireActor();
    if (
      actor.role !== 'workspace_owner' ||
      !actor.activeWorkspaceIds.includes(workspaceId)
    )
      return facts;
    const client = await createSessionClient();
    if (!client) return facts;
    const { data, error } = await client.rpc('read_priority_client_facts', {
      p_workspace_id: workspaceId,
      p_client_ids: uniqueIds,
    });
    if (error || !data || typeof data !== 'object') return facts;
    const payload = data as {
      status?: unknown;
      facts?: Record<
        string,
        { trainer?: string | null; packageName?: string | null }
      >;
    };
    if (payload.status !== 'ok' || !payload.facts) return facts;
    for (const [id, entry] of Object.entries(payload.facts)) {
      facts[id] = {
        trainer: entry?.trainer ?? null,
        packageName: entry?.packageName ?? null,
      };
    }
  } catch {
    return facts;
  }
  return facts;
}
