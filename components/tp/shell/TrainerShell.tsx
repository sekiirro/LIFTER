'use client';

/*
 * Trainer Portal shell (T3-2, D-TP-IA). Shares the WO shell primitives (animate-ui sidebar,
 * WorkspaceSwitcher, AccountMenu, Language/Theme switchers, Sheet) with a trainer-specific
 * information architecture: Work / Clients / Library / You. No registration links, payments,
 * approvals, revenue, payroll or staff destinations (prompt2 §34, Decisions B/C).
 */
import {
  BookOpen,
  CalendarCheck2,
  ClipboardList,
  Dumbbell,
  Ellipsis,
  FileText,
  Gauge,
  House,
  ListTodo,
  Salad,
  Search,
  Settings,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '../../animate-ui/sidebar';
import { Sheet } from '../../ui/sheet-c25/Sheet';
import '../../ui/sheet-c25/sheet.css';
import { LanguageSwitcher } from '../../ui/LanguageSwitcher';
import { ThemeSwitcher } from '../../ui/ThemeSwitcher';
import { AccountMenu } from '../../shell/wo/AccountMenu';
import {
  LiquidNavbar,
  NimbusIcons,
  type LiquidNavItem,
} from '../../shell/wo/MobileTabBar';
import { WorkspaceSwitcher } from '../../shell/wo/WorkspaceSwitcher';
import {
  useCoarsePointer,
  useCompactViewport,
  useShellCopy,
} from '../../shell/wo/hooks';
import type { ShellProfile, WorkspaceOption } from '../../shell/wo/types';
import type { ThemePreference } from '../../../lib/design/preferences';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import {
  activeTpDestination,
  TP_GROUPS,
  TP_TABS,
  tpHref,
  type TpDestination,
} from '../../../lib/trainer-portal/navigation';
import { cn } from '../../../lib/utils';
import { TrainerBell } from './TrainerBell';
import { TrainerPalette } from './TrainerPalette';
import { ShortcutSheet } from './ShortcutSheet';
import { ReleaseHost } from '../../releases/ReleaseHost';
import { NewsCount, NewsEntry } from '../../releases/whats-new/Entry';
import {
  GO_KEYS,
  GO_WINDOW_MS,
  isTypingTarget,
  shortcutCopy,
  shortcutGroups,
} from '../../../lib/trainer-portal/shortcuts';
import { TpPreviewContext } from './preview';
import './tp-shell.css';

const ICONS: Record<TpDestination, LucideIcon> = {
  today: House,
  priorities: ListTodo,
  checkins: CalendarCheck2,
  requests: UtensilsCrossed,
  clients: Users,
  workoutTemplates: ClipboardList,
  nutritionTemplates: Salad,
  exerciseLibrary: Dumbbell,
  foodLibrary: BookOpen,
  forms: FileText,
  myWork: Gauge,
};

export type TrainerShellCounts = Partial<Record<TpDestination, number>>;

export function TrainerShell({
  children,
  profile,
  theme,
  workspaces,
  counts,
  preview = false,
}: {
  children: ReactNode;
  profile: ShellProfile;
  theme: ThemePreference;
  workspaces: readonly WorkspaceOption[];
  counts?: TrainerShellCounts;
  /** Showcase: links stay under /showcase/trainer; no server actions are called. */
  preview?: boolean;
}) {
  const { m, locale, dir } = useShellCopy();
  const t = tpCopy(locale);
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const params = useSearchParams();
  const selected = params.get('workspace');
  const workspace =
    workspaces.find((entry) => entry.id === selected) ?? workspaces[0];
  const active = activeTpDestination(pathname);
  const [moreOpen, setMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const goPending = useRef(0);
  const searchRef = useRef<HTMLButtonElement | null>(null);
  const coarse = useCoarsePointer();
  const compact = useCompactViewport();
  const control = coarse || compact ? 44 : 32;
  const side = dir === 'rtl' ? 'left' : 'right';

  const href = useCallback(
    (key: TpDestination) => tpHref(key, workspace?.id, preview),
    [workspace?.id, preview],
  );

  const onWorkspace = (id: string) => {
    if (id === workspace?.id) return;
    const next = new URLSearchParams(params.toString());
    next.set('workspace', id);
    router.push(`${pathname}?${next.toString()}`);
  };

  const settingsHref = useMemo(() => {
    if (preview) return null;
    return workspace?.id
      ? `/settings?workspace=${encodeURIComponent(workspace.id)}`
      : '/settings';
  }, [preview, workspace?.id]);
  const goHref = useCallback(
    (to: TpDestination | 'settings') =>
      to === 'settings' ? settingsHref : href(to),
    [href, settingsHref],
  );

  // prompt2 §33: ⌘K/Ctrl+K search; "/" search; "?" shortcut sheet; "g" then a letter = go to.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isTypingTarget(event.target) ||
        document.querySelector('[aria-modal="true"]')
      )
        return;
      const key = event.key.toLowerCase();
      if (goPending.current && Date.now() - goPending.current < GO_WINDOW_MS) {
        goPending.current = 0;
        const target = GO_KEYS.find((entry) => entry.key === key);
        const to = target ? goHref(target.to) : null;
        if (to) {
          event.preventDefault();
          router.push(to);
        }
        return;
      }
      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
      } else if (event.key === '/') {
        event.preventDefault();
        setPaletteOpen(true);
      } else if (key === 'g' && !event.shiftKey) {
        goPending.current = Date.now();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goHref, router]);

  const sc = shortcutCopy(locale);
  const groups = useMemo(
    () =>
      shortcutGroups(
        locale,
        (to) => t[to],
        typeof navigator !== 'undefined' &&
          /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),
      ),
    [locale, t],
  );

  const overflow = useMemo(
    () =>
      TP_GROUPS.flatMap((group) => group.items).filter(
        (key) => !TP_TABS.includes(key),
      ),
    [],
  );

  return (
    <TpPreviewContext.Provider value={preview}>
      <SidebarProvider defaultOpen>
        <div
          className="flex min-h-svh w-full max-w-full min-w-0 flex-1 items-stretch overflow-x-clip"
          data-trainer-shell
          dir={dir}
        >
          <a href="#tp-content" className="tp-skip">
            {t.skip}
          </a>
          <Sidebar
            side={dir === 'rtl' ? 'right' : 'left'}
            variant="sidebar"
            collapsible="icon"
            dir={dir}
            mobileTitle={t.navLabel}
            mobileDescription={t.navLabel}
            mobileCloseLabel={m['dialog.cancel']}
          >
            <SidebarHeader className="p-2">
              <WorkspaceSwitcher
                workspaces={workspaces}
                active={workspace}
                onSelect={onWorkspace}
              />
            </SidebarHeader>
            <SidebarContent className="px-1">
              <div className="px-2 pb-1 pt-1">
                <button
                  ref={searchRef}
                  type="button"
                  className="tp-search-trigger"
                  onClick={() => setPaletteOpen(true)}
                  aria-keyshortcuts="Control+K Meta+K"
                >
                  <Search size={16} aria-hidden />
                  <span className="tp-search-label">{t.search}</span>
                  <kbd className="tp-kbd" aria-hidden>
                    {'⌘K'}
                  </kbd>
                </button>
              </div>
              <nav aria-label={t.navLabel}>
                {TP_GROUPS.map((group) => (
                  <SidebarGroup key={group.id} className="py-1.5">
                    <SidebarGroupLabel className="h-7 text-xs font-medium text-label-secondary">
                      {t[group.label]}
                    </SidebarGroupLabel>
                    <SidebarGroupContent>
                      <SidebarMenu>
                        {group.items.map((key) => {
                          const Icon = ICONS[key];
                          const isActive = active === key;
                          const count = counts?.[key];
                          return (
                            <SidebarMenuItem key={key}>
                              <SidebarMenuButton
                                render={
                                  <Link
                                    href={href(key)}
                                    aria-current={isActive ? 'page' : undefined}
                                    data-tour={`tp-nav-${key.toLowerCase()}`}
                                  />
                                }
                                isActive={isActive}
                                tooltip={{ children: t[key], side }}
                                className="h-9 min-h-9 text-body font-medium max-lg:min-h-11"
                              >
                                <Icon size={18} aria-hidden />
                                <span>{t[key]}</span>
                              </SidebarMenuButton>
                              {count ? (
                                <SidebarMenuBadge className="tp-count">
                                  {count}
                                </SidebarMenuBadge>
                              ) : null}
                            </SidebarMenuItem>
                          );
                        })}
                      </SidebarMenu>
                    </SidebarGroupContent>
                  </SidebarGroup>
                ))}
              </nav>
            </SidebarContent>
            <SidebarFooter className="p-2">
              <AccountMenu
                profile={profile}
                workspaceId={workspace?.id}
                settingsHref={settingsHref}
              />
            </SidebarFooter>
          </Sidebar>
          <SidebarInset
            as="div"
            className="min-w-0 max-w-full flex-1 overflow-x-clip max-md:pb-[calc(88px+env(safe-area-inset-bottom))]"
          >
            <header data-tp-topbar className="tp-topbar">
              <SidebarTrigger
                aria-label={m['wo.navigation']}
                className={cn(
                  'size-8 rounded-lg text-label-secondary hover:bg-fill-tertiary hover:text-label [@media(pointer:coarse)]:size-11',
                  compact && 'size-11',
                )}
              />
              <div id="tp-title-slot" className="min-w-0 flex-1" />
              <div className="flex items-center gap-2" role="group">
                <button
                  type="button"
                  className="tp-icon-btn tp-mobile-search md:hidden"
                  style={{ width: control, height: control }}
                  aria-label={t.search}
                  onClick={() => setPaletteOpen(true)}
                >
                  <Search size={18} aria-hidden />
                </button>
                <TrainerBell size={control} workspaceId={workspace?.id} />
                <LanguageSwitcher
                  value={locale}
                  label={m['language.label']}
                  scale={control / 64}
                />
                <ThemeSwitcher
                  value={theme}
                  label={m['theme.label']}
                  locale={locale}
                  scale={control / 64}
                />
              </div>
            </header>
            <div
              id="tp-content"
              tabIndex={-1}
              data-shell-page-content
              className="locale-transition-surface min-w-0 flex-1 outline-none"
            >
              {children}
            </div>
            {!preview ? (
              <ReleaseHost
                portal="trainer"
                workspaceId={workspace?.id ?? null}
                locale={locale}
              />
            ) : null}
          </SidebarInset>

          <div className="tp-mobile-tabs" data-mobile-nav-mount>
            <LiquidNavbar
              className="tp-mobile-nav"
              label={t.navLabel}
              tone={theme === 'dark' ? 'dark' : 'light'}
              active={
                moreOpen || (active !== undefined && overflow.includes(active))
                  ? TP_TABS.length
                  : active
                    ? TP_TABS.findIndex((key) => key === active)
                    : -1
              }
              items={[
                ...TP_TABS.map((key): LiquidNavItem => {
                  const Icon = ICONS[key];
                  const fxMap: Partial<
                    Record<TpDestination, LiquidNavItem['fx']>
                  > = {
                    today: 'glow',
                    priorities: 'pop',
                    clients: 'wave',
                    checkins: 'drop',
                  };
                  return {
                    label: t[key],
                    href: href(key),
                    tour: `tp-nav-${key.toLowerCase()}`,
                    icon:
                      key === 'today' ? (
                        NimbusIcons.home
                      ) : (
                        <Icon size={18} aria-hidden />
                      ),
                    fx: fxMap[key] ?? 'pop',
                  };
                }),
                {
                  label: t.more,
                  icon: (
                    <span className="relative grid place-items-center">
                      <Ellipsis size={20} aria-hidden />
                      <NewsCount className="wn-on-tab" />
                    </span>
                  ),
                  fx: 'drop',
                  expanded: moreOpen,
                  onPress: () => setMoreOpen(true),
                },
              ]}
            />
          </div>

          <Sheet
            open={moreOpen}
            onOpenChange={setMoreOpen}
            title={t.more}
            closeLabel={m['dialog.cancel']}
            size="md"
            dir={dir}
          >
            <nav aria-label={t.more} className="grid gap-4">
              {TP_GROUPS.map((group) => {
                const items = group.items.filter((key) =>
                  overflow.includes(key),
                );
                if (!items.length) return null;
                return (
                  <section key={group.id} className="grid gap-1">
                    <h3 className="m-0 px-3 text-footnote font-medium text-label-secondary">
                      {t[group.label]}
                    </h3>
                    <ul className="m-0 grid list-none gap-0.5 p-0">
                      {items.map((key) => {
                        const Icon = ICONS[key];
                        return (
                          <li key={key}>
                            <Link
                              href={href(key)}
                              onClick={() => setMoreOpen(false)}
                              aria-current={active === key ? 'page' : undefined}
                              className="tp-sheet-link"
                            >
                              <Icon size={19} aria-hidden />
                              {t[key]}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
              <NewsEntry
                size={19}
                onOpen={() => setMoreOpen(false)}
                className="tp-sheet-link w-full text-start"
              />
              {settingsHref ? (
                <ul className="m-0 grid list-none gap-0.5 p-0">
                  <li>
                    <Link
                      href={settingsHref}
                      onClick={() => setMoreOpen(false)}
                      aria-current={
                        pathname === '/settings' ? 'page' : undefined
                      }
                      className="tp-sheet-link"
                    >
                      <Settings size={19} aria-hidden />
                      {m['settings.title']}
                    </Link>
                  </li>
                </ul>
              ) : null}
            </nav>
          </Sheet>

          <ShortcutSheet
            open={shortcutsOpen}
            onOpenChange={setShortcutsOpen}
            title={sc.title}
            hint={sc.hint}
            closeLabel={m['dialog.cancel']}
            dir={dir}
            groups={groups}
            then={sc.then}
          />

          <TrainerPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            userId={profile.userId}
            workspaceId={workspace?.id}
            workspaces={workspaces}
            onWorkspace={onWorkspace}
            returnFocusRef={searchRef}
            settingsHref={settingsHref}
            onShortcuts={() => setShortcutsOpen(true)}
          />
        </div>
      </SidebarProvider>
    </TpPreviewContext.Provider>
  );
}
