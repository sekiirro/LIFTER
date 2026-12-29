'use server';
import { revalidatePath } from 'next/cache';
import { createManualClient } from '../../../lib/client-accounts/manual-create';
import type { ManualClientResult } from '../../../lib/client-accounts/manual-create';
import {
  loadClientDirectoryV2,
  loadPlatformClientDirectoryV2,
} from '../../../lib/client-directory/service';
import { loadClientTrainerFacets } from '../../../lib/client-directory/trainer-facets';
import { getActor } from '../../../lib/auth/actor';
import { canReadDirectory } from '../../../lib/client-directory/query';
import { createSessionClient } from '../../../lib/supabase/server';
import {
  getClientTablePreferences,
  resetClientTablePreferences,
  saveClientTablePreferences,
} from '../../../lib/client-directory/preferences';
import { loadClientFilterOptions } from '../../../lib/client-directory/filter-options';
import { isUuid } from '../../../lib/client-access/portal-projection';
import type { ClientDirectoryRow } from '../../../lib/client-directory/directory-v2';
import {
  readListFacts,
  readListPlace,
} from '../../../lib/client-directory/owner-list.server';
import { exportSelectedClients } from '../../../lib/client-directory/bulk-export';
import {
  commitClientCsv,
  previewClientCsv,
} from '../../../lib/client-directory/csv-import-service';

export async function createManualClientAction(
  input: unknown,
): Promise<ManualClientResult> {
  const result = await createManualClient(input);
  if (result.status === 'ok') revalidatePath('/clients');
  return result;
}

export async function loadClientsDirectoryAction(input: unknown) {
  const actor = await getActor();
  const client = actor ? await createSessionClient() : null;
  if (!actor || !client) return { status: 'not_permitted' as const };
  if (
    input &&
    typeof input === 'object' &&
    !Array.isArray(input) &&
    (input as Record<string, unknown>).workspaceId == null
  ) {
    return loadPlatformClientDirectoryV2(client, actor, input);
  }
  return loadClientDirectoryV2(client, actor, input);
}

/** A question of an owner's list, answered at once: how many, where the pages begin, and the page asked for. One pass, one call. */
export async function openClientsAction(
  input: unknown,
  page: number,
): Promise<
  | {
      status: 'ok';
      total: number;
      cursors: string[];
      page: number;
      rows: ClientDirectoryRow[];
    }
  | { status: 'not_permitted' | 'unavailable' }
> {
  const actor = await getActor(),
    client = actor ? await createSessionClient() : null;
  if (!actor || !client) return { status: 'not_permitted' };
  const q = (
      input && typeof input === 'object' && !Array.isArray(input) ? input : {}
    ) as Record<string, unknown>,
    place = await readListPlace(
      client,
      actor,
      typeof q.workspaceId === 'string' ? q.workspaceId : null,
      {
        searchTokens: q.searchTokens,
        filters: (q.filters ?? {}) as Record<string, unknown>,
        sort: q.sort,
      },
      null,
      Number.isSafeInteger(page) && page >= 0 ? Math.min(page, 100_000) : 0,
    );
  return place?.opened
    ? {
        status: 'ok',
        total: place.total,
        cursors: place.cursors,
        page: place.opened.page,
        rows: place.opened.rows,
      }
    : { status: 'unavailable' };
}
/** What the rows on the screen draw. `workspaceId`: the gym of a gym's owner; the Platform Owner needs none. */
export async function clientRowsAction(
  ids: string[],
  workspaceId: string | null,
) {
  const actor = await getActor(),
    client = actor ? await createSessionClient() : null;
  return client && Array.isArray(ids)
    ? readListFacts(client, actor, workspaceId, ids)
    : null;
}

export async function loadClientFilterOptionsAction(input: unknown) {
  return loadClientFilterOptions(input);
}

export async function loadClientTrainerFacetsAction(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return { status: 'invalid_input' as const };
  const workspaceId = (input as Record<string, unknown>).workspaceId;
  const actor = await getActor();
  if (!actor) return { status: 'not_permitted' as const };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' as const };
  return loadClientTrainerFacets(client, actor, workspaceId);
}
export async function getClientTablePreferencesAction(input: unknown) {
  return getClientTablePreferences(input);
}

export async function saveClientTablePreferencesAction(input: unknown) {
  return saveClientTablePreferences(input);
}

export async function resetClientTablePreferencesAction(input: unknown) {
  return resetClientTablePreferences(input);
}

export async function reassignClientTrainerAction(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return { status: 'invalid_input' as const };
  const value = input as Record<string, unknown>;
  if (
    typeof value.workspaceId !== 'string' ||
    typeof value.clientId !== 'string' ||
    typeof value.trainerUserId !== 'string' ||
    !isUuid(value.workspaceId) ||
    !isUuid(value.clientId) ||
    !isUuid(value.trainerUserId)
  )
    return { status: 'invalid_input' as const };
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner')
    return { status: 'not_permitted' as const };
  const client = await createSessionClient();
  if (!client || !canReadDirectory(actor, value.workspaceId))
    return { status: 'not_permitted' as const };
  const { data, error } = await client.rpc(
    'assign_client_responsible_trainer',
    {
      p_workspace_id: value.workspaceId,
      p_client_id: value.clientId,
      p_trainer_user_id: value.trainerUserId,
    },
  );
  if (error) return { status: 'unavailable' as const };
  if (
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    (data as Record<string, unknown>).status === 'ok'
  ) {
    revalidatePath('/clients');
    const assignmentId = (data as Record<string, unknown>).assignment_id;
    return typeof assignmentId === 'string' && isUuid(assignmentId)
      ? { status: 'ok' as const, assignmentId }
      : { status: 'unavailable' as const };
  }
  const status =
    data && typeof data === 'object' && !Array.isArray(data)
      ? (data as Record<string, unknown>).status
      : null;
  return status === 'not_permitted'
    ? { status: 'not_permitted' as const }
    : { status: 'invalid_input' as const };
}

export async function exportSelectedClientsAction(input: unknown) {
  const actor = await getActor();
  if (!actor) return { status: 'not_permitted' as const };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' as const };
  return exportSelectedClients(client, actor, input);
}

export async function previewClientCsvAction(input: unknown) {
  return previewClientCsv(input);
}

export async function commitClientCsvAction(input: unknown) {
  const result = await commitClientCsv(input);
  if (
    result.status === 'ok' &&
    result.rows.some((row) => row.status === 'created')
  )
    revalidatePath('/clients');
  return result;
}
