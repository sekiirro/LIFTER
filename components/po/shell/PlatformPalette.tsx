'use client';

/*
 * Platform Owner search (P11-1). One field for PO pages, workspaces (server search over every
 * workspace), clients of the workspace in scope, and the common "new …" actions. Results only
 * navigate; nothing here changes data. Workspace search is PO-checked on the server
 * (searchWorkspacesAction); client search is limited to the scoped workspace
 * (searchClientsForPaletteAction). Showcase mode searches the synthetic workspace list only.
 */
import {
  ArrowRight,
  Building2,
  Clock,
  Layers,
  Map as MapIcon,
  Megaphone,
  Search,
  User,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { searchClientsForPaletteAction } from '../../../app/(app)/shell-actions';
import { searchWorkspacesAction } from '../../../app/(app)/(gated)/team/po-actions';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import {
  PO_GROUPS,
  type PoDestination,
} from '../../../lib/platform-owner/navigation';
import { useShellCopy } from '../../shell/wo/hooks';
import type { WorkspaceOption } from '../../shell/wo/types';
import { usePrefersReducedMotion } from '../../cp/core/usePrefersReducedMotion';
import './po-palette.css';

type Group = 'recent' | 'actions' | 'pages' | 'workspaces' | 'clients';
type Entry = {
  id: string;
  group: Group;
  title: string;
  detail?: string;
  href: string;
  icon: LucideIcon;
};

const RECENT_KEY = 'lifter.po.palette.recent.v1';
const RECENT_MAX = 5;
const MIN_TERM = 2;

function readRecent(): Entry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(list)) return [];
    // Only pages and actions are remembered: no workspace or client names are kept in the browser.
    return list
      .filter(
        (e): e is { id: string; href: string } =>
          typeof e === 'object' &&
          e !== null &&
          typeof e.id === 'string' &&
          typeof e.href === 'string',
      )
      .slice(0, RECENT_MAX)
      .map((e) => ({
        id: e.id,
        href: e.href,
        group: 'recent',
        title: '',
        icon: Clock,
      }));
  } catch {
    return [];
  }
}

function rememberRecent(entry: Entry) {
  if (entry.group !== 'pages' && entry.group !== 'actions') return;
  try {
    const kept = readRecent().filter((e) => e.id !== entry.id);
    const next = [
      { id: entry.id, href: entry.href },
      ...kept.map((e) => ({ id: e.id, href: e.href })),
    ];
    window.localStorage.setItem(
      RECENT_KEY,
      JSON.stringify(next.slice(0, RECENT_MAX)),
    );
  } catch {
    /* storage full or blocked: recents are a convenience only */
  }
}

