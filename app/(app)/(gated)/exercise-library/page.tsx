import { cookies } from 'next/headers';
import Link from 'next/link';
import { TemplatesPage } from '../../../../components/workout-templates/TemplatesPage';
import { resolveTrainerWorkspace } from '../../../../lib/trainer-portal/workspace';
import { notFound } from 'next/navigation';
import { Video } from 'lucide-react';
import { WorkoutTemplates } from '../../exercise-library/WorkoutTemplates';
import { requireActor } from '../../../../lib/auth/actor';
import { search, workspaceLibrary } from '../../../../lib/catalog/server';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';
import {
  EXERCISE_PAGE_SIZE,
  cleanQuery,
  newExerciseHref,
  parseEquipment,
  parseMuscle,
  toExerciseRows,
  variationsHref,
} from '../../../../lib/exercise-library/model';
import { buttonVariants } from '../../../../components/ds/Button';
import { ExerciseLibraryFrame } from '../../../../components/exercise-library/ExerciseLibraryFrame';
import { ExercisesView } from '../../../../components/exercise-library/ExercisesView';
import { SectionError } from '../../../../components/exercise-library/SectionError';
import { LibraryBoard } from '../../../../components/exercise-library-wo/LibraryBoard';
import { readOwnerLibrary } from '../../../../lib/exercise-library/index-read';

const PAGE_SIZE = EXERCISE_PAGE_SIZE;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SearchParams = {
  tab?: string | string[];
  template?: string | string[];
  q?: string | string[];
  muscle?: string | string[];
  equipment?: string | string[];
  cursor?: string | string[];
  workspace?: string | string[];
  exercise?: string | string[];
  selected?: string | string[];
};

function value(input: string | string[] | undefined): string {
  return typeof input === 'string' ? input : '';
}

export default async function ExerciseLibraryPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  // ---- ACCESS GATE (unchanged; BE-14c may edit only these lines) ----
  const actor = await requireActor();
  if (
    !actor.role ||
    !(['platform_owner', 'workspace_owner', 'trainer'] as string[]).includes(
      actor.role,
    )
  )
    notFound();
  const params = await searchParams;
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
  // ---- END ACCESS GATE ----
  const q = cleanQuery(value(params.q));
  const muscle = parseMuscle(value(params.muscle));
  const equipment = parseEquipment(value(params.equipment));
  const cursorValue = value(params.cursor);
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const owner =
    actor.role === 'workspace_owner' || actor.role === 'platform_owner';
  // Workspace Owner: one library over the complete index. Templates keep their
  // own sidebar destination, so neither view repeats it as a tab.
  if (actor.role === 'workspace_owner' && params.tab !== 'templates') {
    const library = await readOwnerLibrary(
      actor.activeWorkspaceIds,
      params.workspace === undefined ? null : workspaceId,
    );
    if (library === 'not_permitted') notFound();
    if (library === 'unavailable')
      throw new Error('exercise_library_unavailable');
    const name =
      library.workspaces.find((w) => w.id === library.workspaceId)?.name ?? '';
    const initial = value(params.exercise);
    return (
      <LibraryBoard
        key={library.workspaceId}
        exercises={library.exercises}
        workspaceId={library.workspaceId}
        workspaceName={name}
        initialExercise={UUID.test(initial) ? initial : null}
        locale={locale}
      />
    );
  }
  const addHref = newExerciseHref(workspaceId);
  const actions = (
    <>
      {workspaceId ? (
        <Link
          href={variationsHref(workspaceId)}
          className={buttonVariants({ variant: 'gray', size: 'lg' })}
        >
          <Video aria-hidden className="size-4" />
          {m['s93.ex.videos']}
        </Link>
      ) : null}
      <Link
        href={addHref}
        className={buttonVariants({ variant: 'filled', size: 'lg' })}
      >
        {m['catalog.addExercise']}
      </Link>
    </>
  );
  if (actor.role === 'trainer' && params.tab === 'templates') {
    // Trainer Portal (TP-BG-08): same templates page; RLS + actions are coaching_work-scoped.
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
        selected={params.selected}
      />
    );
  }
  if (
    actor.role === 'workspace_owner' &&
    params.tab === 'templates' &&
    workspaceId
  )
    return (
      <TemplatesPage
        workspaceId={params.workspace === undefined ? null : workspaceId}
        workspaceIds={actor.activeWorkspaceIds}
        userId={actor.userId}
        locale={locale}
        template={params.template}
        selected={params.selected}
      />
    );
  if (owner && params.tab === 'templates')
    return (
      <ExerciseLibraryFrame
        locale={locale}
        workspaceId={workspaceId}
        tab={actor.role === 'workspace_owner' ? null : 'templates'}
        title={
          actor.role === 'workspace_owner'
            ? m['s99.tpl.title']
            : m['catalog.exerciseTitle']
        }
        subtitle={
          actor.role === 'workspace_owner' ? undefined : m['s93.ex.subtitle']
        }
      >
        {workspaceId ? (
          <WorkoutTemplates
            workspaceId={workspaceId}
            locale={locale}
            template={params.template}
          />
        ) : (
          <p className="m-0 text-subheadline text-label-secondary">
            {m['wo.noWorkspace']}
          </p>
        )}
      </ExerciseLibraryFrame>
    );
  const CURSOR_HEX = /^[0-9a-f]+$/i;
  if (cursorValue && !(workspaceId ? CURSOR_HEX : UUID).test(cursorValue))
    notFound();
  const filters: Record<string, unknown> = workspaceId
    ? {}
    : { page_size: PAGE_SIZE + 1 };
  if (muscle) filters.primary_muscle_code = muscle;
  if (equipment) filters.equipment_codes = [equipment];
  const result = workspaceId
    ? await workspaceLibrary({
        workspaceId,
        query: q,
        filters,
        cursor: cursorValue || null,
        limit: PAGE_SIZE + 1,
      })
    : await search({
        kind: 'exercise',
        query: q,
        filters,
        cursor: cursorValue || null,
      });
  if (result.status === 'not_permitted') notFound();
  const body =
    result.status !== 'ok' ? (
      <SectionError
        title={m['catalog.errorTitle']}
        body={m['s93.ex.errorBody']}
        retryLabel={m['states.retry']}
      />
    ) : (
      (() => {
        const rawRows = Array.isArray(result.data) ? result.data : [];
        const rawPage = rawRows.slice(0, PAGE_SIZE);
        const rows = toExerciseRows(rawPage, locale);
        const hasMore = rawRows.length > PAGE_SIZE;
        const lastRaw = rawPage.at(-1) as Record<string, unknown> | undefined;
        const nextCursor = hasMore
          ? workspaceId
            ? typeof lastRaw?.result_cursor === 'string'
              ? lastRaw.result_cursor
              : undefined
            : typeof lastRaw?.result_id === 'string'
              ? lastRaw.result_id
              : undefined
          : undefined;
        return (
          <ExercisesView
            key={workspaceId ?? 'global'}
            locale={locale}
            workspaceId={workspaceId}
            q={q}
            muscle={muscle}
            equipment={equipment}
            cursor={cursorValue || null}
            rows={rows}
            hasMore={hasMore}
            nextCursor={nextCursor ?? null}
            addHref={addHref}
          />
        );
      })()
    );
  return (
    <ExerciseLibraryFrame
      locale={locale}
      workspaceId={workspaceId}
      tab={owner ? 'exercises' : null}
      title={m['catalog.exerciseTitle']}
      subtitle={m['s93.ex.subtitle']}
      actions={actions}
    >
      {body}
    </ExerciseLibraryFrame>
  );
}
