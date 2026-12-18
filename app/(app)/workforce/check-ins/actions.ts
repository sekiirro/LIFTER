'use server';

import { revalidatePath } from 'next/cache';
import { requireActor } from '../../../../lib/auth/actor';
import { createSessionClient } from '../../../../lib/supabase/server';
import {
  canonicalPointInput,
  isUuid,
} from '../../../../lib/workforce/manual-points';
import {
  confirmTrainerCheckinFollowup,
  readTrainerCheckins,
} from '../../../../lib/workforce/checkins';

export type FollowupDispute = {
  dispute_id: string;
  assignment_id: string;
  workspace_id: string;
  responsible_trainer_id: string | null;
  reason_code: string;
  state: 'open' | 'resolved';
  outcome: 'valid' | 'falseFollowUp' | 'additionalPenalty' | null;
  additional_amount: string | null;
  opened_at: string;
  resolved_at: string | null;
  opened_by_user_id: string;
  resolved_by_user_id: string | null;
};

export type FollowupDisputePage = {
  status: 'ok' | 'denied' | 'error';
  disputes?: FollowupDispute[];
  hasMore?: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isFollowupDispute(value: unknown): value is FollowupDispute {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.dispute_id === 'string' &&
    UUID.test(row.dispute_id) &&
    typeof row.assignment_id === 'string' &&
    UUID.test(row.assignment_id) &&
    typeof row.workspace_id === 'string' &&
    UUID.test(row.workspace_id) &&
    (row.responsible_trainer_id === null ||
      (typeof row.responsible_trainer_id === 'string' &&
        UUID.test(row.responsible_trainer_id))) &&
    typeof row.reason_code === 'string' &&
    (row.state === 'open' || row.state === 'resolved') &&
    (row.outcome === null ||
      ['valid', 'falseFollowUp', 'additionalPenalty'].includes(
        String(row.outcome),
      )) &&
    (row.additional_amount === null ||
      typeof row.additional_amount === 'string') &&
    typeof row.opened_at === 'string' &&
    !Number.isNaN(Date.parse(row.opened_at)) &&
    (row.resolved_at === null ||
      (typeof row.resolved_at === 'string' &&
        !Number.isNaN(Date.parse(row.resolved_at)))) &&
    typeof row.opened_by_user_id === 'string' &&
    UUID.test(row.opened_by_user_id) &&
    (row.resolved_by_user_id === null ||
      (typeof row.resolved_by_user_id === 'string' &&
        UUID.test(row.resolved_by_user_id)))
  );
}

export async function listFollowupDisputesAction(
  workspaceId: string,
  cursor?: { afterOpenedAt?: string | null; afterDisputeId?: string | null },
): Promise<FollowupDisputePage> {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') return { status: 'denied' };
  if (
    !isUuid(workspaceId) ||
    ((cursor?.afterOpenedAt ?? null) === null) !==
      ((cursor?.afterDisputeId ?? null) === null) ||
    (cursor?.afterOpenedAt !== undefined &&
      cursor.afterOpenedAt !== null &&
      (typeof cursor.afterOpenedAt !== 'string' ||
        Number.isNaN(Date.parse(cursor.afterOpenedAt)))) ||
    (cursor?.afterDisputeId !== undefined &&
      cursor.afterDisputeId !== null &&
      !isUuid(cursor.afterDisputeId))
  )
    return { status: 'error' };

  const client = await createSessionClient();
  if (!client) return { status: 'error' };
  try {
    const { data, error } = await client.rpc('p7_list_followup_disputes', {
      p_workspace_id: workspaceId,
      p_limit: 51,
      p_after_opened_at: cursor?.afterOpenedAt ?? null,
      p_after_dispute_id: cursor?.afterDisputeId ?? null,
    });
    if (error) return { status: error.code === '42501' ? 'denied' : 'error' };
    if (!Array.isArray(data) || !data.every(isFollowupDispute)) {
      return { status: 'error' };
    }
    return {
      status: 'ok',
      disputes: data.slice(0, 50),
      hasMore: data.length > 50,
    };
  } catch {
    return { status: 'error' };
  }
}

