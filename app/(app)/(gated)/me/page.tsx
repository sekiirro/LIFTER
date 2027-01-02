import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { MeSkeleton } from '../../../../components/tp/me/MeSkeleton';
import { TrainerMe } from '../../../../components/tp/me/TrainerMe';
import { requireCachedActor } from '../../../../lib/auth/actor';

/** My work: the coach's own points, salary and open work. Coaches only; `?month=` opens another month's points. */
export default async function MePage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const actor = await requireCachedActor();
  if (actor.role !== 'trainer') notFound();
  const { workspace } = await searchParams;
  return (
    <Suspense fallback={<MeSkeleton />}>
      <TrainerMe actor={actor} workspace={workspace} />
    </Suspense>
  );
}
