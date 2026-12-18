'use client';

/*
 * C12 uvain Notification Panel re-derived for the unified Priorities system (S93-PO-5, W9).
 * Preserves C12 structure, animated spring tab underline (SPRING), row anatomy, row menu and
 * loading/empty/error states while unifying filter set (All / Unread), alert-history disclosure
 * (PD-05), cursor Load More continuation (P08W-02), C16 AlertNotification error state (P08W-12),
 * keyboard Escape + focus restoration (P08W-06), reduced motion (P08W-11) and Apple DS tokens.
 * Delta table: components/shell/wo/DELTAS.md (C12 section).
 */
import * as React from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Bell,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  Mail,
  MoreHorizontal,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react';
import { cn } from '../../../lib/utils';
import { fillTemplate } from '../../../lib/priorities/present';
import { AlertNotification } from '../../ui/AlertNotification';
import { Bidi } from '../../ui/Bidi';
import type { ShellCopy } from './hooks';

const SPRING = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.8,
} as const;
const SOFT = { type: 'spring', stiffness: 300, damping: 30 } as const;

export type NotificationKind =
  'approval' | 'payment' | 'plan' | 'review' | 'replacement' | 'notice';

export type PanelActivity = {
  id: string;
  label: string;
  time: string;
  read: boolean;
};

export type PanelNotification = {
  key: string;
  kind: NotificationKind;
  /** Rendered title/subject (already bidi-safe). */
  message: React.ReactNode;
  /** Secondary kind description. */
  description?: string;
  /** Person or subject the sentence is about, shown as the avatar initials. */
  subject?: string;
  /** Source destination (workspace param included). */
  href?: string | null;
  time: string;
  unread: boolean;
  /** Optional due badge (C33). */
  badge?: React.ReactNode;
  /** F15 alert history stages (PD-05). */
  activities?: PanelActivity[];
};

export type PanelExtraCopy = {
  markAllProgress: string;
  activityShow: string;
  activityHide: string;
  activityTitle: string;
  unloadedUnreadTitle: string;
  unloadedUnreadHint: string;
  loadMore: string;
  loadMoreLoading: string;
};

const KIND_ICON: Record<
  NotificationKind,
  React.ComponentType<{ className?: string }>
> = {
  approval: UserRound,
  payment: Calendar,
  plan: ClipboardList,
  review: CheckCheck,
  replacement: UtensilsCrossed,
  notice: Bell,
};

const KIND_TINT: Record<NotificationKind, string> = {
  approval: 'bg-blue text-on-color',
  payment: 'bg-red text-on-color',
  plan: 'bg-orange text-on-color',
  review: 'bg-green text-on-color',
  replacement: 'bg-orange text-on-color',
  notice: 'bg-gray text-on-color',
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toLocaleUpperCase() ?? '')
    .join('');
}

function Avatar({ item }: { item: PanelNotification }) {
  const Icon = KIND_ICON[item.kind];
  return (
    <span className="relative mt-0.5 block size-8 shrink-0">
      <span
        aria-hidden="true"
        className="grid size-8 place-items-center rounded-full bg-fill-tertiary text-caption-1 font-semibold text-label"
      >
        {item.subject ? (
          <bdi>{initials(item.subject)}</bdi>
        ) : (
          <Icon className="size-4" />
        )}
      </span>
      <span
        aria-hidden="true"
        className={cn(
          'absolute -end-0.5 -bottom-0.5 grid size-4 place-items-center rounded-full ring-2 ring-[var(--bg-grouped-secondary)]',
          KIND_TINT[item.kind],
        )}
      >
        <Icon className="size-2.5" />
      </span>
    </span>
  );
}

const MENU_GAP = 6;

