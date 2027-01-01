'use server';

/*
 * Trainer Portal server actions (T11). Every action re-reads the actor and only calls existing,
 * already-authorized contracts (read_staff_notices, mark_staff_notice_read, catalog_search,
 * staff_client_directory_v2). No new write paths.
 */
import { requireCachedActor } from '../../lib/auth/actor';
import { createSessionClient } from '../../lib/supabase/server';
import {
  markStaffNoticeRead,
  readStaffNotices,
  type StaffNotice,
} from '../../lib/progress-coaching/food-replacement/notifications';
import { loadClientDirectoryV2 } from '../../lib/client-directory/service';

export type TrainerNoticesResult =
  { status: 'ok'; notices: StaffNotice[] } | { status: 'unavailable' };

export async function readTrainerNoticesAction(
  workspaceId: string | undefined,
): Promise<TrainerNoticesResult> {
  const actor = await requireCachedActor();
  if (actor.role !== 'trainer') return { status: 'unavailable' };
  const result = await readStaffNotices();
  if (result.status !== 'ok') return { status: 'unavailable' };
  return {
    status: 'ok',
    notices: result.notices.filter(
      (notice) =>
        !notice.dismissedAt &&
        (!workspaceId || notice.workspaceId === workspaceId) &&
        actor.activeWorkspaceIds.includes(notice.workspaceId),
    ),
  };
}

export async function markTrainerNoticeReadAction(
  noticeId: string,
): Promise<boolean> {
  const actor = await requireCachedActor();
  if (actor.role !== 'trainer') return false;
  return (await markStaffNoticeRead(noticeId)) === 'read';
}

export type PaletteClient = { id: string; name: string; mine: boolean };

/** Server-side client search (directory v2 search tokens), first 8 matches, no other trainers' names. */
export async function searchTrainerClientsAction(
  workspaceId: string,
  query: string,
): Promise<
  { status: 'ok'; clients: PaletteClient[] } | { status: 'unavailable' }
> {
  const actor = await requireCachedActor();
  if (
    actor.role !== 'trainer' ||
    !actor.activeWorkspaceIds.includes(workspaceId)
  )
    return { status: 'unavailable' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0)
    .slice(0, 5)
    .map((token) => token.slice(0, 100));
  const base = {
    workspaceId,
    searchTokens: tokens,
    sort: { field: 'status', direction: 'asc' },
    page: { limit: 8, cursor: null },
  };
  const [all, mine] = await Promise.all([
    loadClientDirectoryV2(client, actor, { ...base, filters: {} }),
    loadClientDirectoryV2(client, actor, {
      ...base,
      filters: { trainerIds: [actor.userId] },
    }),
  ]);
  if (all.status !== 'ok') return { status: 'unavailable' };
  const mineIds = new Set(
    mine.status === 'ok' ? mine.rows.map((row) => row.clientId) : [],
  );
  return {
    status: 'ok',
    clients: all.rows.map((row) => ({
      id: row.clientId,
      name:
        [row.firstName, row.lastName].filter(Boolean).join(' ') ||
        row.platformUsername ||
        '—',
      mine: mineIds.has(row.clientId),
    })),
  };
}
