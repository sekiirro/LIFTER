import { notFound, redirect } from 'next/navigation';
import { ChooseWorkspace } from '../../../../components/po/deck/ChooseWorkspace';
import { requireActor } from '../../../../lib/auth/actor';

/**
 * An old address that people have kept. A workspace's look is edited in one place for each role: Studio Appearance for
 * the platform owner, Settings for the workspace's owner. Both check the workspace themselves.
 */
export default async function BrandingAddress({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const actor = await requireActor();
  const { workspace } = await searchParams;
  if (Array.isArray(workspace)) notFound();
  if (actor.role === 'platform_owner') {
    if (!workspace) return <ChooseWorkspace page="look" />;
    redirect(`/workspaces/${encodeURIComponent(workspace)}?section=appearance`);
  }
  if (actor.role === 'workspace_owner')
    redirect(
      workspace
        ? `/settings?workspace=${encodeURIComponent(workspace)}`
        : '/settings',
    );
  notFound();
}
