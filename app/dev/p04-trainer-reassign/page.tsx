import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { TrainerReassignFixture } from './fixture';

/*
 * Dev-only fixture (404 in production) for the C03 trainer reassignment control. The WO Clients page never renders it
 * (authorised PO role only, CT-TRN-2), so this page is the only place the adapted control can be seen next to its
 * upstream harness (/dev/vendor/uniquesonu__animated-staggered-dropdown). Data is synthetic.
 */
export default async function Page() {
  if (process.env.NODE_ENV === 'production') notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return <TrainerReassignFixture locale={locale} />;
}
