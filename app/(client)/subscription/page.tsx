import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../lib/auth/actor';
import { readClientNotices } from '../../../lib/client-access/notices';
import { readClientPortalOverview } from '../../../lib/client-access/portal';
import { resolveClientBrand } from '../../../lib/client-portal/brand';
import { subscriptionView } from '../../../lib/client-portal/subscription';
import { unreadCount } from '../../../lib/client-portal/today';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { cairoDateAt } from '../../../lib/time/cairo-calendar';
import { BrandScope } from '../../../components/ui/BrandScope';
import { CpRoot } from '../../../components/cp/core/CpRoot';
import { ClientShell } from '../../../components/cp/shell/ClientShell';
import { SubscriptionView } from '../../../components/cp/subscription/SubscriptionView';
import { TodayUnavailable } from '../../../components/cp/today/TodayUnavailable';

export const dynamic = 'force-dynamic';

/** P7-8 — subscription status, plan access and subscription history (F13 via F22 overview). */
export default async function SubscriptionPage() {
  const actor = await requireActor();
  if (actor.role !== null) notFound();
  const [store, overview, notices, brand] = await Promise.all([
    cookies(),
    readClientPortalOverview(),
    readClientNotices(),
    resolveClientBrand(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const list = notices.status === 'ok' ? notices.notices : [];
  if (overview.status === 'denied')
    return (
      <BrandScope
        color={brand.color}
        cornerStyle={brand.cornerStyle}
        backgroundTone={brand.backgroundTone}
      >
        <CpRoot>
          <TodayUnavailable locale={locale} />
        </CpRoot>
      </BrandScope>
    );
  const messages = getMessages(locale);
  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <ClientShell locale={locale} active={null} unread={unreadCount(list)}>
          <SubscriptionView
            locale={locale}
            messages={messages}
            model={subscriptionView(
              overview.subscription,
              list,
              messages,
              cairoDateAt(new Date()),
            )}
          />
        </ClientShell>
      </CpRoot>
    </BrandScope>
  );
}
