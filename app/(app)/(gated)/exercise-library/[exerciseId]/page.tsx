import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '../../../../../components/ds/Button';
import { ExerciseDetail } from '../../../../../components/exercise-library/ExerciseDetail';
import { ExerciseLibraryFrame } from '../../../../../components/exercise-library/ExerciseLibraryFrame';
import { ExerciseOverridePanel } from '../../../../../components/exercise-library/ExerciseOverridePanel';
import { ExercisePrivateEditPanel } from '../../../../../components/exercise-library/ExercisePrivateEditPanel';
import { ExerciseRemove } from '../../../../../components/exercise-library/ExerciseRemove';
import { SectionError } from '../../../../../components/exercise-library/SectionError';
import { WorkspaceSwitch } from '../../../../../components/exercise-library/WorkspaceSwitch';
import { libraryHref } from '../../../../../lib/exercise-library/model';
import { requireActor } from '../../../../../lib/auth/actor';
import { authorize } from '../../../../../lib/auth/authorize';
import {
  alternativePickerOptions,
  authoringWorkspaces,
  type CatalogExerciseOption,
} from '../../../../../lib/catalog/server';
import { cachedExerciseDetail } from '../../../../../lib/route-gate/cached-catalog';
import { normalizeExerciseInput } from '../../../../../lib/catalog/schemas';
import { exerciseInput } from '../../../../../lib/catalog/exercise-input';
import { draftFromExercise } from '../../../../../lib/catalog/exercise-editor';
import {
  overrideDraftFromExercise,
  overrideSources,
} from '../../../../../lib/catalog/exercise-override';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Props = {
  params: Promise<{ exerciseId: string }>;
  searchParams: Promise<{
    workspace?: string | string[];
    scope?: string | string[];
    view?: string | string[];
  }>;
};

