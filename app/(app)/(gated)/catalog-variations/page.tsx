import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { ExerciseLibraryFrame } from '../../../../components/exercise-library/ExerciseLibraryFrame';
import { SectionError } from '../../../../components/exercise-library/SectionError';
import { EmptyState } from '../../../../components/ui/States';
import { VideoVariationsView } from '../../../../components/exercise-library/VideoVariationsView';
import { requireActor } from '../../../../lib/auth/actor';
import { bilingualExerciseOptions } from '../../../../lib/catalog/exercise-options';
import { authoringWorkspaces, search } from '../../../../lib/catalog/server';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import { VideosBoard } from '../../../../components/exercise-library-wo/VideosBoard';
import { readOwnerLibrary } from '../../../../lib/exercise-library/index-read';

export default async function CatalogVariationsPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    exercise?: string | string[];
  }>;
}) {
  const actor = await requireActor();
  if (
    !actor.role ||
    !(['platform_owner', 'workspace_owner', 'trainer'] as string[]).includes(
      actor.role,
    )
  )
    notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);
  const query = await searchParams;
  const requestedWorkspace = query.workspace;
  if (actor.role === 'workspace_owner' || actor.role === 'trainer') {
    if (
      requestedWorkspace !== undefined &&
      typeof requestedWorkspace !== 'string'
    )
      notFound();
    const library = await readOwnerLibrary(
      actor.activeWorkspaceIds,
      requestedWorkspace || null,
    );
    if (library === 'not_permitted') notFound();
    if (library === 'unavailable')
      throw new Error('exercise_library_unavailable');
    return (
      <VideosBoard
        key={library.workspaceId}
        exercises={library.exercises}
        workspaces={library.workspaces}
        workspaceId={library.workspaceId}
        initialExercise={
          typeof query.exercise === 'string' ? query.exercise : null
        }
        locale={locale}
      />
    );
  }
  const workspaceResult = await authoringWorkspaces(requestedWorkspace);
  if (workspaceResult.status === 'not_permitted') notFound();
  if (workspaceResult.status !== 'ok')
    return (
      <ExerciseLibraryFrame
        locale={locale}
        workspaceId={null}
        tab={null}
        title={messages['catalog.videoVariationTitle']}
      >
        <SectionError
          title={messages['catalog.errorTitle']}
          body={messages['s93.ex.errorBody']}
          retryLabel={messages['states.retry']}
        />
      </ExerciseLibraryFrame>
    );
  const workspaces = workspaceResult.data.map(({ id, name }) => ({
    id,
    label: name,
  }));
  if (!workspaces.length)
    return (
      <ExerciseLibraryFrame
        locale={locale}
        workspaceId={null}
        tab={null}
        title={messages['catalog.videoVariationTitle']}
      >
        <EmptyState title={messages['catalog.videoVariationNoWorkspace']} />
      </ExerciseLibraryFrame>
    );
  const exerciseRows: unknown[] = [];
  let cursor: string | null = null;
  let exerciseStatus = 'ok';
  do {
    const page = await search({
      kind: 'exercise',
      query: '',
      filters: { page_size: 50 },
      cursor,
    });
    if (page.status !== 'ok') {
      exerciseStatus = page.status;
      break;
    }
    if (!Array.isArray(page.data)) {
      exerciseStatus = 'unavailable';
      break;
    }
    exerciseRows.push(...page.data);
    const last = page.data.at(-1) as Record<string, unknown> | undefined;
    cursor =
      page.data.length === 50 && typeof last?.result_id === 'string'
        ? last.result_id
        : null;
  } while (cursor);
  if (exerciseStatus !== 'ok')
    return (
      <ExerciseLibraryFrame
        locale={locale}
        workspaceId={null}
        tab={null}
        title={messages['catalog.videoVariationTitle']}
      >
        <SectionError
          title={messages['catalog.errorTitle']}
          body={messages['s93.ex.errorBody']}
          retryLabel={messages['states.retry']}
        />
      </ExerciseLibraryFrame>
    );
  const exercises = bilingualExerciseOptions(exerciseRows, locale);
  if (!exercises.length)
    return (
      <ExerciseLibraryFrame
        locale={locale}
        workspaceId={null}
        tab={null}
        title={messages['catalog.videoVariationTitle']}
      >
        <EmptyState title={messages['catalog.videoVariationNoExercise']} />
      </ExerciseLibraryFrame>
    );
  const hasRequestedWorkspace =
    requestedWorkspace !== undefined &&
    !(typeof requestedWorkspace === 'string' && requestedWorkspace === '');
  if (
    hasRequestedWorkspace &&
    (typeof requestedWorkspace !== 'string' ||
      !workspaces.some((workspace) => workspace.id === requestedWorkspace))
  )
    notFound();
  const initialWorkspaceId =
    typeof requestedWorkspace === 'string' && requestedWorkspace
      ? requestedWorkspace
      : workspaces[0]!.id;
  return (
    <VideoVariationsView
      locale={locale}
      workspaces={workspaces}
      exercises={exercises}
      initialWorkspaceId={initialWorkspaceId}
    />
  );
}
