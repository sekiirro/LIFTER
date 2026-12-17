'use client';

/*
 * Global search palette. 21st.dev search "command palette" (record: evidence/P01/palette-21st-search.*)
 * -> rafa-porto Command Palette (id 2075, Raycast-inspired: pages, content, actions), source in
 * ~/.lifter/p9/s91/src/rafa-porto__command-palette. Structure/motion kept: centred modal with
 * spring-in, search row, category chips, Recent + grouped results, selected-row highlight,
 * footer key hints, Cmd/Ctrl+K toggle, arrows/Enter/Esc. Deltas in DELTAS.md (palette).
 */
import { AnimatePresence, motion } from 'framer-motion';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Clock,
  Command as CommandIcon,
  CornerDownLeft,
  FilePlus2,
  Link2,
  Search,
  User,
  X,
  Zap,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type RefObject,
} from 'react';
import {
  resolvePaletteRecentClientsAction,
  searchClientsForPaletteAction,
  type PaletteClient,
} from '../../../app/(app)/shell-actions';
import { cn } from '../../../lib/utils';
import { Bidi } from '../../ui/Bidi';
import {
  flattenOwnerSidebarLinks,
  ownerSidebarGroups,
} from '../owner-navigation';
import { useReducedMotionPref, useShellCopy } from './hooks';
import {
  readScopedRecents,
  writeScopedRecent,
  type StoredRecent,
} from './palette-recents';

type Group = 'clients' | 'pages' | 'actions';
type Entry = {
  id: string;
  group: Group;
  title: string;
  hint?: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
  keywords: string;
  clientId?: string;
};

