import { WorkspaceDirectory } from '../../../../../components/po/workspaces/WorkspaceDirectory';
import { parseDirectoryQuery } from '../../../../../lib/platform-owner/workspaces';
import { showcaseDirectory } from '../../../../../lib/platform-owner/fixtures';

/** Workspace directory preview: synthetic workspaces with simulated capacity limits. */
export default async function ShowcasePlatformWorkspaces({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    sort?: string;
    page?: string;
    status?: string;
  }>;
}) {
  const query = parseDirectoryQuery(await searchParams);
  return <WorkspaceDirectory directory={showcaseDirectory(query)} preview />;
}
