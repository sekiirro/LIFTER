import 'server-only';
import type { Actor } from '../auth/authorize';
import {
  isMonthStart,
  parseTrainerPerformance,
  type TrainerPerformance,
} from './parse';
import {
  callTrainerSelf,
  type TrainerSelfResult,
  type TrainerSelfRpc,
} from './rpc';

/** Own productivity point totals by approved category (`month` = `YYYY-MM-01`). */
export async function loadTrainerPerformance(
  client: TrainerSelfRpc,
  actor: Actor,
  workspaceId: string,
  month: string,
): Promise<TrainerSelfResult<TrainerPerformance>> {
  if (!isMonthStart(month)) return { status: 'unavailable' };
  return callTrainerSelf(
    client,
    actor,
    workspaceId,
    'trainer_self_performance',
    { p_month: month },
    parseTrainerPerformance,
  );
}
