import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { loadWorkspaceStudio } from '../../../../../lib/platform-owner/studio.server';
import { parseSection } from '../../../../../lib/platform-owner/studio';
import { WorkspaceStudio } from '../../../../../components/po/workspaces/WorkspaceStudio';

/** Workspace studio (prompt3 P5-2), Platform Owner only. */
export default async function WorkspaceStudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams?: Promise<{ section?: string | string[] }>;
}) {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const { workspaceId } = await params;
  const result = await loadWorkspaceStudio(workspaceId);
  if (result.status === 'not_found' || result.status === 'not_permitted')
    notFound();
  if (result.status !== 'ok') throw new Error('workspace_studio_read_failed');
  const section = parseSection((await searchParams)?.section);
  return <WorkspaceStudio studio={result.studio} section={section} />;
}
