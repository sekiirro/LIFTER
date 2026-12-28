import Link from 'next/link';
import type { ReactNode } from 'react';
import { Bell } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { cpCopy } from '../../../lib/client-portal/copy';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import { WorkspaceMark, WorkspaceName } from '../core/WorkspaceName';
import { CpPreferences } from '../core/CpPreferences';
import { AccountMenu, type AccountMenuLabels } from './AccountMenu';
import { TabBar, type ClientTab } from './TabBar';
import { Tour } from '../tour/Tour';
import { Shortcuts } from './Shortcuts';
import styles from './ClientShell.module.css';

export function accountMenuLabels(locale: Locale): AccountMenuLabels {
  const t = cpCopy(locale);
  return {
    account: t('nav.account'),
    forms: t('nav.forms'),
    subscription: t('nav.subscription'),
    settings: t('nav.settings'),
    tour: t('nav.tour'),
    shortcuts: t('nav.shortcuts'),
    signOut: t('nav.signOut'),
    signingOut: t('nav.signingOut'),
    signOutFailed: t('nav.signOutFailed'),
  };
}

/**
 * D-SHELL-1 — Plan-mode chrome. Phones: slim top bar + floating glass tab
 * capsule at the bottom. ≥1024px: tabs move into a centred glass pill in the
 * top bar. Journey-mode pages never use this shell.
 */
export function ClientShell({
  locale,
  active,
  unread = 0,
  workspaceName,
  tour = 'manual',
  plansAvailable = true,
  tourSeen,
  children,
}: {
  locale: Locale;
  active: ClientTab | null;
  /** Unread notices from read_client_notices (0 hides the dot). */
  unread?: number;
  /** Only for a preview: the app itself asks for the name of the client's workspace. */
  workspaceName?: string;
  /** P8-1: "auto" starts the mascot tour once on first visit (Today only). */
  tour?: 'auto' | 'manual';
  /** False while plan content is restricted: the tour skips plan tabs. */
  plansAvailable?: boolean;
  /** CP-BG-05: server-recorded tour completion (client_portal_overview milestones). */
  tourSeen?: boolean;
  children: ReactNode;
}) {
  const t = cpCopy(locale);
  const labels = {
    today: t('nav.today'),
    workout: t('nav.workout'),
    nutrition: t('nav.nutrition'),
    progress: t('nav.progress'),
  } satisfies Record<ClientTab, string>;
  const bellLabel = unread
    ? `${t('nav.notifications')} — ${localizeUiDigits(t('nav.unread', { n: formatUiNumber(unread, locale) }), locale)}`
    : t('nav.notifications');
  return (
    <div className={styles.shell} data-cp-shell="">
      <header className={styles.top}>
        {/* Inside the banner so every node sits in a landmark; the sticky header anchors it. */}
        <a href="#cp-main" className={styles.skip}>
          {t('nav.skip')}
        </a>
        <div className={styles.topInner}>
          <Link
            href="/home"
            transitionTypes={
              active && active !== 'today' ? ['nav-back'] : undefined
            }
            className={styles.brand}
          >
            <WorkspaceMark
              locale={locale}
              name={workspaceName}
              className={styles.mark}
            />
            <WorkspaceName
              locale={locale}
              name={workspaceName}
              className={styles.word}
            />
          </Link>
          <TabBar
            active={active}
            labels={labels}
            navLabel={t('nav.main')}
            placement="top"
          />
          <div className={styles.end}>
            <CpPreferences
              locale={locale}
              labels={{
                language: t('prefs.language'),
                switchTo: t('prefs.switchTo'),
                dark: t('prefs.dark'),
                light: t('prefs.light'),
              }}
            />
            <Link
              href="/notifications"
              className={`${styles.iconButton} cp-press`}
              aria-label={bellLabel}
              data-tour="bell"
            >
              <Bell size={20} strokeWidth={1.9} aria-hidden />
              {unread ? <span className={styles.dot} aria-hidden /> : null}
            </Link>
            <AccountMenu labels={accountMenuLabels(locale)} shellTools />
          </div>
        </div>
      </header>
      <main id="cp-main" className={styles.content} tabIndex={-1}>
        {children}
      </main>
      <TabBar
        active={active}
        labels={labels}
        navLabel={t('nav.main')}
        placement="bottom"
      />
      <Tour
        locale={locale}
        auto={tour === 'auto'}
        plansAvailable={plansAvailable}
        serverDone={tourSeen}
      />
      <Shortcuts locale={locale} />
    </div>
  );
}