export function CommandPalette({
  open,
  seed,
  userId,
  actorRole = 'workspace_owner',
  workspaceId,
  returnFocusRef,
  onOpenChange,
}: {
  open: boolean;
  seed?: string;
  userId?: string;
  actorRole?: 'platform_owner' | 'workspace_owner';
  workspaceId?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  onOpenChange: (open: boolean) => void;
}) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const router = useRouter();
  const { m, s, locale, dir } = useShellCopy();
  const reduced = useReducedMotionPref();
  const listId = useId();
  const input = useRef<HTMLInputElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const [term, setTerm] = useState('');
  const [category, setCategory] = useState<Group | 'all'>('all');
  const [selected, setSelected] = useState(0);
  const [clients, setClients] = useState<PaletteClient[]>([]);
  const [clientState, setClientState] = useState<'idle' | 'loading' | 'error'>(
    'idle',
  );
  const [storedRecents, setStoredRecents] = useState<StoredRecent[]>([]);
  const [verifiedRecentClients, setVerifiedRecentClients] = useState<
    Record<string, string>
  >({});

  const staticEntries = useMemo<Entry[]>(() => {
    const links = ownerSidebarGroups(actorRole, workspaceId).flatMap((group) =>
      flattenOwnerSidebarLinks(group.links),
    );
    const pages: Entry[] = links.map((link) => ({
      id: `page:${link.id}`,
      group: 'pages',
      title: m[link.label],
      href: link.href ?? '/',
      icon: ArrowRight,
      keywords: `${m[link.label]} ${link.id}`.toLocaleLowerCase(locale),
    }));
    const withWorkspace = (path: string) =>
      workspaceId
        ? `${path}?workspace=${encodeURIComponent(workspaceId)}`
        : path;
    const actions: Entry[] = [
      {
        id: 'action:add-client',
        group: 'actions',
        title: s.searchActionAddClient,
        href: withWorkspace('/clients/add'),
        icon: FilePlus2,
        keywords: s.searchActionAddClient.toLocaleLowerCase(locale),
      },
      {
        id: 'action:registration-link',
        group: 'actions',
        title: s.searchActionCreateLink,
        href: withWorkspace('/registration-links'),
        icon: Link2,
        keywords: s.searchActionCreateLink.toLocaleLowerCase(locale),
      },
      {
        id: 'action:priority',
        group: 'actions',
        title: s.searchActionOpenPriority,
        href: withWorkspace('/priority'),
        icon: Zap,
        keywords: s.searchActionOpenPriority.toLocaleLowerCase(locale),
      },
    ];
    return [...actions, ...pages];
  }, [actorRole, workspaceId, m, s, locale]);

  const clientEntries = useMemo<Entry[]>(
    () =>
      clients.map((client) => ({
        id: `client:${client.clientId}`,
        group: 'clients',
        title: client.name,
        href: `/clients/${client.clientId}${workspaceId ? `?workspace=${encodeURIComponent(workspaceId)}` : ''}`,
        icon: User,
        keywords: client.name.toLocaleLowerCase(locale),
        clientId: client.clientId,
      })),
    [clients, workspaceId, locale],
  );

  // Resolve stored canonical recent IDs against current localized static entries + server-verified clients.
  const recent = useMemo<Entry[]>(() => {
    const staticById = new Map(staticEntries.map((entry) => [entry.id, entry]));
    const resolved: Entry[] = [];
    for (const item of storedRecents) {
      if (item.group === 'clients') {
        if (!workspaceId || item.workspaceId !== workspaceId) continue;
        const verifiedName = verifiedRecentClients[item.clientId];
        if (!verifiedName) continue;
        resolved.push({
          id: item.id,
          group: 'clients',
          title: verifiedName,
          href: `/clients/${item.clientId}?workspace=${encodeURIComponent(workspaceId)}`,
          icon: User,
          keywords: verifiedName.toLocaleLowerCase(locale),
          clientId: item.clientId,
        });
      } else {
        const entry = staticById.get(item.id);
        if (entry) resolved.push(entry);
      }
    }
    return resolved;
  }, [
    storedRecents,
    staticEntries,
    verifiedRecentClients,
    workspaceId,
    locale,
  ]);

  const needle = term.trim().toLocaleLowerCase(locale);
  const matches = useCallback(
    (entry: Entry) =>
      (category === 'all' || entry.group === category) &&
      (needle === '' || entry.keywords.includes(needle)),
    [category, needle],
  );

  const sections = useMemo(() => {
    const result: { key: string; label: string; items: Entry[] }[] = [];
    if (needle === '' && category === 'all' && recent.length)
      result.push({ key: 'recent', label: s.searchRecent, items: recent });
    const add = (key: Group, label: string, items: Entry[]) => {
      const filtered = items.filter(matches);
      if (filtered.length) result.push({ key, label, items: filtered });
    };
    add('clients', s.searchGroupClients, clientEntries);
    add(
      'actions',
      s.searchGroupActions,
      staticEntries.filter((e) => e.group === 'actions'),
    );
    add(
      'pages',
      s.searchGroupPages,
      staticEntries.filter((e) => e.group === 'pages'),
    );
    return result;
  }, [needle, category, recent, matches, clientEntries, staticEntries, s]);

  const flat = useMemo(
    () => sections.flatMap((section) => section.items),
    [sections],
  );
  const safeSelected = Math.min(selected, Math.max(flat.length - 1, 0));

  // Clear recents in memory whenever identity or workspace changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStoredRecents([]);
    setVerifiedRecentClients({});
  }, [userId, workspaceId]);

  // Reset on open; seed text arrives from the dock; revalidate stored client IDs server-side.
  useEffect(() => {
    if (!open) return;
    const loaded = readScopedRecents(userId, workspaceId);
    /* eslint-disable react-hooks/set-state-in-effect */
    setTerm(seed ?? '');
    setCategory('all');
    setSelected(0);
    setClients([]);
    setClientState('idle');
    setStoredRecents(loaded);
    setVerifiedRecentClients({});
    /* eslint-enable react-hooks/set-state-in-effect */
    requestAnimationFrame(() => input.current?.focus());

    const clientIds = loaded
      .filter(
        (item): item is Extract<StoredRecent, { group: 'clients' }> =>
          item.group === 'clients',
      )
      .map((item) => item.clientId);
    if (!workspaceId || clientIds.length === 0) return;

    let cancelled = false;
    void resolvePaletteRecentClientsAction(workspaceId, clientIds)
      .then((result) => {
        if (cancelled || result.status !== 'ok') return;
        const map: Record<string, string> = {};
        for (const client of result.clients) {
          map[client.clientId] = client.name;
        }
        setVerifiedRecentClients(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, seed, userId, workspaceId]);

  // Client search (debounced, authorization-walled server action).
  useEffect(() => {
    if (!open || !workspaceId) return;
    const value = term.trim();
    if (value.length < 2) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setClients([]);
      setClientState('idle');
      return;
    }
    let cancelled = false;
    setClientState('loading');
    const timer = window.setTimeout(async () => {
      try {
        const result = await searchClientsForPaletteAction(workspaceId, value);
        if (cancelled) return;
        if (result.status === 'ok') {
          setClients(result.clients);
          setClientState('idle');
        } else setClientState('error');
      } catch {
        if (!cancelled) setClientState('error');
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term, open, workspaceId]);

  const choose = useCallback(
    (entry: Entry) => {
      if (userId && workspaceId) {
        if (entry.group === 'clients' && entry.clientId) {
          writeScopedRecent(userId, workspaceId, {
            id: entry.id,
            group: 'clients',
            clientId: entry.clientId,
            workspaceId,
          });
        } else if (entry.group === 'pages' || entry.group === 'actions') {
          writeScopedRecent(userId, workspaceId, {
            id: entry.id,
            group: entry.group,
          });
        }
      }
      onOpenChange(false);
      router.push(entry.href);
    },
    [onOpenChange, router, userId, workspaceId],
  );

  // Focus trap, scroll lock, background inert, and keyboard handling.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const shell = document.querySelector<HTMLElement>('[data-owner-shell]');
    if (shell) shell.inert = true;

    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inComboboxOrOption =
        target === input.current || target?.getAttribute('role') === 'option';

      if (event.key === 'Escape') {
        event.preventDefault();
        onOpenChange(false);
      } else if (event.key === 'ArrowDown' && inComboboxOrOption) {
        event.preventDefault();
        setSelected((value) =>
          Math.min(value + 1, Math.max(flat.length - 1, 0)),
        );
      } else if (event.key === 'ArrowUp' && inComboboxOrOption) {
        event.preventDefault();
        setSelected((value) => Math.max(value - 1, 0));
      } else if (event.key === 'Enter' && inComboboxOrOption) {
        const entry = flat[safeSelected];
        if (entry) {
          event.preventDefault();
          choose(entry);
        }
      } else if (event.key === 'Tab') {
        const focusable = panel.current?.querySelectorAll<HTMLElement>(
          'input, button:not([disabled])',
        );
        if (!focusable?.length) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      if (shell) shell.inert = false;
    };
  }, [open, flat, safeSelected, choose, onOpenChange]);

  useEffect(() => {
    if (!open) return;
    document
      .getElementById(`${listId}-${safeSelected}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [open, safeSelected, listId]);

  // Restore focus to the stable invoking control on close.
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      opener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    } else if (wasOpen.current) {
      wasOpen.current = false;
      const restore = () => {
        const target =
          opener.current && opener.current.isConnected
            ? opener.current
            : (returnFocusRef?.current ??
              document.querySelector<HTMLElement>(
                '[data-shell-control="search"] button',
              ));
        target?.focus?.();
      };
      requestAnimationFrame(() => {
        restore();
        window.setTimeout(restore, 60);
      });
    }
  }, [open, returnFocusRef]);

  const categories: { id: Group | 'all'; label: string }[] = [
    { id: 'all', label: s.searchCategoryAll },
    { id: 'clients', label: s.searchGroupClients },
    { id: 'pages', label: s.searchGroupPages },
    { id: 'actions', label: s.searchGroupActions },
  ];

  let index = -1;
  const dialog = (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="fixed inset-0 z-[80] flex items-start justify-center bg-overlay px-3 pt-[12dvh]"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.2 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onOpenChange(false);
          }}
        >
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={s.searchTitle}
            dir={dir}
            className="relative flex max-h-[min(70dvh,560px)] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-grouped-secondary text-label shadow-sheet continuous"
            initial={reduced ? false : { opacity: 0, scale: 0.9, y: -20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: -20 }}
            transition={
              reduced
                ? { duration: 0 }
                : { type: 'spring', damping: 25, stiffness: 300 }
            }
          >
            <div className="flex items-center gap-2 border-b border-separator px-4 transition-colors duration-150 focus-within:border-tint">
              <Search
                className="size-4 shrink-0 text-label-secondary"
                aria-hidden
              />
              <input
                ref={input}
                role="combobox"
                aria-label={s.searchTitle}
                aria-expanded={flat.length > 0}
                aria-controls={flat.length > 0 ? listId : undefined}
                aria-activedescendant={
                  flat.length > 0 ? `${listId}-${safeSelected}` : undefined
                }
                aria-autocomplete="list"
                maxLength={100}
                value={term}
                onChange={(event) => {
                  setTerm(event.target.value);
                  setSelected(0);
                }}
                placeholder={s.searchPlaceholder}
                className="h-12 min-w-0 flex-1 truncate bg-transparent px-2 text-body text-label placeholder:text-label-secondary outline-none! focus-visible:outline-none!"
              />
              {term.length > 0 ? (
                <button
                  type="button"
                  aria-label={s.searchClear}
                  onClick={() => {
                    setTerm('');
                    setSelected(0);
                    input.current?.focus();
                  }}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-label-secondary transition-colors hover:bg-fill-tertiary hover:text-label focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tint [@media(pointer:coarse)]:size-11"
                >
                  <X className="size-4" aria-hidden />
                </button>
              ) : null}
            </div>

            <div
              role="group"
              aria-label={s.searchTitle}
              className="flex items-center gap-2 overflow-x-auto border-b border-separator px-4 py-2 [scrollbar-width:none]"
            >
              {categories.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={category === entry.id}
                  onClick={() => {
                    setCategory(entry.id);
                    setSelected(0);
                    input.current?.focus();
                  }}
                  className={cn(
                    'shrink-0 rounded-full px-3 py-1 text-footnote font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint [@media(pointer:coarse)]:min-h-11',
                    category === entry.id
                      ? 'bg-tint-fill text-on-tint'
                      : 'bg-fill-tertiary text-label-secondary hover:bg-fill-secondary',
                  )}
                >
                  {entry.label}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto py-2">
              {flat.length > 0 ? (
                <div id={listId} role="listbox" aria-label={s.searchTitle}>
                  {sections.map((section) => (
                    <div
                      key={section.key}
                      role="group"
                      aria-label={section.label}
                      className="px-2 py-1"
                    >
                      <div className="flex items-center gap-2 px-2 pb-1 text-caption-1 text-label-secondary">
                        {section.key === 'recent' ? (
                          <Clock className="size-3" aria-hidden />
                        ) : null}
                        <span className="font-semibold">{section.label}</span>
                        <span>{section.items.length}</span>
                      </div>
                      {section.items.map((entry) => {
                        index += 1;
                        const position = index;
                        const active = position === safeSelected;
                        const Icon = entry.icon;
                        return (
                          <div
                            key={`${section.key}:${entry.id}`}
                            id={`${listId}-${position}`}
                            role="option"
                            aria-selected={active}
                            tabIndex={-1}
                            onMouseMove={() => setSelected(position)}
                            onClick={() => choose(entry)}
                            className={cn(
                              'flex min-h-[var(--control-xl)] cursor-default items-center justify-between gap-3 rounded-lg px-2.5 transition-colors',
                              active
                                ? 'bg-tint-fill text-on-tint'
                                : 'text-label',
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={cn(
                                  'flex size-6 shrink-0 items-center justify-center rounded-md',
                                  active ? 'bg-on-tint/20' : 'bg-fill-tertiary',
                                )}
                              >
                                <Icon className="size-3.5" aria-hidden />
                              </span>
                              <span className="truncate text-subheadline font-medium">
                                <Bidi>{entry.title}</Bidi>
                              </span>
                            </span>
                            {active ? (
                              <CornerDownLeft
                                className="size-3.5 shrink-0 rtl:-scale-x-100"
                                aria-hidden
                              />
                            ) : (
                              <span
                                className={cn(
                                  'shrink-0 text-caption-1 text-label-secondary',
                                )}
                              >
                                {entry.group === 'clients'
                                  ? s.searchGroupClients
                                  : entry.group === 'actions'
                                    ? s.searchGroupActions
                                    : s.searchGroupPages}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ) : null}

              <div role="status" aria-live="polite">
                {clientState === 'loading' ? (
                  <p className="m-0 px-4 py-2 text-footnote text-label-secondary">
                    {s.searchLoading}
                  </p>
                ) : null}
              </div>
              {clientState === 'error' ? (
                <p
                  role="alert"
                  className="m-0 px-4 py-2 text-footnote text-red-text"
                >
                  {s.searchClientsError}
                </p>
              ) : null}
              {flat.length === 0 && clientState !== 'loading' ? (
                <div className="mx-2 my-8 flex max-w-full flex-col items-center px-2 text-center">
                  <Search
                    className="mb-2 size-5 text-label-secondary"
                    aria-hidden
                  />
                  <p className="m-0 max-w-full break-words text-subheadline font-medium [overflow-wrap:anywhere]">
                    {needle
                      ? s.searchEmpty.replace('{query}', term.trim())
                      : s.searchIdle}
                  </p>
                  {needle ? (
                    <p className="m-0 mt-1 text-footnote text-label-secondary">
                      {s.searchEmptyHint}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-between border-t border-separator px-3 py-2 text-caption-1 text-label-secondary">
              <span className="flex items-center gap-1" dir="ltr" aria-hidden>
                <CommandIcon className="size-3.5" />
                <span>+</span>
                <kbd className="rounded bg-fill-quaternary px-1.5 py-0.5">
                  K
                </kbd>
              </span>
              <span className="flex items-center gap-2" aria-hidden>
                <span>{s.searchHintNavigate}</span>
                <kbd className="rounded bg-fill-quaternary px-1.5 py-0.5">
                  ↑
                </kbd>
                <kbd className="rounded bg-fill-quaternary px-1.5 py-0.5">
                  ↓
                </kbd>
                <span className="mx-1">|</span>
                <span>{s.searchHintOpen}</span>
                <kbd className="rounded bg-fill-quaternary px-1.5 py-0.5">
                  ↵
                </kbd>
              </span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  if (!mounted) return null;
  return createPortal(dialog, document.body);
}