function RowMenu({
  item,
  copy,
  dir,
  busy,
  reduced,
  willExitTab,
  portal = true,
  triggerRef,
  onRead,
  onUnread,
  onAfterExitFocus,
}: {
  item: PanelNotification;
  copy: ShellCopy;
  dir: 'ltr' | 'rtl';
  busy: boolean;
  reduced: boolean;
  willExitTab: boolean;
  portal?: boolean;
  triggerRef: React.RefCallback<HTMLButtonElement>;
  onRead: () => void;
  onUnread?: () => void;
  onAfterExitFocus: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [box, setBox] = React.useState({ top: 0, left: 0, above: false });
  const localTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const menuRef = React.useRef<HTMLDivElement | null>(null);

  const setTriggerNode = React.useCallback(
    (node: HTMLButtonElement | null) => {
      localTriggerRef.current = node;
      triggerRef(node);
    },
    [triggerRef],
  );

  const closeMenu = React.useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => {
        localTriggerRef.current?.focus();
      });
    }
  }, []);

  const place = React.useCallback(() => {
    const trigger = localTriggerRef.current;
    if (!trigger) {
      setOpen(false);
      return;
    }
    const r = trigger.getBoundingClientRect();
    const panel = trigger
      .closest('[data-notification-panel]')
      ?.getBoundingClientRect();
    const width = menuRef.current?.offsetWidth || 176;
    const height = menuRef.current?.offsetHeight || 52;
    const lowest = Math.min(
      panel?.bottom ?? window.innerHeight,
      window.innerHeight - 8,
    );
    const highest = Math.max(panel?.top ?? 0, 8);
    const fitsBelow = r.bottom + MENU_GAP + height <= lowest;
    const fitsAbove = r.top - MENU_GAP - height >= highest;
    const above = !fitsBelow && fitsAbove;
    let top = above ? r.top - MENU_GAP - height : r.bottom + MENU_GAP;
    if (!fitsBelow && !fitsAbove) top = Math.max(highest, lowest - height);
    top = Math.min(
      Math.max(top, 8),
      Math.max(8, window.innerHeight - height - 8),
    );
    const anchor = dir === 'rtl' ? r.left : r.right - width;
    setBox({
      top,
      left: Math.max(8, Math.min(anchor, window.innerWidth - width - 8)),
      above,
    });
  }, [dir]);

  React.useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  React.useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      const firstItem = menuRef.current?.querySelector<HTMLButtonElement>(
        '[role="menuitem"]:not([disabled])',
      );
      firstItem?.focus();
    });
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !menuRef.current?.contains(target) &&
        !localTriggerRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // Capture at window + stopImmediatePropagation so outer Popover / Sheet stays open (P08W-06).
        event.stopImmediatePropagation();
        event.stopPropagation();
        event.preventDefault();
        closeMenu(true);
      } else if (event.key === 'Tab') {
        closeMenu(true);
      } else if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Home' ||
        event.key === 'End'
      ) {
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>(
            '[role="menuitem"]:not([disabled])',
          ) ?? [],
        );
        if (!items.length) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const current = items.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        let nextIndex = 0;
        if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = items.length - 1;
        else if (event.key === 'ArrowDown')
          nextIndex = current < 0 ? 0 : (current + 1) % items.length;
        else if (event.key === 'ArrowUp')
          nextIndex =
            current <= 0 ? items.length - 1 : (current - 1) % items.length;
        items[nextIndex]?.focus();
      }
    };
    const move = () => place();
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key, true);
    window.addEventListener('scroll', move, true);
    window.addEventListener('resize', move);
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('scroll', move, true);
      window.removeEventListener('resize', move);
    };
  }, [open, place, closeMenu]);

  const rowClass =
    'flex min-h-[var(--control-lg)] w-full items-center gap-2 rounded-md px-2.5 text-start text-subheadline text-label transition-colors hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tint disabled:opacity-40 [@media(pointer:coarse)]:min-h-11';

  const originY = box.above ? 'bottom' : 'top';
  const originX = dir === 'rtl' ? 'left' : 'right';

  const menuContent = (
    <AnimatePresence>
      {open ? (
        <motion.div
          ref={menuRef}
          role="menu"
          data-priority-row-menu="open"
          aria-label={copy.notifRowMenu}
          dir={dir}
          onPointerDown={(event) => event.stopPropagation()}
          initial={
            reduced
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.98, y: box.above ? 4 : -4 }
          }
          animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
          exit={
            reduced
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.98, y: box.above ? 4 : -4 }
          }
          transition={reduced ? { duration: 0 } : SOFT}
          style={{
            position: 'fixed',
            top: box.top,
            left: box.left,
            transformOrigin: `${originY} ${originX}`,
          }}
          className="z-[70] w-44 rounded-xl bg-grouped-secondary p-1 text-label shadow-popover continuous"
        >
          {item.unread ? (
            <button
              type="button"
              role="menuitem"
              className={rowClass}
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                setOpen(false);
                if (willExitTab) {
                  onAfterExitFocus();
                } else {
                  requestAnimationFrame(() => localTriggerRef.current?.focus());
                }
                onRead();
              }}
            >
              <Check className="size-3.5 text-label-secondary" />
              {copy.notifMarkRead}
            </button>
          ) : onUnread ? (
            <button
              type="button"
              role="menuitem"
              className={rowClass}
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                setOpen(false);
                requestAnimationFrame(() => localTriggerRef.current?.focus());
                onUnread();
              }}
            >
              <Mail className="size-3.5 text-label-secondary" />
              {copy.notifMarkUnread}
            </button>
          ) : null}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  return (
    <>
      <button
        ref={setTriggerNode}
        type="button"
        aria-label={copy.notifRowMenu}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          'grid size-7 place-items-center rounded-md transition-colors hover:bg-fill-tertiary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tint [@media(pointer:coarse)]:size-11',
          open ? 'bg-fill-tertiary text-label' : 'text-label-secondary',
        )}
      >
        <MoreHorizontal className="size-4" />
      </button>
      {portal && typeof document !== 'undefined'
        ? createPortal(menuContent, document.body)
        : menuContent}
    </>
  );
}

