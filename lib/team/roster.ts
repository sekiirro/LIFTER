import 'server-only';

import { readStaffDisplayNames } from '../staff/display-names';
import { loadTeamWorkloadWithStatus } from '../owner-operations/team-workload';
import { createSessionClient } from '../supabase/server';
import {
  normalizeRole,
  type TeamMember,
  type TeamWorkloadSources,
} from './model';

export type TeamPeriodWorkload = {
  periodStart: string;
  periodEnd: string;
  planScope: string;
  followupScope: string;
  rows: {
    trainerUserId: string;
    completedPlans: number;
    latePlans: number;
    completedFollowups: number;
    lateFollowups: number;
  }[];
};

/**
 * Read-only roster of every active staff member in the workspace (S85-PO-2: all staff) with the existing
 * coach workload counts. Sources are unchanged: `f3_workspace_owner_roster`, `get_staff_display_names`,
 * and `loadTeamWorkloadWithStatus` (assignments, `owner_team_plan_workload`, `get_trainer_checkins`).
 * null = the roster itself failed (retry); an unavailable count is null on the member, never zero.
 */
export async function loadTeamRoster(
  workspace: string,
  period?: { start: string; end: string },
): Promise<{
  members: TeamMember[];
  workloadAvailable: boolean;
  sources: TeamWorkloadSources;
  periodWorkload: TeamPeriodWorkload | null;
} | null> {
  const client = await createSessionClient();
  if (!client) return null;
  const roster = await client.rpc('f3_workspace_owner_roster', {
    p_workspace_id: workspace,
  });
  if (roster.error || !Array.isArray(roster.data)) return null;
  const staff = new Map<string, string>();
  for (const row of roster.data as { user_id: string; role: string }[]) {
    if (typeof row.user_id === 'string' && !staff.has(row.user_id))
      staff.set(row.user_id, row.role);
  }
  const [names, workload, periodResult] = await Promise.all([
    readStaffDisplayNames(client, [...staff.keys()]),
    loadTeamWorkloadWithStatus(workspace),
    period
      ? client.rpc('owner_team_workload_period', {
          p_workspace_id: workspace,
          p_period_start: period.start,
          p_period_end: period.end,
        })
      : Promise.resolve({ data: null, error: null }),
  ]);
  const periodRows = Array.isArray(periodResult.data)
    ? (periodResult.data as {
        trainer_user_id: string;
        completed_plans: number | string;
        late_plans: number | string;
        completed_followups: number | string;
        late_followups: number | string;
        plan_scope: string;
        followup_scope: string;
      }[])
    : null;
  const periodWorkload =
    period && !periodResult.error && periodRows
      ? {
          periodStart: period.start,
          periodEnd: period.end,
          planScope:
            periodRows[0]?.plan_scope ??
            'plan_deliveries + workforce_plan_delay_events',
          followupScope:
            periodRows[0]?.followup_scope ??
            'weekly_checkin_assignments + followup_history',
          rows: periodRows.map((row) => ({
            trainerUserId: row.trainer_user_id,
            completedPlans: Number(row.completed_plans),
            latePlans: Number(row.late_plans),
            completedFollowups: Number(row.completed_followups),
            lateFollowups: Number(row.late_followups),
          })),
        }
      : null;
  const byCoach = new Map((workload?.rows ?? []).map((row) => [row.id, row]));
  const members = [...staff].map(([id, role]): TeamMember => {
    const coach = byCoach.get(id);
    return {
      id,
      name: names[id] ?? null,
      role: normalizeRole(role),
      assignedClients: coach?.assignedClients ?? null,
      completedPlans: coach?.completedPlans ?? null,
      completedFollowUps: coach?.completedFollowUps ?? null,
      latePlans: coach?.latePlans ?? null,
      lateFollowUps: coach?.lateFollowUps ?? null,
      openLateFollowUps: coach?.openLateFollowUps ?? null,
    };
  });
  return {
    members,
    workloadAvailable: workload !== null,
    sources: workload?.sources ?? { plans: 'error', followUps: 'error' },
    periodWorkload,
  };
}
