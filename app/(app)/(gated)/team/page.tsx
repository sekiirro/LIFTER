import { Suspense } from 'react';
import { EmptyState } from '../../../../components/ui/States';
import {
  ownerContext,
  type OwnerSearch,
} from '../../../../lib/owner-operations/read';
import { getActor } from '../../../../lib/auth/actor';
import { LiveTeam } from '../../../../components/po/people/LiveTeam';
import { LiveTeam as GymTeam } from '../../../../components/wo/coaches/Live';
import { Opening } from '../../../../components/wo/coaches/Opening';
import { spotFrom } from '../../../../lib/platform-owner/performance';
import { readPerformance } from '../../../../lib/platform-owner/performance.server';
import { readTeam } from '../../../../lib/platform-owner/people.server';
import { readWork } from '../../../../lib/team/work.server';

/** The Platform Owner's people in every workspace, or the coaches of one gym for its owner. */
export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<OwnerSearch>;
}) {
  const query = await searchParams;
  // Platform Owner: The Portraits, everybody in every workspace. A gym owner's page is below.
  if ((await getActor())?.role === 'platform_owner') {
    const one = new Map(
      Object.entries(query as Record<string, unknown>).filter(
        (x): x is [string, string] => typeof x[1] === 'string',
      ),
    );
    const at = spotFrom({ get: (k) => one.get(k) ?? null });
    return (
      <LiveTeam
        first={readTeam()}
        at={at}
        book={at?.ws ? readPerformance(at.ws, at.month) : null}
      />
    );
  }
  const { workspace, messages: m } = await ownerContext(query.workspace);
  if (!workspace)
    return (
      <main className="mx-auto flex w-full max-w-[var(--content-width)] flex-col gap-4 px-4 py-6 md:px-5 md:py-8">
        <h1 className="m-0 text-title-1 text-label">{m['wo.team']}</h1>
        <EmptyState title={m['wo.noWorkspace']} />
      </main>
    );
  return (
    <Suspense key={workspace} fallback={<Opening page="team" />}>
      <GymTeam ws={workspace} first={readWork(workspace)} />
    </Suspense>
  );
}
