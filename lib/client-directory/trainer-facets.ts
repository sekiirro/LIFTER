import 'server-only';
import type { Actor } from '../auth/authorize';
import { canReadDirectory } from './query';
import { isUuid } from '../client-access/portal-projection';

export type ClientTrainerFacet = {
  trainers: Array<{ id: string; displayName: string }>;
  unassignedCount: number;
};

export type ClientTrainerFacetResult =
  | ({ status: 'ok' } & ClientTrainerFacet)
  | { status: 'invalid_input' | 'not_permitted' | 'unavailable' };

type DirectoryRpc = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).sort().join('|') === [...keys].sort().join('|');
}

/** Same application workspace wall as the directory read; SQL repeats it. */
export async function loadClientTrainerFacets(
  client: DirectoryRpc,
  actor: Actor,
  workspaceId: unknown,
): Promise<ClientTrainerFacetResult> {
  if (typeof workspaceId !== 'string' || !isUuid(workspaceId))
    return { status: 'invalid_input' };
  if (!canReadDirectory(actor, workspaceId)) return { status: 'not_permitted' };

  try {
    const { data, error } = await client.rpc('staff_client_trainer_facets', {
      p_workspace_id: workspaceId,
    });
    if (error) {
      const code = isRecord(error) ? error.code : undefined;
      return code === '42501'
        ? { status: 'not_permitted' }
        : { status: 'unavailable' };
    }
    if (
      !isRecord(data) ||
      !hasExactKeys(data, ['status', 'trainers', 'unassigned_count']) ||
      data.status !== 'ok' ||
      !Array.isArray(data.trainers) ||
      !Number.isSafeInteger(data.unassigned_count) ||
      Number(data.unassigned_count) < 0
    )
      return { status: 'unavailable' };

    const trainers: ClientTrainerFacet['trainers'] = [];
    for (const value of data.trainers) {
      if (
        !isRecord(value) ||
        !hasExactKeys(value, ['id', 'display_name']) ||
        typeof value.id !== 'string' ||
        !isUuid(value.id) ||
        typeof value.display_name !== 'string' ||
        !value.display_name.trim()
      )
        return { status: 'unavailable' };
      trainers.push({ id: value.id, displayName: value.display_name });
    }
    return {
      status: 'ok',
      trainers,
      unassignedCount: Number(data.unassigned_count),
    };
  } catch {
    return { status: 'unavailable' };
  }
}
