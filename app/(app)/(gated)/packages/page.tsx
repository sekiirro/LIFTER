import { forbidden, notFound } from 'next/navigation';
import { ChooseWorkspace } from '../../../../components/po/deck/ChooseWorkspace';
import { LivePackages } from '../../../../components/po/packages/range/Live';
import { requireActor } from '../../../../lib/auth/actor';
import { isUuid } from '../../../../lib/packages/validation';
import { readPackages } from '../../../../lib/platform-owner/packages-page.server';
import { workspaceIsThere } from '../../../../lib/platform-owner/workspace-studio-page.server';
import { OwnerPackages } from '../../packages/OwnerPackages';

export default async function PackagesPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    package?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (actor.role === 'workspace_owner')
    return OwnerPackages({ actor, query: await searchParams });
  if (actor.role !== 'platform_owner') forbidden();
  const { workspace } = await searchParams;
  if (workspace === undefined) return <ChooseWorkspace page="packages" />;
  if (!isUuid(workspace)) notFound();
  const [first, there] = await Promise.all([
    readPackages(workspace),
    workspaceIsThere(workspace),
  ]);
  if (there === false) notFound();
  return <LivePackages key={workspace} ws={workspace} first={first} />;
}
