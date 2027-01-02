import 'server-only';
import { createSessionClient } from '../supabase/server';
import type { WaitingTally } from './waiting';

function counts(raw: object) {
  const out: Record<string, number> = {};
  for (const [kind, n] of Object.entries(raw))
    if (Number.isSafeInteger(n) && n >= 0) out[kind] = n;
  return out;
}

/** How much waits in several own workspaces, by kind. The database counts, and checks the owner again for each one. */
async function tallyOf(
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>,
  id: string,
): Promise<WaitingTally | null> {
  const { data, error } = await client.rpc('read_priorities_summary', {
    p_workspace_id: id,
  });
  const answer = data as {
    status?: string;
    unread_count?: unknown;
    kind_counts?: unknown;
    owner_kind_counts?: unknown;
  } | null;
  if (
    error ||
    answer?.status !== 'ok' ||
    !Number.isSafeInteger(answer.unread_count) ||
    !answer.kind_counts ||
    typeof answer.kind_counts !== 'object'
  )
    return null;
  const { owner_kind_counts: yours } = answer;
  return {
    unread: answer.unread_count as number,
    kinds: counts(answer.kind_counts),
    ...(yours && typeof yours === 'object' ? { yours: counts(yours) } : {}),
  };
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
