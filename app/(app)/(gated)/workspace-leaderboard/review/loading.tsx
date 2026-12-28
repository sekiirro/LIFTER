import { LeaderboardSkeleton } from '../../../../../components/leaderboard/wo/LeaderboardSkeleton';
import { OpeningLeaderboard } from '../../../../../components/po/leaderboard/Live';
import { getCachedActor } from '../../../../../lib/auth/actor';

export default async function Loading() {
  // Each portal has its own page here, so each has its own way of opening.
  return (await getCachedActor())?.role === 'platform_owner' ? (
    <OpeningLeaderboard />
  ) : (
    <LeaderboardSkeleton rows={6} />
  );
}
