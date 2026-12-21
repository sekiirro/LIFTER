'use client';

/*
 * Trainer Settings (TP-PO-1 R6, prompt2 §34 "Settings"). Reuses the WO Settings structure
 * (SettingsSidebarAccordion + SettingsSection + grouped surfaces) with trainer-only content:
 * profile, workspaces, language & appearance, keyboard shortcuts, password & session.
 * No branding, workspace, staff, payment or Platform Owner settings.
 */
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ChevronDown, Settings } from 'lucide-react';
import { PageHeader } from '../../ds/PageHeader';
import { SmokeAuthPreferencesClient } from '../../auth/SmokeAuthPreferencesClient';
import { SignOutForm } from '../../auth/SignOutForm';
import { Bidi } from '../../ui/Bidi';
import { KeyValueList } from '../../ui/KeyValueList';
import { SettingsSection, settingsGroup } from '../../settings/SettingsSection';
import {
  SettingsSidebarAccordion,
  type SettingsNavSection,
} from '../../settings/SettingsSidebarAccordion';
import { ShortcutList } from '../shell/ShortcutSheet';
import { ChangePasswordForm } from './ChangePasswordForm';
import { changePasswordAction } from '../../../app/(app)/settings/password-actions';
import type { Locale, ThemePreference } from '../../../lib/design/preferences';
import { getMessages } from '../../../lib/i18n';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import {
  shortcutCopy,
  shortcutGroups,
} from '../../../lib/trainer-portal/shortcuts';
import { trainerSettingsCopy } from '../../../lib/trainer-portal/settings-copy';
import '../shell/tp-shell.css';

