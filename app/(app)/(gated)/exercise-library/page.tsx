import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { readLibraryPlace } from '../../../../lib/exercise-library/place';
import { readShelf } from '../../../../lib/exercise-library/server';
import { LiveExerciseLibrary } from '../../../../components/exercise-library/xlb-live/Live';
import '../../../../components/exercise-library/xlb/xlb.css';

/** A larger library does not travel inside the page: it opens at once and reads its list by itself. */
const WITH_PAGE = 400;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SearchParams = {
  tab?: string | string[];
  template?: string | string[];
  workspace?: string | string[];
  selected?: string | string[];
};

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
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  // The templates have a page of their own. Old links still find it.
  if (params.tab === 'templates') {
    const next = new URLSearchParams();
    for (const key of ['workspace', 'template', 'selected'] as const)
      if (typeof params[key] === 'string') next.set(key, params[key]);
    redirect(`/workout-templates${next.size ? `?${next}` : ''}`);
  }
  // Without a workspace the Platform Owner is in the shared library; everyone else is always in one of theirs.
  const place =
    actor.role === 'platform_owner' && !workspaceId
      ? null
      : await readLibraryPlace(
          actor,
          params.workspace === undefined ? null : workspaceId,
        );
  if (place === 'not_permitted') notFound();
  if (place === 'unavailable') throw new Error('exercise_library_unavailable');
  const first = await readShelf(place?.id ?? null);
  if (first.status === 'not_permitted') notFound();
  return (
    <LiveExerciseLibrary
      key={place?.id ?? 'shared'}
      workspace={place}
      owns={actor.role === 'platform_owner'}
      // Not read just now, or too long for the page itself: it reads the list, and says so if that fails.
      first={
        first.status === 'ok' &&
        first.data.catalogue.exercises.length <= WITH_PAGE
          ? first.data
          : null
      }
      locale={locale}
    />
  );
}
