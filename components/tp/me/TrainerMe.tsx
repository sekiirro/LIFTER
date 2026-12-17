import 'server-only';
/* My work server entry (T10-1): same workspace resolution as Today. */
import type { Actor } from '../../../lib/auth/authorize';
import { createSessionClient } from '../../../lib/supabase/server';
import { loadTrainerMe } from '../../../lib/trainer-portal/me-load';
import { TodayUnavailable } from '../today/TodayStates';
import { MeView } from './MeView';

export async function TrainerMe({
  actor,
  requestedWorkspace,
  month,
}: {
  actor: Actor;
  requestedWorkspace?: string;
  month: string;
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
  const data = await loadTrainerMe(actor, workspaceId, month);
  if (!data) return <TodayUnavailable reason="error" />;
  return <MeView data={data} workspaceId={workspaceId} />;
}
