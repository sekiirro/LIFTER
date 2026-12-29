import { notFound } from 'next/navigation';
import type { Actor } from '../../../lib/auth/authorize';

import {
  groupPackageVersions,
  packageOptions,
  type PackageFilterGroup,
} from '../../../lib/client-directory/filter-options';
import {
  readListAddress,
  type ListAddress,
} from '../../../lib/client-directory/list-address';
import {
  readListFacts,
  readListPlace,
} from '../../../lib/client-directory/owner-list.server';
import { getClientTablePreferences } from '../../../lib/client-directory/preferences';
import { CLIENTS_PAGE_SIZE } from '../../../lib/client-directory/table-columns';
import { toRequestFilters } from '../../../lib/client-directory/table-filters';
import { loadClientTrainerFacets } from '../../../lib/client-directory/trainer-facets';
import { isUuid } from '../../../lib/client-notes/validation';
import { loadPlatformWorkforceRollup } from '../../../lib/platform-owner/platform-reads.server';
import { readStaffDisplayNames } from '../../../lib/staff/display-names';
import { ensureRequestedWorkspace } from '../../../lib/workspaces/switcher';
import { Directory, type ListStart } from './Directory';
import { GymDirectory } from './GymDirectory';
import { goneFrom } from './back';
import type { createSessionClient } from '../../../lib/supabase/server';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

type Query = Record<string, string | string[] | undefined>;

/** The part of the list the address asks for: one answer with the page in it, then what its rows draw. */
async function openList(
  client: Session,
  actor: Actor,
  gym: string | null,
  ws: string | null,
  address: ListAddress,
  packages: PackageFilterGroup[],
  stamp: number,
): Promise<ListStart | null> {
  const place = await readListPlace(
    client,
    actor,
    gym,
    {
      searchTokens: address.tokens,
      filters: {
        ...toRequestFilters(
          address.filters,
          Object.fromEntries(packages.map((g) => [g.key, g.versionIds])),
        ),
        ...(ws && !gym ? { workspaceIds: [ws] } : {}),
        ...(address.within ? { expiringHours: address.within } : {}),
      },
      sort: address.sort,
    },
    address.at ?? null,
    address.page,
  );
  if (!place?.opened) return null;
  const { rows, page } = place.opened,
    cursors = [null, ...place.cursors];
  return {
    rows,
    page,
    total: place.total,
    gone: goneFrom(address, place, ws),
    cursors,
    counts: cursors.map((_, i) =>
      i < cursors.length - 1
        ? CLIENTS_PAGE_SIZE
        : Math.min(CLIENTS_PAGE_SIZE, place.total - i * CLIENTS_PAGE_SIZE),
    ),
    facts: await readListFacts(
      client,
      actor,
      gym,
      rows.map((r) => r.clientId),
    ),
    stamp,
  };
}

/** Clients for a Workspace Owner: one of their own gyms. The same list; only the door it asks through is theirs. */
export async function GymListPage({
  client,
  actor,
  query,
  ws,
  workspaces,
}: {
  client: Session;
  actor: Actor;
  query: Query;
  ws: { id: string; name: string };
  workspaces: { id: string; name: string }[];
}) {
  const asked = readListAddress(query),
    stamp = new Date().getTime(),
    /* Home counts the active clients of a package, whatever its versions are called; the list opens on exactly those. Never on
       everybody: a package that can't be read says so, and one this gym doesn't have is a wrong link. */
    wanted = query.package;
  if (wanted !== undefined && (typeof wanted !== 'string' || !isUuid(wanted)))
    notFound();
  const versions = client
      .from('package_versions')
      .select('id,name_en,duration_days')
      .eq('workspace_id', ws.id)
      .then((r) => (r.error ? [] : groupPackageVersions(r.data ?? []))),
    packs = wanted ? await packageOptions(client, ws.id, wanted) : [];
  if (packs && wanted && !packs.length) notFound();
  const address: ListAddress =
      wanted && packs
        ? {
            ...asked,
            filters: {
              ...asked.filters,
              packageIds: packs.map((p) => p.key),
              status: asked.filters.status.length
                ? asked.filters.status
                : ['active', 'expiring'],
            },
          }
        : asked,
    /* Only a question about packages waits for them. */
    start = !packs
      ? null
      : (address.filters.packageIds.length
          ? versions
          : Promise.resolve<PackageFilterGroup[]>([])
        ).then((v) => openList(client, actor, ws.id, ws.id, address, v, stamp));
  const [opened, packages, coaches, saved] = await Promise.all([
    start,
    versions,
    loadClientTrainerFacets(client, actor, ws.id),
    getClientTablePreferences({ workspaceId: ws.id, tableKey: 'clients' }),
  ]);
  return (
    <GymDirectory
      address={address}
      start={opened}
      options={{
        workspaces: workspaces.map((w) => ({ id: w.id, name: w.name })),
        packages,
        trainers:
          coaches.status === 'ok'
            ? coaches.trainers.map((t) => ({ id: t.id, name: t.displayName }))
            : [],
        unassigned: coaches.status === 'ok' ? coaches.unassignedCount : 0,
      }}
      ws={ws}
      preferences={saved.status === 'ok' ? saved.preferences : null}
    />
  );
}

