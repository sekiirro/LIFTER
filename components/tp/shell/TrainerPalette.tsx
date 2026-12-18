'use client';

/*
 * Trainer command palette (T11-3, ⌘K / Ctrl-K). Groups: recent clients, client search (server,
 * directory v2 search tokens, debounced), go to pages, switch workspace. Only navigation: the
 * palette never mutates data. In the showcase it searches the injected synthetic clients.
 */
import { Command } from 'cmdk';
import {
  ArrowUpRight,
  Building2,
  Keyboard,
  Settings2,
  Clock,
  CornerDownLeft,
  Search,
  UserRound,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type RefObject } from 'react';
import { Dialog, DialogContent, DialogTitle } from '../../ds/Overlays';
import { useShellCopy } from '../../shell/wo/hooks';
import type { WorkspaceOption } from '../../shell/wo/types';
import {
  searchTrainerClientsAction,
  type PaletteClient,
} from '../../../app/(app)/trainer-actions';
import { tpCopy } from '../../../lib/trainer-portal/copy';
import { shortcutCopy } from '../../../lib/trainer-portal/shortcuts';
import type { RecentClient } from '../../../lib/trainer-portal/model';
import {
  TP_GROUPS,
  tpClientHref,
  tpHref,
} from '../../../lib/trainer-portal/navigation';
import { useRecentClients } from '../../../lib/trainer-portal/hooks';
import { useTpPreview, useTpPreviewData } from './preview';

const paletteCopy = {
  en: {
    placeholder: 'Search clients or jump to a page',
    recent: 'Recent clients',
    clients: 'Clients',
    pages: 'Go to',
    more: 'More',
    workspaces: 'Switch workspace',
    searching: 'Searching…',
    empty: 'No matches.',
    error: 'Client search didn’t load. Pages still work.',
    mine: 'Mine',
    current: 'Current',
    open: 'Open',
    navigate: 'Move',
    close: 'Close',
  },
  ar: {
    placeholder: 'دوّر على عميل أو روح لصفحة',
    recent: 'آخر عملاء فتحتهم',
    clients: 'العملاء',
    pages: 'روح لـ',
    more: 'كمان',
    workspaces: 'غيّر مساحة العمل',
    searching: 'بندوّر…',
    empty: 'مفيش نتايج.',
    error: 'البحث عن العملاء ماشتغلش. الصفحات شغالة عادي.',
    mine: 'عميلي',
    current: 'الحالية',
    open: 'افتح',
    navigate: 'اتنقّل',
    close: 'اقفل',
  },
} as const;

const normalize = (value: string) => value.trim().toLocaleLowerCase();

