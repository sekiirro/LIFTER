import type { SupabaseClient } from '@supabase/supabase-js';
import type { Sql } from 'postgres';

type Part = { seen: number; to?: string };
type Failure = { code?: string; message: string };

/**
 * Publishes what this person has in their draft, the way Settings does: read the look and the draft, then send the parts
 * that differ with the version each was changed over. `revision` is the draft's after that, for the next save.
 */
export async function publishDraft(
  client: Pick<SupabaseClient, 'rpc'>,
  workspaceId: string,
  /** Parts whose newer version this person has seen and still replaces. */
  over: readonly string[] = [],
): Promise<{
  data: 'ok' | null;
  error: Failure | null;
  status?: string;
  clash?: { part: string; by: string | null }[];
  revision: number;
}> {
  const failed = (error: Failure, status?: string) => ({
    data: null,
    error,
    status,
    revision: -1,
  });
  const opened = await client.rpc('workspace_look_open', {
    p_workspace_id: workspaceId,
  });
  if (opened.error) return failed(opened.error);
  const {
    draft,
    names,
    parts: live,
  } = opened.data as {
    draft: Record<string, Part>;
    names: { en: string };
    parts: Record<string, { v: number }>;
  };
  const parts = Object.entries(draft);
  const answer = await client.rpc('workspace_look_change', {
    p_workspace_id: workspaceId,
    /* Nothing differs: the same name once more, which must change nothing. */
    p_changes: parts.length
      ? Object.fromEntries(
          parts.map(([part, { to }]) => [
            part,
            part.startsWith('img:') ? (to ? 'put' : null) : (to ?? ''),
          ]),
        )
      : { nameEn: names.en },
    p_seen: Object.fromEntries(
      parts.map(([part, { seen }]) => [
        part,
        over.includes(part) ? (live[part]?.v ?? 0) : seen,
      ]),
    ),
  });
  if (answer.error) return failed(answer.error);
  const { status, parts: clash } = answer.data as {
    status: string;
    parts?: { part: string; by: string | null }[];
  };
  if (status !== 'ok')
    return {
      ...failed(
        { code: status === 'clash' ? '40001' : '22023', message: status },
        status,
      ),
      clash,
    };
  const after = await client.rpc('branding_draft_read', {
    workspace_id: workspaceId,
  });
  if (after.error) return failed(after.error);
  return {
    data: 'ok',
    error: null,
    status,
    revision: (after.data as { revision: number }).revision,
  };
}

/** The same, answering with the id of the version that is published after it. */
export const publishing =
  (db: Sql) => async (client: Pick<SupabaseClient, 'rpc'>, id: string) => {
    const answer = await publishDraft(client, id);
    if (answer.error) return { ...answer, data: null };
    const [current] = await db<{ version_id: string }[]>`
      select version_id from app_private.branding_current_publications where workspace_id = ${id}`;
    return { ...answer, data: current?.version_id ?? null };
  };
