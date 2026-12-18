'use client';

/*
 * P18W /settings view (rebuilt from scratch, two-pane System-Settings structure).
 * Left: C42 settings accordion (sections). Right: General, Workspace identity, Logo & banner, Preview (shared branding
 * workbench), Preferences (C19/C20), Account (C53). Mobile: the section list collapses into a disclosure above the content.
 */
import { PageHeader } from '../ds/PageHeader';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Settings, ChevronDown } from 'lucide-react';
import { BrandingWorkbench } from '../branding/BrandingWorkbench';
import type {
  BrandingEditorActions,
  BrandingEditorBaseline,
} from '../../lib/branding/wo-editor';
import type { BrandingAssetRole } from '../../lib/branding/client-contract';
import type { Locale, ThemePreference } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { SmokeAuthPreferencesClient } from '../auth/SmokeAuthPreferencesClient';
import { Bidi } from '../ui/Bidi';
import { KeyValueList } from '../ui/KeyValueList';
import { Select } from '../ui/Select';
import { SettingsSection, settingsGroup } from './SettingsSection';
import {
  SettingsSidebarAccordion,
  type SettingsNavSection,
} from './SettingsSidebarAccordion';

export type SettingsViewProps = {
  locale: Locale;
  theme: ThemePreference;
  workspaceId: string;
  workspaces: { id: string; name: string }[];
  initial: BrandingEditorBaseline;
  initialThumbnails: Record<BrandingAssetRole, string | null>;
  published: { revision: number; nameAr: string; nameEn: string } | null;
  userEmail: string | null;
  platformOwner: boolean;
  actions: BrandingEditorActions;
};

export function SettingsView({
  locale,
  theme,
  workspaceId,
  workspaces,
  initial,
  initialThumbnails,
  published,
  userEmail,
  platformOwner,
  actions,
}: SettingsViewProps) {
  const m = getMessages(locale);
  const router = useRouter();
  const [active, setActive] = useState('general');
  const workspaceName =
    workspaces.find((workspace) => workspace.id === workspaceId)?.name ?? '';

  const sections: SettingsNavSection[] = [
    {
      value: 'workspace',
      label: m['settings.group.branding'],
      icon: 'branding',
      items: [
        { id: 'general', label: m['s93.set.item.general'], href: '#general' },
        {
          id: 'identity',
          label: m['settings.item.identity'],
          href: '#identity',
        },
        ...(platformOwner
          ? []
          : [
              {
                id: 'assets',
                label: m['settings.item.assets'],
                href: '#assets',
              },
            ]),
        { id: 'preview', label: m['s93.set.item.preview'], href: '#preview' },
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
      ],
    },
    {
      value: 'account',
      label: m['settings.group.account'],
      icon: 'account',
      items: [
        { id: 'account', label: m['settings.item.session'], href: '#account' },
      ],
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
        className="mx-auto grid w-full max-w-6xl min-w-0 gap-6 px-4 pt-6 pb-24 sm:px-6 md:pb-6"
        data-settings-page=""
      >
        <PageHeader
          icon={<Settings />}
          title={m['settings.title']}
          subtitle={m['s93.set.subtitle']}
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
          <div className="grid min-w-0 gap-8">
            <SettingsSection
              id="general"
              title={m['s93.set.item.general']}
              hint={m['s93.set.generalHint']}
            >
              <div className={settingsGroup}>
                <KeyValueList
                  aria-label={m['s93.set.item.general']}
                  items={[
                    {
                      label: m['wo.workspace'],
                      value: <Bidi>{workspaceName}</Bidi>,
                    },
                  ]}
                />
                {workspaces.length > 1 ? (
                  <div className="max-w-sm">
                    <Select
                      label={m['s93.set.switchLabel']}
                      closeLabel={m['auth.close']}
                      dir={locale === 'ar' ? 'rtl' : 'ltr'}
                      value={workspaceId}
                      onChange={(next) =>
                        router.push(
                          `/settings?workspace=${encodeURIComponent(next)}`,
                        )
                      }
                      data={workspaces.map((workspace) => ({
                        value: workspace.id,
                        label: workspace.name,
                        labelNode: <Bidi>{workspace.name}</Bidi>,
                      }))}
                    />
                    <p className="mt-1.5 text-footnote text-label-secondary">
                      {m['s93.set.switchHint']}
                    </p>
                  </div>
                ) : null}
                {platformOwner ? (
                  <Link
                    href="/workspaces"
                    className="inline-flex min-h-11 w-fit items-center text-subheadline font-medium text-[var(--tint-text)] underline underline-offset-4 lg:min-h-0"
                  >
                    {m['workspaces.title']}
                  </Link>
                ) : null}
              </div>
            </SettingsSection>

            <BrandingWorkbench
              key={workspaceId}
              locale={locale}
              workspaceId={workspaceId}
              workspaceName={workspaceName}
              initial={initial}
              initialThumbnails={initialThumbnails}
              published={published}
              canEdit={!platformOwner}
              readOnlyAction={
                platformOwner ? (
                  <Link
                    href={`/branding?workspace=${encodeURIComponent(workspaceId)}`}
                    className="inline-flex min-h-11 w-fit shrink-0 items-center rounded-lg bg-blue-tinted px-4 text-subheadline font-medium text-[var(--tint-text)] no-underline"
                  >
                    {m['s93.set.openBranding']}
                  </Link>
                ) : null
              }
              actions={actions}
              layout="settings"
            />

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

            <SettingsSection
              id="account"
              title={m['settings.item.session']}
              hint={m['s93.set.accountHint']}
            >
              <div className={settingsGroup}>
                <KeyValueList
                  aria-label={m['settings.item.session']}
                  items={[
                    {
                      label: m['settings.accountEmail'],
                      value: <Bidi dir="ltr">{userEmail ?? '—'}</Bidi>,
                    },
                    {
                      label: m['settings.accountRole'],
                      value: platformOwner
                        ? m['s93.set.rolePo']
                        : m['settings.accountRoleWo'],
                    },
                  ]}
                />
                <Link
                  href="/auth/recovery"
                  className="inline-flex min-h-11 w-fit items-center text-subheadline font-medium text-[var(--tint-text)] underline underline-offset-4"
                >
                  {m['auth.forgotPassword']}
                </Link>
              </div>
            </SettingsSection>
          </div>
        </div>
      </main>
    </div>
  );
}
