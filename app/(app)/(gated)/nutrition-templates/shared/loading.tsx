import { cookies } from 'next/headers';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';

export default async function Loading() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <main aria-busy>
      <p role="status" className="sr-only">
        {getMessages(locale)['wo.ops.pending']}
      </p>
    </main>
  );
}
