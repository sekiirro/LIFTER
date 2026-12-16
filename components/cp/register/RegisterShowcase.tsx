'use client';

import { SignupForm } from '../../../app/register/[token]/SignupForm';
import {
  signupResult,
  type SignupStatus,
} from '../../../lib/client-accounts/results';
import type { PhoneCountryOption } from '../../../lib/client-accounts/phone';
import type { Locale } from '../../../lib/design/preferences';

/**
 * Showcase-only: the real SignupForm with a synthetic action that resolves to
 * the chosen server outcome after a short delay. Never imported by /register.
 */
export function RegisterShowcaseForm({
  locale,
  outcome,
  phoneCountries,
}: {
  locale: Locale;
  outcome: SignupStatus | 'username_taken';
  phoneCountries: PhoneCountryOption[];
}) {
  return (
    <SignupForm
      locale={locale}
      phoneCountries={phoneCountries}
      action={async () => {
        await new Promise((r) => setTimeout(r, 900));
        return outcome === 'username_taken'
          ? signupResult('invalid_input', locale, ['username'])
          : signupResult(outcome, locale);
      }}
    />
  );
}
