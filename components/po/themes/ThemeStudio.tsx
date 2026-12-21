'use client';

/*
 * Theme studio shell (P6). Tabs (URL state ?tab=): Theme · Mascot & scenes · Login page.
 * Scoped to one workspace (scope menu in the sidebar). The PO portal itself never takes the theme.
 */
import { Palette } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { PageHeader } from '../../ds/PageHeader';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import type { ThemeTab } from '../../../lib/platform-owner/themes';
import type { ThemeAssetDraft } from '../../../lib/platform-owner/themes';
import { AssetSlots } from './AssetSlots';
import {
  DocumentStudio,
  type DocumentStudioInitial,
} from '../../document-studio/DocumentStudio';
import { LoginAppearance } from './LoginAppearance';
import { ThemeEditor, type ThemeDraft } from './ThemeEditor';
import '../overview/command-center.css';
import '../workspaces/workspaces.css';
import './themes.css';

export function ThemeStudio({
  workspace,
  draft,
  live,
  tab,
  entryToken,
  loginStyle = 'smoke',
  loginRevision = 0,
  assets = {},
  documentStudio,
  preview = false,
}: {
  workspace: { id: string; name: string };
  draft: ThemeDraft;
  live: {
    revision: number;
    color: string;
    corners?: 'compact' | 'standard' | 'rounded';
    surface?: 'neutral' | 'warm' | 'cool';
  } | null;
  tab: ThemeTab;
  entryToken?: string;
  loginStyle?: 'smoke' | 'coach';
  loginRevision?: number;
  assets?: Record<string, ThemeAssetDraft>;
  documentStudio?: DocumentStudioInitial;
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const pathname = usePathname() ?? '/studio/themes';
  const params = useSearchParams();
  const href = (next: ThemeTab) => {
    const query = new URLSearchParams(params.toString());
    if (next === 'theme') query.delete('tab');
    else query.set('tab', next);
    const qs = query.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const tabs: { key: ThemeTab; label: string }[] = [
    { key: 'theme', label: t.thTabTheme },
    { key: 'assets', label: t.thTabAssets },
    { key: 'login', label: t.thTabLogin },
    { key: 'documents', label: t.thTabDocuments },
  ];
  return (
    <main className="po-wd" dir={dir}>
      <PageHeader
        icon={<Palette />}
        title={t.themes}
        subtitle={`${fill(t.thForWorkspace, { name: workspace.name })} · ${t.thLead}`}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--separator)]">
        <nav className="po-st-tabs border-b-0" aria-label={t.thTabs}>
          {tabs.map((item) => (
            <Link
              key={item.key}
              href={href(item.key)}
              aria-current={item.key === tab ? 'page' : undefined}
              className="po-st-tab"
              scroll={false}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <p className="m-0 pb-2 text-xs text-label-secondary">
          {t.thPortalNote}
        </p>
      </div>
      {tab === 'theme' ? (
        <ThemeEditor
          key={workspace.id}
          workspaceId={workspace.id}
          draft={draft}
          live={
            live
              ? {
                  ...live,
                  corners: live.corners ?? 'standard',
                  surface: live.surface ?? 'neutral',
                }
              : null
          }
          preview={preview}
        />
      ) : tab === 'assets' ? (
        <AssetSlots
          key={workspace.id}
          workspaceId={workspace.id}
          initialAssets={assets}
          preview={preview}
        />
      ) : tab === 'documents' ? (
        <DocumentStudio
          key={workspace.id}
          workspaceId={workspace.id}
          workspaceName={workspace.name}
          workspaceBrandColor={live?.color ?? draft.color}
          initial={
            documentStudio ?? {
              revision: 0,
              config: {
                schemaVersion: 1,
                nutrition: {
                  templateId: 'pulse',
                  colorMode: 'workspace',
                  accentColor: null,
                },
                workout: {
                  templateId: 'pulse',
                  colorMode: 'workspace',
                  accentColor: null,
                },
                useWorkspaceLogo: true,
                showCover: true,
                localeMode: 'client',
              },
              published: null,
            }
          }
          preview={preview}
        />
      ) : (
        <LoginAppearance
          key={workspace.id}
          workspaceId={workspace.id}
          color={draft.color}
          workspaceName={workspace.name}
          entryToken={entryToken}
          initialStyle={loginStyle}
          initialRevision={loginRevision}
          coachAsset={assets['login-coach']}
          preview={preview}
        />
      )}
    </main>
  );
}
