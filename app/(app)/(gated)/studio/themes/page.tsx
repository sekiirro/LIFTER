import { notFound, redirect } from 'next/navigation';
import { ChooseWorkspace } from '../../../../../components/po/deck/ChooseWorkspace';
import { requireActor } from '../../../../../lib/auth/actor';
import { retiredThemeAddress } from '../../../../../lib/platform-owner/themes';
import { workspaceIsThere } from '../../../../../lib/platform-owner/workspace-studio-page.server';

/**
 * The theme studio's old address. Everything it did now lives in the workspace itself, so bookmarks are led there:
 * documents to Plan books, the rest to Appearance. Without a workspace it asks which one and keeps what was wanted.
 */
export default async function RetiredThemeStudioPage({
  searchParams,
}: {
  searchParams?: Promise<{
    workspace?: string | string[];
    tab?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const { workspace, tab } = (await searchParams) ?? {};
  const { page, keep, query } = retiredThemeAddress(tab);
  if (workspace === undefined)
    return <ChooseWorkspace page={page} keep={keep} />;
  if (
    typeof workspace !== 'string' ||
    (await workspaceIsThere(workspace)) === false
  )
    notFound();
  redirect(`/workspaces/${encodeURIComponent(workspace)}?${query}`);
}
