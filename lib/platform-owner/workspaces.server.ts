import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import type { BackendAggregateResponse } from '../packages/reporting';
import { monthKey } from './command-center';
import {
  WORKSPACE_PAGE_SIZE,
  type WorkspaceDirectory,
  type WorkspaceDirectoryQuery,
  type WorkspaceDirectoryRow,
  type CapacityState,
} from './workspaces';

export type WorkspaceDirectoryResult =
  | { status: 'ok'; directory: WorkspaceDirectory }
  | { status: 'not_permitted' }
  | { status: 'unavailable' };

type StaffRole = 'platform_owner' | 'workspace_owner' | 'trainer' | 'sales';

const big = (value: string | null | undefined) =>
  value && /^-?[0-9]+$/.test(value) ? BigInt(value) : 0n;

/**
 * Quoted PostgREST ilike pattern. Filter-syntax characters and LIKE wildcards are removed from the
 * search text (names/slugs rarely contain them), so user input can never change the filter.
 */
function likePattern(text: string) {
  return `"%${text.replace(/[,()"\\%_*]/g, '')}%"`;
}

export type WorkspaceSearchHit = {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'archived';
};

/**
 * Lightweight server-side search across all authorized workspaces (for combobox suggestions).
 * Keeps RLS / PO wall intact and returns at most 12 matches ordered by name.
 */
export async function searchAuthorizedWorkspaces(
  rawQuery: string,
): Promise<
  | { status: 'ok'; items: WorkspaceSearchHit[] }
  | { status: 'not_permitted' | 'unavailable' }
> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner')
    return { status: 'not_permitted' };
  const q = rawQuery.trim().slice(0, 120);
  if (!q) return { status: 'ok', items: [] };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const safe = q.replace(/[,()"\\%_*]/g, '').trim();
  if (!safe) return { status: 'ok', items: [] };
  const { data, error } = await client
    .from('workspaces')
    .select('id,name,slug,archived_at,suspended_at')
    .or(`name.ilike."%${safe}%",slug.ilike."%${safe.toLowerCase()}%"`)
    .order('name')
    .order('id')
    .limit(12);
  if (error) return { status: 'unavailable' };
  const items: WorkspaceSearchHit[] = (data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    slug: row.slug as string,
    status: row.suspended_at
      ? 'suspended'
      : row.archived_at
        ? 'archived'
        : 'active',
  }));
  return { status: 'ok', items };
}

/**
 * Platform workspace directory (P5-1). Server-paged (25) because a platform can hold thousands of
 * workspaces. Collections come from `po_reporting_aggregate` (all time, per workspace, converted to
 * EGP with pending-FX counts); staff counts from active memberships (PO RLS read). Capacity limits
 * have no backend yet (PO-BG-01) and are reported as unknown, never as "unlimited".
 */
