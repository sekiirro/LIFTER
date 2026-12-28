import { Suspense } from 'react';
import { PrioritiesView } from '../../../../components/priorities/PrioritiesView';
import { TrainerPriorities } from '../../../../components/tp/priorities/TrainerPriorities';
import { TodaySkeleton } from '../../../../components/tp/today/TodayStates';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { EmptyState } from '../../../../components/ui/States';
import { LivePriorities } from '../../../../components/po/priorities/LivePriorities';
import { readPriorityDetails } from '../../../../lib/platform-owner/priority-details.server';
import {
  ownerContext,
  type OwnerSearch,
} from '../../../../lib/owner-operations/read';

/**
 * Priorities (الأولويات) full view, S93-PO-5. The workspace comes from the signed actor
 * (ownerContext: WO only, foreign workspace → not found); the feed itself is the single
 * canonical read_priorities contract shared with the bell panel (client store).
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
    <PrioritiesView workspaceId={workspace} />
  ) : (
    <main className="px-4 pt-6 pb-28 sm:px-8 sm:pt-10 sm:pb-10">
      <EmptyState title={m['wo.noWorkspace']} />
    </main>
  );
}
