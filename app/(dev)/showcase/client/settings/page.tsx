import { cookies } from 'next/headers';
import { PreviewFrame } from '../../../../../components/cp/preview/PreviewFrame';
import { ClientShell } from '../../../../../components/cp/shell/ClientShell';
import { SettingsView } from '../../../../../components/cp/settings/SettingsView';
import { cpCopy } from '../../../../../lib/client-portal/copy';
import { settingsStrings } from '../../../../../lib/client-portal/settings';
import {
  LOCALE_COOKIE,
  parseLocale,
} from '../../../../../lib/design/preferences';
import { getMessages } from '../../../../../lib/i18n';
import { demoOptOutAction, demoUsernameAction } from './actions';

export const dynamic = 'force-dynamic';

/* Showcase only — synthetic username and participation; demo actions write nothing. */
const STATES = {
  eligible: { optedOut: false, eligible: true },
  ineligible: { optedOut: false, eligible: false },
  'opted-out': { optedOut: true, eligible: true },
} as const;

export default async function SettingsShowcasePage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string; brand?: string }>;
}) {
  const [{ state, brand }, store] = await Promise.all([
    searchParams,
    cookies(),
  ]);
  const locale = parseLocale(store.get(LOCALE_COOKIE)?.value);
  const active = (
    state && state in STATES ? state : 'eligible'
  ) as keyof typeof STATES;
  return (
    <PreviewFrame
      title="Settings"
      banner={cpCopy(locale)('preview.banner')}
      basePath="/showcase/client/settings"
      states={Object.keys(STATES).map((id) => ({ id, label: id }))}
      active={active}
      brand={brand}
    >
      <ClientShell
        locale={locale}
        active={null}
        unread={1}
        workspaceName="Iron Temple Gym"
      >
        <SettingsView
          locale={locale}
          strings={settingsStrings(locale, getMessages(locale))}
          username="nour.fit"
          leaderboard={STATES[active]}
          usernameAction={demoUsernameAction}
          optOutAction={demoOptOutAction}
          tourHref="/showcase/client/home?tour=1"
          mode="demo"
        />
      </ClientShell>
    </PreviewFrame>
  );
}
