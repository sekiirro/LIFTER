import { notFound } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';
import { loadWorkspaceDirectory } from '../../../../lib/platform-owner/workspaces.server';
import { parseDirectoryQuery } from '../../../../lib/platform-owner/workspaces';
import { WorkspaceDirectory } from '../../../../components/po/workspaces/WorkspaceDirectory';

/** Platform workspace directory (prompt3 P5-1): server-paged search / sort over every workspace. */
export default async function WorkspacesPage({
  searchParams,
}: {
  searchParams?: Promise<{
    q?: string | string[];
    sort?: string | string[];
    page?: string | string[];
    status?: string | string[];
  }>;
} = {}) {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const query = parseDirectoryQuery((await searchParams) ?? {});
  const result = await loadWorkspaceDirectory(query);
  if (result.status === 'not_permitted') notFound();
  // A failed read is a fetch error (route error boundary with retry), never an empty list.
  if (result.status !== 'ok') throw new Error('workspaces_read_failed');
  return <WorkspaceDirectory directory={result.directory} />;
}
