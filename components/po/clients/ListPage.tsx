import { notFound } from 'next/navigation';
import type { Actor } from '../../../lib/auth/authorize';

import { groupPackageVersions } from '../../../lib/client-directory/filter-options';
import { readListAddress } from '../../../lib/client-directory/list-address';
import { getClientTablePreferences } from '../../../lib/client-directory/preferences';
import { loadPlatformClientDirectoryV2 } from '../../../lib/client-directory/service';
import { CLIENTS_PAGE_SIZE } from '../../../lib/client-directory/table-columns';
import { toRequestFilters } from '../../../lib/client-directory/table-filters';
import {
  readClientRows,
  readPlace,
} from '../../../lib/platform-owner/clients.server';
import { loadPlatformWorkforceRollup } from '../../../lib/platform-owner/platform-reads.server';
import { readStaffDisplayNames } from '../../../lib/staff/display-names';
import { ensureRequestedWorkspace } from '../../../lib/workspaces/switcher';
import { Directory, type ListStart } from './Directory';
import { goneFrom, pageFor } from './back';
import type { createSessionClient } from '../../../lib/supabase/server';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

type Query = Record<string, string | string[] | undefined>;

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

  const filters = {
    ...toRequestFilters(
      address.filters,
      Object.fromEntries(packages.map((g) => [g.key, g.versionIds])),
    ),
    ...(ws ? { workspaceIds: [ws.id] } : {}),
    ...(address.within ? { expiringHours: address.within } : {}),
  };
  const page = (cursor: string | null) =>
    loadPlatformClientDirectoryV2(client, actor, {
      searchTokens: address.tokens,
      filters,
      sort: address.sort,
      page: { limit: CLIENTS_PAGE_SIZE, cursor },
    });
  const [place, opening] = listed.error
    ? [null, null]
    : await Promise.all([
        readPlace(
          {
            search_tokens: address.tokens,
            filters,
            sort: address.sort,
            page: { limit: CLIENTS_PAGE_SIZE, cursor: null },
          },
          address.at ?? null,
        ),
        address.page || address.at ? null : page(null),
      ]);
  let start: ListStart | null = null;
  if (place) {
    const cursors = [null, ...place.cursors],
      at = pageFor(address, place, cursors.length),
      read = at === 0 && opening ? opening : await page(cursors[at]!);
    if (read.status === 'ok') {
      start = {
        rows: read.rows,
        page: at,
        total: place.total,
        gone: goneFrom(address, place, ws?.id ?? null),
        cursors,
        counts: cursors.map((_, i) =>
          i < cursors.length - 1
            ? CLIENTS_PAGE_SIZE
            : Math.min(CLIENTS_PAGE_SIZE, place.total - i * CLIENTS_PAGE_SIZE),
        ),
        facts: await readClientRows(read.rows.map((r) => r.clientId)),
        stamp,
      };
    }
  }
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
