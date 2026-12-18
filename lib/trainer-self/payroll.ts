import 'server-only';
import type { Actor } from '../auth/authorize';
import {
  isMonthStart,
  parseTrainerPayroll,
  type TrainerPayroll,
} from './parse';
import {
  callTrainerSelf,
  type TrainerSelfResult,
  type TrainerSelfRpc,
} from './rpc';

/** Own person-level compensation totals (`month` = `YYYY-MM-01`); no reasons. */
export async function loadTrainerPayroll(
  client: TrainerSelfRpc,
  actor: Actor,
  workspaceId: string,
  month: string,
): Promise<TrainerSelfResult<TrainerPayroll>> {
  if (!isMonthStart(month)) return { status: 'unavailable' };
  return callTrainerSelf(
    client,
    actor,
    workspaceId,
    'trainer_self_payroll',
    { p_month: month },
    parseTrainerPayroll,
  );
}
