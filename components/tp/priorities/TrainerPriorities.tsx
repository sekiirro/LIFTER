import 'server-only';
/* Priorities server entry (T4-2): same workspace resolution and loader as Today. */
import type { Actor } from '../../../lib/auth/authorize';
import { createSessionClient } from '../../../lib/supabase/server';
import { loadTrainerToday } from '../../../lib/trainer-portal/today-load';
import { TodayUnavailable } from '../today/TodayStates';
import { PrioritiesView } from './PrioritiesView';

export async function TrainerPriorities({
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
  const data = await loadTrainerToday(actor, workspaceId, '');
  if (!data) return <TodayUnavailable reason="error" />;
  return <PrioritiesView data={data} />;
}