export async function resolveFollowupDisputeAction(input: {
  workspaceId: string;
  disputeId: string;
  outcome: 'valid' | 'falseFollowUp' | 'additionalPenalty';
  additionalAmount: string | null;
  idempotencyKey: string;
}) {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') return { status: 'denied' as const };
  if (
    !input ||
    !isUuid(input.workspaceId) ||
    !isUuid(input.disputeId) ||
    !isUuid(input.idempotencyKey) ||
    !['valid', 'falseFollowUp', 'additionalPenalty'].includes(input.outcome)
  )
    return { status: 'invalid_input' as const };
  const amount =
    input.outcome === 'additionalPenalty'
      ? canonicalPointInput(input.additionalAmount, 'deduct')
      : null;
  if (
    (input.outcome === 'additionalPenalty' && !amount) ||
    (input.outcome !== 'additionalPenalty' && input.additionalAmount !== null)
  )
    return { status: 'invalid_input' as const };

  const client = await createSessionClient();
  if (!client) return { status: 'error' as const };
  try {
    const { data, error } = await client.rpc(
      'resolve_workforce_checkin_dispute',
      {
        p_workspace_id: input.workspaceId,
        p_dispute_id: input.disputeId,
        p_outcome: input.outcome,
        p_additional_amount: amount,
        p_idempotency_key: input.idempotencyKey,
      },
    );
    if (error)
      return {
        status:
          error.code === '42501' ? ('denied' as const) : ('error' as const),
      };
    if (!data || typeof data !== 'object' || !('status' in data))
      return { status: 'error' as const };
    const status = (data as { status?: unknown }).status;
    if (status === 'ok') {
      revalidatePath('/workforce/check-ins');
      return { status: 'ok' as const };
    }
    if (status === 'already_resolved')
      return { status: 'already_resolved' as const };
    if (status === 'missing_checkin_penalty')
      return { status: 'missing_checkin_penalty' as const };
    if (status === 'invalid_input') return { status: 'invalid_input' as const };
    if (status === 'not_permitted') return { status: 'denied' as const };
    return { status: 'error' as const };
  } catch {
    return { status: 'error' as const };
  }
}

export async function loadMoreTrainerCheckinsAction(
  input: {
    workspaceId: string;
    from: string;
    to: string;
  },
  offset: number,
) {
  const actor = await requireActor();
  if (
    !actor.role ||
    !['platform_owner', 'trainer', 'workspace_owner'].includes(actor.role) ||
    (actor.role !== 'platform_owner' &&
      !actor.activeWorkspaceIds.includes(input.workspaceId))
  ) {
    return { status: 'denied' as const };
  }

  const result = await readTrainerCheckins({
    workspaceId: input.workspaceId,
    from: input.from,
    to: input.to,
    limit: 100,
    offset,
  });
  if (result.status !== 'ok') return result;
  return { status: 'ok' as const, checkins: result.checkins };
}

export async function confirmTrainerFollowupAction(input: {
  workspaceId: string;
  assignmentId: string;
  currentFollowupStatus: string;
}) {
  const actor = await requireActor();
  if (
    !actor.role ||
    !['platform_owner', 'trainer', 'workspace_owner'].includes(actor.role)
  ) {
    return { status: 'denied' as const };
  }
  if (
    actor.role !== 'platform_owner' &&
    !actor.activeWorkspaceIds.includes(input.workspaceId)
  ) {
    return { status: 'denied' as const };
  }

  const result = await confirmTrainerCheckinFollowup({
    workspaceId: input.workspaceId,
    assignmentId: input.assignmentId,
    wasAlreadyFollowedUp: input.currentFollowupStatus === 'Followed Up',
  });

  if (result.status === 'ok' || result.status === 'already_recorded') {
    revalidatePath('/workforce/check-ins');
    revalidatePath('/trainer-check-ins');
    revalidatePath('/team');
    revalidatePath('/priority');
  }

  return result;
}
