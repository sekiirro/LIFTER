import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireActor } from '../../../../lib/auth/actor';
import { authorizeClientAccess } from '../../../../lib/client-access/authorize';
import { readClientNotices } from '../../../../lib/client-access/notices';
import { resolveClientBrand } from '../../../../lib/client-portal/brand';
import { settingsStrings } from '../../../../lib/client-portal/settings';
import { unreadCount } from '../../../../lib/client-portal/today';
import { LOCALE_COOKIE, parseLocale } from '../../../../lib/design/preferences';
import { getMessages } from '../../../../lib/i18n';
import { readClientLeaderboardSelf } from '../../../../lib/leaderboard/service';
import { BrandScope } from '../../../../components/ui/BrandScope';
import { CpRoot } from '../../../../components/cp/core/CpRoot';
import { ClientShell } from '../../../../components/cp/shell/ClientShell';
import { SettingsView } from '../../../../components/cp/settings/SettingsView';
import { optOutAction, updateUsernameAction } from './actions';

export const dynamic = 'force-dynamic';

/**
 * F24 account-settings surface (FR-005, FR-007, FR-022), rebuilt as the P7-9
 * client settings page. The page title `accountSettings.title` is approved
 * copy (S57-PO-13, 2026-11-15); access checks and actions are unchanged.
 */
export default async function ClientAccountSettingsPage() {
  const actor = await requireActor();
  if (actor.role !== null) notFound();
  const access = await authorizeClientAccess();
  if (!access.allowed) notFound();
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const m = getMessages(locale);
  const self = await readClientLeaderboardSelf(actor);
  if (self.status === 'not_permitted') notFound();
  if (self.status !== 'ok') throw new Error('leaderboard_settings_unavailable');
  const [notices, brand] = await Promise.all([
    readClientNotices(),
    resolveClientBrand(),
  ]);
  const list = notices.status === 'ok' ? notices.notices : [];

  return (
    <BrandScope
      color={brand.color}
      cornerStyle={brand.cornerStyle}
      backgroundTone={brand.backgroundTone}
    >
      <CpRoot>
        <ClientShell locale={locale} active={null} unread={unreadCount(list)}>
          <SettingsView
            locale={locale}
            strings={settingsStrings(locale, m)}
            username={self.username ?? ''}
            leaderboard={{ optedOut: self.optedOut, eligible: self.eligible }}
            usernameAction={updateUsernameAction}
            optOutAction={optOutAction}
            tourHref="/home?tour=1"
          />
        </ClientShell>
      </CpRoot>
    </BrandScope>
  );
}
