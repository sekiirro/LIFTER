import 'server-only';

import type { Actor } from '../auth/authorize';
import { roleHasCapability } from '../auth/capabilities';
import { canReadDirectory } from '../client-directory/query';
import type { WorkspacePaymentQueueItem } from '../registration-approval/read';
import type { RevenueYearData } from './dashboard-data';

type RpcClient = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
};

export type WoHomeClientWorkRow = {
  clientId: string;
  name: string;
  plansWaitingForDelivery: number;
  pendingFoodReplacements: number;
};

export type WoHomeExpiryItem = {
  subscriptionId: string;
  clientId: string;
  name: string;
  effectiveExpiry: string;
  expiryState: 'expiring' | 'expired';
};

export type WoHomeMonthRevenue = {
  month: string;
  amountMinor: string;
  commissionMinor: string;
  pendingCount: number;
};

export type WoHomeSummary = {
  today: string;
  activeClientsCount: number;
  pendingApprovalsCount: number | null;
  pendingFollowupsCount: number;
  activeByPackage: { packageId: string; count: number }[];
  clientWork: WoHomeClientWorkRow[];
  expiring: WoHomeExpiryItem[];
  monthlyRevenue: {
    amountMinor: string;
    commissionMinor: string;
    pendingCount: number;
    hasCollections: boolean;
  };
  allTimeRevenue: {
    amountMinor: string;
    commissionMinor: string;
    pendingCount: number;
  };
  revenueByMonth: WoHomeMonthRevenue[];
  paymentItems: WorkspacePaymentQueueItem[] | null;
  paymentSummary: {
    totalCount: number;
    installmentClients: number;
    unpaidTotals: { currency: string; unpaid_minor: string }[];
  } | null;
};

export type WoHomePaymentsPageInput = {
  workspaceId: string;
  search?: string | null;
  sortKey?: 'client' | 'amount' | 'status' | null;
  sortDir?: 'asc' | 'desc' | null;
  page?: number;
  pageSize?: number;
};

