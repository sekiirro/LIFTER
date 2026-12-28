import { cookies } from 'next/headers';
import { OpeningLines } from '../../../../components/exercise-library/xlb/Opening';
import '../../../../components/exercise-library/xlb/xlb.css';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';

/** The library's own first moment, inside the shell that stays. */
export default async function Loading() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <main className="xlb">
      <OpeningLines locale={locale} />
    </main>
  );
}
