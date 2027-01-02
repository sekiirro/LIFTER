'use server';

import { requireActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import { projectPriorityPage, type PriorityPage } from './contract';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_KEY =
  /^(approval|payment|plan|review|replacement|notice):[a-z0-9:_-]{1,220}$/i;

export type PrioritiesSummary = {
  totalCount: number;
  unreadCount: number;
  kindCounts: Record<string, number>;
  unreadKindCounts?: Record<string, number>;
  /** Only what waits for the owner personally, by the same kinds. Null when the database does not say. */
  ownerKindCounts?: Record<string, number> | null;
};

export async function readPrioritiesSummaryAction(input: {
  workspaceId: string;
}): Promise<
  | { status: 'ok'; summary: PrioritiesSummary }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' }
> {
  if (!UUID.test(input.workspaceId)) return { status: 'invalid_input' };
  try {
    const actor = await requireActor();
    if (
      actor.role !== 'workspace_owner' ||
      !actor.activeWorkspaceIds.includes(input.workspaceId)
    )
      return { status: 'not_permitted' };
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const { data, error } = await client.rpc('read_priorities_summary', {
      p_workspace_id: input.workspaceId,
    });
    if (error || !data || typeof data !== 'object')
      return { status: 'unavailable' };
    const payload = data as {
      status?: unknown;
      total_count?: unknown;
      unread_count?: unknown;
      kind_counts?: unknown;
      unread_kind_counts?: unknown;
      owner_kind_counts?: unknown;
    };
    if (payload.status === 'not_permitted') return { status: 'not_permitted' };
    if (payload.status === 'invalid_input') return { status: 'invalid_input' };
    if (payload.status !== 'ok') return { status: 'unavailable' };
    const parseMap = (raw: unknown): Record<string, number> => {
      const out: Record<string, number> = {};
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) out[k] = n;
        }
      }
      return out;
    };
    return {
      status: 'ok',
      summary: {
        totalCount: Number(payload.total_count ?? 0),
        unreadCount: Number(payload.unread_count ?? 0),
        kindCounts: parseMap(payload.kind_counts),
        unreadKindCounts: parseMap(payload.unread_kind_counts),
        ownerKindCounts: payload.owner_kind_counts
          ? parseMap(payload.owner_kind_counts)
          : null,
      },
    };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function readPrioritiesAction(input: {
  workspaceId: string;
  cursor?: string | null;
  pageSize?: number;
  unreadOnly?: boolean;
  kind?: string | null;
  search?: string | null;
}): Promise<
  | { status: 'ok'; page: PriorityPage & { matchedCount?: number } }
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' }
> {
  if (
    !UUID.test(input.workspaceId) ||
    (input.cursor != null &&
      (typeof input.cursor !== 'string' || input.cursor.length > 1024)) ||
    (input.pageSize !== undefined &&
      (!Number.isInteger(input.pageSize) ||
        input.pageSize < 1 ||
        input.pageSize > 100))
  )
    return { status: 'invalid_input' };
  try {
    const actor = await requireActor();
    if (
      actor.role !== 'workspace_owner' ||
      !actor.activeWorkspaceIds.includes(input.workspaceId)
    )
      return { status: 'not_permitted' };
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    let cursor: { created_at: string; event_key: string } | null = null;
    if (input.cursor) {
      try {
        const decoded: unknown = JSON.parse(
          Buffer.from(input.cursor, 'base64url').toString('utf8'),
        );
        if (
          !decoded ||
          typeof decoded !== 'object' ||
          Array.isArray(decoded) ||
          Object.keys(decoded).sort().join('|') !== 'created_at|event_key' ||
          typeof (decoded as { created_at?: unknown }).created_at !==
            'string' ||
          typeof (decoded as { event_key?: unknown }).event_key !== 'string'
        )
          return { status: 'invalid_input' };
        cursor = decoded as { created_at: string; event_key: string };
      } catch {
        return { status: 'invalid_input' };
      }
    }
    const hasFilter = Boolean(
      input.unreadOnly ||
      (input.kind && input.kind.trim()) ||
      (input.search && input.search.trim()),
    );
    const { data, error } = hasFilter
      ? await client.rpc('read_priorities_filtered', {
          p_workspace_id: input.workspaceId,
          p_cursor: cursor,
          p_page_size: input.pageSize ?? 50,
          p_unread_only: Boolean(input.unreadOnly),
          p_kind: input.kind?.trim() || null,
          p_search: input.search?.trim() || null,
        })
      : await client.rpc('read_priorities', {
          p_workspace_id: input.workspaceId,
          p_cursor: cursor,
          p_page_size: input.pageSize ?? 50,
        });
    if (error || !data || typeof data !== 'object')
      return { status: 'unavailable' };
    const rpcStatus = (data as { status?: string }).status;
    if (rpcStatus === 'not_permitted') return { status: 'not_permitted' };
    if (rpcStatus === 'invalid_input') return { status: 'invalid_input' };
    if (rpcStatus !== 'ok') return { status: 'unavailable' };
    const payload = data as {
      items?: unknown;
      next_cursor?: unknown;
      total_count?: unknown;
      unread_count?: unknown;
      matched_count?: unknown;
    };
    const projected = projectPriorityPage({
      rows: payload.items,
      nextCursor: payload.next_cursor,
      totalCount: payload.total_count,
      unreadCount: payload.unread_count,
    });
    return {
      status: 'ok',
      page: {
        ...projected,
        ...(typeof payload.matched_count === 'number'
          ? { matchedCount: payload.matched_count }
          : {}),
      },
    };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function markAllPrioritiesReadAction(input: {
  workspaceId: string;
}): Promise<
  | { status: 'ok'; affectedCount: number }
  | { status: 'not_permitted' | 'invalid_input' | 'unavailable' }
> {
  if (!UUID.test(input.workspaceId)) return { status: 'invalid_input' };
  try {
    const actor = await requireActor();
    if (
      actor.role !== 'workspace_owner' ||
      !actor.activeWorkspaceIds.includes(input.workspaceId)
    )
      return { status: 'not_permitted' };
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const { data, error } = await client.rpc('mark_all_priorities_read', {
      p_workspace_id: input.workspaceId,
    });
    if (error || !data || typeof data !== 'object')
      return { status: 'unavailable' };
    const result = data as { status?: unknown; affected_count?: unknown };
    if (
      result.status === 'ok' &&
      Number.isSafeInteger(result.affected_count) &&
      (result.affected_count as number) >= 0
    )
      return { status: 'ok', affectedCount: result.affected_count as number };
    return result.status === 'not_permitted'
      ? { status: 'not_permitted' }
      : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function setPriorityReadStateAction(input: {
  workspaceId: string;
  eventKey: string;
  isRead: boolean;
}): Promise<{ status: 'ok' | 'not_found' | 'invalid_input' | 'unavailable' }> {
  if (
    !UUID.test(input.workspaceId) ||
    !EVENT_KEY.test(input.eventKey) ||
    typeof input.isRead !== 'boolean'
  )
    return { status: 'invalid_input' };
  try {
    const actor = await requireActor();
    if (
      actor.role !== 'workspace_owner' ||
      !actor.activeWorkspaceIds.includes(input.workspaceId)
    )
      return { status: 'not_found' };
    const client = await createSessionClient();
    if (!client) return { status: 'unavailable' };
    const { data, error } = await client.rpc('set_priority_read_state', {
      p_workspace_id: input.workspaceId,
      p_event_key: input.eventKey,
      p_is_read: input.isRead,
    });
    if (error) return { status: 'unavailable' };
    const status = (data as { status?: string } | null)?.status;
    return status === 'ok'
      ? { status: 'ok' }
      : status === 'not_found'
        ? { status: 'not_found' }
        : { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}
