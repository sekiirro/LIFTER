import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  readWorkspaceStudio,
  workspaceIsThere,
} from '../../../../../lib/platform-owner/workspace-studio-page.server';
import { LiveStudio } from '../../../../../components/po/studio/LiveStudio';

/** Workspace Studio, Platform Owner only. The figures are streamed, so the shell is there at once. */
export default async function WorkspaceStudioPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const actor = await requireActor();
  if (actor.role !== 'platform_owner') notFound();
  const { workspaceId } = await params;
  if ((await workspaceIsThere(workspaceId)) === false) notFound();
  return (
    <LiveStudio
      id={workspaceId}
      first={readWorkspaceStudio(workspaceId).then((v) =>
        v === 'missing' ? null : v,
      )}
    />
  );
}
