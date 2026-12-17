import type { Actor } from '../auth/authorize';
import { parseDirectoryQuery } from './query';
import { loadClientDirectory } from './service';

type Rpc = Parameters<typeof loadClientDirectory>[0];

/**
 * Client details masthead name. The `clients` table is not readable by staff
 * sessions, so reuse the same directory RPC the actor already holds access to
 * (same workspace, same authorization); no new read path is opened.
 */
export async function findClientName(
  client: Rpc,
  actor: Actor,
  workspaceId: string,
  clientId: string,
  maxPages = 6,
): Promise<string | null> {
  for (let page = 1; page <= maxPages; page += 1) {
    const query = parseDirectoryQuery({ page: String(page) });
    if (!query) return null;
    const result = await loadClientDirectory(client, actor, workspaceId, query);
    if (result.status !== 'ok') return null;
    const row = result.rows.find((item) => item.clientId === clientId);
    if (row) return row.name;
    if (!result.hasMore) return null;
  }
  return null;
}
