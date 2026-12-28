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

/** Three counts of the same wait. Each screen names the one it shows; they are not meant to be equal. */
export type PlatformFxWaiting = {
  /** Collections without a rate: what Priorities, the bell and the Dashboard queue count. */
  payments: number;
  corrections: number;
  refunds: number;
  /** Every line left out of the EGP totals, refunds included: what sits beside a converted amount. */
  transactions: number;
  /** Distinct currency and day. null when some line has no known rate day. */
  missing_rates: number | null;
  since: string | null;
  rates: Array<{
    currency: string;
    day: string;
    payments: number;
    transactions: number;
  }>;
  workspaces: Array<{
    workspace_id: string;
    payments: number;
    transactions: number;
    since: string;
  }>;
};

type CurrencyCount = { currency: string; count: number; amount_minor: string };
export type PlatformDueCalendar = {
  /** Today in Cairo. */
  as_of: string;
  horizon_days: number;
  days: Array<CurrencyCount & { due_on: string }>;
  upcoming: CurrencyCount[];
  overdue: CurrencyCount[];
  oldest_due_on: string | null;
  workspaces: Array<{
    workspace_id: string;
    workspace_name: string;
    overdue_count: number;
    oldest_due_on: string | null;
    overdue: CurrencyCount[];
    upcoming_count: number;
    upcoming: CurrencyCount[];
  }>;
};

/** Workspaces that are not listed have no limit set. */
export type PlatformCapacity = {
  workspaces: Array<{
    workspace_id: string;
    seats: Array<{
      kind: 'clients' | 'trainers' | 'sales';
      used: number;
      limit: number | null;
    }>;
  }>;
};

export type PlatformMonthPoint = {
  clients: number;
  egp_minor: string;
  fx_waiting: number;
};
export type PlatformMonthRow = {
  now: PlatformMonthPoint;
  previous: PlatformMonthPoint;
  /** The month before at the same day and time. null when the month on screen is closed. */
  same_point: PlatformMonthPoint | null;
};
export type PlatformMonthCompare = {
  month: string;
  previous_month: string;
  running: boolean;
  platform: PlatformMonthRow;
  workspaces: Array<PlatformMonthRow & { workspace_id: string }>;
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
  /** How many workspaces come back, largest first. The totals always cover all of them. */
  workspaces?: number;
}): Promise<PlatformReadResult<PlatformClientCounts>> {
  if (
    !/^\d{4}-\d{2}-01$/.test(input.monthStart) ||
    (input.workspaces != null &&
      (!Number.isInteger(input.workspaces) ||
        input.workspaces < 1 ||
        input.workspaces > 1000)) ||
    (input.workspaceId != null && !UUID.test(input.workspaceId))
  )
    return { status: 'invalid_input' };
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc('po_platform_client_counts', {
    p_month_start: input.monthStart,
    p_workspace_limit: input.workspaces ?? 10,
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

/**
 * Every payment due on one day, a page at a time. The queue runs forward from a cursor, so one day is what
 * follows the last possible row of the day before it.
 */
export async function loadPlatformPaymentsOfDay(input: {
  day: string;
  today: string;
  workspaceId?: string | null;
  limit?: number;
  cursor?: { dueOn: string; id: string } | null;
}): Promise<PlatformReadResult<PlatformPaymentQueue>> {
  const at = Date.parse(input.day);
  const ahead = Math.round((at - Date.parse(input.today)) / 86_400_000);
  if (!Number.isInteger(ahead) || ahead < 0 || ahead > 365)
    return { status: 'invalid_input' };
  const read = await loadPlatformPaymentQueue({
    status: 'upcoming',
    workspaceId: input.workspaceId,
    limit: input.limit ?? 100,
    horizonDays: Math.max(1, ahead),
    cursor: input.cursor ?? {
      dueOn: new Date(at - 86_400_000).toISOString().slice(0, 10),
      id: 'ffffffff-ffff-4fff-bfff-ffffffffffff',
    },
  });
  if (read.status !== 'ok') return read;
  const items = read.data.items.filter((row) => row.due_on === input.day);
  return {
    status: 'ok',
    data: {
      ...read.data,
      items,
      next_cursor:
        items.length === read.data.items.length ? read.data.next_cursor : null,
    },
  };
}

export async function loadPlatformFxWaiting(
  input: { workspaceId?: string | null; monthStart?: string | null } = {},
): Promise<PlatformReadResult<PlatformFxWaiting>> {
  if (
    (input.workspaceId != null && !UUID.test(input.workspaceId)) ||
    (input.monthStart != null && !/^\d{4}-\d{2}-01$/.test(input.monthStart))
  )
    return { status: 'invalid_input' };
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc('po_platform_fx_waiting', {
    p_workspace_id: input.workspaceId ?? null,
    p_month_start: input.monthStart ?? null,
  });
  return result(error, data);
}

export async function loadPlatformDueCalendar(
  input: { workspaceId?: string | null; horizonDays?: number } = {},
): Promise<PlatformReadResult<PlatformDueCalendar>> {
  if (
    (input.workspaceId != null && !UUID.test(input.workspaceId)) ||
    (input.horizonDays != null &&
      (!Number.isInteger(input.horizonDays) ||
        input.horizonDays < 1 ||
        input.horizonDays > 365))
  )
    return { status: 'invalid_input' };
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc('po_platform_due_calendar', {
    p_workspace_id: input.workspaceId ?? null,
    p_horizon_days: input.horizonDays ?? 14,
  });
  return result(error, data);
}

export async function loadPlatformCapacity(): Promise<
  PlatformReadResult<PlatformCapacity>
> {
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc('po_platform_capacity');
  return result(error, data);
}

export async function loadPlatformMonthCompare(input: {
  monthStart: string;
}): Promise<PlatformReadResult<PlatformMonthCompare>> {
  if (!/^\d{4}-\d{2}-01$/.test(input.monthStart))
    return { status: 'invalid_input' };
  const auth = await poClient();
  if (auth.status !== 'ok') return auth;
  const { data, error } = await auth.client.rpc('po_platform_month_compare', {
    p_month_start: input.monthStart,
  });
  return result(error, data);
}
