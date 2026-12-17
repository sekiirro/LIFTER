import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import type { BackendAggregateResponse } from '../packages/reporting';
import {
  loadPlatformClientCounts,
  loadPlatformPaymentQueue,
  loadPlatformWorkforceRollup,
} from './platform-reads.server';
import {
  buildCommandCenter,
  monthKey,
  shiftMonth,
  type AttentionItem,
  type CommandCenterModel,
  type CommandCenterPeriod,
} from './command-center';
export { parsePeriod, type CommandCenterPeriod } from './command-center';

export type CommandCenterResult =
  | { status: 'ok'; model: CommandCenterModel }
  | { status: 'not_permitted' }
  | { status: 'unavailable' };

/**
 * Loads reporting and platform read summaries through PO-only SECURITY DEFINER RPCs.
 */
export async function loadCommandCenter(params: {
  period: CommandCenterPeriod;
  workspaceId?: string;
  now?: Date;
}): Promise<CommandCenterResult> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner')
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };

  const currentMonth = monthKey(params.now ?? new Date());
  const month =
    params.period === 'all'
      ? null
      : params.period === 'last'
        ? shiftMonth(currentMonth, -1)
        : currentMonth;
  const workspace = params.workspaceId ?? null;
  const loadActiveWorkspaceIds = async () => {
    const ids = new Set<string>();
    for (let offset = 0; ; offset += 1000) {
      const page = await client
        .from('workspaces')
        .select('id')
        .is('archived_at', null)
        .order('id')
        .range(offset, offset + 999);
      if (page.error) return null;
      for (const row of page.data ?? []) ids.add(row.id);
      if ((page.data?.length ?? 0) < 1000) return ids;
    }
  };

  const aggregate = async (monthStart: string | null) => {
    const result = await client.rpc('po_reporting_aggregate', {
      p_workspace_id: workspace,
      p_month_start: monthStart ? `${monthStart}-01` : null,
      p_package_id: null,
    });
    if (result.error) {
      return result.error.code === '42501'
        ? ('not_permitted' as const)
        : ('unavailable' as const);
    }
    const payload = result.data as BackendAggregateResponse | null;
    if (!payload) return 'unavailable' as const;
    if (payload.status !== 'ok')
      return payload.status === 'not_permitted'
        ? ('not_permitted' as const)
        : ('unavailable' as const);
    return payload;
  };

  const readsMonthStart = `${month ?? currentMonth}-01`;
  const [
    allTime,
    period,
    activeWorkspaceIds,
    workspaceCount,
    clientsRead,
    workforceRead,
    overdueRead,
    upcomingRead,
  ] = await Promise.all([
    aggregate(null),
    month ? aggregate(month) : Promise.resolve(null),
    loadActiveWorkspaceIds(),
    client
      .from('workspaces')
      .select('id', { count: 'exact', head: true })
      .is('archived_at', null),
    loadPlatformClientCounts({
      monthStart: readsMonthStart,
      workspaceId: workspace,
    }),
    loadPlatformWorkforceRollup({ workspaceId: workspace }),
    loadPlatformPaymentQueue({
      status: 'overdue',
      workspaceId: workspace,
      limit: 1,
    }),
    loadPlatformPaymentQueue({
      status: 'upcoming',
      workspaceId: workspace,
      limit: 1,
    }),
  ]);
  if (allTime === 'not_permitted' || period === 'not_permitted')
    return { status: 'not_permitted' };
  if (allTime === 'unavailable' || period === 'unavailable')
    return { status: 'unavailable' };
  if (!activeWorkspaceIds || workspaceCount.error)
    return { status: 'unavailable' };
  if (
    clientsRead.status === 'not_permitted' ||
    workforceRead.status === 'not_permitted' ||
    overdueRead.status === 'not_permitted' ||
    upcomingRead.status === 'not_permitted'
  )
    return { status: 'not_permitted' };
  if (clientsRead.status !== 'ok') return { status: 'unavailable' };
  if (workforceRead.status !== 'ok') return { status: 'unavailable' };
  if (overdueRead.status !== 'ok') return { status: 'unavailable' };
  if (upcomingRead.status !== 'ok') return { status: 'unavailable' };
  const periodPayload = period ?? allTime;
  const clientsData = clientsRead.data;
  const workforceData = workforceRead.data;
  const overdueData = overdueRead.data;
  const upcomingData = upcomingRead.data;
  const queueCount = (rows: { count: number }[]) =>
    rows.reduce((sum, row) => sum + row.count, 0);
  const platformReads = {
    clients: {
      totals: clientsData.totals,
      workspaceTotal: clientsData.workspace_total,
      workspaces: clientsData.workspaces.map((row) => ({
        id: row.workspace_id,
        name: row.workspace_name,
        clients: row.clients,
        active: row.active,
        frozen: row.frozen,
        expiring: row.expiring,
        expired: row.expired,
        awaitingActivation: row.awaiting_activation,
        pendingApprovals: row.pending_approvals,
        newClients: row.new_clients,
      })),
    },
    workforce: {
      trainers: workforceData.trainers,
      sales: workforceData.sales,
      clients: workforceData.clients,
      assignedClients: workforceData.assigned_clients,
      unassignedClients: workforceData.unassigned_clients,
      avgClientsPerTrainer: workforceData.avg_clients_per_trainer,
      medianClientsPerTrainer: workforceData.median_clients_per_trainer,
      maxClientsPerTrainer: workforceData.max_clients_per_trainer,
      distribution: workforceData.distribution,
      capacity: {
        rule: workforceData.capacity.rule,
        overCapacityTrainers: workforceData.capacity.over_capacity_trainers,
      },
    },
    payments: {
      overdue: queueCount(overdueData.totals),
      overdueByCurrency: overdueData.totals.map((row) => ({
        currency: row.currency,
        count: row.count,
        amountMinor: row.amount_minor,
      })),
      upcoming: queueCount(upcomingData.totals),
      upcomingByCurrency: upcomingData.totals.map((row) => ({
        currency: row.currency,
        count: row.count,
        amountMinor: row.amount_minor,
      })),
    },
  };

  // Resolve names only for the rows the dashboard shows (top 6): a 1,000+ id `in()` list
  // overflows the request URL on large platforms.
  const topIds = (
    rows: { id: string; converted: string | null }[],
    limit = 6,
  ) => {
    const totals = new Map<string, bigint>();
    for (const row of rows)
      totals.set(
        row.id,
        (totals.get(row.id) ?? 0n) +
          (row.converted && /^-?[0-9]+$/.test(row.converted)
            ? BigInt(row.converted)
            : 0n),
      );
    return [...totals.entries()]
      .sort((x, y) => (y[1] > x[1] ? 1 : y[1] < x[1] ? -1 : 0))
      .slice(0, limit)
      .map(([id]) => id);
  };
  const workspaceIds = topIds(
    (periodPayload.workspaces ?? []).map((row) => ({
      id: row.workspace_id,
      converted: row.converted_egp_minor,
    })),
  );
  const packageIds = topIds(
    (periodPayload.packages ?? []).map((row) => ({
      id: row.package_id,
      converted: row.converted_egp_minor,
    })),
  );
  const [names, labels] = await Promise.all([
    workspaceIds.length
      ? client.from('workspaces').select('id, name').in('id', workspaceIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    packageIds.length
      ? client
          .from('packages')
          .select('id, code, market, type')
          .in('id', packageIds)
      : Promise.resolve({
          data: [] as {
            id: string;
            code: string;
            market: string | null;
            type: string | null;
          }[],
        }),
  ]);

  const pendingFx = (allTime.currency_totals ?? []).reduce(
    (sum, row) => sum + Number(row.pending_fx_count ?? 0),
    0,
  );
  const attention: AttentionItem[] = [
    { kind: 'fx', status: 'ready', count: pendingFx, href: '/reports' },
    {
      kind: 'approvals',
      status: 'ready',
      count: clientsData.totals.pending_approvals,
      href: '/registration-approvals',
    },
    {
      kind: 'capacity',
      status: 'waiting_backend',
      gap: 'PO-BG-01',
      href: '/workspaces',
    },
    {
      kind: 'payroll',
      status: 'waiting_backend',
      gap: 'PO-BG-10',
      href: '/payroll',
    },
    {
      kind: 'overdue',
      status: 'ready',
      count: platformReads.payments.overdue,
      href: '/payments',
    },
  ];

  const model = buildCommandCenter({
    period: periodPayload,
    allTime,
    month,
    currentMonth,
    workspaceNames: new Map(
      ((names.data ?? []) as { id: string; name: string }[]).map((row) => [
        row.id,
        row.name,
      ]),
    ),
    packageLabels: new Map(
      (
        (labels.data ?? []) as {
          id: string;
          code: string;
          market: string | null;
          type: string | null;
        }[]
      ).map((row) => [
        row.id,
        row.market && row.type ? `${row.market} · ${row.type}` : row.code,
      ]),
    ),
    workspaceTotal: workspaceCount.error
      ? null
      : (workspaceCount.count ?? null),
    activeWorkspaceIds,
    platformReads,
    attention,
  });
  return { status: 'ok', model };
}
