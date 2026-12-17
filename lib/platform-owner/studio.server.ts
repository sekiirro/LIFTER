import 'server-only';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import type { BackendAggregateResponse } from '../packages/reporting';
import { readStaffDisplayNames } from '../staff/display-names';
import { buildCommandCenter, monthKey } from './command-center';
import type { StudioMember, WorkspaceStudio } from './studio';
import { loadWorkspaceCapacity } from './limits.server';
import { loadWorkspaceFeatures } from './features.server';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type WorkspaceStudioResult =
  | { status: 'ok'; studio: WorkspaceStudio }
  | { status: 'not_found' | 'not_permitted' | 'unavailable' };

/**
 * Workspace studio loader (P5-2). Reads only: the workspace row, `po_reporting_aggregate` scoped to
 * the workspace (all time + this month), active memberships with staff roles, and the published
 * brand colour. Capacity limits (PO-BG-01) and feature switches (PO-BG-02) have no backend yet.
 */
export async function loadWorkspaceStudio(
  id: string,
): Promise<WorkspaceStudioResult> {
  if (!UUID_RE.test(id)) return { status: 'not_found' };
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner')
    return { status: 'not_permitted' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };

  const workspace = await client
    .from('workspaces')
    .select('id,name,slug,created_at,suspended_at,archived_at')
    .eq('id', id)
    .maybeSingle();
  if (workspace.error) return { status: 'unavailable' };
  if (!workspace.data) return { status: 'not_found' };

  const currentMonth = monthKey(new Date());
  const aggregate = async (month: string | null) => {
    const result = await client.rpc('po_reporting_aggregate', {
      p_workspace_id: id,
      p_month_start: month ? `${month}-01` : null,
      p_package_id: null,
    });
    const payload = result.error
      ? null
      : (result.data as BackendAggregateResponse | null);
    return payload?.status === 'ok' ? payload : null;
  };
  const [allTime, month, memberships, brand, capacity, features] =
    await Promise.all([
      aggregate(null),
      aggregate(currentMonth),
      client
        .from('workspace_memberships')
        .select('user_id,granted_at')
        .eq('workspace_id', id)
        .is('revoked_at', null)
        .order('granted_at'),
      client.rpc('branding_current_read', { workspace_id: id }),
      loadWorkspaceCapacity(id),
      loadWorkspaceFeatures(id),
    ]);
  if (!allTime || !month || memberships.error) return { status: 'unavailable' };

  const userIds = (memberships.data ?? []).map((row) => row.user_id as string);
  const profiles = userIds.length
    ? await client
        .from('staff_profiles')
        .select('user_id,role')
        .in('user_id', userIds)
    : { data: [] };
  // Display names have their own reader (column access is not granted directly).
  const displayNames = userIds.length
    ? await readStaffDisplayNames(client, userIds)
    : null;
  const profileOf = new Map(
    ((profiles.data ?? []) as { user_id: string; role: string }[]).map(
      (row) => [row.user_id, row],
    ),
  );
  const members: StudioMember[] = (
    (memberships.data ?? []) as { user_id: string; granted_at: string }[]
  ).flatMap((row) => {
    const profile = profileOf.get(row.user_id);
    if (
      !profile ||
      !['workspace_owner', 'trainer', 'sales'].includes(profile.role)
    )
      return [];
    return [
      {
        userId: row.user_id,
        name: displayNames?.[row.user_id]?.trim() || '—',
        role: profile.role as StudioMember['role'],
        since: row.granted_at,
      },
    ];
  });

  const names = new Map([[id, workspace.data.name as string]]);
  const money = buildCommandCenter({
    period: month,
    allTime,
    month: currentMonth,
    currentMonth,
    workspaceNames: names,
    packageLabels: new Map(),
    workspaceTotal: 1,
    attention: [],
  });
  let allTimeEgp = 0n;
  let allTimePendingFx = 0;
  for (const row of allTime.currency_totals ?? []) {
    if (row.converted_egp_minor && /^-?[0-9]+$/.test(row.converted_egp_minor))
      allTimeEgp += BigInt(row.converted_egp_minor);
    allTimePendingFx += Number(row.pending_fx_count ?? 0);
  }

  const brandData = brand.error ? null : (brand.data as unknown);
  const brandColor =
    brandData &&
    typeof brandData === 'object' &&
    'color' in brandData &&
    typeof (brandData as { color: unknown }).color === 'string'
      ? (brandData as { color: string }).color
      : null;

  return {
    status: 'ok',
    studio: {
      workspace: {
        id,
        name: workspace.data.name as string,
        slug: workspace.data.slug as string,
        createdAt: workspace.data.created_at as string,
        suspended: workspace.data.suspended_at !== null,
        archived: workspace.data.archived_at !== null,
      },
      money,
      allTimeEgp: allTimeEgp.toString(),
      allTimePendingFx,
      members,
      brandColor,
      used: {
        clients:
          capacity?.status === 'ready'
            ? (capacity.seats.find((s) => s.kind === 'clients')?.used ?? 0)
            : Number(allTime.counts?.distinct_clients ?? 0),
        trainers:
          capacity?.status === 'ready'
            ? (capacity.seats.find((s) => s.kind === 'trainers')?.used ?? 0)
            : members.filter((m) => m.role === 'trainer').length,
        sales:
          capacity?.status === 'ready'
            ? (capacity.seats.find((s) => s.kind === 'sales')?.used ?? 0)
            : members.filter((m) => m.role === 'sales').length,
      },
      capacity: capacity ?? { status: 'waiting_backend' },
      features: features
        ? { status: 'ready', state: features }
        : { status: 'waiting_backend' },
    },
  };
}
