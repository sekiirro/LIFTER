import 'server-only';
import { authorize } from '../auth/authorize';
import { loadActorRows } from '../auth/actor';
import { createSessionClient } from '../supabase/server';

import type { LedgerRow } from './ledger';

type ReadFailure = { status: 'not_permitted' | 'unavailable' };
type SafeResult = Record<string, unknown>;
export type ApprovalQueueState = 'pending' | 'approved' | 'rejected';
export type ApprovalQueueTotals = Record<ApprovalQueueState, number>;
export type ApprovalQueueStatusFilter =
  'pending-approval' | 'approved' | 'rejected';
export type ApprovalQueueItem = {
  client_id: string;
  name: string;
  signup_time: string;
  approval_state: ApprovalQueueStatusFilter;
  offer_version_label: string;
  price_minor: string;
  currency: string;
};
export type ApprovalQueueResult =
  | ReadFailure
  | {
      status: 'ok';
      items: ApprovalQueueItem[];
      totals: ApprovalQueueTotals;
      next_cursor: string | null;
    };
export type WorkspacePaymentQueueAmount = {
  currency: string;
  unpaid_minor: string;
};
export type WorkspacePaymentQueueItem = {
  client_id: string;
  subscription_id: string | null;
  name: string;
  package_name: string | null;
  approval_state: string;
  payment_status: 'installment' | 'paid' | 'refunded' | 'notApproved';
  price_minor: string;
  currency: string;
  unpaid_by_currency: WorkspacePaymentQueueAmount[];
};
export type PaymentQueueStatus =
  'all' | 'installment' | 'paid' | 'refunded' | 'notApproved';
export type PaymentQueueTotals = Record<PaymentQueueStatus, number>;
export type WorkspacePaymentQueueResult =
  | ReadFailure
  | {
      status: 'ok';
      items: WorkspacePaymentQueueItem[];
      totals: PaymentQueueTotals;
      unpaid_totals: WorkspacePaymentQueueAmount[];
      next_cursor: string | null;
    };
type Session = {
  client: NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
  actor: NonNullable<Awaited<ReturnType<typeof loadActorRows>>>;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUEUE_ITEM_FIELDS = [
  'client_id',
  'name',
  'signup_time',
  'approval_state',
  'offer_version_label',
  'price_minor',
  'currency',
] as const;
const PAYMENT_QUEUE_FIELDS = [
  'client_id',
  'subscription_id',
  'name',
  'package_name',
  'approval_state',
  'payment_status',
  'price_minor',
  'currency',
  'unpaid_by_currency',
] as const;
const OBLIGATION_FIELDS = [
  'obligation_id',
  'seq',
  'amount_minor',
  'currency',
  'due_on',
  'paid',
  'revision',
  'tail_event_id',
  'kind',
  'refunded_minor',
  'refund_state',
  'cancelled',
  'cancelled_on',
  'collected_on',
  'effective_on',
  'recorded_by',
  'activation_eligible',
] as const;
const COMMISSION_FIELDS = [
  'event_id',
  'installment_seq',
  'revision',
  'kind',
  'rate_bp',
  'commission_minor',
  'reverses_event_id',
] as const;

function object(value: unknown): value is SafeResult {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function pick(value: unknown, fields: readonly string[]): SafeResult {
  if (!object(value)) return {};
  const result: SafeResult = {};
  for (const field of fields)
    if (Object.hasOwn(value, field)) result[field] = value[field];
  return result;
}

function currencyAmounts(value: unknown): WorkspacePaymentQueueAmount[] | null {
  if (!Array.isArray(value)) return null;
  const amounts: WorkspacePaymentQueueAmount[] = [];
  for (const entry of value) {
    if (
      !object(entry) ||
      typeof entry.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(entry.currency) ||
      typeof entry.unpaid_minor !== 'string' ||
      !/^[0-9]+$/.test(entry.unpaid_minor)
    )
      return null;
    amounts.push({
      currency: entry.currency,
      unpaid_minor: entry.unpaid_minor,
    });
  }
  return amounts;
}

function uuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}
function safeStatus(
  value: unknown,
): 'not_permitted' | 'unavailable' | 'stale_state' | 'key_conflict' | null {
  if (!object(value) || typeof value.status !== 'string') return null;
  if (
    ['not_permitted', 'unavailable', 'stale_state', 'key_conflict'].includes(
      value.status,
    )
  )
    return value.status as ReturnType<typeof safeStatus>;
  return null;
}

async function signedSession(): Promise<Session | null> {
  const client = await createSessionClient();
  if (!client) return null;
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) return null;
  const actor = await loadActorRows(client, data.user.id);
  return actor ? { client, actor } : null;
}

