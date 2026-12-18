import { notFound } from 'next/navigation';
import { requireCachedActor } from '../../../../lib/auth/actor';
import { createSessionClient } from '../../../../lib/supabase/server';
import { loadTrainerRequests } from '../../../../lib/trainer-portal/requests-load';
import { RequestsView } from '../../../../components/tp/requests/RequestsView';

/** Trainer Portal food-replacement inbox (T8-1). Trainers only; owners keep their own surfaces. */
export default async function TrainerRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const actor = await requireCachedActor();
  if (actor.role !== 'trainer') notFound();
  const requested = (await searchParams).workspace;
  const client = await createSessionClient();
  if (!client) notFound();
  const listed = await client
    .from('workspaces')
    .select('id,name')
    .in('id', actor.activeWorkspaceIds)
    .order('name');
  const ordered = ((listed.data ?? []) as { id: string }[]).map(
    (row) => row.id,
  );
  const workspaceId =
    typeof requested === 'string'
      ? requested
      : (ordered[0] ?? actor.activeWorkspaceIds[0]);
  if (!workspaceId || !actor.activeWorkspaceIds.includes(workspaceId))
    notFound();
  const result = await loadTrainerRequests(actor, workspaceId);
  return (
    <RequestsView
      workspaceId={workspaceId}
      requests={result.status === 'ok' ? result.requests : []}
      failed={result.status !== 'ok'}
      serverNow={result.status === 'ok' ? result.now : 0}
    />
  );
}