/** Clients for the Platform Owner: everybody, or one gym. The address says which part of the list, and that part is what arrives. */
export async function ListPage({
  client,
  actor,
  query,
}: {
  client: Session;
  actor: Actor;
  query: Query;
}) {
  const address = readListAddress(query),
    wanted = query.workspace,
    stamp = new Date().getTime();
  const [listed, versions, staff, members, rollup, saved] = await Promise.all([
    client.from('workspaces').select('id,name').order('name'),
    client
      .from('package_versions')
      .select('id,name_en,duration_days,workspace_id'),
    client.from('staff_profiles').select('user_id').eq('role', 'trainer'),
    client
      .from('workspace_memberships')
      .select('workspace_id,user_id')
      .is('revoked_at', null),
    // The same count, by the same rule, as the coaches card on the Dashboard.
    loadPlatformWorkforceRollup({
      workspaceId: typeof wanted === 'string' ? wanted : null,
    }),
    typeof wanted === 'string'
      ? getClientTablePreferences({ workspaceId: wanted, tableKey: 'clients' })
      : null,
  ]);
  /* A gym beyond the first thousand is still a gym. */
  const workspaces = await ensureRequestedWorkspace(
      client,
      actor,
      listed.data ?? [],
      wanted,
    ),
    ws = wanted === undefined ? null : workspaces.find((w) => w.id === wanted);
  if (ws === undefined && !listed.error) notFound();
  const packages = groupPackageVersions(
    (versions.data ?? []).filter((v) => !ws || v.workspace_id === ws.id),
  );
  const worksIn = new Map<string, string[]>();
  for (const m of members.data ?? [])
    worksIn.set(m.user_id, [...(worksIn.get(m.user_id) ?? []), m.workspace_id]);
  const coaches = (staff.data ?? []).flatMap((p) => {
      const id = p.user_id as string,
        workspaceIds = worksIn.get(id);
      return workspaceIds && (!ws || workspaceIds.includes(ws.id))
        ? [{ id, workspaceIds }]
        : [];
    }),
    /* The table itself does not give its names out. The one reader that does checks who asks. */
    names = readStaffDisplayNames(
      client,
      coaches.map((x) => x.id),
    );

  const start = listed.error
    ? null
    : await openList(
        client,
        actor,
        null,
        ws?.id ?? null,
        address,
        packages,
        stamp,
      );
  const called = await names,
    trainers = coaches
      .map((x) => ({ ...x, name: called[x.id]?.trim() || x.id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Directory
      address={address}
      start={start}
      options={{
        workspaces: workspaces.map((w) => ({ id: w.id, name: w.name })),
        packages,
        trainers,
        unassigned: rollup.status === 'ok' ? rollup.data.unassigned_clients : 0,
      }}
      ws={ws ?? null}
      preferences={saved?.status === 'ok' ? saved.preferences : null}
    />
  );
}
