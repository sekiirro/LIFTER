import { cookies } from 'next/headers';
import { PermissionDenied } from '../../../../../components/shell/wo/states';
import { requireActor } from '../../../../../lib/auth/actor';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n/index';

/** Salaries are the platform owner's, and the layout draws them. Nobody else gets anything here, and nothing is read for them. */
export default async function PayrollPage() {
  const actor = await requireActor();
  if (actor.role === 'platform_owner') return null;
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <main
      className="mx-auto grid w-full max-w-5xl gap-4 px-4 pt-6 sm:px-6"
      lang={locale}
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      data-testid="payroll-denied"
    >
      <PermissionDenied
        title={getMessages(locale)['workforce.payroll.review.denied']}
      />
    </main>
  );
}
