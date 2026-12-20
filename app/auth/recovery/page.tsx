import { cookies } from 'next/headers';
import { SmokeAuthPreferences } from '../../../components/auth/SmokeAuthPreferences';
import { SmokeLoginShell } from '../../../components/auth/SmokeLogin';
import { parseRecoveryOtpType } from '../../../lib/auth/recovery-callback';
import { LOCALE_COOKIE, resolveLocale } from '../../../lib/design/preferences';
import { LocaleProvider } from '../../../lib/i18n/LocaleProvider';
import { RecoveryForm } from './RecoveryForm';

export default async function RecoveryPage({
  searchParams,
}: {
  searchParams: Promise<{
    token_hash?: string | string[];
    code?: string | string[];
    type?: string | string[];
    locale?: string | string[];
    flow?: string | string[];
  }>;
}) {
  const store = await cookies();
  const params = await searchParams;
  const locale = resolveLocale(
    typeof params.locale === 'string' ? params.locale : undefined,
    store.get(LOCALE_COOKIE)?.value,
  );
  const hash = typeof params.token_hash === 'string' ? params.token_hash : null;
  const code = typeof params.code === 'string' ? params.code : null;
  const tokenType = parseRecoveryOtpType(params.type) ?? 'recovery';
  const isStaffFlow = params.flow === 'staff';

  return (
    <LocaleProvider initialLocale={locale}>
      <SmokeLoginShell locale={locale} preferences={<SmokeAuthPreferences />}>
        <RecoveryForm
          tokenHash={hash}
          code={code}
          tokenType={tokenType}
          isStaffFlow={isStaffFlow}
        />
      </SmokeLoginShell>
    </LocaleProvider>
  );
}
