import { notFound } from 'next/navigation';
import { LiveReview } from '../../../../../components/po/approval-detail/LiveReview';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  decider,
  WAYS,
} from '../../../../../lib/platform-owner/registration-approvals';
import { readReview } from '../../../../../lib/platform-owner/registration-approvals.server';
import { isUuid } from '../../../../../lib/registration-links/validation';
import { cachedWorkspaceExists } from '../../../../../lib/route-gate/cached-reads';

/** One registration, for the Platform Owner and for whoever owns the gym. */
export default async function RegistrationReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const actor = await requireActor();
  const { clientId } = await params;
  const { workspace } = await searchParams;
  if (typeof workspace !== 'string' || !isUuid(clientId)) notFound();
  const who = decider(actor, workspace);
  if (!who || !(await cachedWorkspaceExists(workspace))) notFound();
  const story = await readReview(workspace, clientId);
  if (story === 'missing') notFound();
  return (
    <LiveReview
      key={workspace}
      who={actor.userId}
      ways={WAYS[who]}
      ws={workspace}
      story={story}
    />
  );
}
