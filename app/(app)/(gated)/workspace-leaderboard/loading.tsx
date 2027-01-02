import { LeaderboardSkeleton } from '../../../../components/leaderboard/wo/LeaderboardSkeleton';
import { OpeningLeaderboard } from '../../../../components/po/leaderboard/Live';
import { Opening } from '../../../../components/wo/coaches/Opening';
import { getCachedActor } from '../../../../lib/auth/actor';

export default async function Loading() {
  // Each portal has its own page here, so each has its own way of opening.
  const role = (await getCachedActor())?.role;
  return role === 'platform_owner' ? (
    <OpeningLeaderboard />
  ) : role === 'workspace_owner' || role === 'trainer' ? (
    <Opening page="board" />
  ) : (
    <LeaderboardSkeleton rows={5} />
  );
}
