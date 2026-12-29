import 'server-only';

import { createSessionClient } from '../supabase/server';
import { readTrainerCheckins } from '../workforce/checkins';
import type { TrainerCheckinRow } from '../workforce/types';
import { addCairoDays, cairoDateAt } from '../time/cairo-calendar';
import { loadTeam } from './read';

export type CoachWorkloadRow = {
  id: string;
  name: string | null;
  assignedClients: number | null;
  completedPlans: number | null;
  completedFollowUps: number | null;
  /** Late plans alone from owner_team_plan_workload — never discarded when follow-ups are unavailable (SOL-03 / AR-P14W-2). */
  latePlans: number | null;
  /** Late follow-ups alone from get_trainer_checkins. */
  lateFollowUps: number | null;
  /** Follow-ups Late right now (not merely late at some point). */
  openLateFollowUps?: number | null;
  /** Current Cairo calendar-month facts from owner_team_workload_period. */
  periodStart?: string;
  periodEnd?: string;
};

export type WorkloadSourceState = {
  plans: 'available' | 'error';
  followUps: 'available' | 'denied' | 'error';
};

/** The existing get_trainer_checkins read accepts at most a 400-day range. */
const CHECKIN_WINDOW_DAYS = 400;

export type FollowUpCounts = { completed: number; late: number };

/** Counts share one zero-based scale; the largest count fills its bar. */
export function scaleCounts(counts: readonly (number | null)[]): number[] {
  const max = Math.max(0, ...counts.map((c) => c ?? 0));
  return counts.map((c) => (max === 0 || c === null ? 0 : (c / max) * 100));
}

/**
 * Counts follow-ups per responsible trainer from the facts the check-in read
 * already records: Followed Up is a completed follow-up; a follow-up that is
 * Late now, or whose preserved history contains a Late event, is late.
 */
export function countFollowUps(
  rows: readonly Pick<
    TrainerCheckinRow,
    'responsible_trainer_id' | 'followup_status' | 'followup_history'
  >[],
): Map<string, FollowUpCounts> {
  const counts = new Map<string, FollowUpCounts>();
  for (const row of rows) {
    const id = row.responsible_trainer_id;
    if (!id) continue;
    const entry = counts.get(id) ?? { completed: 0, late: 0 };
    if (row.followup_status === 'Followed Up') entry.completed += 1;
    const wasLate =
      row.followup_status === 'Late' ||
      (row.followup_history ?? []).some((event) => event.status === 'Late');
    if (wasLate) entry.late += 1;
    counts.set(id, entry);
  }
  return counts;
}

/** Follow-ups still waiting past their deadline now, per responsible trainer. */
export function countOpenLate(
  rows: readonly Pick<
    TrainerCheckinRow,
    'responsible_trainer_id' | 'followup_status'
  >[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const id = row.responsible_trainer_id;
    if (id && row.followup_status === 'Late')
      counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

type CheckinsReadResult =
  | { status: 'ok'; rows: TrainerCheckinRow[] }
  | { status: 'denied' }
  | { status: 'error' };

async function loadAllCheckins(workspace: string): Promise<CheckinsReadResult> {
  const today = cairoDateAt(new Date());
  const from = addCairoDays(today, -CHECKIN_WINDOW_DAYS);
  const rows: TrainerCheckinRow[] = [];
  for (let offset = 0; offset <= 10000; offset += 100) {
    const result = await readTrainerCheckins({
      workspaceId: workspace,
      from,
      to: today,
      offset,
    });
    if (result.status === 'denied') return { status: 'denied' };
    if (result.status !== 'ok') return { status: 'error' };
    rows.push(...result.checkins);
    if (result.checkins.length < 100) return { status: 'ok', rows };
  }
  return { status: 'error' };
}

export async function loadTeamWorkloadWithStatus(
  workspace: string,
): Promise<{ rows: CoachWorkloadRow[]; sources: WorkloadSourceState } | null> {
  const client = await createSessionClient();
  if (!client) return null;
  const [team, checkins, plans] = await Promise.all([
    loadTeam(workspace),
    loadAllCheckins(workspace),
    client.rpc('owner_team_plan_workload', { p_workspace_id: workspace }),
  ]);
  if (!team) return null;
  const followUps =
    checkins.status === 'ok' ? countFollowUps(checkins.rows) : null;
  const openLate =
    checkins.status === 'ok' ? countOpenLate(checkins.rows) : null;
  const planRows = plans.error
    ? null
    : new Map(
        (
          (plans.data ?? []) as {
            trainer_user_id: string;
            completed_plans: number | string;
            late_plans: number | string;
          }[]
        ).map((row) => [
          row.trainer_user_id,
          {
            completed: Number(row.completed_plans),
            late: Number(row.late_plans),
          },
        ]),
      );
  const sources: WorkloadSourceState = {
    plans: planRows ? 'available' : 'error',
    followUps:
      checkins.status === 'ok'
        ? 'available'
        : checkins.status === 'denied'
          ? 'denied'
          : 'error',
  };
  const rows = team.map((member) => {
    const fu = followUps?.get(member.id) ?? { completed: 0, late: 0 };
    const plan = planRows?.get(member.id) ?? { completed: 0, late: 0 };
    return {
      id: member.id,
      name: member.name,
      assignedClients: member.assignments,
      completedPlans: planRows ? plan.completed : null,
      completedFollowUps: followUps ? fu.completed : null,
      latePlans: planRows ? plan.late : null,
      lateFollowUps: followUps ? fu.late : null,
      openLateFollowUps: openLate ? (openLate.get(member.id) ?? 0) : null,
    };
  });
  return { rows, sources };
}

export async function loadTeamWorkload(
  workspace: string,
): Promise<CoachWorkloadRow[] | null> {
  const result = await loadTeamWorkloadWithStatus(workspace);
  return result?.rows ?? null;
}
