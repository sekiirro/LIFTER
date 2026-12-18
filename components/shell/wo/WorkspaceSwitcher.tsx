'use client';

// C13 animate-ui base-ui sidebar `TeamSwitcher` (demo lines 802-878), S91 adaptation.
// Deltas: teams -> authorized workspaces; logo tile -> workspace initials tile
// (no WO-readable published logo URL in the backend contract: PO-DECISION-NEEDED/Luna);
// plan line -> "Workspace" caption; Add-team row omitted (no capability);
// ml-auto/text-left -> ms-auto/text-start (RTL); copy via i18n; Apple tokens.
import { Check, Search, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { UnfoldMoreIcon } from '@hugeicons/core-free-icons';
import { searchWorkspacesForSwitcherAction } from '../../../app/(app)/shell-actions';
import {
  WORKSPACE_SWITCHER_PAGE_SIZE,
  type WorkspacePageQuery,
  type WorkspacePageResult,
} from '../../../lib/workspaces/switcher';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '../../vendor/animate-ui__base-ui-sidebar/upstream/ui/dropdown-menu';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '../../animate-ui/sidebar';
import { useShellCopy } from './hooks';
import { initialsOf, type WorkspaceOption } from './types';

export function WorkspaceSwitcher({
  workspaces,
  active,
  hasMore = false,
  searchable = false,
  fetchWorkspaces = searchWorkspacesForSwitcherAction,
  onSelect,
}: {
  workspaces: readonly WorkspaceOption[];
  active?: WorkspaceOption;
  hasMore?: boolean;
  searchable?: boolean;
  fetchWorkspaces?: (query: WorkspacePageQuery) => Promise<WorkspacePageResult>;
  onSelect: (id: string) => void;
}) {
  const { isMobile } = useSidebar();
  const { m, s, locale } = useShellCopy();
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [items, setItems] = useState<readonly WorkspaceOption[]>(workspaces);
  const [hasMoreState, setHasMoreState] = useState(hasMore);
  const [nextOffset, setNextOffset] = useState<number | null>(
    hasMore ? workspaces.length : null,
  );
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const requestSeq = useRef(0);

  const isMac =
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
  const modKey = isMac ? '⌘' : 'Ctrl+';

  const resetToInitial = useCallback(() => {
    setItems(workspaces);
    setHasMoreState(hasMore);
    setNextOffset(hasMore ? workspaces.length : null);
    setLoadError(false);
    setLoading(false);
    setLoadingMore(false);
  }, [workspaces, hasMore]);

  const runSearch = useCallback(
    async (query: string) => {
      const seq = ++requestSeq.current;
      const trimmed = query.trim();
      if (!trimmed) {
        resetToInitial();
        return;
      }
      setLoading(true);
      setLoadError(false);
      try {
        const result = await fetchWorkspaces({
          search: trimmed,
          offset: 0,
          limit: WORKSPACE_SWITCHER_PAGE_SIZE,
        });
        if (seq !== requestSeq.current) return;
        if (result.status !== 'ok') {
          setLoadError(true);
          return;
        }
        setItems(result.items);
        setHasMoreState(result.hasMore);
        setNextOffset(result.nextOffset);
      } catch {
        if (seq === requestSeq.current) setLoadError(true);
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [fetchWorkspaces, resetToInitial],
  );

  useEffect(() => {
    if (!open || !searchable) return;
    const trimmed = searchTerm.trim();
    if (!trimmed) return;
    const timer = window.setTimeout(() => {
      void runSearch(trimmed);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, searchable, searchTerm, runSearch]);

  const loadMore = async () => {
    if (loadingMore || nextOffset === null) return;
    const seq = ++requestSeq.current;
    setLoadingMore(true);
    setLoadError(false);
    try {
      const result = await fetchWorkspaces({
        search: searchTerm.trim() || undefined,
        offset: nextOffset,
        limit: WORKSPACE_SWITCHER_PAGE_SIZE,
      });
      if (seq !== requestSeq.current) return;
      if (result.status !== 'ok') {
        setLoadError(true);
        return;
      }
      setItems((prev) => {
        const seen = new Set(prev.map((entry) => entry.id));
        const merged = [...prev];
        for (const entry of result.items) {
          if (!seen.has(entry.id)) {
            seen.add(entry.id);
            merged.push(entry);
          }
        }
        return merged;
      });
      setHasMoreState(result.hasMore);
      setNextOffset(result.nextOffset);
    } catch {
      if (seq === requestSeq.current) setLoadError(true);
    } finally {
      if (seq === requestSeq.current) setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const index = Number(event.key) - 1;
      const target = Number.isInteger(index) ? items[index] : undefined;
      if (!target || index > 8) return;
      event.preventDefault();
      onSelect(target.id);
      setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, onSelect]);

  const label = active?.label ?? m['wo.noWorkspace'];
  const showSearch = searchable || hasMore;

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next && searchTerm) {
              setSearchTerm('');
              resetToInitial();
            }
          }}
        >
          <DropdownMenuTrigger
            title={label}
            render={
              <SidebarMenuButton
                size="lg"
                className="data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground max-md:min-h-11"
              />
            }
          >
            <span
              aria-hidden
              className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg bg-tint-fill text-footnote font-semibold text-on-tint opacity-100!"
            >
              <bdi>{active ? initialsOf(active.label) : '–'}</bdi>
            </span>
            <span className="grid min-w-0 flex-1 text-start leading-tight">
              <span className="truncate text-subheadline font-semibold">
                <bdi>{label}</bdi>
              </span>
              <span className="truncate text-caption-1 text-label-secondary">
                {m['wo.workspace']}
              </span>
            </span>
            <span className="sr-only"> — {s.workspaceSwitch}</span>
            <HugeiconsIcon
              icon={UnfoldMoreIcon}
              strokeWidth={2}
              className="ms-auto text-label-secondary"
              aria-hidden
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 max-w-[min(20rem,calc(100vw-2rem))] rounded-lg"
            align="start"
            side={isMobile ? 'bottom' : locale === 'ar' ? 'left' : 'right'}
            sideOffset={4}
          >
            {showSearch && (
              <div
                className="p-1.5 pb-1"
                onKeyDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="relative flex items-center">
                  <Search
                    aria-hidden
                    className="pointer-events-none absolute start-2.5 size-3.5 text-label-secondary"
                  />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(event) => {
                      const next = event.target.value;
                      setSearchTerm(next);
                      if (!next.trim()) resetToInitial();
                    }}
                    placeholder={m['wo.clientSearch']}
                    aria-label={s.searchTitle}
                    data-testid="workspace-switcher-search"
                    className="h-8 w-full rounded-md border border-separator bg-background ps-8 pe-7 text-subheadline text-label outline-none placeholder:text-label-secondary focus:border-tint"
                  />
                  {searchTerm ? (
                    <button
                      type="button"
                      aria-label={s.searchClear}
                      onClick={() => {
                        setSearchTerm('');
                        resetToInitial();
                      }}
                      className="absolute end-1.5 inline-flex size-5 items-center justify-center rounded text-label-secondary hover:bg-fill-tertiary hover:text-label"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  ) : null}
                </div>
              </div>
            )}
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-caption-1 text-label-secondary">
                {m['workspaces.title']}
              </DropdownMenuLabel>
              <div className="max-h-64 overflow-y-auto">
                {loading && items.length === 0 ? (
                  <div className="p-2 text-subheadline text-label-secondary">
                    {m['registration.loading']}
                  </div>
                ) : items.length ? (
                  items.map((workspace, index) => {
                    const isActive = workspace.id === active?.id;
                    return (
                      <DropdownMenuItem
                        key={workspace.id}
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => onSelect(workspace.id)}
                        className="min-h-9 gap-2 p-2 [@media(pointer:coarse)]:min-h-11"
                      >
                        <span
                          aria-hidden
                          className="flex size-6 shrink-0 items-center justify-center rounded-md bg-fill-tertiary text-caption-2 font-semibold"
                        >
                          <bdi>{initialsOf(workspace.label)}</bdi>
                        </span>
                        <span className="min-w-0 flex-1 break-words text-start [overflow-wrap:anywhere]">
                          <bdi>{workspace.label}</bdi>
                        </span>
                        {isActive ? (
                          <Check
                            className="size-3.5 shrink-0 text-[var(--tint-text)]"
                            aria-hidden
                          />
                        ) : index < 9 ? (
                          <DropdownMenuShortcut>
                            {modKey}
                            {index + 1}
                          </DropdownMenuShortcut>
                        ) : null}
                      </DropdownMenuItem>
                    );
                  })
                ) : (
                  <div className="p-2 text-subheadline text-label-secondary">
                    {searchTerm.trim()
                      ? m['states.noResults.description']
                      : m['wo.noWorkspace']}
                  </div>
                )}
              </div>
              {loadError && (
                <div className="flex items-center justify-between gap-2 px-2 py-1.5 text-caption-1 text-red-text">
                  <span>{s.errorTitle}</span>
                  <button
                    type="button"
                    onClick={() => void runSearch(searchTerm)}
                    className="font-medium text-[var(--tint-text)] hover:underline"
                  >
                    {s.errorRetry}
                  </button>
                </div>
              )}
              {hasMoreState && nextOffset !== null && (
                <div
                  className="border-t border-separator p-1"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={loadingMore}
                    data-testid="workspace-switcher-more"
                    onClick={() => void loadMore()}
                    className="flex min-h-8 w-full items-center justify-center rounded-md px-2 text-subheadline font-medium text-[var(--tint-text)] hover:bg-fill-tertiary disabled:opacity-50"
                  >
                    {loadingMore
                      ? m['registration.loading']
                      : m['reports.drilldown.nextPage']}
                  </button>
                </div>
              )}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