export function TrainerSettings({
  locale,
  theme,
  name,
  email,
  workspaces,
  currentWorkspaceId,
}: {
  locale: Locale;
  theme: ThemePreference;
  name: string;
  email: string | null;
  workspaces: { id: string; name: string }[];
  currentWorkspaceId: string | null;
}) {
  const m = getMessages(locale);
  const t = tpCopy(locale);
  const c = trainerSettingsCopy(locale);
  const sc = shortcutCopy(locale);
  const [active, setActive] = useState('profile');
  const groups = useMemo(
    // SSR-stable: show the Ctrl/⌘ pair rather than sniffing the platform.
    () => shortcutGroups(locale, (to) => t[to], false),
    [locale, t],
  );

  const sections: SettingsNavSection[] = [
    {
      value: 'you',
      label: c.groupYou,
      icon: 'account',
      items: [
        { id: 'profile', label: c.profile, href: '#profile' },
        { id: 'workspaces', label: c.workspaces, href: '#workspaces' },
      ],
    },
    {
      value: 'preferences',
      label: m['settings.group.preferences'],
      icon: 'preferences',
      items: [
        {
          id: 'preferences',
          label: m['settings.item.themeLocale'],
          href: '#preferences',
        },
        { id: 'shortcuts', label: sc.title, href: '#shortcuts' },
      ],
    },
    {
      value: 'account',
      label: m['settings.group.account'],
      icon: 'account',
      items: [{ id: 'security', label: c.security, href: '#security' }],
    },
  ];
  const nav = (
    <SettingsSidebarAccordion
      navLabel={m['settings.navLabel']}
      sections={sections}
      activeItem={active}
      onSelectItem={setActive}
    />
  );

  return (
    <div className="min-h-full bg-[var(--owner-page-background,var(--bg-grouped))]">
      <main
        dir={locale === 'ar' ? 'rtl' : 'ltr'}
        className="mx-auto grid w-full max-w-[var(--tp-page-max,1760px)] min-w-0 gap-6 px-4 pt-4 pb-24 sm:px-5 md:pb-6"
        data-settings-page=""
        data-testid="trainer-settings"
      >
        <PageHeader
          icon={<Settings />}
          title={t.settings}
          subtitle={c.subtitle}
        />
        <div className="grid min-w-0 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-10">
          <div className="lg:sticky lg:top-20">
            <details className="rounded-xl bg-grouped-secondary px-3 lg:hidden continuous">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-subheadline font-medium text-label">
                {m['s93.set.sections']}
                <ChevronDown
                  className="size-4 text-label-secondary"
                  aria-hidden="true"
                />
              </summary>
              <div className="pb-2">{nav}</div>
            </details>
            <div className="hidden lg:block">{nav}</div>
          </div>

          <div className="grid min-w-0 gap-10">
            <SettingsSection
              id="profile"
              title={c.profile}
              hint={c.profileHint}
            >
              <div className={settingsGroup}>
                <KeyValueList
                  aria-label={c.profile}
                  items={[
                    { label: c.name, value: <bdi>{name}</bdi> },
                    {
                      label: m['settings.accountEmail'],
                      value: <Bidi dir="ltr">{email ?? '—'}</Bidi>,
                    },
                    { label: m['settings.accountRole'], value: t.trainerRole },
                  ]}
                />
              </div>
            </SettingsSection>

            <SettingsSection
              id="workspaces"
              title={c.workspaces}
              hint={c.workspacesHint}
            >
              <ul className="m-0 grid min-w-0 list-none rounded-xl bg-grouped-secondary p-0 continuous">
                {workspaces.map((workspace) => {
                  const current = workspace.id === currentWorkspaceId;
                  return (
                    <li
                      key={workspace.id}
                      className="tp-set-row flex min-h-12 items-center justify-between gap-3 px-4 sm:px-5"
                    >
                      <bdi className="min-w-0 truncate text-body text-label">
                        {workspace.name}
                      </bdi>
                      {current ? (
                        <span className="shrink-0 text-footnote font-medium text-label-secondary">
                          {c.current}
                        </span>
                      ) : (
                        <Link
                          href={`/settings?workspace=${encodeURIComponent(workspace.id)}`}
                          className="inline-flex min-h-11 shrink-0 items-center text-subheadline font-medium text-[var(--tint-text)] no-underline"
                          aria-label={`${c.switchTo} ${workspace.name}`}
                        >
                          {c.switchTo}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </SettingsSection>

            <SettingsSection
              id="preferences"
              title={m['settings.item.themeLocale']}
              hint={m['s93.set.prefsHint']}
            >
              <div className={settingsGroup}>
                <SmokeAuthPreferencesClient
                  locale={locale}
                  theme={theme}
                  labels={{
                    language: m['language.label'],
                    ar: m['language.ar'],
                    en: m['language.en'],
                    close: m['auth.close'],
                    theme: m['theme.label'],
                    dark: m['theme.dark'],
                    light: m['theme.light'],
                  }}
                />
              </div>
            </SettingsSection>

            <SettingsSection id="shortcuts" title={sc.title} hint={sc.hint}>
              <ShortcutList groups={groups} then={sc.then} />
            </SettingsSection>

            <SettingsSection
              id="security"
              title={c.security}
              hint={c.securityHint}
            >
              <div className={settingsGroup}>
                <div className="grid gap-3">
                  <div className="grid gap-0.5">
                    <h3 className="m-0 text-body font-semibold text-label">
                      {c.password}
                    </h3>
                    <p className="m-0 text-footnote text-label-secondary">
                      {c.passwordHint}
                    </p>
                  </div>
                  <ChangePasswordForm action={changePasswordAction} copy={c} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-separator pt-4">
                  <div className="grid gap-0.5">
                    <span className="text-body text-label">{c.session}</span>
                    <span className="text-footnote text-label-secondary">
                      {c.sessionHint}
                    </span>
                  </div>
                  <SignOutForm
                    label={m['auth.signOut']}
                    failureLabel={m['states.error.description']}
                    pendingLabel={m['button.loading']}
                    variant="secondary"
                    showIcon
                  />
                </div>
              </div>
            </SettingsSection>
          </div>
        </div>
      </main>
    </div>
  );
}
