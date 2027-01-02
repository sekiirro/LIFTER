import type { SupabaseClient } from '@supabase/supabase-js';
import { createSessionClient } from '../supabase/server';
import type { TrainerCheckinRow } from './types';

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

export type CoverageOutcome = {
  eligible: boolean;
  status: 'earned' | 'held' | 'confirmed' | 'revoked' | 'none';
  reason?: string;
  points: number;
};

export type ConfirmFollowupResult =
  | {
      status: 'ok';
      transitionId: string;
      replayed?: boolean;
      coverage?: CoverageOutcome;
    }
  | { status: 'already_answered'; answeredAt: string | null }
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

  const res = data as {
    status?: string;
    transition_id?: string;
    replayed?: boolean;
    answered_at?: string | null;
    coverage?: CoverageOutcome;
  } | null;

  if (res?.status === 'already_answered') {
    return {
      status: 'already_answered',
      answeredAt: res.answered_at ?? null,
    };
  }

  if (!res || res.status !== 'ok') {
    return { status: 'error', message: 'Unknown error' };
  }

  return {
    status: 'ok',
    transitionId: res.transition_id ?? '',
    replayed: res.replayed === true,
    ...(res.coverage ? { coverage: res.coverage } : {}),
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
