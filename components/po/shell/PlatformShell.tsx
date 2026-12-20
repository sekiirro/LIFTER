'use client';

/*
 * Platform Owner Portal shell (P3-2, D-PO-IA). Same shell primitives as the WO and Trainer shells
 * (animate-ui sidebar, Sheet, AccountMenu, Language/Theme switchers, searchable WorkspaceSwitcher)
 * with a platform-first information architecture and an explicit scope control (D-PO-IA-2):
 * "All workspaces" on platform pages, one workspace on workspace-only pages.
 * The PO chrome is never re-themed by a workspace theme (D-PO-IA-5).
 */
import {
  BookOpen,
  Building2,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  Dumbbell,
  Ellipsis,
  FileText,
  Gauge,
  Landmark,
  Link2,
  ListTodo,
  Megaphone,
  Package,
  Palette,
  Route,
  Salad,
  Search,
  Trophy,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
import { WorkspaceSwitcher } from '../../shell/wo/WorkspaceSwitcher';
import { resolveWorkspaceLabelAction } from '../../../app/(app)/po-shell-actions';
import { PlatformPalette } from './PlatformPalette';
import { PoPriorityBell } from './PoPriorityBell';
import { LiquidNavbar, type LiquidNavItem } from '../../shell/wo/MobileTabBar';
import {
  useCoarsePointer,
  useCompactViewport,
  useShellCopy,
} from '../../shell/wo/hooks';
import type { ShellProfile, WorkspaceOption } from '../../shell/wo/types';
import type { ThemePreference } from '../../../lib/design/preferences';
import { poCopy } from '../../../lib/platform-owner/copy';
import {
  activePoDestination,
  isScopedDestination,
  PO_GROUPS,
  PO_TABS,
  poHref,
  type PoDestination,
} from '../../../lib/platform-owner/navigation';
import { cn } from '../../../lib/utils';
import '../../ds/ds.css';
import './po-shell.css';

const ICONS: Record<PoDestination, LucideIcon> = {
  overview: Gauge,
  priorities: ListTodo,
  workspaces: Building2,
  people: UserRound,
  clients: Users,
  approvals: ClipboardCheck,
  registrationLinks: Link2,
  finance: Landmark,
  payments: Wallet,
  packages: Package,
  reports: ChartColumn,
  payroll: Wallet,
  themes: Palette,
  releases: Megaphone,
  tours: Route,
  forms: FileText,
  exerciseLibrary: Dumbbell,
  workoutTemplates: ClipboardList,
  foodLibrary: BookOpen,
  nutritionTemplates: Salad,
  leaderboard: Trophy,
};

export const ALL_WORKSPACES = 'all';

export type PlatformShellCounts = Partial<Record<PoDestination, number>>;

export function PlatformShell({
  children,
  profile,
  theme,
  workspaces,
  workspacesHasMore = false,
  counts,
  preview = false,
}: {
  children: ReactNode;
  profile: ShellProfile;
  theme: ThemePreference;
  workspaces: readonly WorkspaceOption[];
  workspacesHasMore?: boolean;
  counts?: PlatformShellCounts;
  /** Showcase: links stay under /showcase/platform; no server actions are called. */
  preview?: boolean;
}) {
  const { m, locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const params = useSearchParams();
  const active = activePoDestination(pathname);
  const scopedPage = active ? isScopedDestination(active) : false;
  const requested = params.get('workspace');
  const allOption: WorkspaceOption = useMemo(
    () => ({ id: ALL_WORKSPACES, label: t.scopeAll }),
    [t.scopeAll],
  );
  // A URL workspace beyond the first page of options is resolved by id so the label matches the page.
  const [resolved, setResolved] = useState<WorkspaceOption | null>(null);
  const listed = workspaces.find((entry) => entry.id === requested);
  useEffect(() => {
    if (preview || !requested || listed || resolved?.id === requested) return;
    let live = true;
    void resolveWorkspaceLabelAction(requested).then((hit) => {
      if (live && hit) setResolved(hit);
    });
    return () => {
      live = false;
    };
  }, [preview, requested, listed, resolved?.id]);
  // Workspace-only pages always run on one workspace (the page default is the first one).
  const pageWorkspace =
    listed ??
    (resolved && resolved.id === requested ? resolved : undefined) ??
    (scopedPage && !requested ? workspaces[0] : undefined);
  const scopeOptions = scopedPage ? workspaces : [allOption, ...workspaces];
  const activeScope = pageWorkspace ?? allOption;
  // Links keep the URL workspace even while its label is still resolving.
  const scopeId =
    pageWorkspace?.id ??
    (requested && /^[0-9a-f-]{36}$/i.test(requested) ? requested : undefined);
  const [moreOpen, setMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const searchRef = useRef<HTMLButtonElement | null>(null);
  const coarse = useCoarsePointer();
  const compact = useCompactViewport();
  const control = coarse || compact ? 44 : 32;
  const side = dir === 'rtl' ? 'left' : 'right';

  const href = (key: PoDestination) =>
    poHref(
      key,
      isScopedDestination(key) ? (scopeId ?? workspaces[0]?.id) : scopeId,
      preview,
    );

  const onScope = (id: string) => {
    const next = new URLSearchParams(params.toString());
    if (id === ALL_WORKSPACES) next.delete('workspace');
    else next.set('workspace', id);
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  // ⌘K / Ctrl+K opens search everywhere in the shell (same binding as the WO shell).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const settingsHref = preview ? null : '/settings';
  const overflow = PO_GROUPS.flatMap((group) => group.items).filter(
    (key) => !PO_TABS.includes(key),
  );

  return (
    <SidebarProvider defaultOpen>
      <div
        className="flex min-h-svh w-full max-w-full min-w-0 flex-1 items-stretch overflow-x-clip"
        data-platform-shell
        dir={dir}
      >
        <a href="#po-content" className="po-skip">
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
          <SidebarHeader className="p-2" data-tour="po-scope">
            <WorkspaceSwitcher
              workspaces={scopeOptions}
              active={activeScope}
              hasMore={workspacesHasMore}
              searchable
              onSelect={onScope}
            />
          </SidebarHeader>
          <SidebarContent className="px-1">
            <div className="px-2 pb-1 pt-1">
              <button
                ref={searchRef}
                type="button"
                className="po-search-trigger"
                onClick={() => setPaletteOpen(true)}
                aria-keyshortcuts="Control+K Meta+K"
                data-tour="po-search"
              >
                <Search size={16} aria-hidden />
                <span className="po-search-label">{t.search}</span>
                <kbd className="po-kbd" aria-hidden>
                  {'⌘K'}
                </kbd>
              </button>
            </div>
            <nav aria-label={t.navLabel}>
              {PO_GROUPS.map((group) => (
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
                                  data-tour={`po-nav-${key}`}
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
                              <SidebarMenuBadge className="po-count">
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
              workspaceId={pageWorkspace?.id}
              settingsHref={settingsHref}
            />
          </SidebarFooter>
        </Sidebar>
        <SidebarInset
          as="div"
          className="min-w-0 max-w-full flex-1 overflow-x-clip max-md:pb-[calc(88px+env(safe-area-inset-bottom))]"
        >
          {preview ? (
            <div className="po-preview-banner" role="note">
              {t.previewBanner}
            </div>
          ) : null}
          <header data-po-topbar className="po-topbar">
            <SidebarTrigger
              aria-label={m['wo.navigation']}
              className={cn(
                'size-8 rounded-lg text-label-secondary hover:bg-fill-tertiary hover:text-label [@media(pointer:coarse)]:size-11',
                compact && 'size-11',
              )}
            />
            <div id="po-title-slot" className="min-w-0 flex-1" />
            <div className="flex items-center gap-2" role="group">
              <button
                type="button"
                className="po-icon-btn md:hidden"
                data-po-topbar-search
                style={{ width: control, height: control }}
                aria-label={t.search}
                onClick={() => setPaletteOpen(true)}
              >
                <Search size={18} aria-hidden />
              </button>
              {!preview ? <PoPriorityBell size={control} /> : null}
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
            id="po-content"
            tabIndex={-1}
            data-shell-page-content
            className="locale-transition-surface min-w-0 flex-1 outline-none"
          >
            {children}
          </div>
        </SidebarInset>

        <div className="po-mobile-tabs" data-mobile-nav-mount>
          <LiquidNavbar
            className="po-mobile-nav"
            label={t.navLabel}
            tone={theme === 'dark' ? 'dark' : 'light'}
            active={
              moreOpen || (active && overflow.includes(active))
                ? PO_TABS.length
                : active
                  ? PO_TABS.findIndex((key) => key === active)
                  : -1
            }
            items={[
              ...PO_TABS.map((key): LiquidNavItem => {
                const Icon = ICONS[key];
                return {
                  label: key === 'overview' ? t.tabOverview : t[key],
                  href: href(key),
                  icon: <Icon size={20} aria-hidden />,
                  fx: key === 'overview' ? 'glow' : 'pop',
                };
              }),
              {
                label: t.more,
                icon: <Ellipsis size={20} aria-hidden />,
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
            {PO_GROUPS.map((group) => {
              const items = group.items.filter((key) => overflow.includes(key));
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
                            className="po-sheet-link"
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
          </nav>
        </Sheet>

        <PlatformPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          href={href}
          scope={pageWorkspace}
          workspaces={workspaces}
          preview={preview}
          returnFocusRef={searchRef}
        />
      </div>
    </SidebarProvider>
  );
}
