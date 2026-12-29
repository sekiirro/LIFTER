import { PrioritiesSkeleton } from '../../../../components/priorities/PrioritiesView';
import { PoBones } from '../../../../components/po/priorities/PoBones';
import { TpPageSkeleton } from '../../../../components/tp/shell/TpPageSkeleton';
import { getCachedActor } from '../../../../lib/auth/actor';

/** Each portal has its own Priorities page, so each has its own skeleton. */
export default async function Loading() {
  const actor = await getCachedActor();
  if (actor?.role === 'platform_owner') return <PoBones />;
  return actor?.role === 'trainer' ? (
    <TpPageSkeleton />
  ) : (
    <PrioritiesSkeleton />
  );
}
