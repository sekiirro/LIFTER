import { cookies } from 'next/headers';
import { ExerciseLibrarySkeleton } from '../../../../components/exercise-library/ExerciseLibrarySkeleton';
import { TemplatesLoading } from '../../../../components/workout-templates/Loading';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n/index';

export default async function Loading() {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  return (
    <TemplatesLoading
      locale={locale}
      editor={
        <ExerciseLibrarySkeleton
          title={m['s99.tpl.title']}
          status={m['s93.ex.loading']}
          variant="list"
        />
      }
    />
  );
}
