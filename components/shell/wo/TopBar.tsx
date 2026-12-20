'use client';

/*
 * Top bar: floating sidebar trigger (C13 SidebarTrigger, animated PanelLeft) at the inline start of
 * the content area, and ONE control group at the inline end: search dock (C26), bell (C36/C12),
 * language (C20) and theme (C19) switchers, all the same height (HIG toolbar control: 32 pt
 * pointer / 44 pt touch). SH-04, SH-06, LOG-07. D03-002: wo-shell.css fixes the bar height (49px, 61px below lg)
 * on every route so the controls never change the bar height during navigation.
 */
import { usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import { SidebarTrigger } from '../../animate-ui/sidebar';
import { LanguageSwitcher } from '../../ui/LanguageSwitcher';
import { ThemeSwitcher } from '../../ui/ThemeSwitcher';
import type { ThemePreference } from '../../../lib/design/preferences';
import { cn } from '../../../lib/utils';
import { useCoarsePointer, useCompactViewport, useShellCopy } from './hooks';
import { NotificationsControl } from './NotificationsControl';

export function TopBar({
  theme,
  workspaceId,
  workspaceName,
  onOpenSearch,
}: {
  theme: ThemePreference;
  workspaceId?: string;
  workspaceName?: string;
  onOpenSearch?: () => void;
}) {
  const { m, s, locale } = useShellCopy();
  const coarse = useCoarsePointer();
  const compact = useCompactViewport();
  // The Dashboard has no bar: its controls float on the canvas, one size up.
  const floating = usePathname() === '/';
  const size = coarse || compact ? 44 : floating ? 40 : 32;
  return (
    <header
      data-shell-topbar
      data-floating={floating || undefined}
      className="sticky top-0 z-30 flex items-center justify-between gap-2 px-3 md:px-4"
    >
      <SidebarTrigger
        aria-label={s.toggleSidebar}
        title={s.toggleSidebar}
        className={cn(
          'size-8 rounded-lg text-label-secondary hover:bg-fill-tertiary hover:text-label [@media(pointer:coarse)]:size-11',
          compact && 'size-11',
        )}
      />
      {/* Page title slot: /priority renders its header into the toolbar row. */}
      <div
        id="pr-head-slot"
        data-workspace-name={workspaceName}
        className="min-w-0 flex-1"
      />
      <div
        role="group"
        aria-label={s.controlsLabel}
        data-shell-controls
        className="flex items-center gap-2"
      >
        {onOpenSearch ? (
          <div
            data-shell-control="search"
            className="flex items-center md:hidden"
          >
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label={s.searchOpen}
              title={s.searchOpen}
              className={cn(
                'inline-flex items-center justify-center rounded-full text-label-secondary transition-colors hover:bg-fill-tertiary hover:text-label focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint',
                coarse || compact ? 'size-11' : 'size-8',
              )}
            >
              <Search className="size-4" aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <div data-shell-control="notifications" className="flex items-center">
          <NotificationsControl size={size} workspaceId={workspaceId} />
        </div>
        <div data-shell-control="language" className="flex items-center">
          <LanguageSwitcher
            value={locale}
            label={m['language.label']}
            scale={size / 64}
          />
        </div>
        <div data-shell-control="theme" className="flex items-center">
          <ThemeSwitcher
            value={theme}
            label={m['theme.label']}
            locale={locale}
            scale={size / 64}
          />
        </div>
      </div>
    </header>
  );
}
