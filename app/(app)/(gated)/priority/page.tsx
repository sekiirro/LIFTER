import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { priorityToToday } from '../../../../lib/trainer-portal/priority-to-today';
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
  // A coach's Priorities are part of Today. Decided here on the server, for coaches only, and nothing a browser remembers;
  // the waiting page is already on its way, so the answer is 200 and the browser goes on by itself.
  if (actor.role === 'trainer') redirect(priorityToToday(query));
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
