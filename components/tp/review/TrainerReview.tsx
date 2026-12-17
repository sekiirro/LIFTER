import 'server-only';
/* Check-in review server entry (T9-1). Workspace resolution like Today. */
import type { Actor } from '../../../lib/auth/authorize';
import { createSessionClient } from '../../../lib/supabase/server';
import { loadTrainerReview } from '../../../lib/trainer-portal/review-load';
import { TodayUnavailable } from '../today/TodayStates';
import { ReviewView } from './ReviewView';

export async function TrainerReview({
  actor,
  requestedWorkspace,
}: {
  actor: Actor;
  requestedWorkspace?: string;
}) {
  const client = await createSessionClient();
  if (!client || actor.activeWorkspaceIds.length === 0)
    return <TodayUnavailable reason="noWorkspace" />;
  if (
    requestedWorkspace &&
    !actor.activeWorkspaceIds.includes(requestedWorkspace)
  )
    return <TodayUnavailable reason="revoked" />;
  const listed = await client
    .from('workspaces')
    .select('id,name')
    .in('id', actor.activeWorkspaceIds)
    .order('name');
  const first = ((listed.data ?? []) as { id: string }[])
    .map((row) => row.id)
    .find((id) => actor.activeWorkspaceIds.includes(id));
  const workspaceId =
    requestedWorkspace ?? first ?? actor.activeWorkspaceIds[0]!;
  const data = await loadTrainerReview(actor, workspaceId);
  return (
    <ReviewView
      workspaceId={workspaceId}
      rows={data.status === 'ok' ? data.rows : []}
      serverNow={data.now}
      failed={data.status !== 'ok'}
    />
  );
}
