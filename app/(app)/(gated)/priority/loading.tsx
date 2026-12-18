import { PrioritiesSkeleton } from '../../../../components/priorities/PrioritiesView';
import { TpPageSkeleton } from '../../../../components/tp/shell/TpPageSkeleton';
import { getCachedActor } from '../../../../lib/auth/actor';

/** Owners keep the Priorities skeleton; trainers get the Trainer Portal skeleton (their page is a different layout). */
export default async function Loading() {
  const actor = await getCachedActor();
  return actor?.role === 'trainer' ? (
    <TpPageSkeleton />
  ) : (
    <PrioritiesSkeleton />
  );
}
