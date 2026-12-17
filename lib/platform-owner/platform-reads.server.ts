import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';

export type PlatformReadResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'not_permitted' }
  | { status: 'invalid_input' }
  | { status: 'not_found' }
  | { status: 'unavailable' };

export type PlatformClientCounts = {
  totals: {
    clients: number;
    active: number;
    frozen: number;
    expiring: number;
    expired: number;
    awaiting_activation: number;
    pending_approvals: number;
    new_clients: number;
  };
  workspace_total: number;
  workspaces: Array<{
    workspace_id: string;
    workspace_name: string;
    clients: number;
    active: number;
    frozen: number;
    expiring: number;
    expired: number;
    awaiting_activation: number;
    pending_approvals: number;
    new_clients: number;
  }>;
};

export type PlatformWorkforceRollup = {
  trainers: number;
  sales: number;
  workspace_owners: number;
  clients: number;
  assigned_clients: number;
  unassigned_clients: number;
  avg_clients_per_trainer: number | null;
  median_clients_per_trainer: number | null;
  max_clients_per_trainer: number | null;
  distribution: Array<{
    label: string;
    min: number;
    max: number | null;
    trainers: number;
  }>;
  capacity: { rule: string | null; over_capacity_trainers: number | null };
};

export type PlatformPaymentQueue = {
  as_of: string;
  filter: 'overdue' | 'upcoming';
  items: Array<{
    obligation_id: string;
    workspace_id: string;
    workspace_name: string;
    client_id: string;
    client_name: string | null;
    subscription_id: string;
    seq: number;
    amount_minor: string;
    currency: string;
    due_on: string;
    days_overdue: number;
  }>;
  next_cursor: { due_on: string; id: string } | null;
  totals: Array<{ currency: string; count: number; amount_minor: string }>;
};

export type PlatformClientDirectory = {
  items: Array<{
    client_id: string;
    name: string | null;
    workspace_id: string;
    workspace_name: string;
    trainer_user_id: string | null;
    trainer_name: string | null;
    status: string;
  }>;
  next_cursor: { name: string; id: string } | null;
};

type RpcStatus = { status?: string };
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function poClient() {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner')
    return { status: 'not_permitted' as const };
  const client = await createSessionClient();
  return client
    ? { status: 'ok' as const, client }
    : { status: 'unavailable' as const };
}

function result<T>(
  error: { code?: string } | null,
  data: unknown,
): PlatformReadResult<T> {
  if (error)
    return error.code === '42501'
      ? { status: 'not_permitted' }
      : { status: 'unavailable' };
  if (!data || typeof data !== 'object') return { status: 'unavailable' };
  const payload = data as RpcStatus;
  if (payload.status === 'ok') return { status: 'ok', data: data as T };
  if (payload.status === 'invalid_input') return { status: 'invalid_input' };
  if (payload.status === 'not_found') return { status: 'not_found' };
  if (payload.status === 'not_permitted') return { status: 'not_permitted' };
  return { status: 'unavailable' };
}

export async function loadPlatformClientCounts(input: {
  monthStart: string;
  workspaceId?: string | null;
}): Promise<PlatformReadResult<PlatformClientCounts>> {
  if (
    !/^\d{4}-\d{2}-01$/.test(input.monthStart) ||
    (input.workspaceId != null && !UUID.test(input.workspaceId))
  )
    return { status: 'invalid_input' };
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc('po_platform_client_counts', {
    p_month_start: input.monthStart,
    p_workspace_limit: 10,
    p_workspace_id: input.workspaceId ?? null,
    p_expiring_hours: 336,
  });
  return result(error, data);
}

export async function loadPlatformWorkforceRollup(
  input: {
    workspaceId?: string | null;
  } = {},
): Promise<PlatformReadResult<PlatformWorkforceRollup>> {
  if (input.workspaceId != null && !UUID.test(input.workspaceId))
    return { status: 'invalid_input' };
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc(
    'po_platform_workforce_rollup',
    {
      p_workspace_id: input.workspaceId ?? null,
    },
  );
  return result(error, data);
}

export async function loadPlatformPaymentQueue(input: {
  status: 'overdue' | 'upcoming';
  workspaceId?: string | null;
  limit?: number;
  cursor?: { dueOn: string; id: string } | null;
  horizonDays?: number;
}): Promise<PlatformReadResult<PlatformPaymentQueue>> {
  if (
    !['overdue', 'upcoming'].includes(input.status) ||
    (input.workspaceId != null && !UUID.test(input.workspaceId)) ||
    (input.limit != null &&
      (!Number.isInteger(input.limit) ||
        input.limit < 1 ||
        input.limit > 100)) ||
    (input.horizonDays != null &&
      (!Number.isInteger(input.horizonDays) ||
        input.horizonDays < 1 ||
        input.horizonDays > 365)) ||
    (input.cursor != null &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(input.cursor.dueOn) ||
        !UUID.test(input.cursor.id)))
  )
    return { status: 'invalid_input' };
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc('po_platform_payment_queue', {
    p_status: input.status,
    p_workspace_id: input.workspaceId ?? null,
    p_limit: input.limit ?? 25,
    p_cursor_due: input.cursor?.dueOn ?? null,
    p_cursor_id: input.cursor?.id ?? null,
    p_horizon_days: input.horizonDays ?? 14,
  });
  return result(error, data);
}

export async function searchPlatformClients(input: {
  search?: string;
  workspaceId?: string | null;
  trainerId?: string | null;
  unassigned?: boolean;
  limit?: number;
  cursor?: { name: string; id: string } | null;
}): Promise<PlatformReadResult<PlatformClientDirectory>> {
  if (
    (input.search != null && input.search.length > 100) ||
    (input.workspaceId != null && !UUID.test(input.workspaceId)) ||
    (input.trainerId != null && !UUID.test(input.trainerId)) ||
    (input.unassigned === true && input.trainerId != null) ||
    (input.limit != null &&
      (!Number.isInteger(input.limit) ||
        input.limit < 1 ||
        input.limit > 100)) ||
    (input.cursor != null &&
      (input.cursor.name.length > 400 || !UUID.test(input.cursor.id))) ||
    (input.unassigned != null && typeof input.unassigned !== 'boolean')
  )
    return { status: 'invalid_input' };
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc(
    'po_platform_client_directory',
    {
      p_search: input.search ?? null,
      p_workspace_id: input.workspaceId ?? null,
      p_trainer_id: input.trainerId ?? null,
      p_unassigned: input.unassigned ?? false,
      p_limit: input.limit ?? 25,
      p_cursor_name: input.cursor?.name ?? null,
      p_cursor_id: input.cursor?.id ?? null,
    },
  );
  return result(error, data);
}
