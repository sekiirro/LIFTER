import 'server-only';
/* Check-in review server entry (T9-1). Workspace resolution like Today. */
import type { Actor } from '../../../lib/auth/authorize';
import { createSessionClient } from '../../../lib/supabase/server';
import { isUuid } from '../../../lib/client-access/portal-projection';
import { FIRST } from '../../../lib/trainer-portal/review-board';
import { loadReview } from '../../../lib/trainer-portal/review-load';
import { TodayUnavailable } from '../today/TodayStates';
import { ReviewView } from './ReviewView';

export async function TrainerReview({
  actor,
  requestedWorkspace,
  mine,
  assignment,
}: {
  actor: Actor;
  requestedWorkspace?: string;
  /** `mine=1` in the address: only the clients whose coach I am now. */
  mine: boolean;
  /** The check-in of the address, wherever it stands in the list. */
  assignment?: string;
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
  const query = { ...FIRST, mine };
  const { now, board, opened } = await loadReview(
    workspaceId,
    query,
    isUuid(assignment) ? assignment : null,
  );
  if (board === 'denied') return <TodayUnavailable reason="revoked" />;
  return (
    <ReviewView
      key={board ? workspaceId : 'failed'}
      workspaceId={workspaceId}
      board={board}
      query={query}
      opened={opened}
      serverNow={now}
    />
  );
}
