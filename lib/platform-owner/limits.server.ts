import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import type { CapacityState } from './workspaces';

export type AuditRow = {
  id: number;
  occurred_at: string;
  actor_user_id: string | null;
  action: string;
  target_table: string;
  target_id: string;
  workspace_id: string | null;
  details: Record<string, unknown>;
};

export async function loadWorkspaceCapacity(
  workspaceId: string,
): Promise<CapacityState | null> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  const client = await createSessionClient();
  if (!client) return null;
  const { data, error } = await client.rpc('po_workspace_capacity', {
    p_workspace_id: workspaceId,
  });
  if (error || !data || typeof data !== 'object') return null;
  const payload = data as { status?: string; seats?: unknown };
  if (payload.status !== 'ok' || !Array.isArray(payload.seats)) return null;
  const seats = payload.seats.flatMap((value) => {
    if (!value || typeof value !== 'object') return [];
    const row = value as { kind?: string; used?: unknown; limit?: unknown };
    if (!['clients', 'trainers', 'sales'].includes(row.kind ?? '')) return [];
    const used = Number(row.used);
    const limit = row.limit === null ? null : Number(row.limit);
    if (
      !Number.isSafeInteger(used) ||
      used < 0 ||
      (limit !== null && (!Number.isSafeInteger(limit) || limit <= 0))
    )
      return [];
    return [
      { kind: row.kind as 'clients' | 'trainers' | 'sales', used, limit },
    ];
  });
  if (seats.length !== 3) return null;
  return { status: 'ready', seats };
}

export async function readWorkspaceAuditHistory(input: {
  workspaceId: string;
  before?: { occurredAt: string; id: number } | null;
  limit?: number;
}): Promise<{
  rows: AuditRow[];
  next: { occurredAt: string; id: number } | null;
} | null> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  const client = await createSessionClient();
  if (!client) return null;
  const limit = Math.max(1, Math.min(input.limit ?? 25, 100));
  const { data, error } = await client.rpc('po_workspace_audit_history', {
    p_workspace_id: input.workspaceId,
    p_before: input.before?.occurredAt ?? null,
    p_before_id: input.before?.id ?? null,
    p_limit: limit + 1,
  });
  if (error || !data || typeof data !== 'object') return null;
  const payload = data as { status?: string; rows?: unknown };
  if (payload.status !== 'ok' || !Array.isArray(payload.rows)) return null;
  const rows = payload.rows.filter((row): row is AuditRow =>
    Boolean(
      row &&
      typeof row === 'object' &&
      typeof (row as AuditRow).id === 'number' &&
      typeof (row as AuditRow).occurred_at === 'string' &&
      typeof (row as AuditRow).action === 'string' &&
      typeof (row as AuditRow).target_id === 'string',
    ),
  );
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    rows: page,
    next:
      hasMore && last ? { occurredAt: last.occurred_at, id: last.id } : null,
  };
}
