import 'server-only';
import type { Actor } from '../auth/authorize';
import { isUuid } from '../client-access/portal-projection';
import { parseTrainerCheckins, type TrainerCheckin } from './parse';
import {
  callTrainerSelf,
  type TrainerSelfResult,
  type TrainerSelfRpc,
} from './rpc';

/** Check-in history of a client the caller is currently responsible for, newest first. */
export async function loadTrainerCheckinHistory(
  client: TrainerSelfRpc,
  actor: Actor,
  workspaceId: string,
  clientId: string,
  limit = 12,
): Promise<TrainerSelfResult<TrainerCheckin[]>> {
  if (!isUuid(clientId) || !Number.isInteger(limit) || limit < 1 || limit > 50)
    return { status: 'unavailable' };
  return callTrainerSelf(
    client,
    actor,
    workspaceId,
    'trainer_client_checkin_history',
    { p_client_id: clientId, p_limit: limit },
    parseTrainerCheckins,
  );
}
