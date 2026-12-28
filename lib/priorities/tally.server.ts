import 'server-only';
import { createSessionClient } from '../supabase/server';
import type { WaitingTally } from './waiting';

/**
 * How much waits in several own workspaces, by kind. `read_priorities` checks the owner again for each one. The whole
 * feed is counted here on the server; only the numbers travel. When the database can count by itself
 * (`read_priorities_summary`, W03), this function is the only thing that changes.
 */
const PAGE = 100;
const PAGES = 20;

async function tallyOf(
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  id: string,
): Promise<WaitingTally | null> {
  const kinds: Record<string, number> = {};
  let unread = 0;
  let cursor: unknown = null;
  for (let page = 0; page < PAGES; page++) {
    const { data, error } = await client.rpc('read_priorities', {
      p_workspace_id: id,
      p_cursor: cursor,
      p_page_size: PAGE,
    });
    const answer = data as {
      status?: string;
      items?: { kind?: unknown }[];
      next_cursor?: string | null;
      unread_count?: number;
    } | null;
    if (error || answer?.status !== 'ok' || !Array.isArray(answer.items))
      return null;
    for (const { kind } of answer.items)
      if (typeof kind === 'string') kinds[kind] = (kinds[kind] ?? 0) + 1;
    unread = Number(answer.unread_count ?? 0);
    if (!answer.next_cursor) return { unread, kinds };
    cursor = JSON.parse(
      Buffer.from(answer.next_cursor, 'base64url').toString('utf8'),
    );
  }
  /* More than two thousand: a number that is too small would be a lie. */
  return null;
}

/** A workspace that could not be read is left out; it shows no number. */
export async function readTallies(
  ids: readonly string[],
): Promise<Record<string, WaitingTally>> {
  const client = await createSessionClient();
  if (!client) return {};
  const all = await Promise.all(
    ids.map(
      async (id) => [id, await tallyOf(client, id).catch(() => null)] as const,
    ),
  );
  return Object.fromEntries(
    all.filter((x): x is readonly [string, WaitingTally] => x[1] !== null),
  );
}
