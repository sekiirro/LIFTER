'use client';

/**
 * The approved notification panel (BellPanelView, RollingBadge and the platform's own row mapping) on the shell's
 * shared decisions. Every action it offers keeps its meaning. Its look here is scoped in bell.css to this shell;
 * other portals keep theirs.
 */
import { Bell } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { fill } from '../../../lib/platform-owner/copy';
import { waitingSince } from '../../../lib/platform-owner/priority-order';
import { BellPanelView } from '../../priorities/BellPanel';
import {
  reducedMotion,
  RollingBadge,
  badgeText,
  ThemeStyle,
} from '../../priorities/shared';
import { useCompactViewport } from '../../shell/wo/hooks';
import { platformPlan } from './plan';
import { ago } from './shared';
import type { Deck } from './useDeck';
import './bell.css';

/** The latest; Priorities holds them all. */
const SHOWN = 50;

export function DeckBell({
  shell,
  phone = false,
}: {
  shell: Deck;
  phone?: boolean;
}) {
  const { c, locale, byId, inbox, setInbox, refresh } = shell;
  const { bell, tours, hrefOf, itemPlace } = shell.plan ?? platformPlan;
  const wsId = shell.ws?.id;
  const decisions = useMemo(
    () => bell.of(shell.decisions, wsId),
    [bell, shell.decisions, wsId],
  );
  const exact = wsId ? shell.tally?.[wsId] : undefined;
  const unread = exact
    ? exact.unread
    : decisions.length === shell.decisions.length
      ? shell.unread
      : decisions.filter((d) => !d.read).length;
  const mine = useCompactViewport() === phone;
  const trigger = useRef<HTMLButtonElement>(null);
  const [closing, setClosing] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const rows = useMemo(
    () =>
      bell
        .rows(
          decisions.slice(0, SHOWN).map((d) => ({
            ...d,
            workspaceName:
              (d.workspaceId && byId.get(d.workspaceId)?.label) ||
              d.workspaceName,
          })),
          locale,
        )
        .map((row) => {
          /* "2 hr. ago" says more than a full date in a list of the latest, and leaves the name its room. */
          const d = decisions.find((x) => x.eventKey === row.key);
          const since = d && waitingSince(d);
          return since ? { ...row, time: ago(since, locale) } : row;
        })
        .sort((a, b) => b.arrived - a.arrived),
    [bell, decisions, byId, locale],
  );
  /* The panel keeps the height it opened with, so a filter never moves the controls under the pointer. */
  useLayoutEffect(() => {
    const box = document.querySelector<HTMLElement>('.pr.bpanel');
    if (inbox && mine && box)
      box.style.setProperty('--bell-h', `${box.offsetHeight}px`);
  }, [inbox, mine, locale]);
  const copy = useMemo(() => bell.copy(locale), [bell, locale]);
  const close = useCallback(
    (restoreFocus: boolean) => {
      setInbox(false);
      setClosing(true);
      window.clearTimeout(timer.current);
      /* Matches the panel's own exit in priorities.css. */
      timer.current = window.setTimeout(
        () => setClosing(false),
        reducedMotion() ? 0 : window.innerWidth <= 719 ? 220 : 140,
      );
      if (restoreFocus) trigger.current?.focus({ preventScroll: true });
    },
    [setInbox],
  );
  /* Opened, it shows what it has at once and asks for what is new. */
  const showing = inbox && mine;
  const counted = !!shell.tally;
  useEffect(() => {
    /* A portal that counts apart from its items fetches them by itself when the bell opens. */
    if (showing && !counted) void refresh();
  }, [showing, counted, refresh]);
  const open = (query = '') => {
    close(false);
    const all = { ...(bell.all ?? { key: 'priorities' as const }), ws: wsId };
    const to = hrefOf(all);
    shell.visit({
      ...all,
      href: query ? `${to}${to.includes('?') ? '&' : '?'}${query}` : to,
    });
  };
  /* Where an update leads to its own client, check-in or request, it goes there and counts as read. */
  const openRow = (key: string) => {
    const d = bell.direct
      ? decisions.find((x) => x.eventKey === key)
      : undefined;
    if (!d) return open(`item=${encodeURIComponent(key)}`);
    close(false);
    if (!d.read) void shell.markRead([key]);
    shell.visit(itemPlace(d));
  };

  return (
    <>
      <ThemeStyle />
      <span className="pr pr-bell dk-bell">
        <button
          ref={trigger}
          type="button"
          className="dk-icon"
          data-tour={tours.bell}
          data-tip={inbox ? undefined : c.inbox}
          aria-label={
            unread ? fill(c.inboxN, { n: badgeText(unread) }) : c.inbox
          }
          aria-expanded={inbox && mine}
          aria-haspopup="dialog"
          onClick={() => {
            if (inbox) return close(true);
            window.clearTimeout(timer.current);
            setClosing(false);
            setInbox(true);
          }}
        >
          <Bell size={20} aria-hidden />
          {bell.badge === 'count' ? (
            <RollingBadge value={unread} />
          ) : unread ? (
            <span className="dk-dot" aria-hidden />
          ) : null}
        </button>
      </span>
      {mine && (inbox || closing) ? (
        <BellPanelView
          rows={rows}
          status={shell.status}
          stale={shell.stale}
          busy={shell.busy}
          unreadCount={unread}
          lang={locale}
          copy={copy}
          trigger={trigger}
          closing={!inbox}
          onClose={close}
          onOpenRow={(row) => openRow(row.key)}
          onOpenGroup={(group) => open(`group=${encodeURIComponent(group)}`)}
          onOpenAll={() => open()}
          onMarkRead={(key) => void shell.markRead([key])}
          onMarkAllRead={() =>
            void (shell.markAllRead
              ? shell.markAllRead()
              : shell.markRead(decisions.map((d) => d.eventKey)))
          }
          onRetry={() => void refresh()}
          onRefresh={() => void refresh()}
        />
      ) : null}
    </>
  );
}
