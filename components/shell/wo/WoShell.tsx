'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Ellipsis,
  House,
  Users,
  Zap,
  ChartNoAxesColumn,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { SidebarInset, SidebarProvider } from '../../animate-ui/sidebar';
import { Sheet } from '../../ui/sheet-c25/Sheet';
import '../../ui/sheet-c25/sheet.css';
import type { ThemePreference } from '../../../lib/design/preferences';
import {
  activeOwnerDestination,
  activeOwnerSidebarLink,
  flattenOwnerSidebarLinks,
  ownerDestinations,
  ownerHref,
  ownerSidebarGroups,
  type OwnerDestination,
} from '../owner-navigation';
import { resolveSwitchableWorkspaceAction } from '../../../app/(app)/shell-actions';
import { CommandPalette } from './CommandPalette';
import { useShellCopy } from './hooks';
import { clearWorkspacePaletteRecents } from './palette-recents';
import { LiquidNavbar, NimbusIcons, type LiquidNavItem } from './MobileTabBar';
import { TopBar } from './TopBar';
import { NavigationGuard } from './NavigationGuard';
import { PageTransition } from '../../animate-ui/page-transition';
import type { ShellProfile, WorkspaceOption } from './types';
import { WoSidebar } from './WoSidebar';
import './wo-shell.css';
import { ReleaseHost } from '../../releases/ReleaseHost';
import { NewsCount, NewsEntry } from '../../releases/whats-new/Entry';

