import { forbidden, notFound } from 'next/navigation';
import { ChooseWorkspace } from '../../../../components/po/deck/ChooseWorkspace';
import { LivePackages } from '../../../../components/po/packages/range/Live';
import { requireActor } from '../../../../lib/auth/actor';
import { isUuid } from '../../../../lib/packages/validation';
import { readPackages } from '../../../../lib/platform-owner/packages-page.server';
import { workspaceIsThere } from '../../../../lib/platform-owner/workspace-studio-page.server';
import { Suspense } from 'react';
import {
  LiveOffers,
  OpeningOffers,
} from '../../../../components/packages/offers/LiveOffers';
import { ownerContext } from '../../../../lib/owner-operations/read';
import {
  linksOwner,
  readLinksFirst,
  readOwnerOffers,
} from '../../../../lib/platform-owner/registration-links.server';
import { EmptyState } from '../../../../components/ui/States';

export default async function PackagesPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    package?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (actor.role === 'workspace_owner') {
    const { workspace, messages } = await ownerContext(
      (await searchParams).workspace,
      actor,
    );
    if (!workspace) return <EmptyState title={messages['wo.noWorkspace']} />;
    const offers = linksOwner()
      .catch(() => null)
      .then((owner) => readOwnerOffers(owner, workspace));
    return (
      <Suspense key={workspace} fallback={<OpeningOffers />}>
        <LiveOffers
          ws={workspace}
          first={offers.then((all) => (all === 'denied' ? null : all))}
          links={readLinksFirst(workspace, offers)}
        />
      </Suspense>
    );
  }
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
