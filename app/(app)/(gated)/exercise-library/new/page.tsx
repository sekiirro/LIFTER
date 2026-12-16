import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  alternativePickerOptions,
  authoringWorkspaces,
} from '../../../../../lib/catalog/server';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { ExerciseFormView } from '../../../../../components/exercise-library/ExerciseFormView';
import { ExerciseLibraryFrame } from '../../../../../components/exercise-library/ExerciseLibraryFrame';
import { SectionError } from '../../../../../components/exercise-library/SectionError';
import { getMessages } from '../../../../../lib/i18n/index';

type Props = {
  searchParams: Promise<{
    scope?: string | string[];
    workspace?: string | string[];
  }>;
};

export default async function NewExercisePage({ searchParams }: Props) {
  const actor = await requireActor();
  if (
    !actor.role ||
    !(['platform_owner', 'workspace_owner', 'trainer'] as string[]).includes(
      actor.role,
    )
  )
    notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const params = await searchParams;
  const requestedScope =
    typeof params.scope === 'string' ? params.scope : 'global';
  const scope =
    actor.role === 'platform_owner' && requestedScope === 'global'
      ? 'global'
      : 'workspace';
  let workspaceId: string | null = null;
  let workspaces: { id: string; name: string }[] = [];
  if (scope === 'workspace') {
    const result = await authoringWorkspaces(params.workspace);
    if (result.status === 'not_permitted') notFound();
    if (result.status !== 'ok') {
      const m = getMessages(locale);
      return (
        <ExerciseLibraryFrame
          locale={locale}
          workspaceId={null}
          tab={null}
          title={m['catalog.addExercise']}
        >
          <SectionError
            title={m['catalog.errorTitle']}
            body={m['s93.ex.errorBody']}
            retryLabel={m['states.retry']}
          />
        </ExerciseLibraryFrame>
      );
    }
    workspaces =
      actor.role === 'platform_owner'
        ? result.data
        : result.data.filter((workspace) =>
            actor.activeWorkspaceIds.includes(workspace.id),
          );
    const hasRequestedWorkspace =
      params.workspace !== undefined &&
      !(typeof params.workspace === 'string' && params.workspace === '');
    if (
      hasRequestedWorkspace &&
      (typeof params.workspace !== 'string' ||
        !workspaces.some((item) => item.id === params.workspace))
    )
      notFound();
    const requested =
      typeof params.workspace === 'string' ? params.workspace : '';
    workspaceId = requested
      ? requested
      : actor.role === 'platform_owner'
        ? (workspaces[0]?.id ?? null)
        : (actor.activeWorkspaceIds.find((id) =>
            workspaces.some((item) => item.id === id),
          ) ?? null);
    if (!workspaceId) notFound();
  }
  const options = await alternativePickerOptions({
    workspaceId,
    selectedIds: [],
  });
  const alternatives = options.status === 'ok' ? options.data.options : [];
  const alternativesNextCursor =
    options.status === 'ok' ? options.data.nextCursor : null;
  return (
    <ExerciseFormView
      key={`${scope}:${workspaceId ?? ''}`}
      locale={locale}
      role={
        actor.role === 'platform_owner'
          ? 'po'
          : (actor.role as 'workspace_owner' | 'trainer')
      }
      scope={scope}
      workspaceId={workspaceId}
      workspaces={workspaces}
      alternatives={alternatives}
      alternativesNextCursor={alternativesNextCursor}
      initialAlternativesFailed={options.status !== 'ok'}
    />
  );
}