export default async function ExerciseDetailPage({
  params,
  searchParams,
}: Props) {
  const actor = await requireActor();
  if (
    !actor.role ||
    !(['platform_owner', 'workspace_owner', 'trainer'] as string[]).includes(
      actor.role,
    )
  )
    notFound();
  const [{ exerciseId }, query] = await Promise.all([params, searchParams]);
  if (!UUID.test(exerciseId)) notFound();
  if (
    query.scope !== undefined &&
    query.scope !== 'workspace' &&
    query.scope !== 'global'
  )
    notFound();
  const scope = query.scope === 'workspace' ? 'workspace' : 'global';
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  let workspaceId: string | null = null;
  let workspaceOptions: { id: string; name: string }[] = [];
  const workspaces = await authoringWorkspaces(query.workspace);
  if (workspaces.status !== 'ok') notFound();
  const allowed =
    actor.role === 'platform_owner'
      ? workspaces.data
      : workspaces.data.filter((item) =>
          actor.activeWorkspaceIds.includes(item.id),
        );
  if (
    query.workspace !== undefined &&
    query.workspace !== '' &&
    (typeof query.workspace !== 'string' || !UUID.test(query.workspace))
  )
    notFound();
  const requested = typeof query.workspace === 'string' ? query.workspace : '';
  if (
    requested &&
    actor.role !== 'platform_owner' &&
    !actor.activeWorkspaceIds.includes(requested)
  )
    notFound();
  workspaceId =
    requested ||
    (actor.role === 'platform_owner'
      ? null
      : (actor.activeWorkspaceIds[0] ?? null));
  if (actor.role !== 'platform_owner' && !workspaceId) notFound();
  if (scope === 'workspace' && !requested) notFound();
  workspaceOptions = allowed;
  if (workspaceId && !allowed.some((item) => item.id === workspaceId)) {
    workspaceOptions = [
      ...allowed,
      { id: workspaceId, name: m['catalog.editorWorkspace'] },
    ];
  }
  const result = await cachedExerciseDetail(exerciseId, scope, workspaceId);
  if (result.status === 'not_permitted') notFound();
  const row =
    result.status === 'ok' && Array.isArray(result.data)
      ? (result.data[0] as Record<string, unknown> | undefined)
      : undefined;
  if (!row)
    return (
      <ExerciseLibraryFrame
        locale={locale}
        workspaceId={workspaceId}
        tab={null}
        title={m['catalog.exerciseTitle']}
      >
        <SectionError
          title={m['catalog.errorTitle']}
          body={m['s93.ex.errorBody']}
          retryLabel={m['states.retry']}
        />
      </ExerciseLibraryFrame>
    );
  let exercise;
  try {
    exercise = normalizeExerciseInput(exerciseInput(row)!);
  } catch {
    notFound();
  }
  const canCustomize =
    scope === 'global' &&
    !!workspaceId &&
    row.lifecycle_state === 'active' &&
    row.requested_id === row.survivor_id &&
    authorize(actor, 'coaching_work', workspaceId);
  const canEditPrivate =
    scope === 'workspace' &&
    !!workspaceId &&
    row.lifecycle_state === 'active' &&
    row.requested_id === row.survivor_id &&
    (actor.role === 'platform_owner' ||
      actor.role === 'workspace_owner' ||
      actor.role === 'trainer') &&
    authorize(actor, 'coaching_work', workspaceId);
  let authoringOptions: CatalogExerciseOption[] = [];
  let authoringNextCursor: string | null = null;
  let authoringOptionsFailed = false;
  let overrideOptions: CatalogExerciseOption[] = [];
  let overrideNextCursor: string | null = null;
  let overrideOptionsFailed = false;
  const overrideVersion =
    typeof row.override_version === 'number' ? row.override_version : 0;
  const draftSelectedIds = draftFromExercise(exercise).alternativeExerciseIds;
  const overrideSelectedIds = canCustomize
    ? overrideDraftFromExercise(exercise).alternativeExerciseIds
    : [];
  const sameSelected =
    canCustomize &&
    draftSelectedIds.length === overrideSelectedIds.length &&
    draftSelectedIds.every((id, index) => id === overrideSelectedIds[index]);
  const allOptions = await alternativePickerOptions({
    workspaceId,
    selectedIds: draftSelectedIds,
    excludeId: exerciseId,
  });
  if (allOptions.status === 'ok') {
    authoringOptions = allOptions.data.options;
    authoringNextCursor = allOptions.data.nextCursor;
  } else {
    authoringOptionsFailed = true;
  }
  if (canCustomize) {
    if (sameSelected) {
      overrideOptions = authoringOptions.filter(
        (option) => option.id !== exerciseId,
      );
      overrideNextCursor = authoringNextCursor;
      overrideOptionsFailed = authoringOptionsFailed;
    } else {
      const options = await alternativePickerOptions({
        workspaceId,
        selectedIds: overrideSelectedIds,
        excludeId: exerciseId,
      });
      if (options.status === 'ok') {
        overrideOptions = options.data.options.filter(
          (option) => option.id !== exerciseId,
        );
        overrideNextCursor = options.data.nextCursor;
      } else {
        overrideOptionsFailed = true;
      }
    }
  }
  const payload = row.payload as Record<string, unknown>;
  const sources = overrideSources(
    payload.effective_fields as Record<string, unknown> | undefined,
  );
  const canRemove =
    row.lifecycle_state === 'active' &&
    (scope === 'global'
      ? actor.role === 'platform_owner'
      : actor.role === 'platform_owner' ||
        actor.role === 'workspace_owner' ||
        actor.role === 'trainer');
  const aliasesToSurvivor = row.requested_id !== row.survivor_id;
  const name = exercise.names[locale] || exercise.names.en;
  const equipmentCodes = Array.isArray(payload.equipment_codes)
    ? payload.equipment_codes.filter(
        (code): code is string => typeof code === 'string',
      )
    : undefined;
  return (
    <ExerciseLibraryFrame
      locale={locale}
      workspaceId={workspaceId}
      tab={null}
      title={name}
      subtitle={m['catalog.detailTitle']}
      back={
        <Link
          href={libraryHref({ workspaceId })}
          className={`${buttonVariants({ variant: 'plain', size: 'md' })} -ms-2.5 w-fit`}
        >
          <ChevronLeft aria-hidden className="size-4 rtl:rotate-180" />
          {m['s93.ex.back']}
        </Link>
      }
      actions={
        workspaceOptions.length > 1 || actor.role === 'platform_owner' ? (
          <div className="w-64 max-w-full">
            <WorkspaceSwitch
              locale={locale}
              exerciseId={exerciseId}
              scope={scope}
              workspaceId={workspaceId}
              allowNone={actor.role === 'platform_owner' && scope === 'global'}
              options={workspaceOptions}
            />
          </div>
        ) : null
      }
    >
      <ExerciseDetail
        locale={locale}
        row={row as never}
        exercise={exercise}
        scope={scope}
        workspaceId={workspaceId}
        alternatives={authoringOptions}
        canEdit={
          scope === 'global' &&
          actor.role === 'platform_owner' &&
          row.lifecycle_state === 'active' &&
          !aliasesToSurvivor
        }
        canEditPrivate={canEditPrivate}
        canCustomize={canCustomize}
        removeSlot={
          canRemove && !aliasesToSurvivor ? (
            <ExerciseRemove
              locale={locale}
              scope={scope}
              workspaceId={scope === 'workspace' ? workspaceId : null}
              libraryWorkspaceId={workspaceId}
              exerciseId={row.exercise_id as string}
              exerciseName={name}
              expectedRevision={row.lifecycle_revision as number}
            />
          ) : null
        }
      >
        {canCustomize ? (
          <ExerciseOverridePanel
            key={`${workspaceId}:${overrideVersion}`}
            locale={locale}
            workspaceId={workspaceId!}
            exerciseId={String(row.exercise_id)}
            expectedVersion={overrideVersion}
            exercise={exercise}
            sources={sources}
            alternatives={overrideOptions}
            nextCursor={overrideNextCursor}
            initialAlternativesFailed={overrideOptionsFailed}
          />
        ) : null}
        {canEditPrivate ? (
          <ExercisePrivateEditPanel
            key={`${workspaceId}:${String(row.version)}`}
            locale={locale}
            workspaceId={workspaceId!}
            exerciseId={String(row.exercise_id)}
            expectedVersion={row.version as number}
            exercise={exercise}
            equipmentCodes={equipmentCodes}
            alternatives={authoringOptions}
            nextCursor={authoringNextCursor}
            initialAlternativesFailed={authoringOptionsFailed}
          />
        ) : null}
      </ExerciseDetail>
    </ExerciseLibraryFrame>
  );
}
