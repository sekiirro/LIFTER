'use server';

import { getActor } from '../../lib/auth/actor';
import { createSessionClient } from '../../lib/supabase/server';
import { FEATURES, type FeatureId } from '../../lib/platform-owner/features';
import { readWorkspaceAuditHistory } from '../../lib/platform-owner/limits.server';

export type WorkspaceMutationResult =
  | { ok: true }
  | {
      ok: false;
      code: 'not_permitted' | 'invalid' | 'capacity_reached' | 'unavailable';
    };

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

export async function setWorkspaceLimitsAction(input: {
  workspaceId: string;
  maxClients: number | null;
  maxTrainers: number | null;
  maxSales: number | null;
}): Promise<WorkspaceMutationResult> {
  const access = await poClient();
  if ('error' in access)
    return { ok: false, code: access.error ?? 'unavailable' };
  if (
    !input.workspaceId ||
    [input.maxClients, input.maxTrainers, input.maxSales].some(
      (n) => n !== null && (!Number.isSafeInteger(n) || n <= 0),
    )
  )
    return { ok: false, code: 'invalid' };
  const { data, error } = await access.client.rpc('po_set_workspace_limits', {
    p_workspace_id: input.workspaceId,
    p_max_clients: input.maxClients,
    p_max_trainers: input.maxTrainers,
    p_max_sales: input.maxSales,
  });
  if (error)
    return {
      ok: false,
      code: error.message.includes('not_permitted')
        ? 'not_permitted'
        : 'unavailable',
    };
  return data &&
    typeof data === 'object' &&
    (data as { status?: string }).status === 'ok'
    ? { ok: true }
    : { ok: false, code: 'invalid' };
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

export async function confirmWorkspaceLimitsAction(input: {
  workspaceId: string;
  maxClients: number | null;
  maxTrainers: number | null;
  maxSales: number | null;
  reviewedIds: string[];
}): Promise<
  | { ok: true; queued: number; shortfall: number }
  | { ok: false; code: 'not_permitted' | 'invalid' | 'changed' | 'unavailable' }
> {
  const access = await poClient();
  if ('error' in access)
    return { ok: false, code: access.error ?? 'unavailable' };
  if (
    !input.workspaceId ||
    input.maxClients === null ||
    !Array.isArray(input.reviewedIds)
  )
    return { ok: false, code: 'invalid' };
  const { data, error } = await access.client.rpc(
    'po_confirm_workspace_limits',
    {
      p_workspace_id: input.workspaceId,
      p_max_clients: input.maxClients,
      p_max_trainers: input.maxTrainers,
      p_max_sales: input.maxSales,
      p_reviewed_ids: input.reviewedIds,
    },
  );
  if (error)
    return {
      ok: false,
      code: error.message.includes('not_permitted')
        ? 'not_permitted'
        : 'unavailable',
    };
  const payload = data as {
    status?: string;
    queued_deletions?: number;
    shortfall?: number;
  } | null;
  if (payload?.status === 'changed') return { ok: false, code: 'changed' };
  if (payload?.status !== 'ok') return { ok: false, code: 'invalid' };
  return {
    ok: true,
    queued: Number(payload.queued_deletions ?? 0),
    shortfall: Number(payload.shortfall ?? 0),
  };
}

export async function setWorkspaceLifecycleAction(input: {
  workspaceId: string;
  action: 'suspend' | 'reactivate' | 'archive' | 'unarchive';
}): Promise<WorkspaceMutationResult> {
  const access = await poClient();
  if ('error' in access)
    return { ok: false, code: access.error ?? 'unavailable' };
  const { data, error } = await access.client.rpc(
    'po_set_workspace_lifecycle',
    {
      p_workspace_id: input.workspaceId,
      p_action: input.action,
    },
  );
  if (error)
    return {
      ok: false,
      code: error.message.includes('not_permitted')
        ? 'not_permitted'
        : 'unavailable',
    };
  return data &&
    typeof data === 'object' &&
    (data as { status?: string }).status === 'ok'
    ? { ok: true }
    : { ok: false, code: 'invalid' };
}

export async function setWorkspaceFeatureAction(input: {
  workspaceId: string;
  featureId: FeatureId;
  enabled: boolean;
}): Promise<WorkspaceMutationResult> {
  const access = await poClient();
  if ('error' in access)
    return { ok: false, code: access.error ?? 'unavailable' };
  if (
    !input.workspaceId ||
    !FEATURES.some((feature) => feature.id === input.featureId) ||
    typeof input.enabled !== 'boolean'
  )
    return { ok: false, code: 'invalid' };
  const { data, error } = await access.client.rpc('po_set_workspace_feature', {
    p_workspace_id: input.workspaceId,
    p_feature_id: input.featureId,
    p_enabled: input.enabled,
  });
  if (error)
    return {
      ok: false,
      code: error.message.includes('not_permitted')
        ? 'not_permitted'
        : 'unavailable',
    };
  return data &&
    typeof data === 'object' &&
    (data as { status?: string }).status === 'ok'
    ? { ok: true }
    : { ok: false, code: 'invalid' };
}

export async function readWorkspaceAuditHistoryAction(input: {
  workspaceId: string;
  before?: { occurredAt: string; id: number } | null;
  limit?: number;
}) {
  return readWorkspaceAuditHistory(input);
}
