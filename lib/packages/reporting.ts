import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';

type ReportDenied = { status: 'not_permitted' };
type ReportUnavailable = { status: 'unavailable' };
type ReportClient = { client_id: string; client_name: string | null };
type CollectionRow = ReportClient & {
  event_id: string;
  subscription_id: string;
  package_id: string;
  kind: 'collection';
  amount_minor: string;
  currency: string;
  recorded_at: string;
  /** What a client added for a bigger package. */
  upgrade?: boolean;
  fx: {
    status: 'ready' | 'pending';
    provider?: string | null;
    rate?: string;
    publication_date?: string | null;
  };
  converted_egp_exact: string | null;
};
type AccountingEventRow = ReportClient & {
  event_id: string;
  subscription_id: string;
  package_id: string;
  kind: 'correction_reversal';
  amount_minor: string;
  currency: string;
  recorded_at: string;
};
/** Money given back in the month. Amounts are positive. */
type RefundRow = ReportClient & {
  event_id: string;
  subscription_id: string;
  package_id: string;
  amount_minor: string;
  commission_minor: string;
  currency: string;
  effective_on: string;
  converted_egp_exact: string | null;
  converted_commission_egp_exact: string | null;
};
type CommissionRow = {
  package_id: string;
  original_commission_by_currency: Record<string, string>;
  converted_egp_exact: string | null;
  converted_egp_minor: string | null;
  pending_event_count: number;
};
type InstallmentRow = ReportClient & {
  subscription_id: string;
  package_id: string;
  installment_id: string;
  seq: number;
  due_on: string | null;
  amount_minor: string;
  currency: string;
  paid_minor: string;
  remaining_minor: string;
  is_installment_client: boolean;
};

export type PackageMonthlyCollectionsResult =
  | {
      status: 'ok';
      month: string;
      collections: CollectionRow[];
      accounting_events: AccountingEventRow[];
      refunds: RefundRow[];
      pending_event_ids: string[];
      converted_egp_minor: string;
    }
  | ReportDenied
  | ReportUnavailable;

export type PackageCommissionReportResult =
  | { status: 'ok'; month: string; commissions: CommissionRow[] }
  | ReportDenied
  | ReportUnavailable;

export type PackageInstallmentReportResult =
  | {
      status: 'ok';
      installments: InstallmentRow[];
    }
  | ReportDenied
  | ReportUnavailable;

async function reportingClient(workspaceId: string) {
  const actor = await getActor();
  if (
    !actor ||
    actor.deleted ||
    (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner') ||
    (actor.role === 'workspace_owner' &&
      !actor.activeWorkspaceIds.includes(workspaceId))
  ) {
    return { status: 'not_permitted' } as const;
  }
  const client = await createSessionClient();
  return client
    ? ({ status: 'ok', client } as const)
    : ({ status: 'unavailable' } as const);
}

/** Load reporting data only after the session actor passes the PO/WO wall. */
export async function getPackageMonthlyCollections(
  workspaceId: string,
  monthStart: string,
): Promise<PackageMonthlyCollectionsResult | null> {
  const access = await reportingClient(workspaceId);
  if (access.status !== 'ok') return access;
  const result = await access.client.rpc('package_monthly_collections', {
    workspace_id: workspaceId,
    month_start: monthStart,
  });
  if (result.error) return null;
  return (result.data as PackageMonthlyCollectionsResult | null) ?? null;
}

export async function getPackageCommissionReport(
  workspaceId: string,
  monthStart: string,
): Promise<PackageCommissionReportResult | null> {
  const access = await reportingClient(workspaceId);
  if (access.status !== 'ok') return access;
  const result = await access.client.rpc('package_commission_report', {
    workspace_id: workspaceId,
    month_start: monthStart,
  });
  if (result.error) return null;
  return (result.data as PackageCommissionReportResult | null) ?? null;
}

export async function getPackageInstallmentReport(
  workspaceId: string,
): Promise<PackageInstallmentReportResult | null> {
  const access = await reportingClient(workspaceId);
  if (access.status !== 'ok') return access;
  const result = await access.client.rpc('package_installment_report', {
    workspace_id: workspaceId,
  });
  if (result.error) return null;
  return (result.data as PackageInstallmentReportResult | null) ?? null;
}

export type CollectionCommissionRow = {
  event_id: string;
  commission_minor: string;
  converted_egp_exact: string | null;
};

/** Per-collection commission, same PO/WO wall as the commission report. */
export async function getPackageCollectionCommissions(
  workspaceId: string,
  monthStart: string,
): Promise<CollectionCommissionRow[] | null> {
  const access = await reportingClient(workspaceId);
  if (access.status !== 'ok') return null;
  const result = await access.client.rpc('package_collection_commissions', {
    workspace_id: workspaceId,
    month_start: monthStart,
  });
  const data = result.data as {
    status: string;
    commissions?: CollectionCommissionRow[];
  } | null;
  if (result.error || data?.status !== 'ok') return null;
  return data.commissions ?? [];
}

/** What po_reporting_aggregate answers. */
export type BackendAggregateCurrencyTotal = {
  currency: string;
  collection_minor: string;
  reversal_minor: string;
  refund_minor?: string;
  commission_minor: string;
  converted_egp_exact: string | null;
  converted_commission_egp_exact: string | null;
  converted_egp_minor: string | null;
  converted_commission_egp_minor: string | null;
  pending_fx_count: number;
};

export type BackendAggregateWorkspaceTotal = BackendAggregateCurrencyTotal & {
  workspace_id: string;
  workspace_name?: string | null;
};

export type BackendAggregateMonthTotal = BackendAggregateCurrencyTotal & {
  month: string;
};

export type BackendAggregatePackageTotal = BackendAggregateCurrencyTotal & {
  package_id: string;
};

export type BackendAggregateResponse = {
  status: string;
  workspace_id: string | null;
  month: string | null;
  counts?: {
    distinct_clients: number;
    distinct_subscriptions: number;
  };
  workspace_counts?: {
    workspace_id: string;
    workspace_name?: string | null;
    distinct_clients: number;
    distinct_subscriptions: number;
  }[];
  month_counts?: {
    month: string;
    distinct_clients: number;
    distinct_subscriptions: number;
  }[];
  package_counts?: {
    package_id: string;
    distinct_clients: number;
    distinct_subscriptions: number;
  }[];
  currency_totals: BackendAggregateCurrencyTotal[];
  workspaces: BackendAggregateWorkspaceTotal[];
  months: BackendAggregateMonthTotal[];
  packages: BackendAggregatePackageTotal[];
};
