import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import type { CapacityState } from './workspaces';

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
