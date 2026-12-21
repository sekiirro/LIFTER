import { cookies } from 'next/headers';
import { SignOutForm } from '../../../../components/auth/SignOutForm';
import { JourneyHeaderView } from '../../../../components/cp/core/JourneyHeader';
import journeyStyles from '../../../../components/cp/core/JourneyHeader.module.css';
import { CpRoot } from '../../../../components/cp/core/CpRoot';
import { ClientStatus } from '../../../../components/registration-approval/ClientStatus';
import { BrandScope } from '../../../../components/ui/BrandScope';
import { resolveClientBrand } from '../../../../lib/client-portal/brand';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import { getClientSelfStatus } from '../../../../lib/client-access/status';

export default async function ClientRegistrationStatusPage() {
  const [store, initialStatus, brand] = await Promise.all([
    cookies(),
    getClientSelfStatus(),
    resolveClientBrand(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const messages = getMessages(locale);

  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <main>
          <ClientStatus
            initialStatus={initialStatus}
            locale={locale}
            messages={messages}
            header={
              <JourneyHeaderView
                locale={locale}
                end={
                  <SignOutForm
                    label={messages['auth.signOut']}
                    failureLabel={messages['states.error.description']}
                    pendingLabel={messages['button.loading']}
                    variant="secondary"
                    showIcon
                    className={journeyStyles.signOut}
                  />
                }
              />
            }
          />
        </main>
      </CpRoot>
    </BrandScope>
  );
}
