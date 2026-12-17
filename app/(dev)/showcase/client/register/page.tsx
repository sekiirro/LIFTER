import { cookies } from 'next/headers';
import { RegistrationBrand } from '../../../../../components/branding/RegistrationBrand';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import {
  RegisterExperience,
  RegisterUnavailable,
} from '../../../../../components/cp/register/RegisterExperience';
import { RegisterShowcaseForm } from '../../../../../components/cp/register/RegisterShowcase';
import { phoneCountryOptions } from '../../../../../lib/client-accounts/phone';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';

export const dynamic = 'force-dynamic';

/** Each state = what the submit resolves to (synthetic), plus page-level states. */
const STATES = [
  'form-complete',
  'form-duplicate',
  'form-username-taken',
  'form-unavailable',
  'signed-in',
  'invalid-link',
] as const;
type S = (typeof STATES)[number];

export default async function RegisterShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const active: S = (STATES as readonly string[]).includes(state ?? '')
    ? (state as S)
    : 'form-complete';
  const outcome =
    active === 'form-duplicate'
      ? 'duplicate'
      : active === 'form-username-taken'
        ? 'username_taken'
        : active === 'form-unavailable'
          ? 'unavailable'
          : 'complete';
  return (
    <PreviewFrame
      title="Registration"
      banner={cpCopy(locale)('preview.banner')}
      basePath="/showcase/client/register"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      {active === 'invalid-link' ? (
        <RegisterUnavailable
          locale={locale}
          approvedMessage={m['registration.publicInvalid']}
        />
      ) : (
        <RegisterExperience
          locale={locale}
          gymName="Iron Temple Gym"
          identity={
            <RegistrationBrand
              bannerMode="stage"
              locale={locale}
              token="showcase"
              fallbackName="Iron Temple Gym"
            />
          }
        >
          {active === 'signed-in' ? (
            <p role="status">{m['clientSignup.signedIn']}</p>
          ) : (
            <RegisterShowcaseForm
              locale={locale}
              outcome={outcome}
              phoneCountries={phoneCountryOptions(locale)}
            />
          )}
        </RegisterExperience>
      )}
    </PreviewFrame>
  );
}
