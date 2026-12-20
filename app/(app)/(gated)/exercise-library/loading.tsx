import { cookies } from 'next/headers';
import { requireActor } from '../../../../lib/auth/actor';
import { LibraryLoading } from '../../../../components/exercise-library-wo/Loading';
import { ExerciseLibrarySkeleton } from '../../../../components/exercise-library/ExerciseLibrarySkeleton';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';

/** Reserves the real geometry inside the persistent shell (NAV-01/03). */
export default async function Loading() {
  const store = await cookies();
  const m = getMessages(parseLocale(store.get(LOCALE_COOKIE)?.value));
  const actor = await requireActor();
  if (actor.role === 'workspace_owner' || actor.role === 'platform_owner')
    return (
      <LibraryLoading
        title={m['s98.lib.title']}
        status={m['s98.lib.loading']}
      />
    );
  return (
    <ExerciseLibrarySkeleton
      title={m['catalog.exerciseTitle']}
      status={m['s93.ex.loading']}
      variant="list"
    />
  );
}
