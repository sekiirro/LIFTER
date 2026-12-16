import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { SmokeAuthPreferences } from '../../../components/auth/SmokeAuthPreferences';
import { SmokeLoginShell } from '../../../components/auth/SmokeLogin';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { PasswordForm } from '../../auth/recovery/RecoveryForm';

/** Dev-only: renders the recovery "new password" state (needs a live recovery session otherwise). */
export default async function AuthStatesPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <SmokeLoginShell locale={locale} preferences={<SmokeAuthPreferences />}>
      <PasswordForm />
    </SmokeLoginShell>
  );
}
