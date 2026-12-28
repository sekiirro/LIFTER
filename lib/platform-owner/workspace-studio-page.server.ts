import 'server-only';
import { getActor } from '../auth/actor';
import { isUuid } from '../registration-links/validation';
import { readStaffDisplayNames } from '../staff/display-names';
import { peopleNamed, pictureOf } from './look.server';
import { createSessionClient } from '../supabase/server';
import { loadWorkspaceCapacity } from './limits.server';
import {
  changesFrom,
  featuresFrom,
  lookFrom,
  peopleFrom,
  publishersOf,
  seenFrom,
  yearFrom,
  type Change,
  type Cursor,
  type Member,
  type StudioModel,
} from './workspace-studio-model';
import { parseClientStats, parseHistory, parseSetup } from './workspace-studio';

const PAGE = 100;
type Client = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;

async function ownerClient(): Promise<Client | null> {
  const actor = await getActor();
  if (!actor || actor.deleted || actor.role !== 'platform_owner') return null;
  return createSessionClient();
}
async function call(client: Client, name: string, args: object) {
  const { data, error } = await client.rpc(name, args);
  return error ? null : (data as unknown);
}

async function members(client: Client, id: string): Promise<Member[] | null> {
  const rows = await client
    .from('workspace_memberships')
    .select('user_id,granted_at')
    .eq('workspace_id', id)
    .is('revoked_at', null)
    .order('granted_at');
  if (rows.error) return null;
  const list = rows.data as { user_id: string; granted_at: string }[];
  if (!list.length) return [];
  const ids = list.map((r) => r.user_id);
  const [profiles, names] = await Promise.all([
    client.from('staff_profiles').select('user_id,role').in('user_id', ids),
    readStaffDisplayNames(client, ids),
  ]);
  if (profiles.error || !names) return null;
  const roles = new Map(
    (profiles.data as { user_id: string; role: string }[]).map((p) => [
      p.user_id,
      p.role,
    ]),
  );
  return list.flatMap((r) => {
    const role = roles.get(r.user_id);
    return role === 'workspace_owner' || role === 'trainer' || role === 'sales'
      ? [
          {
            id: r.user_id,
            name: names[r.user_id]?.trim() || '–',
            role,
            since: r.granted_at,
          },
        ]
      : [];
  });
}

async function history(client: Client, id: string, before: Cursor | null) {
  return parseHistory(
    await call(client, 'po_workspace_history', {
      p_workspace_id: id,
      p_from: null,
      p_to: null,
      p_before: before?.at ?? null,
      p_before_id: before?.id ?? null,
      p_limit: PAGE,
    }),
  );
}
const cursorAfter = (h: NonNullable<ReturnType<typeof parseHistory>>) => {
  const last = h.rows.at(-1);
  return h.more && last ? { at: last.at, id: last.id } : null;
};

/** null: it could not be asked. The page then opens and says what it could not read. */
export async function workspaceIsThere(id: string): Promise<boolean | null> {
  if (!isUuid(id)) return false;
  const client = await ownerClient();
  if (!client) return null;
  const { data, error } = await client
    .from('workspaces')
    .select('id')
    .eq('id', id)
    .maybeSingle();
  return error ? null : data !== null;
}

/** One reading of everything the page shows. null: something could not be read, so the page says that instead. */
export async function readWorkspaceStudio(
  id: string,
): Promise<StudioModel | 'missing' | null> {
  if (!isUuid(id)) return 'missing';
  try {
    const client = await ownerClient();
    if (!client) return null;
    const args = { p_workspace_id: id };
    const row = await client
      .from('workspaces')
      .select('name,slug,created_at,suspended_at,archived_at')
      .eq('id', id)
      .maybeSingle();
    if (row.error) return null;
    if (!row.data) return 'missing';
    const [stats, year, capacity, team, first, setup, features, look] =
      await Promise.all([
        call(client, 'po_workspace_client_stats', args).then(parseClientStats),
        call(client, 'po_workspace_year', args).then(yearFrom),
        loadWorkspaceCapacity(id),
        members(client, id),
        history(client, id, null),
        call(client, 'po_workspace_setup', args).then(parseSetup),
        call(client, 'po_workspace_features_read', args).then(featuresFrom),
        call(client, 'po_workspace_look', args).then(async (v) => ({
          look: lookFrom(
            v,
            pictureOf(id),
            await peopleNamed(client, publishersOf(v)),
          ),
          seen: seenFrom(v),
        })),
      ]);
    const seat = (kind: 'clients' | 'trainers' | 'sales') => {
      const found =
        capacity?.status === 'ready'
          ? capacity.seats.find((s) => s.kind === kind)
          : undefined;
      return found && { used: found.used, limit: found.limit };
    };
    const [clients, trainers, sales] = [
      seat('clients'),
      seat('trainers'),
      seat('sales'),
    ];
    if (
      !stats ||
      !year ||
      !team ||
      !first ||
      !setup ||
      !features ||
      !look.look ||
      !look.seen ||
      !clients ||
      !trainers ||
      !sales
    )
      return null;
    const ws = row.data as {
      name: string;
      slug: string;
      created_at: string;
      suspended_at: string | null;
      archived_at: string | null;
    };
    const changes = changesFrom(first.rows);
    return {
      ...year,
      ...peopleFrom(stats),
      id,
      name: ws.name,
      slug: ws.slug,
      created: ws.created_at,
      status: ws.suspended_at
        ? 'suspended'
        : ws.archived_at
          ? 'archived'
          : 'live',
      /* The seats of the same snapshot the groups come from, so the two always add up. */
      seats: {
        clients: { used: stats.seats.used, limit: stats.seats.limit },
        trainers,
        sales,
      },
      members: team,
      changes,
      older: cursorAfter(first),
      recorded: Math.max(
        changes.length,
        first.more
          ? (first.months ?? []).reduce((n, m) => n + m.changes, 0)
          : changes.length,
      ),
      features,
      look: look.look,
      seen: look.seen,
      setup,
    };
  } catch {
    return null;
  }
}

export async function readOlderChanges(
  id: string,
  before: Cursor,
): Promise<{ changes: Change[]; older: Cursor | null } | null> {
  if (
    !isUuid(id) ||
    !Number.isSafeInteger(before?.id) ||
    Number.isNaN(Date.parse(before?.at))
  )
    return null;
  try {
    const client = await ownerClient();
    const page = client && (await history(client, id, before));
    return page
      ? { changes: changesFrom(page.rows), older: cursorAfter(page) }
      : null;
  } catch {
    return null;
  }
}
