import 'server-only';
import { groupPackageVersions } from '../../../lib/client-directory/filter-options';
import {
  readListAddress,
  type ListAddress,
} from '../../../lib/client-directory/list-address';
import { getClientTablePreferences } from '../../../lib/client-directory/preferences';
import { CLIENTS_PAGE_SIZE } from '../../../lib/client-directory/table-columns';
import { toRequestFilters } from '../../../lib/client-directory/table-filters';
import {
  readCoachPlace,
  readCoachRows,
} from '../../../lib/client-file/coach-read.server';
import type { createSessionClient } from '../../../lib/supabase/server';
import { goneFrom } from '../../po/clients/back';
import type { ListStart } from '../../po/clients/Directory';
import { CoachDirectory } from './CoachDirectory';
import { factsFor, nothingAsked, withPhones } from './rows';

type Session = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
type Query = Record<string, string | string[] | undefined>;

/** A coach may ask for everybody or for their own. A link that names another coach, or nobody, opens on everybody. */
export function coachAddress(query: Query, me: string): ListAddress {
  const a = readListAddress(query);
  return {
    ...a,
    tokens: a.tokens.filter((word) => !nothingAsked(word)),
    /* The address names an order only when somebody chose it. */
    ...(query.sort === undefined ? {} : { picked: true as const }),
    filters: {
      ...a.filters,
      workspaceIds: [],
      trainerIds: a.filters.trainerIds.includes(me) ? [me] : [],
    },
  };
}
/** The list's question as T02-B's door takes it. */
export const coachQuestion = (
  a: ListAddress,
  packages: { key: string; versionIds: string[] }[],
) => ({
  search_tokens: a.tokens,
  filters: {
    ...toRequestFilters(
      a.filters,
      Object.fromEntries(packages.map((g) => [g.key, g.versionIds])),
    ),
    ...(a.within ? { expiringHours: a.within } : {}),
  },
  sort: a.sort,
  page: { limit: CLIENTS_PAGE_SIZE, cursor: null },
});
export const readPackages = async (session: Session, ws: string) => {
  const { data, error } = await session
    .from('package_versions')
    .select('id,name_en,duration_days')
    .eq('workspace_id', ws);
  return error ? [] : groupPackageVersions(data ?? []);
};

/** null: it could not be read, and the page says so. */
async function openList(
  ws: string,
  address: ListAddress,
  packages: Awaited<ReturnType<typeof readPackages>>,
  stamp: number,
): Promise<ListStart | null> {
  const place = await readCoachPlace(
    ws,
    coachQuestion(address, packages),
    address.at ?? null,
    address.page,
    !address.picked,
  );
  if (!place || typeof place === 'string' || !place.opened) return null;
  const { phones, months, ...opened } = place.opened,
    facts = await readCoachRows(
      ws,
      opened.rows.map((r) => r.clientId),
    );
  return {
    ...opened,
    rows: withPhones({ ...opened, phones, months }),
    total: place.total,
    gone: goneFrom(address, place, ws),
    facts: facts && typeof facts !== 'string' ? factsFor(facts) : null,
    stamp,
  };
}

/** Clients for a coach: all of the gym by default, `by=<their own id>` for theirs alone (decision 20). */
export async function CoachListPage({
  session,
  me,
  query,
  ws,
}: {
  session: Session;
  me: string;
  query: Query;
  ws: { id: string; name: string };
}) {
  const address = coachAddress(query, me),
    stamp = new Date().getTime(),
    versions = readPackages(session, ws.id),
    /* Only a question about packages waits for them. */
    opened = (
      address.filters.packageIds.length ? versions : Promise.resolve([])
    ).then((v) => openList(ws.id, address, v, stamp));
  const [start, packages, saved] = await Promise.all([
    opened,
    versions,
    getClientTablePreferences({ workspaceId: ws.id, tableKey: 'clients' }),
  ]);
  return (
    <CoachDirectory
      me={me}
      address={address}
      start={start}
      options={{ workspaces: [ws], packages, trainers: [], unassigned: 0 }}
      ws={ws}
      preferences={saved.status === 'ok' ? saved.preferences : null}
    />
  );
}
