'use server';

import { getActor } from '../../lib/auth/actor';
import { createSessionClient } from '../../lib/supabase/server';

export type ClientOveragePreview = {
  overage: number;
  selectedIds: string[];
  clients: { id: string; name: string | null; expiredOn: string | null }[];
  shortfall: number;
};

async function poClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner')
    return { error: 'not_permitted' as const };
  const client = await createSessionClient();
  return client ? { client } : { error: 'unavailable' as const };
}

export async function previewClientOverageAction(input: {
  workspaceId: string;
  maxClients: number | null;
}): Promise<
  | { ok: true; preview: ClientOveragePreview }
  | { ok: false; code: 'not_permitted' | 'invalid' | 'unavailable' }
> {
  const access = await poClient();
  if ('error' in access)
    return { ok: false, code: access.error ?? 'unavailable' };
  if (
    !input.workspaceId ||
    (input.maxClients !== null &&
      (!Number.isSafeInteger(input.maxClients) || input.maxClients <= 0))
  )
    return { ok: false, code: 'invalid' };
  const { data, error } = await access.client.rpc('po_preview_client_overage', {
    p_workspace_id: input.workspaceId,
    p_new_limit: input.maxClients,
  });
  if (error)
    return {
      ok: false,
      code: error.message.includes('not_permitted')
        ? 'not_permitted'
        : 'unavailable',
    };
  const payload = data as {
    status?: string;
    overage?: number;
    selected_ids?: unknown;
    eligible?: unknown;
    shortfall?: number;
  } | null;
  if (
    !payload ||
    payload.status !== 'ok' ||
    !Array.isArray(payload.selected_ids) ||
    !Array.isArray(payload.eligible)
  )
    return { ok: false, code: 'unavailable' };
  return {
    ok: true,
    preview: {
      overage: Number(payload.overage ?? 0),
      selectedIds: payload.selected_ids.filter(
        (id): id is string => typeof id === 'string',
      ),
      clients: payload.eligible.flatMap((row) => {
        if (
          !row ||
          typeof row !== 'object' ||
          typeof (row as { id?: unknown }).id !== 'string'
        )
          return [];
        const client = row as {
          id: string;
          name?: unknown;
          expired_on?: unknown;
        };
        return [
          {
            id: client.id,
            name: typeof client.name === 'string' ? client.name : null,
            expiredOn:
              typeof client.expired_on === 'string' ? client.expired_on : null,
          },
        ];
      }),
      shortfall: Number(payload.shortfall ?? 0),
    },
  };
}
