import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../lib/auth/actor';
import { readClientNotices } from '../../../lib/client-access/notices';
import { resolveClientBrand } from '../../../lib/client-portal/brand';
import { notificationItems } from '../../../lib/client-portal/notifications';
import { cpCopy } from '../../../lib/client-portal/copy';
import { LOCALE_COOKIE, parseLocale } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { BrandScope } from '../../../components/ui/BrandScope';
import { CpRoot } from '../../../components/cp/core/CpRoot';
import { ClientShell } from '../../../components/cp/shell/ClientShell';
import {
  NotificationsError,
  NotificationsInbox,
} from '../../../components/cp/notifications/NotificationsInbox';
import { dismissNoticeAction, markNoticeReadAction } from './actions';

export const dynamic = 'force-dynamic';

/** P7-7 — the client's notice inbox (bell target). */
export default async function NotificationsPage() {
  const actor = await requireActor();
  if (actor.role !== null) notFound();
  const [store, notices, brand] = await Promise.all([
    cookies(),
    readClientNotices(),
    resolveClientBrand(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const items =
    notices.status === 'ok'
      ? notificationItems(notices.notices, m, locale, new Date())
      : [];
  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <ClientShell
          locale={locale}
          active={null}
          unread={items.filter((i) => !i.read).length}
        >
          {notices.status === 'ok' ? (
            <NotificationsInbox
              locale={locale}
              items={items}
              labels={{
                title: cpCopy(locale)('nav.notifications'),
                empty: m['client.portal.inbox.empty'],
                markRead: m['client.portal.inbox.markRead'],
                dismiss: m['toast.dismiss'],
              }}
              markRead={markNoticeReadAction}
              dismiss={dismissNoticeAction}
            />
          ) : (
            <NotificationsError
              locale={locale}
              title={cpCopy(locale)('nav.notifications')}
              heading={m['states.error.title']}
              body={m['states.error.description']}
            />
          )}
        </ClientShell>
      </CpRoot>
    </BrandScope>
  );
}
