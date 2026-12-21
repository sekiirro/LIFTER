'use client';

/*
 * Redesigned /settings view (Apple System Settings / Linear style):
 * - Vertical section rail on desktop (1 active section at a time), horizontal rail on mobile
 * - Compact grouped settings rows with meaningful icons + contextual InfoTooltip hints
 * - 21st.dev RadixDropdownMenu workspace selector (WorkspaceSelectNav)
 * - For Platform Owner: compact Workspace & Theme Studio hub (no duplicated read-only forms)
 * - For Workspace Owner: preserves full inline BrandingWorkbench
 */
import Link from 'next/link';
import { useState } from 'react';
import {
  Building2,
  ChevronRight,
  KeyRound,
  Mail,
  Palette,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
} from 'lucide-react';
import { PageHeader } from '../ds/PageHeader';
import { InfoTooltip } from '../ds/InfoTooltip';
import { BrandingWorkbench } from '../branding/BrandingWorkbench';
import type {
  BrandingEditorActions,
  BrandingEditorBaseline,
} from '../../lib/branding/wo-editor';
import type { BrandingAssetRole } from '../../lib/branding/client-contract';
import type { Locale, ThemePreference } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { SmokeAuthPreferencesClient } from '../auth/SmokeAuthPreferencesClient';
import { WorkspaceSelectNav } from '../leaderboard/wo/WorkspaceSelectNav';
import { Bidi } from '../ui/Bidi';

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

type SectionKey = 'workspace' | 'preferences' | 'account';

