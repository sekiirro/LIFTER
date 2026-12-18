import { cookies } from 'next/headers';
import { openRegistrationLink } from '../../../lib/registration-links/open';
import { readRegistrationLinkPackageDescription } from '../../../lib/registration-links/package-description';
import { getMessages } from '../../../lib/i18n';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { createPublicSessionClient } from '../../../lib/supabase/public-session';
import { phoneCountryOptions } from '../../../lib/client-accounts/phone';
import { submitClientSignup } from './actions';
import { SignupForm } from './SignupForm';
import { BrandScope } from '../../../components/ui/BrandScope';
import {
  RegistrationBrand,
  brandingAssetUrl,
} from '../../../components/branding/RegistrationBrand';
import { CpRoot } from '../../../components/cp/core/CpRoot';
import {
  RegisterExperience,
  RegisterUnavailable,
} from '../../../components/cp/register/RegisterExperience';
import { registrationBrandName } from '../../../lib/branding/registration-name';
import { DEFAULT_BRAND } from '../../../lib/design/color';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export default async function RegisterPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const cookieStore = await cookies();
  const locale = parseLocale(cookieStore.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const token = (await params).token;
  const result = await openRegistrationLink(token);
  const sessionClient = await createPublicSessionClient();
  let signedIn = false;
  if (sessionClient) {
    try {
      const { data, error } = await sessionClient.auth.getUser();
      signedIn = !error && !!data.user;
    } catch {
      signedIn = false;
    }
  }
  const signupAction = submitClientSignup.bind(null, token);
  if (result.status === 'valid') {
    const packageProjection = signedIn
      ? undefined
      : await readRegistrationLinkPackageDescription(token);
    const branding = result.branding;
    const handle = result.render_handle;
    const banner =
      branding?.banner && handle
        ? {
            src: brandingAssetUrl(token, handle, 'banner'),
            alt:
              branding.bannerAlt[locale] ||
              branding.bannerAlt[locale === 'ar' ? 'en' : 'ar'],
          }
        : undefined;
    return (
      <BrandScope color={branding?.color ?? DEFAULT_BRAND}>
        <CpRoot>
          <RegisterExperience
            locale={locale}
            gymName={registrationBrandName(
              branding?.name,
              locale,
              result.workspace_name,
            )}
            banner={banner}
            identity={
              <RegistrationBrand
                bannerMode="stage"
                brand={branding}
                locale={locale}
                token={token}
                renderHandle={handle}
                fallbackName={result.workspace_name}
              />
            }
          >
            {signedIn ? (
              <p role="status">{m['clientSignup.signedIn']}</p>
            ) : (
              <SignupForm
                action={signupAction}
                locale={locale}
                phoneCountries={phoneCountryOptions(locale)}
                packageProjection={packageProjection}
              />
            )}
          </RegisterExperience>
        </CpRoot>
      </BrandScope>
    );
  }
  return (
    <CpRoot>
      <RegisterUnavailable
        locale={locale}
        approvedMessage={m['registration.publicInvalid']}
      />
    </CpRoot>
  );
}
