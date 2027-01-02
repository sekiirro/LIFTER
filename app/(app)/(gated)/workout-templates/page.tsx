import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { ChooseWorkspace } from '../../../../components/po/deck/ChooseWorkspace';
import { TemplatesPage } from '../../../../components/workout-templates/TemplatesPage';
import { requireActor } from '../../../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { resolveTrainerWorkspace } from '../../../../lib/trainer-portal/workspace';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SearchParams = {
  template?: string | string[];
  workspace?: string | string[];
};

export default async function WorkoutTemplatesRoute({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const actor = await requireActor();
  if (
    !actor.role ||
    !(['platform_owner', 'workspace_owner', 'trainer'] as string[]).includes(
      actor.role,
    )
  )
    notFound();
  const params = await searchParams;
  if (actor.role === 'platform_owner' && params.workspace === undefined)
    return <ChooseWorkspace page="workoutTemplates" />;
  const workspaceId =
    params.workspace === undefined
      ? actor.role === 'workspace_owner'
        ? (actor.activeWorkspaceIds[0] ?? null)
        : null
      : typeof params.workspace === 'string' && UUID.test(params.workspace)
        ? params.workspace
        : notFound();
  if (
    workspaceId &&
    actor.role !== 'platform_owner' &&
    !actor.activeWorkspaceIds.includes(workspaceId)
  )
    notFound();

  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);

  if (actor.role === 'trainer') {
    const trainerWorkspace = await resolveTrainerWorkspace(
      actor,
      params.workspace,
    );
    if (!trainerWorkspace) notFound();
    return (
      <TemplatesPage
        workspaceId={trainerWorkspace}
        workspaceIds={actor.activeWorkspaceIds}
        userId={actor.userId}
        locale={locale}
        template={params.template}
        namesNobody
      />
    );
  }

  return (
    <TemplatesPage
      workspaceId={params.workspace === undefined ? null : workspaceId}
      workspaceIds={actor.activeWorkspaceIds}
      userId={actor.userId}
      locale={locale}
      template={params.template}
      allowAllWorkspaces={actor.role === 'platform_owner'}
    />
  );
}
