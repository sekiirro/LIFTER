import { cookies } from 'next/headers';
import { PricingSkeleton } from '../../../../components/packages/PricingSkeleton';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { s91ShellAr } from '../../../../lib/i18n/messages/s91-shell.ar';
import { s91ShellEn } from '../../../../lib/i18n/messages/s91-shell.en';

export default async function Loading() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const copy = locale === 'ar' ? s91ShellAr : s91ShellEn;
  return <PricingSkeleton label={copy.loadingPage} />;
}
