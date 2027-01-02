import { Suspense } from 'react';
import { TrainerPriorities } from '../../../../components/tp/priorities/TrainerPriorities';
import { TodaySkeleton } from '../../../../components/tp/today/TodayStates';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { EmptyState } from '../../../../components/ui/States';
import { LivePriorities } from '../../../../components/po/priorities/LivePriorities';
import {
  OwnerBones,
  OwnerPriorities,
} from '../../../../components/po/priorities/OwnerPriorities';
import { readBoardAction } from '../../../../lib/priorities/board-actions';
import { readPriorityDetails } from '../../../../lib/platform-owner/priority-details.server';
import {
  ownerContext,
  type OwnerSearch,
} from '../../../../lib/owner-operations/read';

/**
 * Priorities (الأولويات). Both owners see The Line; what waits, for whom and where it opens comes with each of them.
 * The workspace of a gym's owner comes from the signed actor (a foreign one is not found). Its board counts what the
 * bell and the menu count (app_private.wo_priorities_rows).
 */
export default async function PriorityPage({
  searchParams,
}: {
  searchParams: Promise<OwnerSearch>;
}) {
  const query = await searchParams;
  const actor = await requireCachedActor();
  if (actor.role === 'trainer') {
    // Trainer Portal (T4-2): personal + workspace coaching queue; owner path below is unchanged.
    const requested =
      typeof query.workspace === 'string' ? query.workspace : undefined;
    return (
      <Suspense fallback={<TodaySkeleton />}>
        <TrainerPriorities actor={actor} requestedWorkspace={requested} />
      </Suspense>
    );
  }
  // The Platform Owner has a separate, platform-wide feed and read state (PO-BG-23).
  if (actor.role === 'platform_owner')
    return <LivePriorities details={readPriorityDetails()} />;
  const { workspace, messages: m } = await ownerContext(query.workspace);
  return workspace ? (
    <Suspense fallback={<OwnerBones />}>
      <OwnerPriorities
        key={workspace}
        ws={workspace}
        first={readBoardAction({ ws: workspace })}
      />
    </Suspense>
  ) : (
    <main className="px-4 pt-6 pb-28 sm:px-8 sm:pt-10 sm:pb-10">
      <EmptyState title={m['wo.noWorkspace']} />
    </main>
  );
}
