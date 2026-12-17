import { WorkspaceStudio } from '../../../../../../components/po/workspaces/WorkspaceStudio';
import { parseSection } from '../../../../../../lib/platform-owner/studio';
import { showcaseStudio } from '../../../../../../lib/platform-owner/fixtures';

/** Workspace studio preview: simulated limits and feature switches (nothing is saved). */
export default async function ShowcaseWorkspaceStudio({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  const { workspaceId } = await params;
  const section = parseSection((await searchParams).section);
  return (
    <WorkspaceStudio
      studio={showcaseStudio(workspaceId)}
      section={section}
      preview
    />
  );
}
