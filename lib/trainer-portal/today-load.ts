import 'server-only';
/**
 * Today (T4-1) server loader. Composes only existing, authorized reads:
 *  - staff_client_directory_v2 (coaching_work): plan deadlines (`urgencyKind === 'plan'`, D-03 due),
 *    client names, and "mine" via the trainerIds filter (TP-BG-01 interim for is_assigned_to_me);
 *  - get_trainer_checkins: the gym's weekly follow-ups (Pending/Late with followup_due_at) and check-ins
 *    the client can still send (information only — never the trainer's fault);
 *  - food_replacement_requests (RLS coaching_work): open requests.
 * Trainer names of other trainers are never returned (responsibleTrainerName is dropped here).
 * Any source that fails marks the result `partial` instead of hiding the page.
 */
import type { Actor } from '../auth/authorize';
import { loadClientDirectoryV2 } from '../client-directory/service';
import type { ClientDirectoryRow } from '../client-directory/directory-v2';
import { statusKey } from '../client-directory/table-model';
import { createSessionClient } from '../supabase/server';
import type { TrainerCheckinRow } from '../workforce/types';
import { parseRequestRow } from '../progress-coaching/food-replacement/validation';
import type { MyLoad, TodayData, WorkItem } from './model';
import { tpClientHref } from './navigation';

const DAY = 86_400_000;

const dayKey = (instant: number) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(instant));

export const displayNameOf = (
  row: Pick<ClientDirectoryRow, 'firstName' | 'lastName' | 'platformUsername'>,
) =>
  [row.firstName, row.lastName].filter(Boolean).join(' ').trim() ||
  row.platformUsername ||
  '—';

/** Directory lifecycle (statusKey, same mapping as the WO table) → personal load bucket. */
function loadOf(rows: ClientDirectoryRow[]): MyLoad {
  const load: MyLoad = {
    active: 0,
    frozen: 0,
    expiring: 0,
    waiting: 0,
    expired: 0,
    total: rows.length,
  };
  for (const row of rows) {
    const key = statusKey(row.lifecycleState);
    if (key === 'frozen') load.frozen += 1;
    else if (key === 'awaitingActivation' || key === 'pending')
      load.waiting += 1;
    else if (key === 'expired' || key === 'refunded') load.expired += 1;
    else if (key === 'expiring') load.expiring += 1;
    else load.active += 1;
  }
  return load;
}

