import { cookies } from 'next/headers';
import { PortalTourSample } from '../../../../../components/po/showcase/PortalTourSample';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';

/** Trainer directory sample uses synthetic rows and the shared directory anchors. */
export default async function TrainerClientsSample() {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return <PortalTourSample portal="wo" page="clients" locale={locale} />;
}
