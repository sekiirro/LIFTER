/**
 * Workforce productivity point rules (Owner Decisions 2026-12-30: U1, Coverage, R1-R10).
 *
 * - Initial nutrition plan: +0.50 to the actual delivering active coach, once per client/workspace.
 * - Initial workout plan: +0.50 to the actual delivering active coach, once per client/workspace.
 * - One coach delivering both earns 1.00 across two 0.50 ledger lines.
 * - Eligible cross-coach check-in coverage: +0.50 to the completing coach, once per check-in.
 * - Returning clients, upgrades, renewals, revisions and repeated publications earn 0.
 */
export const POINTS_PER_NEW_CLIENT = 1 as const;
export const POINTS_PER_FIRST_PLAN = 0.5 as const;
export const POINTS_PER_CHECKIN_COVERAGE = 0.5 as const;

export type ProductivityPointEvent =
  | 'new_client'
  | 'first_nutrition_plan'
  | 'first_workout_plan'
  | 'checkin_coverage'
  | 'returning_client'
  | 'upgrade'
  | 'renewal'
  | 'plan_publication';

/** Returns the point award for a workforce event: 1 for legacy new_client, 0.5 for first plans / eligible coverage, 0 otherwise. */
export function pointsForEvent(event: ProductivityPointEvent): 0 | 0.5 | 1 {
  switch (event) {
    case 'new_client':
      return POINTS_PER_NEW_CLIENT;
    case 'first_nutrition_plan':
    case 'first_workout_plan':
      return POINTS_PER_FIRST_PLAN;
    case 'checkin_coverage':
      return POINTS_PER_CHECKIN_COVERAGE;
    default:
      return 0;
  }
}