export type WoHomePaymentsPageResult = {
  page: number;
  pageSize: number;
  totalMatched: number;
  totalPages: number;
  items: WorkspacePaymentQueueItem[];
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Converts single-pass `wo_home_summary.revenueByMonth` into `HomeView`'s `RevenueYearData[]`. */
export function revenueYearsFromMonthly(
  months: readonly WoHomeMonthRevenue[],
): RevenueYearData[] {
  const byMonth = new Map<string, WoHomeMonthRevenue>();
  const yearSet = new Set<number>();
  for (const row of months) {
    byMonth.set(row.month, row);
    const y = Number(row.month.slice(0, 4));
    if (Number.isInteger(y)) yearSet.add(y);
  }
  const years = [...yearSet].sort((a, b) => a - b);
  return years.map((year) => {
    let pendingCount = 0;
    const list = Array.from({ length: 12 }, (_, idx) => {
      const m = `${year}-${String(idx + 1).padStart(2, '0')}`;
      const hit = byMonth.get(m);
      if (hit) pendingCount += hit.pendingCount;
      return { month: m, amountMinor: hit?.amountMinor ?? '0' };
    });
    return { year, months: list, pendingCount };
  });
}

/** Authorized single-RPC loader for WO Home (replaces all full-dataset directory, queue & revenue loops). */
export async function loadWoHomeSummary(
  client: RpcClient,
  actor: Actor,
  workspaceId: string,
): Promise<WoHomeSummary | null> {
  if (
    (actor.role !== 'platform_owner' &&
      (actor.role !== 'workspace_owner' ||
        !actor.activeWorkspaceIds.includes(workspaceId))) ||
    !canReadDirectory(actor, workspaceId)
  ) {
    return null;
  }
  try {
    const { data, error } = await client.rpc('wo_home_summary', {
      p_workspace_id: workspaceId,
    });
    if (error || !isRecord(data) || data.status !== 'ok') return null;
    if (
      typeof data.today !== 'string' ||
      typeof data.active_clients_count !== 'number' ||
      !Array.isArray(data.active_by_package) ||
      !Array.isArray(data.client_work) ||
      !Array.isArray(data.expiring) ||
      !isRecord(data.monthly_revenue) ||
      !isRecord(data.all_time_revenue) ||
      !Array.isArray(data.revenue_by_month)
    ) {
      return null;
    }
    const pay = isRecord(data.payment_summary)
      ? {
          totalCount: Number(data.payment_summary.total_count ?? 0),
          installmentClients: Number(
            data.payment_summary.installment_clients ?? 0,
          ),
          unpaidTotals: Array.isArray(data.payment_summary.unpaid_totals)
            ? (data.payment_summary.unpaid_totals as {
                currency: string;
                unpaid_minor: string;
              }[])
            : [],
        }
      : null;
    return {
      today: data.today,
      activeClientsCount: data.active_clients_count,
      pendingApprovalsCount:
        typeof data.pending_approvals_count === 'number'
          ? data.pending_approvals_count
          : null,
      pendingFollowupsCount: Number(data.pending_followups_count ?? 0),
      activeByPackage: (
        data.active_by_package as Record<string, unknown>[]
      ).map((r) => ({
        packageId: String(r.package_id),
        count: Number(r.count),
      })),
      clientWork: (data.client_work as Record<string, unknown>[]).map((r) => ({
        clientId: String(r.client_id),
        name: String(r.name),
        plansWaitingForDelivery: Number(r.plans_waiting_for_delivery ?? 0),
        pendingFoodReplacements: Number(r.pending_food_replacements ?? 0),
      })),
      expiring: (data.expiring as Record<string, unknown>[]).map((r) => ({
        subscriptionId: String(r.subscription_id),
        clientId: String(r.client_id),
        name: String(r.name),
        effectiveExpiry: String(r.effective_expiry),
        expiryState: r.expiry_state === 'expired' ? 'expired' : 'expiring',
      })),
      monthlyRevenue: {
        amountMinor: String(data.monthly_revenue.amount_minor ?? '0'),
        commissionMinor: String(data.monthly_revenue.commission_minor ?? '0'),
        pendingCount: Number(data.monthly_revenue.pending_count ?? 0),
        hasCollections: Boolean(data.monthly_revenue.has_collections),
      },
      allTimeRevenue: {
        amountMinor: String(data.all_time_revenue.amount_minor ?? '0'),
        commissionMinor: String(data.all_time_revenue.commission_minor ?? '0'),
        pendingCount: Number(data.all_time_revenue.pending_count ?? 0),
      },
      revenueByMonth: (data.revenue_by_month as Record<string, unknown>[]).map(
        (r) => ({
          month: String(r.month),
          amountMinor: String(r.amount_minor ?? '0'),
          commissionMinor: String(r.commission_minor ?? '0'),
          pendingCount: Number(r.pending_count ?? 0),
        }),
      ),
      paymentItems: Array.isArray(data.payment_items)
        ? (data.payment_items as WorkspacePaymentQueueItem[])
        : null,
      paymentSummary: pay,
    };
  } catch {
    return null;
  }
}

/** Server-paginated, searchable, sortable reader for WO Home PaymentsList (full-workspace discovery). */
export async function loadWoHomePaymentsPage(
  client: RpcClient,
  actor: Actor,
  input: WoHomePaymentsPageInput,
): Promise<WoHomePaymentsPageResult | null> {
  if (
    !actor.role ||
    !roleHasCapability(actor.role, 'record_payment') ||
    (actor.role !== 'platform_owner' &&
      !actor.activeWorkspaceIds.includes(input.workspaceId))
  ) {
    return null;
  }
  try {
    const { data, error } = await client.rpc('wo_home_payments_page', {
      p_workspace_id: input.workspaceId,
      p_search: input.search ?? null,
      p_sort_key: input.sortKey ?? null,
      p_sort_dir: input.sortDir ?? 'asc',
      p_page: input.page ?? 1,
      p_page_size: input.pageSize ?? 8,
    });
    if (error || !isRecord(data) || data.status !== 'ok') return null;
    if (!Array.isArray(data.items)) return null;
    const pageSize = Number(data.page_size ?? input.pageSize ?? 8);
    const totalMatched = Number(data.matched_count ?? data.total_matched ?? 0);
    return {
      page: Number(data.page ?? 1),
      pageSize,
      totalMatched,
      totalPages: Math.max(1, Math.ceil(totalMatched / Math.max(1, pageSize))),
      items: data.items as WorkspacePaymentQueueItem[],
    };
  } catch {
    return null;
  }
}
