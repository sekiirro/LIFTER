'use client';

// Port of animate-ui base-ui sidebar `TeamSwitcher`
// (components/vendor/animate-ui__base-ui-sidebar/upstream/demo.tsx, lines 802-878).
// Deltas (see PROVENANCE): teams -> authorized workspaces (real data), logo -> LIFTER
// tile, plan line -> workspace name, "Add team" row omitted (no create-workspace
// capability for this role), ml-auto/text-left -> ms-auto/text-start (RTL), menu
// side follows document direction, copy via i18n, shortcut handler for the shown
// hints while the menu is open.
import { useEffect, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { HugeiconsIcon } from '@hugeicons/react';
import { UnfoldMoreIcon } from '@hugeicons/core-free-icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '../vendor/animate-ui__base-ui-sidebar/upstream/ui/dropdown-menu';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '../animate-ui/sidebar';
import type { Locale } from '../../lib/design/preferences';
import type { WorkspaceOption } from './ProfileSelector';

function initials(label: string) {
  return label
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('');
}

export function WorkspaceSwitcher({
  locale,
  workspaces,
  active,
  menuLabel,
  emptyLabel,
  onSelect,
}: {
  locale: Locale;
  workspaces: readonly WorkspaceOption[];
  active?: WorkspaceOption;
  menuLabel: string;
  emptyLabel: string;
  onSelect: (id: string) => void;
}) {
  const { isMobile } = useSidebar();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const index = Number(event.key) - 1;
      const target = Number.isInteger(index) ? workspaces[index] : undefined;
      if (!target || index > 8) return;
      event.preventDefault();
      onSelect(target.id);
      setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, workspaces, onSelect]);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger
            aria-label={`${menuLabel}: LIFTER ${active?.label ?? emptyLabel}`}
            render={
              <SidebarMenuButton
                size="lg"
                className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground max-md:min-h-11"
              />
            }
          >
            <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Dumbbell className="size-4" strokeWidth={2} aria-hidden />
            </div>
            <div className="grid flex-1 text-start text-sm leading-tight">
              <span className="truncate font-medium tracking-[0.08em] rtl:tracking-normal">
                <bdi lang="en">LIFTER</bdi>
              </span>
              <span className="truncate text-xs">
                <bdi>{active?.label ?? emptyLabel}</bdi>
              </span>
            </div>
            <HugeiconsIcon
              icon={UnfoldMoreIcon}
              strokeWidth={2}
              className="ms-auto"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
            align="start"
            side={isMobile ? 'bottom' : locale === 'ar' ? 'left' : 'right'}
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                {menuLabel}
              </DropdownMenuLabel>
              {workspaces.length ? (
                workspaces.map((workspace, index) => (
                  <DropdownMenuItem
                    key={workspace.id}
                    onClick={() => onSelect(workspace.id)}
                    className="gap-2 p-2"
                  >
                    <div className="flex size-6 items-center justify-center rounded-md border text-[10px] font-semibold">
                      {initials(workspace.label)}
                    </div>
                    <bdi>{workspace.label}</bdi>
                    {index < 9 ? (
                      <DropdownMenuShortcut>⌘{index + 1}</DropdownMenuShortcut>
                    ) : null}
                  </DropdownMenuItem>
                ))
              ) : (
                <div className="p-2 text-sm text-muted-foreground">
                  {emptyLabel}
                </div>
              )}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