export function PlatformPalette({
  open,
  onOpenChange,
  href,
  scope,
  workspaces,
  preview,
  returnFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The shell's own destination links (keeps scope and showcase rules in one place). */
  href: (key: PoDestination) => string;
  /** The workspace currently in scope, if any. */
  scope: WorkspaceOption | undefined;
  /** Showcase: the synthetic workspaces to search. */
  workspaces: readonly WorkspaceOption[];
  preview: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const { locale, dir } = useShellCopy();
  const t = poCopy(locale);
  const router = useRouter();
  const reduced = usePrefersReducedMotion();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState('');
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{
    term: string;
    workspaces: Entry[];
    clients: Entry[];
    failed: boolean;
  } | null>(null);
  const [recentIds, setRecentIds] = useState<Entry[]>([]);

  const needle = term.trim().toLocaleLowerCase(locale);
  const searching = needle.length >= MIN_TERM && found?.term !== needle;

  const pages = useMemo<Entry[]>(
    () =>
      PO_GROUPS.flatMap((group) =>
        group.items.map((key) => ({
          id: `page:${key}`,
          group: 'pages' as const,
          title: t[key],
          detail: t[group.label],
          href: href(key),
          icon: ArrowRight,
        })),
      ),
    [t, href],
  );

  const actions = useMemo<Entry[]>(() => {
    const base = preview ? '/showcase/platform' : '';
    const list: Entry[] = [
      {
        id: 'action:new-workspace',
        group: 'actions',
        title: t.actionNewWorkspace,
        href: `${base}/workspaces?new=1`,
        icon: Building2,
      },
      {
        id: 'action:new-staff',
        group: 'actions',
        title: t.actionNewStaff,
        href: `${base}/team?new=1`,
        icon: UserPlus,
      },
      {
        id: 'action:new-release',
        group: 'actions',
        title: t.actionNewRelease,
        href: href('releases'),
        icon: Megaphone,
      },
      {
        id: 'action:new-tour',
        group: 'actions',
        title: t.actionNewTour,
        href: href('tours'),
        icon: MapIcon,
      },
    ];
    if (scope)
      list.push({
        id: 'action:all',
        group: 'actions',
        title: t.actionAllWorkspaces,
        href: href('overview').split('?')[0] ?? '/',
        icon: Layers,
      });
    return list;
  }, [t, href, preview, scope]);

  // Reset each time it opens; recents come from this browser only.
  useEffect(() => {
    if (!open) return;
    const known = new Map([...actions, ...pages].map((e) => [e.id, e]));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only recents, read when the palette opens
    setRecentIds(
      readRecent()
        .map((r) => known.get(r.id))
        .filter((e): e is Entry => Boolean(e))
        .map((e) => ({ ...e, group: 'recent' as const, icon: Clock })),
    );
    setTerm('');
    setActive(0);
    setFound(null);
    const id = window.requestAnimationFrame(() => input.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open, actions, pages]);

  // Restore focus to the trigger when it closes (not on first render).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    returnFocusRef?.current?.focus?.();
  }, [open, returnFocusRef]);

  // Server search (debounced) for workspaces and the scoped workspace's clients.
  useEffect(() => {
    if (!open || needle.length < MIN_TERM) return;
    let live = true;
    const timer = window.setTimeout(async () => {
      const wsHits: Entry[] = [];
      const clientHits: Entry[] = [];
      let failed = false;
      const wsLink = (id: string) =>
        preview
          ? `/showcase/platform/workspaces/${encodeURIComponent(id)}`
          : `/workspaces/${encodeURIComponent(id)}`;
      if (preview) {
        for (const w of workspaces
          .filter((w) => w.label.toLocaleLowerCase(locale).includes(needle))
          .slice(0, 6))
          wsHits.push({
            id: `ws:${w.id}`,
            group: 'workspaces',
            title: w.label,
            href: wsLink(w.id),
            icon: Building2,
          });
      } else {
        const [ws, cl] = await Promise.all([
          searchWorkspacesAction(needle).catch(() => ({
            status: 'unavailable' as const,
          })),
          scope
            ? searchClientsForPaletteAction(scope.id, needle).catch(() => ({
                status: 'error' as const,
              }))
            : Promise.resolve(null),
        ]);
        if (ws.status === 'ok')
          for (const w of ws.hits.slice(0, 6))
            wsHits.push({
              id: `ws:${w.id}`,
              group: 'workspaces',
              title: w.name,
              href: wsLink(w.id),
              icon: Building2,
            });
        else failed = true;
        if (cl && cl.status === 'ok' && scope)
          for (const c of cl.clients)
            clientHits.push({
              id: `client:${c.clientId}`,
              group: 'clients',
              title: c.name,
              detail: fill(t.paletteInWorkspace, { name: scope.label }),
              href: `/clients/${encodeURIComponent(c.clientId)}?workspace=${encodeURIComponent(scope.id)}`,
              icon: User,
            });
        else if (cl) failed = true;
      }
      if (live)
        setFound({
          term: needle,
          workspaces: wsHits,
          clients: clientHits,
          failed,
        });
    }, 180);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [open, needle, preview, workspaces, scope, locale, t.paletteInWorkspace]);

  const local = (list: Entry[]) =>
    needle
      ? list.filter((e) =>
          `${e.title} ${e.detail ?? ''}`
            .toLocaleLowerCase(locale)
            .includes(needle),
        )
      : list;

  const sections: { group: Group; label: string; entries: Entry[] }[] = needle
    ? [
        { group: 'actions', label: t.paletteActions, entries: local(actions) },
        {
          group: 'pages',
          label: t.palettePages,
          entries: local(pages).slice(0, 8),
        },
        {
          group: 'workspaces',
          label: t.paletteWorkspaces,
          entries: found?.term === needle ? found.workspaces : [],
        },
        {
          group: 'clients',
          label: t.paletteClients,
          entries: found?.term === needle ? found.clients : [],
        },
      ]
    : [
        { group: 'recent', label: t.paletteRecent, entries: recentIds },
        { group: 'actions', label: t.paletteActions, entries: actions },
        { group: 'pages', label: t.palettePages, entries: pages },
      ];
  const flat = sections.flatMap((s) => s.entries);
  const current = Math.min(active, Math.max(flat.length - 1, 0));
  const optionId = (i: number) => `${listId}-o${i}`;

  const choose = (entry: Entry | undefined) => {
    if (!entry) return;
    rememberRecent(entry);
    onOpenChange(false);
    router.push(entry.href);
  };

  // Keep the active option visible.
  useEffect(() => {
    if (!open) return;
    document
      .getElementById(optionId(current))
      ?.scrollIntoView({ block: 'nearest' });
  });

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onOpenChange(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive(flat.length ? (current + 1) % flat.length : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(flat.length ? (current - 1 + flat.length) % flat.length : 0);
    } else if (e.key === 'Home' && flat.length) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End' && flat.length) {
      e.preventDefault();
      setActive(flat.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(flat[current]);
    } else if (e.key === 'Tab') {
      // The field is the only stop; the list is driven by the arrow keys.
      e.preventDefault();
    }
  };

  const noClientsHint = needle.length >= MIN_TERM && !scope && !preview;
  let index = -1;

  return (
    <div
      className="po-pal-scrim"
      data-reduced={reduced ? '' : undefined}
      onMouseDown={() => onOpenChange(false)}
    >
      <div
        className="po-pal"
        role="dialog"
        aria-modal="true"
        aria-label={t.paletteLabel}
        dir={dir}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="po-pal-field">
          <Search size={18} aria-hidden className="text-label-tertiary" />
          <input
            ref={input}
            className="po-pal-input"
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={flat.length ? optionId(current) : undefined}
            aria-autocomplete="list"
            aria-label={t.paletteLabel}
            placeholder={t.palettePlaceholder}
            value={term}
            enterKeyHint="go"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => {
              setTerm(e.target.value);
              setActive(0);
            }}
          />
          <kbd className="po-pal-kbd">Esc</kbd>
          <button
            type="button"
            className="po-pal-cancel"
            onClick={() => onOpenChange(false)}
          >
            {t.paletteCancel}
          </button>
        </div>

        {/* Options scroll via aria-activedescendant + scrollIntoView (APG
            combobox), so focus stays in the input; mousedown keeps it there. */}
        <div className="po-pal-body" onMouseDown={(e) => e.preventDefault()}>
          <ul
            id={listId}
            role="listbox"
            aria-label={t.paletteLabel}
            className="po-pal-list"
          >
            {sections.map((section) =>
              section.entries.length === 0 ? null : (
                <li key={section.group} role="presentation">
                  <p className="po-pal-heading" role="presentation">
                    {section.label}
                  </p>
                  <ul
                    role="group"
                    aria-label={section.label}
                    className="po-pal-group"
                  >
                    {section.entries.map((entry) => {
                      index += 1;
                      const i = index;
                      const Icon = entry.icon;
                      return (
                        <li
                          key={`${section.group}:${entry.id}`}
                          id={optionId(i)}
                          role="option"
                          aria-selected={i === current}
                          className="po-pal-option"
                          onMouseMove={() => i !== current && setActive(i)}
                          onClick={() => choose(entry)}
                        >
                          <span
                            className="po-pal-icon"
                            aria-hidden
                            data-flip={Icon === ArrowRight ? '' : undefined}
                          >
                            <Icon size={16} />
                          </span>
                          <span className="po-pal-title">{entry.title}</span>
                          {entry.detail ? (
                            <span className="po-pal-detail">
                              {entry.detail}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              ),
            )}
          </ul>

          <div className="po-pal-status" role="status" aria-live="polite">
            {searching ? (
              <p>{t.paletteSearching}</p>
            ) : found?.failed ? (
              <p>{t.paletteSearchFailed}</p>
            ) : needle && flat.length === 0 ? (
              <p>{fill(t.paletteNoResults, { q: term.trim() })}</p>
            ) : null}
            {noClientsHint ? <p>{t.paletteClientsHint}</p> : null}
          </div>
        </div>

        <footer className="po-pal-foot">{t.paletteKeys}</footer>
      </div>
    </div>
  );
}
