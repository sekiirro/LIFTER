import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { TrainerMe } from '../../../../components/tp/me/TrainerMe';
import { TodaySkeleton } from '../../../../components/tp/today/TodayStates';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { parseMeMonth } from '../../../../lib/trainer-portal/me-load';

/** My work (T10-1, Decision D): the trainer's own workload, pay and points policy. Trainers only. */
export default async function MePage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    month?: string | string[];
  }>;
}) {
  const actor = await requireCachedActor();
  if (actor.role !== 'trainer') notFound();
  const query = await searchParams;
  const month = parseMeMonth(
    typeof query.month === 'string' ? query.month : undefined,
  );
  return (
    <Suspense fallback={<TodaySkeleton />}>
      <TrainerMe
        actor={actor}
        requestedWorkspace={
          typeof query.workspace === 'string' ? query.workspace : undefined
        }
        month={month}
      />
    </Suspense>
  );
}
