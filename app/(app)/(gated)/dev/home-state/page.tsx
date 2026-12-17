import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../../lib/auth/actor';
import { isShowcaseEnabled } from '../../../../../lib/design/showcase';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { HomeSkeleton } from '../../../../../components/home/HomeSkeleton';
import { OwnerHome } from '../../../../../components/home/OwnerHome';
import { s91HomeAr } from '../../../../../lib/i18n/messages/s91-home.ar';
import { s91HomeEn } from '../../../../../lib/i18n/messages/s91-home.en';

const failedTokens = new Set<string>();

/**
 * Dev-only harness for Home loading/error/retry verification (notFound() in production).
 * Uses a per-test token for error-once so concurrent captures never consume each other's failure.
 */
export default async function DevHomeStatePage({
  searchParams,
}: {
  searchParams?: Promise<{
    state?: string | string[];
    token?: string | string[];
    workspace?: string | string[];
    period?: string | string[];
  }>;
}) {
  if (!isShowcaseEnabled(process.env)) notFound();
  const actor = await requireActor();
  if (actor.role !== 'workspace_owner') notFound();

  const resolved = (await searchParams) ?? {};
  const state = Array.isArray(resolved.state)
    ? resolved.state[0]
    : resolved.state;
  const token =
    (Array.isArray(resolved.token) ? resolved.token[0] : resolved.token) ??
    'default';
  const store = await cookies();
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);

  if (state === 'loading') {
    return (
      <HomeSkeleton
        label={(locale === 'ar' ? s91HomeAr : s91HomeEn).loadingHome}
      />
    );
  }
  if (state === 'error') {
    throw new Error('dev_home_state_harness_error');
  }
  if (state === 'error-once' && !failedTokens.has(token)) {
    failedTokens.add(token);
    throw new Error(`dev_home_state_harness_error_once:${token}`);
  }

  return (
    <OwnerHome
      actor={actor}
      query={{ workspace: resolved.workspace, period: resolved.period }}
    />
  );
}
