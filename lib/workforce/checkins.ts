import type { SupabaseClient } from '@supabase/supabase-js';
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
    return { status: 'error', message: error.message };
  }

  const checkins = await markRejected(
    client,
    params.workspaceId,
    (data as TrainerCheckinRow[]) ?? [],
  );
  if (!checkins) return { status: 'error', message: 'rejections_unavailable' };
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

/**
 * Puts the platform owner's reason on the follow-ups they rejected. Null when that could not be read: a rejected
 * follow-up must never look like an accepted one.
 */
export async function markRejected<T extends TrainerCheckinRow>(
  client: Pick<SupabaseClient, 'rpc'>,
  workspaceId: string,
  rows: T[],
): Promise<T[] | null> {
  // A rejection is always written down as late, so most pages have nothing to ask about.
  const ids = rows
    .filter(
      (row) =>
        row.followup_at &&
        row.followup_history?.some((step) => step.status === 'Late'),
    )
    .map((row) => row.assignment_id);
  if (!ids.length) return rows;
  const { data, error } = await client.rpc('rejected_checkin_followups', {
    p_workspace_id: workspaceId,
    p_assignment_ids: ids,
  });
  if (error || !Array.isArray(data)) return null;
  const reasons = new Map(
    (data as { assignment_id: string; reason: string }[]).map((row) => [
      row.assignment_id,
      row.reason,
    ]),
  );
  return rows.map((row) => {
    const reason = reasons.get(row.assignment_id);
    return reason === undefined ? row : { ...row, rejected_reason: reason };
  });
}

export type ConfirmFollowupResult =
  | { status: 'ok'; transitionId: string }
  | { status: 'stale' }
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
    return { status: 'error', message: error.message };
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

/** The platform owner's explicit yes. Records the follow-up as well when nobody did. */
export async function confirmCheckinFollowups(
  workspaceId: string,
  assignmentIds: string[],
): Promise<ConfirmFollowupResult> {
  const client = await createSessionClient();
  if (!client) return { status: 'denied' };
  const { data, error } = await client.rpc('confirm_checkin_followups', {
    p_workspace_id: workspaceId,
    p_assignment_ids: assignmentIds,
  });
  if (error)
    return error.code === '42501'
      ? { status: 'denied' }
      : { status: 'error', message: error.message };
  const result = data as {
    status?: string;
    confirmed?: number;
    rejected?: number;
  } | null;
  if (result?.status !== 'ok')
    return { status: 'error', message: 'Unknown error' };
  // Rejected from another screen meanwhile: nothing here was confirmed.
  return result.rejected && !result.confirmed
    ? { status: 'stale' }
    : { status: 'ok', transitionId: '' };
}

export type RejectFollowupResult =
  | {
      status: 'ok';
      deduction: 'deducted' | 'already_deducted' | 'no_trainer';
      /** The month the deduction counts in, 'YYYY-MM-DD'. */
      month: string | null;
    }
  | { status: 'too_early' | 'stale' | 'invalid_input' | 'denied' | 'error' };

/** The platform owner's no, with the reason. The answer and the deduction are saved together or not at all. */
export async function rejectCheckinFollowup(
  workspaceId: string,
  assignmentId: string,
  reason: string,
): Promise<RejectFollowupResult> {
  const client = await createSessionClient();
  if (!client) return { status: 'denied' };
  const { data, error } = await client.rpc('reject_checkin_followup', {
    p_workspace_id: workspaceId,
    p_assignment_id: assignmentId,
    p_reason: reason,
  });
  if (error) return { status: error.code === '42501' ? 'denied' : 'error' };
  const result = data as {
    status?: string;
    deduction?: 'deducted' | 'already_deducted' | 'no_trainer';
    counts_in?: string | null;
  } | null;
  switch (result?.status) {
    case 'ok':
      return {
        status: 'ok',
        deduction: result.deduction!,
        month: result.counts_in ?? null,
      };
    case 'too_early':
    case 'invalid_input':
      return { status: result.status };
    case 'already_confirmed':
    case 'already_rejected':
    case 'not_recorded':
      return { status: 'stale' };
    default:
      return { status: 'error' };
  }
}