async function authorizedSession(
  workspaceId: string,
  capability: 'approve_registration' | 'record_payment',
  ownersOnly: boolean,
): Promise<Session | ReadFailure> {
  if (!uuid(workspaceId)) return { status: 'not_permitted' };
  const session = await signedSession();
  if (
    !session ||
    !authorize(session.actor, capability, workspaceId) ||
    (ownersOnly &&
      session.actor.role !== 'platform_owner' &&
      session.actor.role !== 'workspace_owner')
  )
    return { status: 'not_permitted' };
  return session;
}

function isFailure(value: Session | ReadFailure): value is ReadFailure {
  return 'status' in value;
}

async function callReader(
  name: string,
  args: Record<string, unknown>,
  workspaceId: string,
  capability: 'approve_registration' | 'record_payment',
  ownersOnly: boolean,
): Promise<unknown | ReadFailure> {
  try {
    const session = await authorizedSession(
      workspaceId,
      capability,
      ownersOnly,
    );
    if (isFailure(session)) return session;
    const { data, error } = await session.client.rpc(name, args);
    if (error) return { status: 'unavailable' };
    return data;
  } catch {
    return { status: 'unavailable' };
  }
}

function pagination(
  input: unknown,
): { workspaceId: string; cursorId: string | null; pageSize: number } | null {
  if (!object(input) || !uuid(input.workspaceId)) return null;
  if (
    Object.keys(input).some(
      (key) => !['workspaceId', 'cursorId', 'pageSize', 'status'].includes(key),
    )
  )
    return null;
  const cursorId = input.cursorId ?? null;
  const pageSize = input.pageSize ?? 20;
  if (
    !(cursorId === null || uuid(cursorId)) ||
    !Number.isSafeInteger(pageSize) ||
    Number(pageSize) < 1 ||
    Number(pageSize) > 100
  )
    return null;
  return {
    workspaceId: input.workspaceId,
    cursorId,
    pageSize: Number(pageSize),
  };
}