const tabKeys = ['home', 'priority', 'clients', 'revenue'] as const;
const tabSet = new Set<OwnerDestination>(tabKeys);
const allKeys = Object.keys(ownerDestinations) as OwnerDestination[];
const overflow = allKeys.filter((key) => !tabSet.has(key));
const tabIcons: Partial<Record<OwnerDestination, LucideIcon>> = {
  priority: Zap,
  clients: Users,
  revenue: ChartNoAxesColumn,
  home: House,
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function WoShell({
  children,
  profile,
  actorRole = 'workspace_owner',
  theme,
  workspaces,
  workspacesHasMore = false,
  workspacesSearchable = false,
}: {
  children: ReactNode;
  profile: ShellProfile;
  actorRole?: 'platform_owner' | 'workspace_owner';
  theme: ThemePreference;
  workspaces: readonly WorkspaceOption[];
  workspacesHasMore?: boolean;
  workspacesSearchable?: boolean;
}) {
  const { m, s, dir } = useShellCopy();
  const router = useRouter();
  const pathname = usePathname() ?? '/';
  const searchParams = useSearchParams();
  const selected = searchParams.get('workspace');
  const [resolvedSelected, setResolvedSelected] =
    useState<WorkspaceOption | null>(null);
  const foundWorkspace = workspaces.find((entry) => entry.id === selected);
  const canResolveExternal =
    Boolean(selected && UUID_RE.test(selected)) &&
    (workspacesSearchable || workspacesHasMore) &&
    !foundWorkspace;
  const workspace =
    foundWorkspace ??
    (canResolveExternal && selected
      ? resolvedSelected?.id === selected
        ? resolvedSelected
        : { id: selected, label: m['wo.workspace'] }
      : workspaces[0]);
  const active = activeOwnerDestination(pathname);
  const [searchOpen, setSearchOpen] = useState(false);
  const [seed, setSeed] = useState<string | undefined>();
  const [moreOpen, setMoreOpen] = useState(false);
  const searchTriggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!canResolveExternal || !selected) return;
    let cancelled = false;
    void resolveSwitchableWorkspaceAction(selected)
      .then((result) => {
        if (cancelled || result.status !== 'ok' || !result.workspace) return;
        setResolvedSelected(result.workspace);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canResolveExternal, selected]);

  const openSearch = (value?: string) => {
    setSeed(value);
    setSearchOpen(true);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSeed(undefined);
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const workspaceChange = (id: string) => {
    if (id === workspace?.id) return;
    clearWorkspacePaletteRecents(profile.userId, workspace?.id);
    const params = new URLSearchParams(searchParams.toString());
    params.set('workspace', id);
    router.push(`${pathname}?${params.toString()}`);
  };

  const tabFx: Partial<Record<OwnerDestination, LiquidNavItem['fx']>> = {
    home: 'glow',
    priority: 'pop',
    clients: 'wave',
    revenue: 'spin',
  };
  const tabItem = (key: OwnerDestination): LiquidNavItem => {
    const Icon = tabIcons[key] ?? House;
    return {
      label: m[ownerDestinations[key].label],
      href: ownerHref(key, workspace?.id),
      icon: key === 'home' ? NimbusIcons.home : <Icon size={18} aria-hidden />,
      fx: tabFx[key] ?? 'pop',
      tour: `wo-nav-${key}`,
    };
  };
  const moreGroups = ownerSidebarGroups(actorRole, workspace?.id)
    .map((group) => ({
      id: group.id,
      links: flattenOwnerSidebarLinks(group.links).filter(
        (link) => !tabSet.has(link.id as OwnerDestination),
      ),
    }))
    .filter((group) => group.links.length > 0);
  const moreActive = active !== undefined && overflow.includes(active);

  return (
    <SidebarProvider defaultOpen>
      <div
        className="flex min-h-svh w-full max-w-full min-w-0 flex-1 items-stretch overflow-x-clip"
        data-owner-shell
        dir={dir}
      >
        <a href="#wo-content" className="wo-skip">
          {m['wo.skip']}
        </a>
        <WoSidebar
          profile={profile}
          actorRole={actorRole}
          workspace={workspace}
          workspaces={workspaces}
          workspacesHasMore={workspacesHasMore}
          workspacesSearchable={workspacesSearchable}
          onWorkspaceSelect={workspaceChange}
          searchTriggerRef={searchTriggerRef}
          onOpenSearch={openSearch}
        />
        <SidebarInset
          as="div"
          className="min-w-0 max-w-full flex-1 overflow-x-clip max-md:pb-[calc(88px+env(safe-area-inset-bottom))]"
        >
          <TopBar
            theme={theme}
            workspaceId={workspace?.id}
            workspaceName={workspace?.label}
            onOpenSearch={openSearch}
          />
          <div
            id="wo-content"
            tabIndex={-1}
            data-shell-page-content
            className="locale-transition-surface relative min-w-0 flex-1 outline-none"
          >
            <PageTransition effect="fade" className="min-w-0">
              {children}
            </PageTransition>
            <NavigationGuard />
          </div>
          {actorRole === 'workspace_owner' ? (
            <ReleaseHost
              portal="workspace_owner"
              workspaceId={workspace?.id ?? null}
              locale={dir === 'rtl' ? 'ar' : 'en'}
            />
          ) : null}
        </SidebarInset>

        <div className="wo-mobile-tabs" data-mobile-nav-mount>
          <LiquidNavbar
            className="wo-mobile-nav"
            label={s.mobileNavigation}
            tone={theme === 'dark' ? 'dark' : 'light'}
            active={
              moreOpen || moreActive
                ? tabKeys.length
                : active
                  ? tabKeys.findIndex((key) => key === active)
                  : -1
            }
            items={[
              ...tabKeys.map((key) => tabItem(key)),
              {
                label: m['wo.more'],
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
          title={s.moreTitle}
          closeLabel={s.searchClose}
          size="md"
          dir={dir}
        >
          <nav aria-label={m['wo.more']} className="space-y-3">
            {moreGroups.map((group) => (
              <ul key={group.id} className="m-0 list-none space-y-0.5 p-0">
                {group.links.map((link) => {
                  const isCurrent = activeOwnerSidebarLink(
                    link,
                    pathname,
                    searchParams.get('tab'),
                  );
                  return (
                    <li key={link.id}>
                      <Link
                        href={link.href ?? '/'}
                        onClick={() => setMoreOpen(false)}
                        aria-current={isCurrent ? 'page' : undefined}
                        className="flex min-h-11 items-center rounded-lg px-3 text-body text-label hover:bg-fill-quaternary aria-[current=page]:text-[var(--tint-text)]"
                      >
                        {m[link.label]}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ))}
            <ul className="m-0 list-none space-y-0.5 p-0">
              <li>
                <NewsEntry
                  icon={false}
                  onOpen={() => setMoreOpen(false)}
                  className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-start text-body text-label hover:bg-fill-quaternary"
                />
              </li>
              <li>
                <Link
                  href={ownerHref('settings', workspace?.id)}
                  onClick={() => setMoreOpen(false)}
                  aria-current={active === 'settings' ? 'page' : undefined}
                  className="flex min-h-11 items-center rounded-lg px-3 text-body text-label hover:bg-fill-quaternary aria-[current=page]:text-[var(--tint-text)]"
                >
                  {m['settings.title']}
                </Link>
              </li>
            </ul>
          </nav>
        </Sheet>

        <CommandPalette
          open={searchOpen}
          seed={seed}
          userId={profile.userId}
          actorRole={actorRole}
          workspaceId={workspace?.id}
          returnFocusRef={searchTriggerRef}
          onOpenChange={setSearchOpen}
        />
      </div>
    </SidebarProvider>
  );
}
