import 'server-only';
/* Today server entry (T4-1): resolves the workspace like the shell (name order), loads, renders. */
import type { Actor } from '../../../lib/auth/authorize';
import { createSessionClient } from '../../../lib/supabase/server';
import { readStaffDisplayNames } from '../../../lib/staff/display-names';
import { loadTrainerToday } from '../../../lib/trainer-portal/today-load';
import { TodayView } from './TodayView';
import { TodayUnavailable } from './TodayStates';

export async function TrainerToday({
  actor,
  requestedWorkspace,
}: {
  actor: Actor;
  requestedWorkspace?: string;
}) {
  const client = await createSessionClient();
  if (!client || actor.activeWorkspaceIds.length === 0)
    return <TodayUnavailable reason="noWorkspace" />;
  const [listed, names] = await Promise.all([
    client
      .from('workspaces')
      .select('id,name')
      .in('id', actor.activeWorkspaceIds)
      .order('name'),
    readStaffDisplayNames(client, [actor.userId]),
  ]);
  const ordered = [
    ...((listed.data ?? []) as { id: string }[]).map((row) => row.id),
    ...actor.activeWorkspaceIds,
  ].filter(
    (id, index, all) =>
      all.indexOf(id) === index && actor.activeWorkspaceIds.includes(id),
  );
  if (
    requestedWorkspace &&
    !actor.activeWorkspaceIds.includes(requestedWorkspace)
  )
    return <TodayUnavailable reason="revoked" />;
  const workspaceId = requestedWorkspace ?? ordered[0]!;
  const data = await loadTrainerToday(
    actor,
    workspaceId,
    names?.[actor.userId]?.trim() ?? '',
  );
  if (!data) return <TodayUnavailable reason="error" />;
  return <TodayView data={data} userId={actor.userId} />;
}
