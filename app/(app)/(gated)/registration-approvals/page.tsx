import { notFound } from 'next/navigation';
import { OwnerHomeEmpty } from '../../../../components/home/OwnerHomeEmpty';
import { LiveApprovals } from '../../../../components/po/approvals/LiveApprovals';
import { ChooseWorkspace } from '../../../../components/po/deck/ChooseWorkspace';
import { requireActor } from '../../../../lib/auth/actor';
import {
  decider,
  lookUp,
  queryFrom,
  WAYS,
} from '../../../../lib/platform-owner/registration-approvals';
import { readRegistrations } from '../../../../lib/platform-owner/registration-approvals.server';
import { ownerContext } from '../../../../lib/owner-operations/read';
import { isUuid } from '../../../../lib/registration-links/validation';
import { cachedWorkspaceCheck } from '../../../../lib/route-gate/cached-reads';

/** The Arrival: whoever waits to be let in, in one workspace. One page for the Platform Owner and for whoever owns the gym. */
export default async function RegistrationApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner' && actor.role !== 'workspace_owner')
    notFound();
  const query = await searchParams;
  // One workspace's queue. The Platform Owner is asked which, never given the first; a gym owner starts in their own.
  if (actor.role === 'platform_owner' && query.workspace === undefined)
    return <ChooseWorkspace page="approvals" />;
  // The same gym the frame and Home start in.
  const workspace =
    actor.role === 'workspace_owner'
      ? (await ownerContext(query.workspace, actor)).workspace
      : query.workspace;
  if (!workspace) return <OwnerHomeEmpty />;
  const { review } = query;
  if (
    typeof workspace !== 'string' ||
    !isUuid(workspace) ||
    (review !== undefined && !isUuid(review))
  )
    notFound();
  const who = decider(actor, workspace);
  if (!who) notFound();
  // Not being able to look is not the same as not being there: the page then says that it didn't load.
  const there = await cachedWorkspaceCheck(workspace).catch(() => null);
  if (there?.status === 'ok' && !there.exists) notFound();
  const get = (key: string) => query[key];
  const asked = queryFrom(get);
  const find = typeof review === 'string' ? review : null;
  return (
    <LiveApprovals
      key={workspace}
      who={actor.userId}
      ways={WAYS[who]}
      ws={workspace}
      query={asked}
      find={find}
      first={readRegistrations(workspace, asked, lookUp(get) ? find : null)}
    />
  );
}
