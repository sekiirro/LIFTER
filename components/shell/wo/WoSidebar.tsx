'use client';

/*
 * C13 animate-ui Base UI Sidebar (collapsible="icon": collapsed = icon rail with tooltips).
 * Header = workspace identity + switcher (TeamSwitcher port). Footer = account menu.
 * Flat list, quiet group labels, no cards (DS-09, SH-02, SH-05). Navigation model and role
 * gating come from owner-navigation.ts (unchanged).
 */
import {
  BookOpen,
  Building2,
  ChartNoAxesColumn,
  ClipboardCheck,
  ClipboardList,
  Dumbbell,
  FileBarChart,
  House,
  Link2,
  Package,
  Receipt,
  Trophy,
  UserCheck,
  Users,
  UsersRound,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../../vendor/animate-ui__base-ui-sidebar/upstream/ui/collapsible';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '../../animate-ui/sidebar';
import {
  activeOwnerSidebarLink,
  isOwnerSidebarGroupActive,
  ownerSidebarGroups,
  type OwnerSidebarLink,
} from '../owner-navigation';
import { AccountMenu } from './AccountMenu';
import { useShellCopy, type ShellCopy } from './hooks';
import type { ShellProfile, WorkspaceOption } from './types';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { SearchDock } from './SearchDock';
import type { RefObject } from 'react';

const icons: Record<string, LucideIcon> = {
  home: House,
  priority: Zap,
  workspaces: Building2,
  clients: Users,
  'needs-approval': UserCheck,
  'registration-links': Link2,
  forms: ClipboardList,
  'exercise-library': Dumbbell,
  'workout-templates': ClipboardList,
  'exercise-group': Dumbbell,
  'food-library': BookOpen,
  'nutrition-templates': ClipboardList,
  'food-group': BookOpen,
  packages: Package,
  'revenue-group': ChartNoAxesColumn,
  revenue: ChartNoAxesColumn,
  payments: Receipt,
  reports: FileBarChart,
  'team-group': UsersRound,
  team: UsersRound,
  'check-ins': ClipboardCheck,
  leaderboard: Trophy,
};

const groupLabelKey: Record<string, keyof ShellCopy> = {
  overview: 'groupOverview',
  clients: 'groupClients',
  libraries: 'groupLibraries',
  business: 'groupBusiness',
  team: 'groupPeople',
};

const rowClass =
  'h-10 min-h-10 text-body font-medium leading-[1.4] rtl:leading-[1.6] max-lg:min-h-11';

export function WoSidebar({
  profile,
  actorRole = 'workspace_owner',
  workspace,
  workspaces,
  workspacesHasMore = false,
  workspacesSearchable = false,
  onWorkspaceSelect,
  searchTriggerRef,
  onOpenSearch,
  prefetch,
}: {
  profile: ShellProfile;
  actorRole?: 'platform_owner' | 'workspace_owner';
  workspace?: WorkspaceOption;
  workspaces: readonly WorkspaceOption[];
  workspacesHasMore?: boolean;
  workspacesSearchable?: boolean;
  onWorkspaceSelect: (id: string) => void;
  searchTriggerRef?: RefObject<HTMLButtonElement | null>;
  onOpenSearch: (seed?: string) => void;
  /** Off for the sample pages, whose menu leads nowhere. */
  prefetch?: false;
}) {
  const { m, s, locale, dir } = useShellCopy();
  const pathname = usePathname() ?? '/';
  const tab = useSearchParams().get('tab');
  const groups = useMemo(
    () => ownerSidebarGroups(actorRole, workspace?.id),
    [actorRole, workspace?.id],
  );
  const side = locale === 'ar' ? 'left' : 'right';

  return (
    <Sidebar
      side={dir === 'rtl' ? 'right' : 'left'}
      variant="sidebar"
      collapsible="icon"
      dir={dir}
      mobileTitle={m['wo.navigation']}
      mobileDescription={m['wo.workspacePages']}
      mobileCloseLabel={s.searchClose}
    >
      <SidebarHeader className="p-2">
        <WorkspaceSwitcher
          workspaces={workspaces}
          active={workspace}
          hasMore={workspacesHasMore}
          searchable={workspacesSearchable}
          onSelect={onWorkspaceSelect}
        />
      </SidebarHeader>
      <SidebarContent className="px-1">
        <div className="px-2 pb-2 pt-1">
          <SearchDock
            size={36}
            fieldWidth={215}
            initialExpanded
            persistent
            triggerRef={searchTriggerRef}
            onOpen={onOpenSearch}
          />
        </div>
        <nav aria-label={m['wo.navigation']}>
          {groups.map((group) => (
            <SidebarGroup key={group.id} className="py-2">
              <SidebarGroupLabel className="h-7 text-xs font-medium tracking-wide text-label-secondary rtl:tracking-normal">
                {s[groupLabelKey[group.id] ?? 'groupOverview']}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.links.map((link) =>
                    link.children ? (
                      <Subgroup
                        key={link.id}
                        link={link}
                        label={m[link.label]}
                        pathname={pathname}
                        tab={tab}
                        messages={m}
                        side={side}
                        prefetch={prefetch}
                      />
                    ) : (
                      <NavLink
                        key={link.id}
                        link={link}
                        label={m[link.label]}
                        active={activeOwnerSidebarLink(link, pathname, tab)}
                        side={side}
                        prefetch={prefetch}
                      />
                    ),
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </nav>
      </SidebarContent>
      <SidebarFooter className="p-2">
        <AccountMenu profile={profile} workspaceId={workspace?.id} />
      </SidebarFooter>
    </Sidebar>
  );
}

function Subgroup({
  link,
  label,
  pathname,
  tab,
  messages,
  side,
  prefetch,
}: {
  link: OwnerSidebarLink;
  label: string;
  pathname: string;
  tab: string | null;
  messages: Record<string, string>;
  side: 'left' | 'right';
  prefetch?: false;
}) {
  const active = isOwnerSidebarGroupActive(link.children ?? [], pathname);
  const [open, setOpen] = useState(active);
  const [prevActive, setPrevActive] = useState(active);
  if (active !== prevActive) {
    setPrevActive(active);
    if (active) setOpen(true);
  }
  // R-P19W-NAV: an already-open group (landing on one of its children) must not replay the
  // vendor panel's mount fade, which left the active child nearly invisible for ~0.5 s.
  const [settled, setSettled] = useState(!active);
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(true), 900);
    return () => window.clearTimeout(id);
  }, []);
  const Icon = icons[link.id] ?? Package;
  return (
    <SidebarMenuItem data-first-paint-open={settled ? undefined : ''}>
      <Collapsible
        open={open}
        onOpenChange={(next) => {
          setSettled(true);
          setOpen(next);
        }}
        className="group/collapsible"
      >
        <CollapsibleTrigger
          render={
            <SidebarMenuButton
              tooltip={{ children: label, side }}
              isActive={active}
              className={rowClass}
            />
          }
        >
          <Icon size={18} aria-hidden />
          <span>{label}</span>
          <HugeiconsIcon
            icon={ArrowRight01Icon}
            strokeWidth={2}
            className="ms-auto size-3.5 text-label-secondary transition-transform duration-350 ease-[cubic-bezier(0.215,0.61,0.355,1)] rtl:-scale-x-100 group-data-open/collapsible:rotate-90 rtl:group-data-open/collapsible:-rotate-90"
          />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {link.children?.map((child) => {
              const childActive = activeOwnerSidebarLink(child, pathname, tab);
              return (
                <SidebarMenuSubItem key={child.id}>
                  <SidebarMenuSubButton
                    render={
                      <Link
                        href={child.href ?? '/'}
                        prefetch={prefetch}
                        aria-current={childActive ? 'page' : undefined}
                        data-tour={`wo-nav-${child.id}`}
                      />
                    }
                    isActive={childActive}
                    className={rowClass}
                  >
                    <span>{messages[child.label]}</span>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </Collapsible>
    </SidebarMenuItem>
  );
}

function NavLink({
  link,
  label,
  active,
  side,
  prefetch,
}: {
  link: OwnerSidebarLink;
  label: string;
  active: boolean;
  side: 'left' | 'right';
  prefetch?: false;
}) {
  const Icon = icons[link.id] ?? Package;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={
          <Link
            href={link.href ?? '/'}
            prefetch={prefetch}
            aria-current={active ? 'page' : undefined}
            data-tour={`wo-nav-${link.id}`}
          />
        }
        isActive={active}
        tooltip={{ children: label, side }}
        className={rowClass}
      >
        <Icon size={18} aria-hidden />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
