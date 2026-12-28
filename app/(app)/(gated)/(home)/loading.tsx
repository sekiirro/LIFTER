import { cookies } from 'next/headers';
import { DashboardWaiting } from '../../../../components/po/overview/dashboard/DashboardView';
import { HomeSkeleton } from '../../../../components/home/HomeSkeleton';
import { getCachedActor } from '../../../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { s91HomeAr } from '../../../../lib/i18n/messages/s91-home.ar';
import { s91HomeEn } from '../../../../lib/i18n/messages/s91-home.en';

/** Home's own route loading: mirrors the Home structure inside the persistent shell. */
export default async function Loading() {
  if ((await getCachedActor())?.role === 'platform_owner')
    return <DashboardWaiting />;
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <HomeSkeleton
      label={(locale === 'ar' ? s91HomeAr : s91HomeEn).loadingHome}
    />
  );
}
