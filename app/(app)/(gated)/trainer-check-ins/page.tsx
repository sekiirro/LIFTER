import { Suspense } from 'react';
import { TrainerReview } from '../../../../components/tp/review/TrainerReview';
import { TodaySkeleton } from '../../../../components/tp/today/TodayStates';
import { requireCachedActor } from '../../../../lib/auth/actor';
import WorkforceCheckinsPage from '../workforce/check-ins/page';

type Search = {
  workspace?: string | string[];
  from?: string | string[];
  to?: string | string[];
  trainer?: string | string[];
  open?: string | string[];
  /** The coach's page: `mine=1`, and one check-in. */
  mine?: string | string[];
  assignment?: string | string[];
};

/**
 * Trainers get the Trainer Portal check-in review (T9-1); every other role keeps the existing
 * workforce check-ins page unchanged (this file previously re-exported it).
 */
export default async function TrainerCheckinsRoute({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const actor = await requireCachedActor();
  if (actor.role === 'trainer') {
    const query = await searchParams;
    return (
      <Suspense fallback={<TodaySkeleton />}>
        <TrainerReview
          actor={actor}
          requestedWorkspace={
            typeof query.workspace === 'string' ? query.workspace : undefined
          }
          mine={query.mine === '1'}
          assignment={
            typeof query.assignment === 'string' ? query.assignment : undefined
          }
        />
      </Suspense>
    );
  }
  return <WorkforceCheckinsPage searchParams={searchParams} />;
}