function okQueue(
  data: unknown,
  fields: readonly string[],
  includePaymentTotals = false,
): SafeResult | ReadFailure {
  const failure = safeStatus(data);
  if (failure)
    return {
      status: failure === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  if (!object(data) || data.status !== 'ok' || !Array.isArray(data.items))
    return { status: 'unavailable' };
  const items: SafeResult[] = [];
  for (const item of data.items) {
    const projected = pick(item, fields);
    if (fields.includes('unpaid_by_currency')) {
      const amounts = object(item)
        ? currencyAmounts(item.unpaid_by_currency)
        : null;
      if (amounts === null) return { status: 'unavailable' };
      projected.unpaid_by_currency = amounts;
    }
    items.push(projected);
  }
  if (includePaymentTotals && !Array.isArray(data.totals))
    return { status: 'unavailable' };
  const cursor = data.next_cursor ?? null;
  if (!(cursor === null || uuid(cursor))) return { status: 'unavailable' };
  const result: SafeResult = { status: 'ok', items };
  if (includePaymentTotals)
    result.totals = (data.totals as unknown[]).map((item) =>
      pick(item, ['currency', 'unpaid_minor']),
    );
  result.next_cursor = cursor;
  return result;
}

export async function readRegistrationApprovalQueue(
  input: unknown,
): Promise<ApprovalQueueResult> {
  const page = pagination(input);
  if (
    !page ||
    !object(input) ||
    !['pending-approval', 'approved', 'rejected'].includes(String(input.status))
  )
    return { status: 'not_permitted' };
  const status = input.status as ApprovalQueueStatusFilter;
  const data = await callReader(
    'registration_approval_queue',
    {
      workspace_id: page.workspaceId,
      status_filter: status,
      cursor_id: page.cursorId,
      page_size: page.pageSize,
    },
    page.workspaceId,
    'approve_registration',
    true,
  );
  if (object(data) && data.status && data.status !== 'ok')
    return {
      status: data.status === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  const result = okQueue(data, QUEUE_ITEM_FIELDS);
  if (result.status !== 'ok' || !object(data) || !object(data.totals))
    return {
      status:
        result.status === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  const totals = data.totals;
  if (
    !['pending', 'approved', 'rejected'].every(
      (key) =>
        typeof totals[key] === 'number' &&
        Number.isSafeInteger(totals[key]) &&
        totals[key] >= 0,
    )
  )
    return { status: 'unavailable' };
  const queueItems: ApprovalQueueItem[] = [];
  for (const item of (result as SafeResult).items as SafeResult[]) {
    if (
      !uuid(item.client_id) ||
      typeof item.name !== 'string' ||
      typeof item.signup_time !== 'string' ||
      typeof item.offer_version_label !== 'string' ||
      typeof item.price_minor !== 'string' ||
      !/^[0-9]+$/.test(item.price_minor) ||
      typeof item.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(item.currency) ||
      !['pending-approval', 'approved', 'rejected'].includes(
        String(item.approval_state),
      ) ||
      item.approval_state !== status
    )
      return { status: 'unavailable' };
    queueItems.push(item as ApprovalQueueItem);
  }
  return {
    status: 'ok',
    items: queueItems,
    totals: {
      pending: Number(totals.pending),
      approved: Number(totals.approved),
      rejected: Number(totals.rejected),
    },
    next_cursor: (result as SafeResult).next_cursor as string | null,
  };
}

export async function readRegistrationApprovalReview(
  input: unknown,
): Promise<SafeResult | ReadFailure> {
  if (
    !object(input) ||
    !uuid(input.workspaceId) ||
    !uuid(input.clientId) ||
    Object.keys(input).some((key) => !['workspaceId', 'clientId'].includes(key))
  )
    return { status: 'not_permitted' };
  const data = await callReader(
    'registration_approval_review',
    { workspace_id: input.workspaceId, client_id: input.clientId },
    input.workspaceId,
    'approve_registration',
    true,
  );
  if (object(data) && data.status && data.status !== 'ok')
    return {
      status: data.status === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  if (!object(data) || data.status !== 'ok' || !object(data.item))
    return { status: 'unavailable' };
  const item = pick(data.item, [...QUEUE_ITEM_FIELDS, 'installments']);
  if (Array.isArray(item.installments))
    item.installments = item.installments.map((row) =>
      pick(row, ['seq', 'amount_minor', 'currency', 'issued_day_offset']),
    );
  return { status: 'ok', item };
}

export async function readWorkspacePaymentQueue(
  input: unknown,
): Promise<WorkspacePaymentQueueResult> {
  const page = pagination(input);
  if (
    !page ||
    !object(input) ||
    !['all', 'installment', 'paid', 'refunded', 'notApproved'].includes(
      String(input.status ?? 'all'),
    )
  )
    return { status: 'not_permitted' };
  const data = await callReader(
    'workspace_payment_queue',
    {
      workspace_id: page.workspaceId,
      status_filter:
        object(input) && typeof input.status === 'string'
          ? input.status
          : 'all',
      cursor_id: page.cursorId,
      page_size: page.pageSize,
    },
    page.workspaceId,
    'record_payment',
    false,
  );
  if (object(data) && data.status && data.status !== 'ok')
    return {
      status: data.status === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  const result = okQueue(data, PAYMENT_QUEUE_FIELDS) as SafeResult;
  const rawTotals = object(data) ? data.totals : null;
  const unpaid = object(data) ? currencyAmounts(data.unpaid_totals) : null;
  if (
    result.status !== 'ok' ||
    !Array.isArray(result.items) ||
    !object(rawTotals) ||
    unpaid === null ||
    !(result.next_cursor === null || uuid(result.next_cursor))
  )
    return { status: 'unavailable' };
  const totals: PaymentQueueTotals = {
    all: 0,
    installment: 0,
    paid: 0,
    refunded: 0,
    notApproved: 0,
  };
  for (const status of Object.keys(totals) as PaymentQueueStatus[]) {
    // Older readers predate the refunded bucket: absent means none.
    const count =
      status === 'refunded' && rawTotals[status] === undefined
        ? 0
        : rawTotals[status];
    if (!Number.isSafeInteger(count) || Number(count) < 0)
      return { status: 'unavailable' };
    totals[status] = Number(count);
  }
  return {
    status: 'ok',
    items: result.items as WorkspacePaymentQueueItem[],
    totals,
    unpaid_totals: unpaid,
    next_cursor: result.next_cursor as string | null,
  };
}

export async function readRegistrationApprovalPaymentContext(
  input: unknown,
): Promise<SafeResult | ReadFailure> {
  if (
    !object(input) ||
    !uuid(input.workspaceId) ||
    !uuid(input.clientId) ||
    Object.keys(input).some((key) => !['workspaceId', 'clientId'].includes(key))
  )
    return { status: 'not_permitted' };
  const session = await signedSession();
  if (
    !session ||
    !session.actor.role ||
    !['platform_owner', 'workspace_owner', 'sales'].includes(
      session.actor.role,
    ) ||
    !authorize(session.actor, 'record_payment', input.workspaceId)
  )
    return { status: 'not_permitted' };
  try {
    const { data, error } = await session.client.rpc(
      'registration_approval_payment_context',
      { workspace_id: input.workspaceId, client_id: input.clientId },
    );
    if (error) return { status: 'unavailable' };
    if (
      !object(data) ||
      data.status !== 'ok' ||
      !uuid(data.subscription_id) ||
      !Array.isArray(data.obligations)
    )
      return {
        status:
          data?.status === 'not_permitted' ? 'not_permitted' : 'unavailable',
      };
    const obligations = data.obligations.map((row) => {
      const projected = pick(row, OBLIGATION_FIELDS);
      if (
        !uuid(projected.obligation_id) ||
        !Number.isSafeInteger(projected.seq) ||
        typeof projected.amount_minor !== 'string' ||
        !/^[0-9]+$/.test(projected.amount_minor) ||
        typeof projected.currency !== 'string' ||
        !/^[A-Z]{3}$/.test(projected.currency) ||
        typeof projected.paid !== 'boolean' ||
        !Number.isSafeInteger(projected.revision) ||
        typeof projected.activation_eligible !== 'boolean'
      )
        throw new Error('invalid_payment_context');
      return projected;
    });
    return { status: 'ok', subscriptionId: data.subscription_id, obligations };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function readSubscriptionPaymentStatus(
  input: unknown,
): Promise<SafeResult | ReadFailure> {
  if (
    !object(input) ||
    !uuid(input.workspaceId) ||
    !uuid(input.clientId) ||
    !uuid(input.subscriptionId) ||
    Object.keys(input).some(
      (key) => !['workspaceId', 'clientId', 'subscriptionId'].includes(key),
    )
  )
    return { status: 'not_permitted' };
  const session = await signedSession();
  if (
    !session ||
    !session.actor.role ||
    !['platform_owner', 'workspace_owner', 'sales'].includes(
      session.actor.role,
    ) ||
    !authorize(session.actor, 'record_payment', input.workspaceId)
  )
    return { status: 'not_permitted' };
  const data = await callReader(
    'subscription_payment_status',
    {
      workspace_id: input.workspaceId,
      client_id: input.clientId,
      subscription_id: input.subscriptionId,
    },
    input.workspaceId,
    'record_payment',
    false,
  );
  if (object(data) && data.status && data.status !== 'ok')
    return {
      status: data.status === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  if (!object(data) || data.status !== 'ok' || !Array.isArray(data.obligations))
    return { status: 'unavailable' };
  try {
    const obligations = data.obligations.map((row) => {
      if (
        !object(row) ||
        typeof row.activation_eligible !== 'boolean' ||
        typeof row.cancelled !== 'boolean' ||
        !['none', 'partial', 'refunded'].includes(String(row.refund_state)) ||
        typeof row.refunded_minor !== 'string'
      )
        throw new Error('invalid_payment_status');
      return pick(row, OBLIGATION_FIELDS);
    });
    if (
      // A released account has no name any more. Its payments stay, and so does correcting them.
      !(data.client_name === null || typeof data.client_name === 'string') ||
      typeof data.package_name !== 'string'
    )
      return { status: 'unavailable' };
    return {
      status: 'ok',
      client_name: data.client_name,
      package_name: data.package_name,
      obligations,
    };
  } catch {
    return { status: 'unavailable' };
  }
}

export async function readSubscriptionCommission(
  input: unknown,
): Promise<SafeResult | ReadFailure> {
  if (
    !object(input) ||
    !uuid(input.workspaceId) ||
    !uuid(input.subscriptionId) ||
    Object.keys(input).some(
      (key) => !['workspaceId', 'subscriptionId'].includes(key),
    )
  )
    return { status: 'not_permitted' };
  const data = await callReader(
    'subscription_commission',
    {
      workspace_id: input.workspaceId,
      subscription_id: input.subscriptionId,
    },
    input.workspaceId,
    'record_payment',
    true,
  );
  if (object(data) && data.status && data.status !== 'ok')
    return {
      status: data.status === 'not_permitted' ? 'not_permitted' : 'unavailable',
    };
  if (!object(data) || data.status !== 'ok' || !Array.isArray(data.events))
    return { status: 'unavailable' };
  return {
    status: 'ok',
    events: data.events.map((row) => pick(row, COMMISSION_FIELDS)),
  };
}

export type InboxSort = 'newest' | 'oldest' | 'payment_low' | 'payment_high';
export type InboxStatus = 'pending-approval' | 'approved' | 'rejected';

export type InboxQuery = {
  workspaceId: string;
  status: InboxStatus;
  search: string;
  packageName: string | null;
  currency: string | null;
  sort: InboxSort;
  page: number;
};

export type InboxItem = {
  client_id: string;
  name: string;
  signup_time: string;
  approval_state: string;
  package_name: string;
  first_amount_minor: string;
  currency: string;
};

export type InboxData = {
  status: 'ok';
  page: number;
  matched: number;
  totals: ApprovalQueueTotals;
  packages: string[];
  currencies: string[];
  pending_first_payments: { currency: string; amount_minor: string }[];
  items: InboxItem[];
};

export type DetailData = {
  client_id: string;
  name: string;
  signup_time: string;
  approval_state: 'pending-approval' | 'approved' | 'rejected';
  package_name: string;
  price_minor: string;
  currency: string;
  installments: { seq: number; amount_minor: string; day_offset: number }[];
  receipt_date: string | null;
  subscription_id: string | null;
  /** False for manually added clients, which have no registration record page. */
  has_record: boolean;
  /** Approved records, when the actor may read payments. Authoritative dates. */
  obligations?: {
    seq: number;
    due_on: string | null;
    paid: boolean;
    collected_on: string | null;
  }[];
};

const INBOX_KEYS = [
  'workspaceId',
  'status',
  'search',
  'packageName',
  'currency',
  'sort',
  'page',
];

function inboxFailure(data: unknown): ReadFailure {
  return {
    status:
      object(data) && data.status === 'not_permitted'
        ? 'not_permitted'
        : 'unavailable',
  };
}

export async function readRegistrationApprovalInbox(
  input: unknown,
): Promise<InboxData | ReadFailure> {
  if (
    !object(input) ||
    !uuid(input.workspaceId) ||
    Object.keys(input).some((key) => !INBOX_KEYS.includes(key)) ||
    !['pending-approval', 'approved', 'rejected'].includes(
      input.status as string,
    ) ||
    !['newest', 'oldest', 'payment_low', 'payment_high'].includes(
      input.sort as string,
    ) ||
    typeof input.search !== 'string' ||
    input.search.length > 200 ||
    !(input.packageName === null || typeof input.packageName === 'string') ||
    !(input.currency === null || typeof input.currency === 'string') ||
    !Number.isSafeInteger(input.page) ||
    Number(input.page) < 1
  )
    return { status: 'unavailable' };
  const data = await callReader(
    'registration_approval_inbox',
    {
      workspace_id: input.workspaceId,
      status_filter: input.status,
      search: input.search,
      package_filter: input.packageName,
      currency_filter: input.currency,
      sort: input.sort,
      page_number: input.page,
    },
    input.workspaceId,
    'approve_registration',
    true,
  );
  if (
    !object(data) ||
    data.status !== 'ok' ||
    !Array.isArray(data.items) ||
    !object(data.totals)
  )
    return inboxFailure(data);
  return data as unknown as InboxData;
}

export async function readRegistrationApprovalDetail(
  input: unknown,
): Promise<{ status: 'ok'; item: DetailData } | ReadFailure> {
  if (
    !object(input) ||
    !uuid(input.workspaceId) ||
    !uuid(input.clientId) ||
    Object.keys(input).some((key) => !['workspaceId', 'clientId'].includes(key))
  )
    return { status: 'not_permitted' };
  const data = await callReader(
    'registration_approval_detail',
    { workspace_id: input.workspaceId, client_id: input.clientId },
    input.workspaceId,
    'approve_registration',
    true,
  );
  if (!object(data) || data.status !== 'ok' || !object(data.item))
    return inboxFailure(data);
  // The record page reads through the link-based review RPC.
  const record = await readRegistrationApprovalReview(input);
  return {
    status: 'ok',
    item: {
      ...(data.item as unknown as DetailData),
      has_record: record.status === 'ok',
    },
  };
}

/** Workspace Owner payments page: the complete ledger snapshot (read only). */
export async function readWorkspacePaymentsLedger(
  workspaceId: string,
): Promise<{ today: string; rows: LedgerRow[] } | null> {
  const data = await callReader(
    'workspace_payments_ledger',
    { workspace_id: workspaceId },
    workspaceId,
    'record_payment',
    false,
  );
  if (
    !object(data) ||
    data.status !== 'ok' ||
    typeof data.today !== 'string' ||
    !Array.isArray(data.rows)
  )
    return null;
  return { today: data.today, rows: data.rows as LedgerRow[] };
}

export type PaymentsLedgerSummaryWire = {
  currencies: {
    currency: string;
    outstanding: string;
    overdue: string;
    collected: string;
    clients: number;
    overdueClients: number;
    percent: number | null;
  }[];
  approved: number;
  fullyPaid: number;
  installments: number;
  paidShare: number | null;
  overdueCount: number;
  soonCount: number;
  timeline: number[];
  tabs: {
    all: number;
    installment: number;
    paid: number;
    refunded: number;
    notApproved: number;
  };
  quick: {
    overdue: number;
    soon: number;
    noDue: number;
    pending: number;
    rejected: number;
  };
};

export type WorkspacePaymentsLedgerPageResult = {
  today: string;
  page: number;
  pageSize: number;
  totalMatched: number;
  totalPages: number;
  filteredOutstanding: { currency: string; amount_minor: string }[];
  packages: string[];
  currencies: string[];
  summary: PaymentsLedgerSummaryWire;
  rows: LedgerRow[];
};

export type WorkspacePaymentsLedgerPageInput = {
  workspaceId: string;
  tab?: PaymentQueueStatus;
  quick?: 'overdue' | 'soon' | 'noDue' | 'pending' | 'rejected' | null;
  search?: string | null;
  packageName?: string | null;
  currency?: string | null;
  balance?: 'with' | 'without' | null;
  day?: string | null;
  sort?: 'newest' | 'nextDue' | 'outstanding' | 'recent' | 'name';
  page?: number;
  pageSize?: number;
};

/** Server-paginated, filterable Workspace Owner payments ledger (<30 KiB per page). */
export async function readWorkspacePaymentsLedgerPage(
  input: WorkspacePaymentsLedgerPageInput,
): Promise<WorkspacePaymentsLedgerPageResult | null> {
  const page = input.page ?? 1;
  const pageSize = input.pageSize ?? 20;
  if (
    !uuid(input.workspaceId) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100
  ) {
    return null;
  }
  const data = await callReader(
    'workspace_payments_ledger_page',
    {
      p_workspace_id: input.workspaceId,
      p_tab: input.tab ?? 'all',
      p_quick: input.quick ?? null,
      p_search: input.search?.trim() ? input.search.trim() : null,
      p_package: input.packageName || null,
      p_currency: input.currency || null,
      p_balance: input.balance || null,
      p_day: input.day || null,
      p_sort: input.sort ?? 'newest',
      p_page: page,
      p_page_size: pageSize,
    },
    input.workspaceId,
    'record_payment',
    false,
  );
  if (
    !object(data) ||
    data.status !== 'ok' ||
    typeof data.today !== 'string' ||
    !Array.isArray(data.rows) ||
    !object(data.summary)
  ) {
    return null;
  }
  return {
    today: data.today,
    page: Number(data.page ?? page),
    pageSize: Number(data.page_size ?? pageSize),
    totalMatched: Number(data.total_matched ?? 0),
    totalPages: Number(data.total_pages ?? 1),
    filteredOutstanding: Array.isArray(data.filtered_outstanding)
      ? (data.filtered_outstanding as {
          currency: string;
          amount_minor: string;
        }[])
      : [],
    packages: Array.isArray(data.packages) ? (data.packages as string[]) : [],
    currencies: Array.isArray(data.currencies)
      ? (data.currencies as string[])
      : [],
    summary: data.summary as PaymentsLedgerSummaryWire,
    rows: data.rows as LedgerRow[],
  };
}