function SettingsRow({
  icon,
  label,
  tooltip,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  tooltip?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--fill-quaternary)] text-[var(--label-2)]"
          aria-hidden="true"
        >
          {icon}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-[var(--label)]">
          <span className="truncate">{label}</span>
          {tooltip ? <InfoTooltip label={label} text={tooltip} /> : null}
        </span>
      </div>
      <div className="flex min-w-0 items-center gap-2">{children}</div>
    </div>
  );
}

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
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const [section, setSection] = useState<SectionKey>('workspace');
  const workspaceName =
    workspaces.find((workspace) => workspace.id === workspaceId)?.name ?? '';

  const navItems: {
    key: SectionKey;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'workspace',
      label: platformOwner
        ? locale === 'ar'
          ? 'مساحة العمل والهوية'
          : 'Workspace & Branding'
        : m['settings.group.branding'],
      icon: <Building2 className="size-4" aria-hidden="true" />,
    },
    {
      key: 'preferences',
      label: m['settings.group.preferences'],
      icon: <SlidersHorizontal className="size-4" aria-hidden="true" />,
    },
    {
      key: 'account',
      label: m['settings.group.account'],
      icon: <UserRound className="size-4" aria-hidden="true" />,
    },
  ];

  return (
    <div className="min-h-full bg-[var(--owner-page-background,var(--bg-grouped))]">
      <main
        dir={dir}
        className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6 px-4 pt-6 pb-24 sm:px-6 md:pb-8"
        data-settings-page=""
      >
        <PageHeader
          icon={<Settings />}
          title={m['settings.title']}
          subtitle={m['s93.set.subtitle']}
        />

        <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
          {/* Vertical section rail on desktop, horizontal pill rail on mobile */}
          <nav
            aria-label={m['settings.navLabel']}
            className="flex shrink-0 flex-wrap gap-1.5 lg:w-60 lg:flex-col lg:flex-nowrap"
          >
            {navItems.map((item) => {
              const isActive = section === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isActive ? 'location' : undefined}
                  onClick={() => setSection(item.key)}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] lg:min-h-0 lg:gap-2.5 lg:py-2.5 ${
                    isActive
                      ? 'bg-[var(--bg-grouped-secondary)] text-[var(--label)] shadow-xs ring-1 ring-[var(--separator)]'
                      : 'text-[var(--label-2)] hover:bg-[var(--fill-quaternary)] hover:text-[var(--label)]'
                  }`}
                >
                  <span
                    className={
                      isActive
                        ? 'text-[var(--tint-text)]'
                        : 'text-[var(--label-2)]'
                    }
                  >
                    {item.icon}
                  </span>
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active section panel */}
          <div className="min-w-0 flex-1">
            {section === 'workspace' ? (
              <section
                aria-label={navItems[0]!.label}
                className="flex flex-col gap-5"
              >
                <div className="divide-y divide-[var(--separator)] rounded-2xl bg-[var(--bg-grouped-secondary)] ring-1 ring-[var(--separator)]">
                  <SettingsRow
                    icon={<Building2 className="size-4" />}
                    label={m['wo.workspace']}
                    tooltip={m['s93.set.generalHint']}
                  >
                    {workspaces.length > 1 ? (
                      <WorkspaceSelectNav
                        workspaces={workspaces}
                        selectedId={workspaceId}
                        label={m['s93.set.switchLabel']}
                        locale={locale}
                        dir={dir}
                        basePath="/settings"
                      />
                    ) : (
                      <span className="text-sm font-medium text-[var(--label)]">
                        <Bidi>{workspaceName}</Bidi>
                      </span>
                    )}
                  </SettingsRow>

                  {platformOwner ? (
                    <>
                      <Link
                        href={`/studio/themes?workspace=${encodeURIComponent(workspaceId)}`}
                        className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--fill-quaternary)]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--tinted-blue)] text-[var(--tint-text)]"
                            aria-hidden="true"
                          >
                            <Palette className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="m-0 text-sm font-medium text-[var(--label)]">
                              {locale === 'ar'
                                ? 'استوديو الثيمات'
                                : 'Theme Studio'}
                            </p>
                            <p className="m-0 truncate text-xs text-[var(--label-2)]">
                              {locale === 'ar'
                                ? 'تعديل ألوان وهوية مساحة العمل'
                                : 'Edit brand colors, mascot assets, and login appearance'}
                            </p>
                          </div>
                        </div>
                        <ChevronRight
                          className="size-4 shrink-0 text-[var(--label-2)] rtl:rotate-180"
                          aria-hidden="true"
                        />
                      </Link>

                      <Link
                        href="/workspaces"
                        className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--fill-quaternary)]"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--fill-quaternary)] text-[var(--label-2)]"
                            aria-hidden="true"
                          >
                            <Building2 className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="m-0 text-sm font-medium text-[var(--label)]">
                              {m['workspaces.title']}
                            </p>
                            <p className="m-0 truncate text-xs text-[var(--label-2)]">
                              {locale === 'ar'
                                ? 'إدارة السعة والميزات وحالة مساحات العمل'
                                : 'Manage workspace capacity, features, and status'}
                            </p>
                          </div>
                        </div>
                        <ChevronRight
                          className="size-4 shrink-0 text-[var(--label-2)] rtl:rotate-180"
                          aria-hidden="true"
                        />
                      </Link>
                    </>
                  ) : null}
                </div>

                {!platformOwner ? (
                  <BrandingWorkbench
                    key={workspaceId}
                    locale={locale}
                    workspaceId={workspaceId}
                    workspaceName={workspaceName}
                    initial={initial}
                    initialThumbnails={initialThumbnails}
                    published={published}
                    canEdit={true}
                    actions={actions}
                    layout="settings"
                  />
                ) : null}
              </section>
            ) : null}

            {section === 'preferences' ? (
              <section
                aria-label={m['settings.item.themeLocale']}
                className="flex flex-col gap-4"
              >
                <div className="rounded-2xl bg-[var(--bg-grouped-secondary)] p-4 ring-1 ring-[var(--separator)] sm:p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <h2 className="m-0 text-sm font-semibold text-[var(--label)]">
                      {m['settings.item.themeLocale']}
                    </h2>
                    <InfoTooltip
                      label={m['settings.item.themeLocale']}
                      text={m['s93.set.prefsHint']}
                    />
                  </div>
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
              </section>
            ) : null}

            {section === 'account' ? (
              <section
                aria-label={m['settings.item.session']}
                className="divide-y divide-[var(--separator)] rounded-2xl bg-[var(--bg-grouped-secondary)] ring-1 ring-[var(--separator)]"
              >
                <SettingsRow
                  icon={<Mail className="size-4" />}
                  label={m['settings.accountEmail']}
                  tooltip={m['s93.set.accountHint']}
                >
                  <span className="text-sm text-[var(--label-2)]">
                    <Bidi dir="ltr">{userEmail ?? '—'}</Bidi>
                  </span>
                </SettingsRow>

                <SettingsRow
                  icon={<ShieldCheck className="size-4" />}
                  label={m['settings.accountRole']}
                >
                  <span className="rounded-full bg-[var(--fill-tertiary)] px-2.5 py-0.5 text-xs font-semibold text-[var(--label)]">
                    {platformOwner
                      ? m['s93.set.rolePo']
                      : m['settings.accountRoleWo']}
                  </span>
                </SettingsRow>

                <Link
                  href="/auth/recovery"
                  className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--fill-quaternary)]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--fill-quaternary)] text-[var(--label-2)]"
                      aria-hidden="true"
                    >
                      <KeyRound className="size-4" />
                    </span>
                    <span className="text-sm font-medium text-[var(--label)]">
                      {m['auth.forgotPassword']}
                    </span>
                  </div>
                  <ChevronRight
                    className="size-4 shrink-0 text-[var(--label-2)] rtl:rotate-180"
                    aria-hidden="true"
                  />
                </Link>
              </section>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