export async function loadTrainerToday(
  actor: Actor,
  workspaceId: string,
  trainerName: string,
  now = Date.now(),
): Promise<TodayData | null> {
  const client = await createSessionClient();
  if (!client) return null;
  const base = {
    workspaceId,
    searchTokens: [] as string[],
    sort: { field: 'urgency' as const, direction: 'asc' as const },
    page: { limit: 100, cursor: null },
  };
  const [all, mine, checkins, food] = await Promise.all([
    loadClientDirectoryV2(client, actor, { ...base, filters: {} }),
    loadClientDirectoryV2(client, actor, {
      ...base,
      filters: { trainerIds: [actor.userId] },
    }),
    client.rpc('get_trainer_checkins', {
      p_workspace_id: workspaceId,
      p_from: dayKey(now - 21 * DAY),
      p_to: dayKey(now + 7 * DAY),
      p_limit: 100,
      p_offset: 0,
    }),
    client
      .from('food_replacement_requests')
      .select(
        'id, client_id, plan_id, plan_version_id, item_id, request_text, status, prepared_alternative_id, created_at, resolved_at',
      )
      .eq('workspace_id', workspaceId)
      .eq('status', 'open')
      .order('created_at', { ascending: true })
      .limit(100),
  ]);

  let partial = false;
  const allRows = all.status === 'ok' ? all.rows : [];
  const mineRows = mine.status === 'ok' ? mine.rows : [];
  if (all.status !== 'ok' || mine.status !== 'ok') partial = true;
  const mineIds = new Set(mineRows.map((row) => row.clientId));
  const names = new Map<string, string>();
  for (const row of [...allRows, ...mineRows])
    names.set(row.clientId, displayNameOf(row));
  const nameOf = (id: string, fallback?: string | null) =>
    names.get(id) ?? fallback ?? '—';
  const href = (clientId: string, tab?: string) =>
    tpClientHref(clientId, workspaceId, false, tab);

  const items: WorkItem[] = [];
  const seenPlan = new Set<string>();
  for (const row of [...mineRows, ...allRows]) {
    if (
      row.urgencyKind !== 'plan' ||
      !row.urgencyDueAt ||
      seenPlan.has(row.clientId)
    )
      continue;
    seenPlan.add(row.clientId);
    // Per-kind delivery comes from the directory projection (TP-BG-11); open the lab still owed.
    const workoutDone = row.initialWorkoutDeliveredAt !== null;
    const nutritionDone = row.initialNutritionDeliveredAt !== null;
    items.push({
      id: `plan:${row.clientId}`,
      kind: 'plan',
      clientId: row.clientId,
      clientName: displayNameOf(row),
      mine: mineIds.has(row.clientId),
      dueAt: row.urgencyDueAt,
      eventAt: null,
      href: href(
        row.clientId,
        workoutDone && !nutritionDone ? 'nutrition' : 'workout',
      ),
      plan: { workout: workoutDone, nutrition: nutritionDone },
    });
  }

  if (checkins.error || !Array.isArray(checkins.data)) partial = true;
  else
    for (const row of checkins.data as TrainerCheckinRow[]) {
      const isMine =
        row.responsible_trainer_id === actor.userId ||
        mineIds.has(row.client_id);
      if (
        row.form_status === 'Submitted' &&
        (row.followup_status === 'Pending' || row.followup_status === 'Late')
      )
        items.push({
          id: `followup:${row.assignment_id}`,
          kind: 'followup',
          clientId: row.client_id,
          clientName: nameOf(row.client_id, row.client_name),
          mine: isMine,
          dueAt: row.followup_due_at,
          eventAt: row.submitted_at,
          href: `/trainer-check-ins?workspace=${workspaceId}&assignment=${row.assignment_id}`,
        });
      else if (
        /* Once its deadline has passed ('Client Overdue') a week nobody sent is history, not something to wait for. */
        isMine &&
        row.form_status === 'Awaiting Client' &&
        Date.parse(row.scheduled_at) <= now
      )
        items.push({
          id: `awaiting:${row.assignment_id}`,
          kind: 'awaiting',
          clientId: row.client_id,
          clientName: nameOf(row.client_id, row.client_name),
          mine: true,
          dueAt: null,
          eventAt: row.scheduled_at,
          href: href(row.client_id, 'checkins'),
        });
    }

  // The first page of check-ins does not reach every client of a large gym; the directory does. It names one check-in per
  // client. Without a submission nobody has sent it: it waits for the client, and there is nothing to review.
  const place = (id: string) => items.findIndex((entry) => entry.id === id);
  const reviewed = new Set(
    items
      .filter((entry) => entry.kind === 'followup')
      .map((entry) => entry.clientId),
  );
  const seenClients = new Set<string>();
  for (const row of [...mineRows, ...allRows]) {
    if (
      row.urgencyKind !== 'review' ||
      !row.urgencyDueAt ||
      seenClients.has(row.clientId)
    )
      continue;
    seenClients.add(row.clientId);
    const week = row.urgencySourceAssignmentId;
    const known = {
      clientId: row.clientId,
      clientName: displayNameOf(row),
      mine: mineIds.has(row.clientId),
      eventAt: null,
      href: href(row.clientId, 'checkins'),
    };
    if (!row.urgencySourceSubmissionId) {
      if (place(`followup:${week}`) < 0 && place(`awaiting:${week}`) < 0)
        items.push({
          ...known,
          id: `awaiting:dir:${row.clientId}`,
          kind: 'awaiting',
          dueAt: null,
        });
      continue;
    }
    /* Sent between the two reads: it waits for the client no longer. */
    const stale = place(`awaiting:${week}`);
    if (stale >= 0) items.splice(stale, 1);
    if (!reviewed.has(row.clientId))
      items.push({
        ...known,
        id: `followup:dir:${row.clientId}`,
        kind: 'followup',
        dueAt: row.urgencyDueAt,
      });
  }

  if (food.error || !Array.isArray(food.data)) partial = true;
  else
    for (const raw of food.data) {
      const request = parseRequestRow(raw);
      if (!request) continue;
      items.push({
        id: `food:${request.id}`,
        kind: 'food',
        clientId: request.clientId,
        clientName: nameOf(request.clientId),
        mine: mineIds.has(request.clientId),
        dueAt: null,
        eventAt: request.createdAt,
        href: `/requests?workspace=${workspaceId}&request=${request.id}`,
        detail: request.requestText,
      });
    }

  return {
    workspaceId,
    trainerName,
    now: new Date(now).toISOString(),
    items,
    load: mine.status === 'ok' ? loadOf(mineRows) : null,
    partial,
    hasAssignments: mineRows.length > 0,
  };
}
