'use server';

import { getActor } from '../../../../lib/auth/actor';
import { isUuid } from '../../../../lib/client-access/portal-projection';
import { canReadDirectory } from '../../../../lib/client-directory/query';
import { loadClientDirectoryV2 } from '../../../../lib/client-directory/service';
import { createSessionClient } from '../../../../lib/supabase/server';

export type TrainerClientsResult =
  | { status: 'ok'; clients: { id: string; name: string }[]; more: boolean }
  | { status: 'unavailable' };

/** Assigned clients of one trainer, through the same authorized directory read as Clients. */
export async function loadTrainerClientsAction(input: {
  workspaceId: string;
  trainerId: string;
}): Promise<TrainerClientsResult> {
  const unavailable = { status: 'unavailable' as const };
  if (!isUuid(input.workspaceId) || !isUuid(input.trainerId))
    return unavailable;
  const [actor, client] = await Promise.all([
    getActor(),
    createSessionClient(),
  ]);
  if (
    !actor ||
    !client ||
    (actor.role !== 'workspace_owner' && actor.role !== 'platform_owner') ||
    !canReadDirectory(actor, input.workspaceId)
  )
    return unavailable;
  const result = await loadClientDirectoryV2(client, actor, {
    workspaceId: input.workspaceId,
    searchTokens: [],
    filters: { trainerIds: [input.trainerId] },
    sort: { field: 'expiry', direction: 'asc' },
    page: { limit: 50, cursor: null },
  });
  if (result.status !== 'ok') return unavailable;
  return {
    status: 'ok',
    clients: result.rows.map((row) => ({
      id: row.clientId,
      name:
        [row.firstName, row.lastName].filter(Boolean).join(' ') ||
        row.platformUsername ||
        row.telegramUsername ||
        row.clientId.slice(0, 8),
    })),
    more: result.nextCursor !== null,
  };
}
