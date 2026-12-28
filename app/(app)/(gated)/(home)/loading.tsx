import { cookies } from 'next/headers';
import { DashboardWaiting } from '../../../../components/po/overview/dashboard/DashboardView';
import { HomeSkeleton } from '../../../../components/home/HomeSkeleton';
import { Waiting } from '../../../../components/home/light/Waiting';
import { getCachedActor } from '../../../../lib/auth/actor';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { s91HomeAr } from '../../../../lib/i18n/messages/s91-home.ar';
import { s91HomeEn } from '../../../../lib/i18n/messages/s91-home.en';

/** Home's own route loading: mirrors the Home structure inside the persistent shell. */
export default async function Loading() {
  const role = (await getCachedActor())?.role;
  if (role === 'platform_owner') return <DashboardWaiting />;
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  if (role === 'workspace_owner') return <Waiting locale={locale} />;
  return (
    <HomeSkeleton
      label={(locale === 'ar' ? s91HomeAr : s91HomeEn).loadingHome}
    />
  );
}
