import { cookies } from 'next/headers';
import { PortalTourSample } from '../../../../../components/po/showcase/PortalTourSample';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';

export default async function SalesRegistrationLinksSample() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <PortalTourSample
      portal="sales"
      page="registration-links"
      locale={locale}
    />
  );
}
