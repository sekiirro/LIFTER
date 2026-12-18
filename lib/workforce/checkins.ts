import { createSessionClient } from '../supabase/server';
import { loadActorRows } from '../auth/actor';
import { readStaffDisplayNames } from '../staff/display-names';
import type { TrainerCheckinRow } from './types';

export type ReadCheckinsResult =
  | { status: 'ok'; checkins: TrainerCheckinRow[] }
  | { status: 'denied' }
  | { status: 'error'; message: string };

export async function readTrainerCheckins(params: {
  workspaceId: string;
  from: string; // 'YYYY-MM-DD'
  to: string; // 'YYYY-MM-DD'
  limit?: number;
  offset?: number;
}): Promise<ReadCheckinsResult> {
  const client = await createSessionClient();
  if (!client) return { status: 'denied' };

  const { data: auth } = await client.auth.getUser();
  if (!auth.user) return { status: 'denied' };
  const actor = await loadActorRows(client, auth.user.id);
  if (!actor) return { status: 'denied' };

  const reader =
    actor.role === 'workspace_owner'
      ? 'get_workforce_checkin_review_queue'
      : 'get_trainer_checkins';
  const { data, error } = await client.rpc(reader, {
    p_workspace_id: params.workspaceId,
    p_from: params.from,
    p_to: params.to,
    p_limit: params.limit ?? 100,
    p_offset: params.offset ?? 0,
  });

  if (error) {
    if (error.code === '42501') return { status: 'denied' };
    return { status: 'error', message: 'unavailable' }; // never send raw Postgres text to the browser (audit APP-04)
  }

  const checkins = (data as TrainerCheckinRow[]) ?? [];
  const names = await readStaffDisplayNames(
    client,
    checkins.flatMap((row) => [
      ...(row.responsible_trainer_id ? [row.responsible_trainer_id] : []),
      ...(row.followup_actor_id ? [row.followup_actor_id] : []),
    ]),
  );
  return {
    status: 'ok',
    checkins: checkins.map((row) => ({
      ...row,
      responsible_trainer_name: row.responsible_trainer_id
        ? (names[row.responsible_trainer_id] ?? null)
        : null,
      followup_actor_name: row.followup_actor_id
        ? (names[row.followup_actor_id] ?? null)
        : null,
    })),
  };
}

export type ConfirmFollowupResult =
  | { status: 'ok'; transitionId: string }
  | { status: 'already_recorded'; transitionId: string }
  | { status: 'denied' }
  | { status: 'error'; message: string };

export async function confirmTrainerCheckinFollowup(params: {
  workspaceId: string;
  assignmentId: string;
  wasAlreadyFollowedUp?: boolean;
}): Promise<ConfirmFollowupResult> {
  if (params.wasAlreadyFollowedUp) {
    return { status: 'already_recorded', transitionId: '' };
  }

  const client = await createSessionClient();
  if (!client) return { status: 'denied' };

  const { data, error } = await client.rpc('confirm_trainer_checkin_followup', {
    p_workspace_id: params.workspaceId,
    p_assignment_id: params.assignmentId,
  });

  if (error) {
    if (error.code === '42501') return { status: 'denied' };
    return { status: 'error', message: 'unavailable' }; // never send raw Postgres text to the browser (audit APP-04)
  }

  const res = data as { status?: string; transition_id?: string } | null;
  if (!res || res.status !== 'ok') {
    return { status: 'error', message: 'Unknown error' };
  }

  return {
    status: 'ok',
    transitionId: res.transition_id ?? '',
  };
}
