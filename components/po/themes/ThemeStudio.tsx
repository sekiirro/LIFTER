'use client';

/*
 * Theme studio shell (P6). Tabs (URL state ?tab=): Theme · Mascot & scenes · Login page.
 * Scoped to one workspace (scope menu in the sidebar). The PO portal itself never takes the theme.
 */
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import type { ThemeTab } from '../../../lib/platform-owner/themes';
import type { ThemeAssetDraft } from '../../../lib/platform-owner/themes';
import { AssetSlots } from './AssetSlots';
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
  ];
  return (
    <main className="po-wd" dir={dir}>
      <header className="grid gap-1">
        <h1 className="m-0 text-large-title text-label">{t.themes}</h1>
        <p className="m-0 text-subheadline text-label-secondary">
          {fill(t.thForWorkspace, { name: workspace.name })} · {t.thLead}
        </p>
        <p className="m-0 text-footnote text-label-secondary">
          {t.thPortalNote}
        </p>
      </header>
      <nav className="po-st-tabs" aria-label={t.thTabs}>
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