export function TrainerPalette({
  open,
  onOpenChange,
  userId,
  workspaceId,
  workspaces,
  onWorkspace,
  returnFocusRef,
  settingsHref = null,
  onShortcuts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  userId?: string;
  workspaceId?: string;
  workspaces: readonly WorkspaceOption[];
  onWorkspace: (id: string) => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
  /** TP-PO-1 R6/R7: Settings page and the keyboard shortcut sheet. */
  settingsHref?: string | null;
  onShortcuts?: () => void;
}) {
  const { locale, dir } = useShellCopy();
  const t = tpCopy(locale);
  const c = paletteCopy[locale === 'ar' ? 'ar' : 'en'];
  const preview = useTpPreview();
  const previewData = useTpPreviewData();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [liveSearch, setSearch] = useState<
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ok'; clients: PaletteClient[] }
  >({ status: 'idle' });

  const storedRecent = useRecentClients(userId, workspaceId ?? '');
  const recent: RecentClient[] = preview
    ? (previewData?.clients ?? []).slice(0, 4)
    : storedRecent;
  const close = (next: boolean) => {
    if (!next) {
      setQuery('');
      setSearch({ status: 'idle' });
    }
    onOpenChange(next);
  };

  // Debounced server search (2+ characters). Latest request wins; state changes only in callbacks.
  const trimmed = query.trim();
  const searchable = open && trimmed.length >= 2 && Boolean(workspaceId);
  useEffect(() => {
    if (!searchable || preview || !workspaceId) return;
    let live = true;
    const timer = window.setTimeout(() => {
      setSearch({ status: 'loading' });
      searchTrainerClientsAction(workspaceId, trimmed)
        .then((result) => {
          if (!live) return;
          setSearch(
            result.status === 'ok'
              ? { status: 'ok', clients: result.clients }
              : { status: 'error' },
          );
        })
        .catch(() => live && setSearch({ status: 'error' }));
    }, 220);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [searchable, trimmed, preview, workspaceId]);
  const search: typeof liveSearch = !searchable
    ? { status: 'idle' }
    : preview
      ? {
          status: 'ok',
          clients: (previewData?.clients ?? [])
            .filter((client) =>
              normalize(client.name).includes(normalize(trimmed)),
            )
            .slice(0, 8),
        }
      : liveSearch;

  const needle = normalize(query);
  const pages = useMemo(
    () =>
      TP_GROUPS.flatMap((group) => group.items).filter(
        (key) => !needle || normalize(t[key]).includes(needle),
      ),
    [needle, t],
  );
  const recentShown = needle
    ? recent.filter((client) => normalize(client.name).includes(needle))
    : recent;
  const sc = shortcutCopy(locale);
  const extras = [
    ...(settingsHref
      ? [{ id: 'settings', label: t.settings, run: () => go(settingsHref) }]
      : []),
    ...(onShortcuts
      ? [
          {
            id: 'shortcuts',
            label: sc.title,
            run: () => {
              close(false);
              onShortcuts();
            },
          },
        ]
      : []),
  ].filter((entry) => !needle || normalize(entry.label).includes(needle));
  const otherWorkspaces = workspaces.filter(
    (entry) =>
      entry.id !== workspaceId &&
      (!needle || normalize(entry.label).includes(needle)),
  );
  const searchClients =
    search.status === 'ok'
      ? search.clients.filter(
          (client) => !recentShown.some((entry) => entry.id === client.id),
        )
      : [];
  const nothing =
    !recentShown.length &&
    !pages.length &&
    !extras.length &&
    !otherWorkspaces.length &&
    !searchClients.length &&
    search.status !== 'loading';

  const go = (href: string) => {
    close(false);
    router.push(href);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        dir={dir}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          if (returnFocusRef?.current) {
            event.preventDefault();
            returnFocusRef.current.focus();
          }
        }}
        className="tp-palette top-[12vh] w-[min(94vw,40rem)] translate-y-0 overflow-hidden p-0 max-sm:top-3"
      >
        <DialogTitle className="sr-only">{t.search}</DialogTitle>
        <Command shouldFilter={false} loop label={t.search} className="grid">
          <div className="tp-palette-input">
            <Search
              size={18}
              aria-hidden
              className="shrink-0 text-label-secondary"
            />
            <Command.Input
              value={query}
              onValueChange={setQuery}
              placeholder={c.placeholder}
              className="min-w-0 flex-1 bg-transparent text-body text-label outline-none placeholder:text-label-tertiary"
            />
          </div>
          <Command.List className="tp-palette-list">
            {nothing ? (
              <p className="m-0 px-4 py-8 text-center text-subheadline text-label-secondary">
                {c.empty}
              </p>
            ) : null}

            {recentShown.length ? (
              <Command.Group heading={c.recent}>
                {recentShown.map((client) => (
                  <Command.Item
                    key={`r-${client.id}`}
                    value={`r-${client.id}`}
                    onSelect={() =>
                      go(tpClientHref(client.id, workspaceId, preview))
                    }
                    className="tp-palette-item"
                  >
                    <Clock
                      size={16}
                      aria-hidden
                      className="text-label-secondary"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {client.name}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            ) : null}

            {search.status === 'loading' ? (
              <Command.Loading>
                <p
                  className="m-0 px-4 py-2 text-footnote text-label-secondary"
                  role="status"
                >
                  {c.searching}
                </p>
              </Command.Loading>
            ) : null}
            {search.status === 'error' ? (
              <p
                className="m-0 px-4 py-2 text-footnote text-label-secondary"
                role="status"
              >
                {c.error}
              </p>
            ) : null}
            {searchClients.length ? (
              <Command.Group heading={c.clients}>
                {searchClients.map((client) => (
                  <Command.Item
                    key={`c-${client.id}`}
                    value={`c-${client.id}`}
                    onSelect={() =>
                      go(tpClientHref(client.id, workspaceId, preview))
                    }
                    className="tp-palette-item"
                  >
                    <UserRound
                      size={16}
                      aria-hidden
                      className="text-label-secondary"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {client.name}
                    </span>
                    {client.mine ? (
                      <span className="tp-pill">{c.mine}</span>
                    ) : null}
                  </Command.Item>
                ))}
              </Command.Group>
            ) : null}

            {pages.length ? (
              <Command.Group heading={c.pages}>
                {pages.map((key) => (
                  <Command.Item
                    key={`p-${key}`}
                    value={`p-${key}`}
                    onSelect={() => go(tpHref(key, workspaceId, preview))}
                    className="tp-palette-item"
                  >
                    <ArrowUpRight
                      size={16}
                      aria-hidden
                      className="text-label-secondary rtl:-scale-x-100"
                    />
                    <span className="min-w-0 flex-1 truncate">{t[key]}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            ) : null}

            {extras.length ? (
              <Command.Group heading={c.more}>
                {extras.map((entry) => (
                  <Command.Item
                    key={`x-${entry.id}`}
                    value={`x-${entry.id}`}
                    onSelect={entry.run}
                    className="tp-palette-item"
                  >
                    {entry.id === 'settings' ? (
                      <Settings2
                        size={16}
                        aria-hidden
                        className="text-label-secondary"
                      />
                    ) : (
                      <Keyboard
                        size={16}
                        aria-hidden
                        className="text-label-secondary"
                      />
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {entry.label}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            ) : null}

            {otherWorkspaces.length ? (
              <Command.Group heading={c.workspaces}>
                {otherWorkspaces.map((entry) => (
                  <Command.Item
                    key={`w-${entry.id}`}
                    value={`w-${entry.id}`}
                    onSelect={() => {
                      close(false);
                      onWorkspace(entry.id);
                    }}
                    className="tp-palette-item"
                  >
                    <Building2
                      size={16}
                      aria-hidden
                      className="text-label-secondary"
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {entry.label}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            ) : null}
          </Command.List>
          <div className="tp-palette-foot" aria-hidden>
            <span>
              <kbd className="tp-kbd">↑↓</kbd> {c.navigate}
            </span>
            <span>
              <kbd className="tp-kbd">
                <CornerDownLeft size={11} />
              </kbd>{' '}
              {c.open}
            </span>
            <span>
              <kbd className="tp-kbd">Esc</kbd> {c.close}
            </span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
