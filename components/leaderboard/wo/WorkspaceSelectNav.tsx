'use client';

/*
 * Workspace chooser using the 21st.dev Radix Dropdown Menu (@skyleen77/components/radix-dropdown-menu).
 * Navigates with ?workspace= and includes inline search when the workspace list is long.
 */
import { useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Building2, Check, ChevronDown, Search } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { formatNumber } from '../../../lib/i18n/format';
import { fillTemplate } from '../../../lib/leaderboard/wo-view';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../ui/radix-dropdown-menu';

const SEARCH_THRESHOLD = 8;
const MAX_VISIBLE_OPTIONS = 50;

export function WorkspaceSelectNav({
  workspaces,
  selectedId,
  label,
  searchPlaceholder,
  showingCountTemplate,
  noMatchesLabel,
  locale = 'en',
  dir,
  disabled = false,
  basePath,
}: {
  workspaces: readonly { id: string; name: string }[];
  selectedId: string;
  label: string;
  closeLabel?: string;
  searchPlaceholder?: string;
  showingCountTemplate?: string;
  noMatchesLabel?: string;
  locale?: Locale;
  dir: 'ltr' | 'rtl';
  disabled?: boolean;
  basePath?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const targetPath = basePath ?? pathname;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const selected = workspaces.find((w) => w.id === selectedId);
  const isLong = workspaces.length > SEARCH_THRESHOLD;

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    const list = q
      ? workspaces.filter((w) => w.name.toLocaleLowerCase().includes(q))
      : workspaces;
    return list.slice(0, MAX_VISIBLE_OPTIONS);
  }, [workspaces, query]);

  return (
    <DropdownMenu
      dir={dir}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <DropdownMenuTrigger asChild disabled={disabled}>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`${label}: ${selected?.name ?? ''}`}
          disabled={disabled}
          className="inline-flex h-9 min-w-[12rem] max-w-[18rem] items-center justify-between gap-2 rounded-lg border border-[var(--separator)] bg-[var(--bg-grouped-secondary)] px-3 text-sm font-medium text-[var(--label)] transition-colors hover:bg-[var(--fill-tertiary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:pointer-events-none disabled:opacity-50"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Building2
              className="size-4 shrink-0 text-[var(--label-2)]"
              aria-hidden
            />
            <span className="truncate">
              <bdi>{selected?.name ?? label}</bdi>
            </span>
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-[var(--label-2)]"
            aria-hidden
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={dir === 'rtl' ? 'start' : 'end'}
        className="w-72"
        onEscapeKeyDown={() => {
          setOpen(false);
          queueMicrotask(() => triggerRef.current?.focus());
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
      >
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        {isLong ? (
          <div className="px-1.5 pb-1.5">
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--separator)] bg-[var(--fill-quaternary)] px-2.5 py-1.5">
              <Search
                className="size-3.5 shrink-0 text-[var(--label-2)]"
                aria-hidden
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder={
                  searchPlaceholder ??
                  (locale === 'ar'
                    ? 'ابحث عن مساحة عمل...'
                    : 'Search workspaces...')
                }
                className="w-full bg-transparent text-xs text-[var(--label)] placeholder:text-[var(--label-2)] focus:outline-none"
              />
            </div>
          </div>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuGroup className="max-h-64 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-[var(--label-2)]">
              {noMatchesLabel ??
                (locale === 'ar' ? 'مفيش نتائج' : 'No matching workspaces')}
            </div>
          ) : (
            filtered.map((w) => {
              const isSelected = w.id === selectedId;
              return (
                <DropdownMenuItem
                  key={w.id}
                  onSelect={() => {
                    setOpen(false);
                    router.push(
                      `${targetPath}?workspace=${encodeURIComponent(w.id)}`,
                    );
                  }}
                >
                  <Check
                    className={`size-4 shrink-0 ${isSelected ? 'text-[var(--tint-text)] opacity-100' : 'opacity-0'}`}
                    aria-hidden
                  />
                  <span className="truncate font-medium">
                    <bdi>{w.name}</bdi>
                  </span>
                </DropdownMenuItem>
              );
            })
          )}
        </DropdownMenuGroup>
        {showingCountTemplate && workspaces.length > MAX_VISIBLE_OPTIONS ? (
          <>
            <DropdownMenuSeparator />
            <div className="px-2.5 py-1 text-xs text-[var(--label-2)]">
              {fillTemplate(showingCountTemplate, {
                shown: formatNumber(filtered.length, locale),
                total: formatNumber(workspaces.length, locale),
              })}
            </div>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
