import { cookies } from 'next/headers';
import { PortalTourSample } from '../../../../components/po/showcase/PortalTourSample';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';

export default async function SalesHomeSample() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return <PortalTourSample portal="sales" page="home" locale={locale} />;
}
