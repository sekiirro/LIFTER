import { notFound, redirect } from 'next/navigation';
import { SharedTemplates } from '../../../../../components/plan-discovery/SharedTemplates';
import { requireActor } from '../../../../../lib/auth/actor';
import { isUuid } from '../../../../../lib/client-notes/validation';
import { sharedFrom } from '../../../../../lib/plan-discovery/sharing';
import { createSessionClient } from '../../../../../lib/supabase/server';

/** The nutrition templates the platform owner sent to workspaces. Nobody else has this page. */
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
  if (!workspace || !isUuid(workspace)) redirect('/nutrition-templates');
  const session = await createSessionClient();
  const found = await session?.rpc('po_shared_templates');
  return (
    <SharedTemplates
      workspaceId={workspace}
      list={found && !found.error ? sharedFrom(found.data) : null}
    />
  );
}
