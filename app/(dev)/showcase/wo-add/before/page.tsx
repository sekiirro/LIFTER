import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { phoneCountryOptions } from '../../../../../lib/client-accounts/phone';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import { ManualClientForm } from '../../../../(app)/clients/add/ManualClientForm';

/** Today's form, only to compare with. Removed before integration. */
export default async function Before() {
  if (!isShowcaseEnabled(process.env)) notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <main
      className="mx-auto grid w-full max-w-2xl gap-6 px-4 pt-6 pb-24"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
      lang={locale}
    >
      <ManualClientForm
        workspaceId="11111111-1111-4111-8111-111111111111"
        locale={locale}
        countries={phoneCountryOptions(locale)}
        offers={[
          {
            value: '22222222-2222-4222-8222-222222222222',
            label: locale === 'ar' ? 'جولد · 90 يوم' : 'Gold · 90 days',
            description: '3,900 EGP',
            price: '390000',
            currency: 'EGP',
          },
        ]}
      />
    </main>
  );
}
