import { cookies } from 'next/headers';
import { SmokeAuthPreferences } from '../../components/auth/SmokeAuthPreferences';
import { SmokeLoginShell } from '../../components/auth/SmokeLogin';
import { LOCALE_COOKIE, parseLocale } from '../../lib/design/preferences';
import { safeReturnTo } from '../../lib/auth/redirect';
import { LoginExperience } from './LoginExperience';
import { readLoginPublicProjection } from '../../lib/platform-owner/themes.server';
import { DEFAULT_BRAND } from '../../lib/design/color';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[];
    entry?: string | string[];
  }>;
}) {
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const params = await searchParams;
  const hasEntry = Object.prototype.hasOwnProperty.call(params, 'entry');
  const entry =
    typeof params.entry === 'string' ? params.entry.slice(0, 128) : '';
  const projection = hasEntry ? await readLoginPublicProjection(entry) : null;
  const coachImage =
    projection?.style === 'coach' && projection.art
      ? `/api/po-login/art?entry=${encodeURIComponent(entry)}`
      : null;

  return (
    <SmokeLoginShell
      locale={locale}
      preferences={<SmokeAuthPreferences />}
      workspaceName={projection?.workspaceName}
      brandColor={projection?.color ?? DEFAULT_BRAND}
      coachImage={coachImage}
    >
      <LoginExperience next={safeReturnTo(params.next)} />
    </SmokeLoginShell>
  );
}
