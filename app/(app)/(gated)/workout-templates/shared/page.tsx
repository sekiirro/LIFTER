import { notFound, redirect } from 'next/navigation';
import { SharedWorkouts } from '../../../../../components/workout-templates/SharedWorkouts';
import { requireActor } from '../../../../../lib/auth/actor';
import { isUuid } from '../../../../../lib/client-notes/validation';
import { createSessionClient } from '../../../../../lib/supabase/server';
import { sharedWorkoutsFrom } from '../../../../../lib/workout-templates/sharing';

/** The workout templates the platform owner sent to workspaces, and every time they were sent. Nobody else has this page. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string }>;
}) {
  const [actor, { workspace }] = await Promise.all([
    requireActor(),
    searchParams,
  ]);
  if (actor.role !== 'platform_owner') notFound();
  // Asking which workspace is the templates page's work.
  if (!workspace || !isUuid(workspace)) redirect('/workout-templates');
  const session = await createSessionClient();
  const found = await session?.rpc('po_shared_workout_templates');
  return (
    <SharedWorkouts
      workspaceId={workspace}
      list={found && !found.error ? sharedWorkoutsFrom(found.data) : null}
    />
  );
}
