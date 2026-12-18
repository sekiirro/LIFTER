import { cookies } from 'next/headers';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { ClientShell } from '../../../../../components/cp/shell/ClientShell';
import { NotificationsInbox } from '../../../../../components/cp/notifications/NotificationsInbox';
import type { ClientNotice } from '../../../../../lib/client-access/notices-projection';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import { notificationItems } from '../../../../../lib/client-portal/notifications';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';
import { demoDismiss, demoMarkRead } from './actions';

export const dynamic = 'force-dynamic';

/* Showcase only — synthetic notices through the real inbox model. */
const NOW = new Date('2026-12-13T12:00:00Z');
const n = (
  kind: ClientNotice['kind'],
  createdAt: string,
  read = false,
  expiryDate: string | null = null,
): ClientNotice => ({
  noticeId: `n-${kind}-${createdAt}`,
  kind,
  createdAt,
  readAt: read ? createdAt : null,
  expiryDate,
  dismissedAt: null,
});
const NOTICES: ClientNotice[] = [
  n('nutrition_delivered', '2026-12-13T09:10:00Z'),
  n('checkin_reminder_day_of', '2026-12-13T08:00:00Z'),
  n('subscription_expiring_t3', '2026-12-11T08:00:00Z', false, '2026-12-14'),
  n('food_replacement_resolved', '2026-12-09T15:30:00Z', true),
  n('workout_delivered_activated', '2026-12-06T12:00:00Z', true),
];
const STATES = ['inbox', 'all-read', 'empty'] as const;

export default async function NotificationsShowcasePage({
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
  const t = cpCopy(locale);
  const active = (STATES as readonly string[]).includes(state ?? '')
    ? state!
    : 'inbox';
  const notices =
    active === 'empty'
      ? []
      : active === 'all-read'
        ? NOTICES.map((x) => ({ ...x, readAt: x.createdAt }))
        : NOTICES;
  const items = notificationItems(notices, m, locale, NOW);
  return (
    <PreviewFrame
      title="Notifications"
      banner={t('preview.banner')}
      basePath="/showcase/client/notifications"
      states={STATES.map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <ClientShell
        locale={locale}
        active={null}
        unread={items.filter((i) => !i.read).length}
        workspaceName="Iron Temple Gym"
      >
        <NotificationsInbox
          locale={locale}
          items={items}
          labels={{
            title: t('nav.notifications'),
            empty: m['client.portal.inbox.empty'],
            markRead: m['client.portal.inbox.markRead'],
            dismiss: m['toast.dismiss'],
          }}
          markRead={demoMarkRead}
          dismiss={demoDismiss}
          mode="demo"
        />
      </ClientShell>
    </PreviewFrame>
  );
}
