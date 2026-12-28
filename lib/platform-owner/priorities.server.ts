import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
export type {
  PoPriority,
  PoPriorityKind,
  PoPriorityPage,
} from './priority-types';
import type {
  PoPriority,
  PoPriorityKind,
  PoPriorityPage,
} from './priority-types';
type Result<T> =
  | { ok: true; data: T }
  | { ok: false; code: 'not_permitted' | 'invalid_input' | 'unavailable' };

const kinds = new Set<PoPriorityKind>([
  'fx_pending',
  'registration',
  'capacity',
  'payroll',
  'overdue',
  'smaller',
  'release',
]);

function pageFrom(value: unknown): PoPriorityPage | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (
    row.status !== 'ok' ||
    !Array.isArray(row.items) ||
    (row.next_cursor !== null && typeof row.next_cursor !== 'string') ||
    !Number.isSafeInteger(row.total_count) ||
    !Number.isSafeInteger(row.unread_count)
  )
    return null;
  const items: PoPriority[] = [];
  for (const input of row.items) {
    if (!input || typeof input !== 'object') return null;
    const item = input as Record<string, unknown>;
    if (
      typeof item.event_key !== 'string' ||
      !kinds.has(item.kind as PoPriorityKind) ||
      (item.workspace_id !== null && typeof item.workspace_id !== 'string') ||
      typeof item.workspace_name !== 'string' ||
      typeof item.created_at !== 'string' ||
      (item.waiting_since != null && typeof item.waiting_since !== 'string') ||
      !Number.isSafeInteger(item.quantity) ||
      typeof item.href !== 'string' ||
      typeof item.read !== 'boolean'
    )
      return null;
    items.push({
      eventKey: item.event_key,
      kind: item.kind as PoPriorityKind,
      workspaceId: item.workspace_id as string | null,
      workspaceName: item.workspace_name,
      createdAt: item.created_at,
      ...(item.waiting_since === undefined
        ? {}
        : { waitingSince: item.waiting_since as string | null }),
      quantity: item.quantity as number,
      href: item.href,
      read: item.read,
    });
  }
  return {
    items,
    nextCursor: row.next_cursor as string | null,
    totalCount: row.total_count as number,
    unreadCount: row.unread_count as number,
    ...(typeof row.as_of === 'string' && !Number.isNaN(Date.parse(row.as_of))
      ? { asOf: row.as_of }
      : {}),
  };
}

export async function readPoPriorities(
  input: { limit?: number; cursor?: string | null } = {},
): Promise<Result<PoPriorityPage>> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { ok: false, code: 'not_permitted' };
  const limit = input.limit ?? 25;
  const cursor = input.cursor ?? null;
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    (cursor !== null && (typeof cursor !== 'string' || cursor.length > 320))
  )
    return { ok: false, code: 'invalid_input' };
  try {
    const client = await createSessionClient();
    if (!client) return { ok: false, code: 'unavailable' };
    const { data, error } = await client.rpc('po_read_priorities', {
      p_limit: limit,
      p_cursor: cursor,
    });
    if (error)
      return {
        ok: false,
        code: error.code === '42501' ? 'not_permitted' : 'unavailable',
      };
    const page = pageFrom(data);
    return page ? { ok: true, data: page } : { ok: false, code: 'unavailable' };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}

export async function markPoPriorityRead(
  eventKey: string,
  read: boolean,
): Promise<Result<null>> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { ok: false, code: 'not_permitted' };
  if (
    typeof eventKey !== 'string' ||
    eventKey.length < 3 ||
    eventKey.length > 240 ||
    typeof read !== 'boolean'
  )
    return { ok: false, code: 'invalid_input' };
  try {
    const client = await createSessionClient();
    if (!client) return { ok: false, code: 'unavailable' };
    const { data, error } = await client.rpc('po_mark_priority_read', {
      p_event_key: eventKey,
      p_is_read: read,
    });
    if (error)
      return {
        ok: false,
        code: error.code === '42501' ? 'not_permitted' : 'unavailable',
      };
    return data &&
      typeof data === 'object' &&
      (data as { status?: unknown }).status === 'ok'
      ? { ok: true, data: null }
      : {
          ok: false,
          code:
            (data as { status?: unknown } | null)?.status === 'invalid_input'
              ? 'invalid_input'
              : 'unavailable',
        };
  } catch {
    return { ok: false, code: 'unavailable' };
  }
}
