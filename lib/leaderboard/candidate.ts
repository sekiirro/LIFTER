import {
  deriveLeaderboardEligibility,
  type LeaderboardEligibilityFacts,
} from './eligibility';
import { rankLeaderboard, type RankedCandidate } from './ranking';
import type { LeaderboardScoreInputSource, MissingInput } from './score-inputs';

/** Why a client is not in the order. It names what is missing, never a value. */
export const LEFT_OUT = [
  'opted',
  'none',
  'future',
  'frozen',
  'ended',
  'days',
  'username',
  'goal',
  'overdue',
  'checkin',
  'weight',
  'record',
] as const;
export type LeftOutReason = (typeof LEFT_OUT)[number];
export type LeftOut = {
  clientId: string;
  reason: LeftOutReason;
  /** Active days counted so far, for `days` only. */
  days?: number;
};

/** The first eligibility rule a client does not meet, as `deriveLeaderboardEligibility` reads them. */
export function leftOutBy(facts: LeaderboardEligibilityFacts): LeftOut | null {
  const answer = deriveLeaderboardEligibility(facts);
  if (answer.eligible) return null;
  const { clientId, entitlementStatus: status } = facts;
  switch (answer.reason) {
    case 'opted_out':
      return { clientId, reason: 'opted' };
    case 'no_subscription':
      return { clientId, reason: 'none' };
    case 'not_active':
      return {
        clientId,
        reason:
          status === 'frozen'
            ? 'frozen'
            : status === 'expired' || status === 'refunded'
              ? 'ended'
              : 'future',
      };
    case 'insufficient_active_days':
      return { clientId, reason: 'days', days: facts.activeDays };
    case 'no_username':
      return { clientId, reason: 'username' };
    case 'no_goal_type':
      return { clientId, reason: 'goal' };
    case 'overdue':
      return { clientId, reason: 'overdue' };
  }
}

/**
 * Server-side candidate pipeline: eligibility (F13 facts) -> current-month
 * inputs (spec 023 via the injected source) -> ranking. Opted-out and
 * ineligible clients are filtered before any score input is requested.
 */
export async function buildLeaderboardCandidate(input: {
  workspaceId: string;
  periodMonth: string;
  pool: readonly LeaderboardEligibilityFacts[];
  incumbentClientIds: readonly string[];
  source: LeaderboardScoreInputSource;
}): Promise<{ ranked: RankedCandidate[]; leftOut: LeftOut[] }> {
  const leftOut = input.pool.flatMap((facts) => leftOutBy(facts) ?? []);
  const eligible = input.pool
    .filter((facts) => deriveLeaderboardEligibility(facts).eligible)
    .map((facts) => facts.clientId);
  if (eligible.length === 0) return { ranked: [], leftOut };
  const allowed = new Set(eligible);
  const inputs = await input.source.loadScoreInputs({
    workspaceId: input.workspaceId,
    periodMonth: input.periodMonth,
    clientIds: eligible,
    onOmitted: (clientId: string, missing: MissingInput) => {
      if (allowed.has(clientId)) leftOut.push({ clientId, reason: missing });
    },
  });
  if (inputs.some((row) => !allowed.has(row.clientId)))
    throw new RangeError('Score source returned a client outside the pool');
  return {
    ranked: rankLeaderboard(
      inputs,
      input.incumbentClientIds.filter((id) => allowed.has(id)),
    ),
    leftOut,
  };
}