export async function loadWorkspaceDirectory(
  query: WorkspaceDirectoryQuery,
): Promise<WorkspaceDirectoryResult> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner')
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };

  const aggregate = await client.rpc('po_reporting_aggregate', {
    p_workspace_id: null,
    p_month_start: null,
    p_package_id: null,
  });
  const payload = aggregate.error
    ? null
    : (aggregate.data as BackendAggregateResponse | null);
  const reporting = payload?.status === 'ok' ? payload : null;

  const money = new Map<string, { egp: bigint; pending: number }>();
  for (const row of reporting?.workspaces ?? []) {
    const entry = money.get(row.workspace_id) ?? { egp: 0n, pending: 0 };
    entry.egp += big(row.converted_egp_minor);
    entry.pending += Number(row.pending_fx_count ?? 0);
    money.set(row.workspace_id, entry);
  }
  const clientCounts = new Map(
    (reporting?.workspace_counts ?? []).map((row) => [
      row.workspace_id,
      Number(row.distinct_clients ?? 0),
    ]),
  );

  const search = query.q.trim();
  // "Most collected" ranks the reporting rows; with a search it falls back to name order
  // (ranking thousands of name matches client-side is not worth the round trips).
  const sort = query.sort === 'collections' && search ? 'name' : query.sort;
  const from = (query.page - 1) * WORKSPACE_PAGE_SIZE;

  let ids: string[] | null = null;
  let total = 0;
  if (sort === 'collections') {
    const rankedAll = [...money.entries()].sort((a, b) =>
      b[1].egp === a[1].egp ? 0 : b[1].egp > a[1].egp ? 1 : -1,
    );
    const statuses = rankedAll.length
      ? await client
          .from('workspaces')
          .select('id,archived_at,suspended_at')
          .in(
            'id',
            rankedAll.map(([id]) => id),
          )
      : { data: [], error: null };
    if (statuses.error) return { status: 'unavailable' };
    const statusById = new Map(
      (statuses.data ?? []).map((row) => [row.id, row]),
    );
    const ranked = rankedAll.filter(([id]) => {
      const status = statusById.get(id);
      return query.status === 'archived'
        ? status?.archived_at != null
        : query.status === 'suspended'
          ? status?.suspended_at != null
          : status?.archived_at == null && status?.suspended_at == null;
    });
    total = ranked.length;
    ids = ranked.slice(from, from + WORKSPACE_PAGE_SIZE).map(([id]) => id);
  }

  let rows: {
    id: string;
    name: string;
    slug: string;
    created_at: string;
    archived_at: string | null;
    suspended_at: string | null;
  }[];
  if (ids) {
    const result = ids.length
      ? await client
          .from('workspaces')
          .select('id,name,slug,created_at,archived_at,suspended_at')
          .in('id', ids)
      : { data: [], error: null };
    if (result.error) return { status: 'unavailable' };
    const byId = new Map((result.data ?? []).map((row) => [row.id, row]));
    rows = ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  } else {
    let builder = client
      .from('workspaces')
      .select('id,name,slug,created_at,archived_at,suspended_at', {
        count: 'exact',
      });
    builder =
      query.status === 'archived'
        ? builder.not('archived_at', 'is', null)
        : query.status === 'suspended'
          ? builder.not('suspended_at', 'is', null)
          : builder.is('archived_at', null).is('suspended_at', null);
    if (search)
      builder = builder.or(
        `name.ilike.${likePattern(search)},slug.ilike.${likePattern(search.toLowerCase())}`,
      );
    builder =
      sort === 'newest'
        ? builder.order('created_at', { ascending: false }).order('id')
        : builder.order('name').order('id');
    const result = await builder.range(from, from + WORKSPACE_PAGE_SIZE - 1);
    if (result.error) return { status: 'unavailable' };
    rows = result.data ?? [];
    total = result.count ?? rows.length;
  }

  const pageIds = rows.map((row) => row.id);
  const staff = new Map<
    string,
    Record<Exclude<StaffRole, 'platform_owner'>, number>
  >();
  if (pageIds.length) {
    const memberships = await client
      .from('workspace_memberships')
      .select('workspace_id,user_id')
      .in('workspace_id', pageIds)
      .is('revoked_at', null);
    const userIds = [
      ...new Set((memberships.data ?? []).map((row) => row.user_id as string)),
    ];
    const profiles = userIds.length
      ? await client
          .from('staff_profiles')
          .select('user_id,role')
          .in('user_id', userIds)
      : { data: [] };
    const roleOf = new Map(
      ((profiles.data ?? []) as { user_id: string; role: StaffRole }[]).map(
        (row) => [row.user_id, row.role],
      ),
    );
    for (const row of (memberships.data ?? []) as {
      workspace_id: string;
      user_id: string;
    }[]) {
      const role = roleOf.get(row.user_id);
      if (!role || role === 'platform_owner') continue;
      const entry = staff.get(row.workspace_id) ?? {
        workspace_owner: 0,
        trainer: 0,
        sales: 0,
      };
      entry[role] += 1;
      staff.set(row.workspace_id, entry);
    }
  }

  const monthStart = `${monthKey(new Date())}-01`;
  const [all, recent] = await Promise.all([
    client.from('workspaces').select('id', { count: 'exact', head: true }),
    client
      .from('workspaces')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', monthStart),
  ]);

  const directoryRows: WorkspaceDirectoryRow[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: row.created_at,
    clients: clientCounts.get(row.id) ?? 0,
    staff: staff.get(row.id) ?? { workspace_owner: 0, trainer: 0, sales: 0 },
    collectedEgp: (money.get(row.id)?.egp ?? 0n).toString(),
    pendingFx: money.get(row.id)?.pending ?? 0,
    capacity: { status: 'waiting_backend' },
    status: row.suspended_at
      ? 'suspended'
      : row.archived_at
        ? 'archived'
        : 'active',
  }));

  const capacityRows = await Promise.all(
    directoryRows.map(async (row) => {
      const result = await client.rpc('po_workspace_capacity', {
        p_workspace_id: row.id,
      });
      const payload = result.error
        ? null
        : (result.data as {
            status?: string;
            seats?: Extract<CapacityState, { status: 'ready' }>['seats'];
          } | null);
      return payload?.status === 'ok' && Array.isArray(payload.seats)
        ? {
            ...row,
            capacity: { status: 'ready' as const, seats: payload.seats },
          }
        : row;
    }),
  );

  return {
    status: 'ok',
    directory: {
      query: { ...query, sort },
      rows: capacityRows,
      total,
      pageCount: Math.max(1, Math.ceil(total / WORKSPACE_PAGE_SIZE)),
      summary: {
        workspaces: all.count ?? null,
        collecting: reporting ? money.size : null,
        createdThisMonth: recent.count ?? null,
      },
      reportingAvailable: Boolean(reporting),
    },
  };
}
