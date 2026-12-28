'use server';

import { revalidatePath } from 'next/cache';
import { requireActor } from '../../../../lib/auth/actor';
import {
  confirmCheckinFollowups,
  confirmTrainerCheckinFollowup,
  readTrainerCheckins,
} from '../../../../lib/workforce/checkins';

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
    !['trainer', 'workspace_owner'].includes(actor.role) ||
    !actor.activeWorkspaceIds.includes(input.workspaceId)
  ) {
    return { status: 'denied' as const };
  }

  return readTrainerCheckins({
    workspaceId: input.workspaceId,
    from: input.from,
    to: input.to,
    limit: 100,
    offset,
  });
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

  // The platform owner's press is the confirmation itself; anybody else's only records the follow-up.
  const result =
    actor.role === 'platform_owner'
      ? await confirmCheckinFollowups(input.workspaceId, [input.assignmentId])
      : await confirmTrainerCheckinFollowup({
          workspaceId: input.workspaceId,
          assignmentId: input.assignmentId,
          wasAlreadyFollowedUp: input.currentFollowupStatus === 'Followed Up',
        });

  if (result.status === 'ok' || result.status === 'already_recorded')
    followupChanged();
  return result;
}

function followupChanged() {
  revalidatePath('/workforce/check-ins');
  revalidatePath('/trainer-check-ins');
  revalidatePath('/team');
  revalidatePath('/priority');
}