function Row({
  item,
  copy,
  extra,
  dir,
  busy,
  reduced,
  willExitTab,
  portalMenu,
  panelId,
  triggerRef,
  onRead,
  onUnread,
  onAfterExitFocus,
  onNavigate,
}: {
  item: PanelNotification;
  copy: ShellCopy;
  extra: PanelExtraCopy;
  dir: 'ltr' | 'rtl';
  busy: boolean;
  reduced: boolean;
  willExitTab: boolean;
  portalMenu?: boolean;
  panelId: string;
  triggerRef: React.RefCallback<HTMLButtonElement>;
  onRead: () => void;
  onUnread?: () => void;
  onNavigate?: () => void;
  onAfterExitFocus: () => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const activities = item.activities ?? [];
  const detailsId = `${panelId}-${item.key.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <div
      data-unread={item.unread ? 'true' : 'false'}
      data-kind={item.kind}
      className={cn(
        'group/row relative flex w-full items-start gap-3 px-4 py-3 text-start transition-colors',
        item.unread ? 'bg-fill-tertiary' : 'hover:bg-fill-tertiary',
      )}
    >
      <Avatar item={item} />
      <div className="min-w-0 flex-1">
        {item.href ? (
          <Link
            href={item.href}
            onClick={onNavigate}
            className="group/link flex min-w-0 flex-col gap-0.5 rounded-md text-label no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:justify-center"
          >
            <span className="break-words text-subheadline group-hover/link:underline">
              {item.message}
            </span>
            {item.description ? (
              <span className="text-footnote text-label-secondary">
                {item.description}
              </span>
            ) : null}
          </Link>
        ) : (
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="m-0 break-words text-subheadline text-label">
              {item.message}
            </p>
            {item.description ? (
              <p className="m-0 text-footnote text-label-secondary">
                {item.description}
              </p>
            ) : null}
          </div>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {item.badge}
          <time className="text-caption-1 tabular-nums text-label-secondary">
            <Bidi>{item.time}</Bidi>
          </time>
        </div>

        {activities.length > 0 ? (
          <div className="mt-1.5">
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={detailsId}
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex min-h-7 items-center gap-1 rounded-md pe-2 text-footnote font-medium text-[var(--tint-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint [@media(pointer:coarse)]:min-h-11"
            >
              <ChevronDown
                className={cn(
                  'size-3.5 transition-transform motion-reduce:transition-none',
                  expanded && 'rotate-180',
                )}
                aria-hidden="true"
              />
              {expanded ? extra.activityHide : extra.activityShow}
              <span className="tabular-nums">
                (<bdi dir="ltr">{activities.length}</bdi>)
              </span>
            </button>
            {expanded ? (
              <ol
                id={detailsId}
                aria-label={extra.activityTitle}
                className="m-0 mt-1 flex list-none flex-col gap-1 border-s border-separator ps-2.5"
              >
                {activities.map((activity) => (
                  <li
                    key={activity.id}
                    className="flex items-baseline justify-between gap-2 text-caption-1 text-label-secondary"
                  >
                    <span>{activity.label}</span>
                    <time className="shrink-0 tabular-nums">
                      <Bidi>{activity.time}</Bidi>
                    </time>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-start gap-1.5 pt-0.5">
        <RowMenu
          item={item}
          copy={copy}
          dir={dir}
          busy={busy}
          reduced={reduced}
          willExitTab={willExitTab}
          portal={portalMenu}
          triggerRef={triggerRef}
          onRead={onRead}
          onUnread={onUnread}
          onAfterExitFocus={onAfterExitFocus}
        />
        {item.unread ? (
          <span
            role="img"
            aria-label={copy.notifUnread}
            className="mt-2 size-2 shrink-0 rounded-full bg-blue"
          />
        ) : (
          <span className="size-2 shrink-0" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}

type TabId = 'all' | 'unread';

export function NotificationPanel({
  items,
  copy,
  extra,
  dir,
  busy,
  state,
  hasMore = false,
  loadingMore = false,
  markAllProgress = null,
  errorTitle,
  errorBody,
  retryLabel,
  onRetry,
  onRead,
  onUnread,
  onMarkAllRead,
  onLoadMore,
  onNavigate,
  totalCount,
  unreadTotal,
  announcement,
  footer,
  maxHeight = 420,
  portalMenu = true,
}: {
  items: PanelNotification[];
  copy: ShellCopy;
  extra: PanelExtraCopy;
  dir: 'ltr' | 'rtl';
  busy: boolean;
  state: 'ready' | 'loading' | 'error';
  hasMore?: boolean;
  loadingMore?: boolean;
  markAllProgress?: { done: number; total: number } | null;
  errorTitle: string;
  errorBody: string;
  retryLabel: string;
  onRetry: () => void;
  onRead: (item: PanelNotification) => void;
  onUnread?: (item: PanelNotification) => void;
  onMarkAllRead: () => void;
  onLoadMore?: () => void;
  onNavigate?: () => void;
  /** Exact open and unread-open counts for the whole feed (not only loaded rows). */
  totalCount?: number;
  unreadTotal?: number;
  announcement?: string;
  footer?: React.ReactNode;
  maxHeight?: number | string;
  portalMenu?: boolean;
}) {
  const reduced = useReducedMotion() ?? false;
  const baseId = React.useId();
  const tabRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const rowTriggerRefs = React.useRef<Map<string, HTMLButtonElement | null>>(
    new Map(),
  );
  const [tab, setTab] = React.useState<TabId>('all');
  const unread = unreadTotal ?? items.filter((item) => item.unread).length;
  const shown = tab === 'unread' ? items.filter((item) => item.unread) : items;
  const allCountLabel = String(totalCount ?? items.length);

  const tabs: {
    id: TabId;
    label: string;
    count: string;
    showCount: boolean;
  }[] = [
    {
      id: 'all',
      label: copy.notifTabAll,
      count: allCountLabel,
      showCount: (totalCount ?? items.length) > 0,
    },
    {
      id: 'unread',
      label: copy.notifTabUnread,
      count: String(unread),
      showCount: unread > 0,
    },
  ];

  const onTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    let next = -1;
    if (event.key === forward) next = (index + 1) % tabs.length;
    else if (event.key === backward)
      next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next >= 0) {
      event.preventDefault();
      setTab(tabs[next]!.id);
      tabRefs.current[next]?.focus();
    }
  };

  const focusNextSurvivingRow = React.useCallback(
    (exitingIndex: number) => {
      const nextRow = shown[exitingIndex + 1] ?? shown[exitingIndex - 1];
      if (nextRow) {
        const nextBtn = rowTriggerRefs.current.get(nextRow.key);
        if (nextBtn) {
          nextBtn.focus();
          return;
        }
      }
      const activeIdx = tabs.findIndex((t) => t.id === tab);
      tabRefs.current[activeIdx >= 0 ? activeIdx : 0]?.focus();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, tab],
  );

  return (
    <div
      data-notification-panel=""
      dir={dir}
      className="w-full overflow-hidden bg-grouped-secondary text-label"
    >
      <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-0.5">
        <h2 className="m-0 text-headline">{copy.notifTitle}</h2>
        <button
          type="button"
          onClick={onMarkAllRead}
          disabled={unread === 0 || busy}
          aria-busy={busy || undefined}
          className="inline-flex min-h-[var(--control-lg)] items-center gap-1.5 rounded-md px-1.5 text-subheadline font-medium text-[var(--tint-text)] transition-colors hover:bg-fill-quaternary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint disabled:pointer-events-none disabled:opacity-40 [@media(pointer:coarse)]:min-h-11"
        >
          <CheckCheck className="size-3.5" aria-hidden="true" />
          {busy && markAllProgress
            ? fillTemplate(extra.markAllProgress, markAllProgress)
            : copy.notifMarkAll}
        </button>
      </div>

      <div
        role="tablist"
        aria-label={copy.notifTitle}
        className="flex items-center gap-1 border-b border-separator px-3"
      >
        {tabs.map((entry, idx) => {
          const active = entry.id === tab;
          return (
            <button
              key={entry.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`${baseId}-tab-${entry.id}`}
              type="button"
              role="tab"
              tabIndex={active ? 0 : -1}
              aria-selected={active}
              aria-controls={`${baseId}-panel`}
              onClick={() => setTab(entry.id)}
              onKeyDown={(event) => onTabKeyDown(event, idx)}
              className={cn(
                'relative shrink-0 px-2.5 py-2.5 text-subheadline font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tint [@media(pointer:coarse)]:min-h-11',
                active ? 'text-label' : 'text-label-secondary hover:text-label',
              )}
            >
              <span className="inline-flex items-center gap-1.5">
                {entry.label}
                {entry.showCount ? (
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-px text-caption-2 font-semibold tabular-nums',
                      active
                        ? 'bg-tint-fill text-on-tint'
                        : 'bg-fill-quaternary text-label-secondary',
                    )}
                  >
                    <bdi dir="ltr">{entry.count}</bdi>
                  </span>
                ) : null}
              </span>
              {active ? (
                <motion.span
                  layoutId="notif-tab"
                  transition={reduced ? { duration: 0 } : SPRING}
                  className="absolute inset-x-1.5 -bottom-px h-0.5 rounded-full bg-label"
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${tab}`}
        style={{ maxHeight }}
        className="overflow-y-auto [scrollbar-width:thin]"
        aria-busy={state === 'loading' || busy}
      >
        {state === 'loading' && items.length === 0 ? (
          <div role="status" className="space-y-3 px-4 py-4">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex gap-3" aria-hidden="true">
                <div className="ds-skeleton size-8 rounded-full bg-fill-tertiary" />
                <div className="flex-1 space-y-2">
                  <div className="ds-skeleton h-3 w-11/12 rounded bg-fill-tertiary" />
                  <div className="ds-skeleton h-3 w-1/3 rounded bg-fill-tertiary" />
                </div>
              </div>
            ))}
          </div>
        ) : state === 'error' ? (
          <div className="p-3">
            <AlertNotification
              tone="error"
              dismissible={false}
              title={errorTitle}
            >
              <span>{errorBody}</span>{' '}
              <button
                type="button"
                onClick={onRetry}
                className="min-h-8 rounded-md px-2 font-medium text-[var(--tint-text)] hover:bg-fill-quaternary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint [@media(pointer:coarse)]:min-h-11"
              >
                {retryLabel}
              </button>
            </AlertNotification>
          </div>
        ) : (
          <>
            <ul className="m-0 list-none divide-y divide-[var(--separator)] p-0">
              <AnimatePresence initial={false}>
                {shown.map((item, idx) => (
                  <motion.li
                    key={item.key}
                    layout={!reduced}
                    initial={false}
                    exit={
                      reduced
                        ? { opacity: 0, transition: { duration: 0 } }
                        : {
                            opacity: 0,
                            height: 0,
                            transition: { duration: 0.18 },
                          }
                    }
                    transition={reduced ? { duration: 0 } : SPRING}
                    className="list-none"
                  >
                    <Row
                      item={item}
                      copy={copy}
                      extra={extra}
                      dir={dir}
                      busy={busy}
                      reduced={reduced}
                      willExitTab={tab === 'unread' && item.unread}
                      portalMenu={portalMenu}
                      panelId={baseId}
                      triggerRef={(node) => {
                        if (node) rowTriggerRefs.current.set(item.key, node);
                        else rowTriggerRefs.current.delete(item.key);
                      }}
                      onRead={() => onRead(item)}
                      onUnread={onUnread ? () => onUnread(item) : undefined}
                      onNavigate={onNavigate}
                      onAfterExitFocus={() => focusNextSurvivingRow(idx)}
                    />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
            {state === 'ready' && shown.length > 0 && hasMore && onLoadMore ? (
              <div className="flex justify-center border-t border-separator px-4 py-2.5">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="inline-flex min-h-[var(--control-md)] items-center rounded-lg px-3 text-footnote font-medium text-[var(--tint-text)] transition-colors hover:bg-fill-quaternary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint disabled:opacity-40 [@media(pointer:coarse)]:min-h-11"
                >
                  {loadingMore ? extra.loadMoreLoading : extra.loadMore}
                </button>
              </div>
            ) : null}
          </>
        )}

        {state === 'ready' && shown.length === 0 ? (
          tab === 'unread' && unread > 0 && hasMore ? (
            <div className="flex flex-col items-center gap-2 px-5 py-8 text-center">
              <span
                className="grid size-10 place-items-center rounded-xl bg-fill-tertiary text-label-secondary"
                aria-hidden="true"
              >
                <Bell className="size-5" />
              </span>
              <p className="m-0 text-subheadline font-medium text-label">
                {fillTemplate(extra.unloadedUnreadTitle, { count: unread })}
              </p>
              <p className="m-0 text-footnote text-label-secondary">
                {extra.unloadedUnreadHint}
              </p>
              {onLoadMore ? (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="mt-1 inline-flex min-h-[var(--control-lg)] items-center rounded-lg bg-fill-tertiary px-3.5 text-subheadline font-medium text-label transition-colors hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint disabled:opacity-40 [@media(pointer:coarse)]:min-h-11"
                >
                  {loadingMore ? extra.loadMoreLoading : extra.loadMore}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5 px-5 py-8 text-center">
              <span
                className="grid size-10 place-items-center rounded-xl bg-fill-tertiary text-label-secondary"
                aria-hidden="true"
              >
                <CheckCheck className="size-5" />
              </span>
              <p className="m-0 text-subheadline font-medium text-label">
                {tab === 'unread' ? copy.notifNoUnread : copy.notifAllClear}
              </p>
              <p className="m-0 text-footnote text-label-secondary">
                {tab === 'unread'
                  ? copy.notifNoUnreadHint
                  : copy.notifAllClearHint}
              </p>
            </div>
          )
        ) : null}
      </div>
      {footer ? (
        <div className="border-t border-separator px-2 py-1.5">{footer}</div>
      ) : null}
      <span role="status" aria-live="polite" className="sr-only">
        {announcement ?? ''}
      </span>
    </div>
  );
}
