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
import { loadTrainerCheckinHistory } from '../../lib/trainer-self/checkin-history';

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

/** Declines an open food-replacement request (FR-027). The request record and client view update via the DB. */
export async function rejectTrainerRequestAction(
  requestId: string,
): Promise<'rejected' | 'not_open' | 'denied' | 'unavailable'> {
  const actor = await requireCachedActor();
  if (actor.role !== 'trainer') return 'denied';
  const { rejectFoodReplacementRequest } =
    await import('../../lib/progress-coaching/food-replacement/lifecycle');
  const result = await rejectFoodReplacementRequest({ requestId });
  return result.status === 'rejected' ||
    result.status === 'not_open' ||
    result.status === 'denied'
    ? result.status
    : 'unavailable';
}

/**
 * T9-1: form version snapshots for labelling a client's check-in answers. Uses the trainer's
 * read_form_answers capability (list_client_form_submissions); returns only the requested ids.
 */
export async function readCheckinSnapshotsAction(input: {
  workspaceId: string;
  clientId: string;
  assignmentIds: string[];
}): Promise<
  | { status: 'ok'; snapshots: Record<string, unknown> }
  | { status: 'unavailable' }
> {
  const actor = await requireCachedActor();
  const uuid = /^[0-9a-f-]{36}$/i;
  if (
    actor.role !== 'trainer' ||
    !actor.activeWorkspaceIds.includes(input.workspaceId) ||
    !uuid.test(input.clientId) ||
    input.assignmentIds.length > 4 ||
    !input.assignmentIds.every((id) => uuid.test(id))
  )
    return { status: 'unavailable' };
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const { data, error } = await client.rpc('list_client_form_submissions', {
    p_workspace_id: input.workspaceId,
    p_client_id: input.clientId,
  });
  if (error || !Array.isArray(data)) return { status: 'unavailable' };
  const snapshots: Record<string, unknown> = {};
  for (const row of data as {
    assignment_id: string;
    version_snapshot: unknown;
  }[])
    if (input.assignmentIds.includes(row.assignment_id))
      snapshots[row.assignment_id] = row.version_snapshot;
  return { status: 'ok', snapshots };
}

/**
 * TP-BG-17: the client's most recent submitted check-in before `beforeDate` (Cairo date,
 * YYYY-MM-DD), including ones answered under a previous trainer. Reads
 * trainer_client_checkin_history (current responsible trainer only; no reviewer identities).
 */
export async function readPreviousCheckinAction(input: {
  workspaceId: string;
  clientId: string;
  excludeAssignmentId: string;
  beforeDate: string;
}): Promise<
  | {
      status: 'ok';
      previous: {
        assignmentId: string;
        scheduledOn: string;
        answers: Record<string, unknown>;
      } | null;
    }
  | { status: 'unavailable' }
> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.beforeDate))
    return { status: 'unavailable' };
  const actor = await requireCachedActor();
  const client = await createSessionClient();
  if (!client) return { status: 'unavailable' };
  const history = await loadTrainerCheckinHistory(
    client,
    actor,
    input.workspaceId,
    input.clientId,
    12,
  );
  if (history.status !== 'ok') return { status: 'unavailable' };
  const previous =
    history.data
      .filter(
        (row) =>
          row.assignmentId !== input.excludeAssignmentId &&
          row.submittedAt &&
          row.answers &&
          row.scheduledOn < input.beforeDate,
      )
      .sort((a, b) => b.scheduledOn.localeCompare(a.scheduledOn))[0] ?? null;
  return {
    status: 'ok',
    previous: previous
      ? {
          assignmentId: previous.assignmentId,
          scheduledOn: previous.scheduledOn,
          answers: previous.answers!,
        }
      : null,
  };
}
