'use server';

/*
 * Trainer and package names for the clients in the Priorities feed. Reads the existing
 * authorized client directory projection; read_priorities itself does not carry them.
 */
import { requireActor } from '../auth/actor';
import { loadClientDirectoryV2 } from '../client-directory/service';
import { createSessionClient } from '../supabase/server';

export type ClientFact = { trainer: string | null; packageName: string | null };

const MAX_PAGES = 30;

export async function readPriorityClientFactsAction(
  workspaceId: string,
): Promise<Record<string, ClientFact>> {
  const facts: Record<string, ClientFact> = {};
  try {
    const actor = await requireActor();
    if (
      actor.role !== 'workspace_owner' ||
      !actor.activeWorkspaceIds.includes(workspaceId)
    )
      return facts;
    const client = await createSessionClient();
    if (!client) return facts;
    let cursor: string | null = null;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const result: Awaited<ReturnType<typeof loadClientDirectoryV2>> =
        await loadClientDirectoryV2(client, actor, {
          workspaceId,
          searchTokens: [],
          filters: {},
          sort: { field: 'status', direction: 'asc' },
          page: { limit: 100, cursor },
        });
      if (result.status !== 'ok') break;
      for (const row of result.rows)
        facts[row.clientId] = {
          trainer: row.responsibleTrainerName,
          packageName: row.packageName,
        };
      cursor = result.nextCursor;
      if (!cursor) break;
    }
  } catch {
    return facts;
  }
  return facts;
}
