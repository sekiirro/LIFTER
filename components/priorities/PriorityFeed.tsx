'use client';

/*
 * Priorities full view feed. Commit B adaptation of the PrequelUI Animate "Notification Center"
 * (21st 47830, MIT; S93-PO-11 addition, pending PO review):
 * components/vendor/infiniterraetincelle__notification-center/commit-a/upstream/component.tsx.
 * Kept: heading + animated unread counter, All/Unread filter tablist (arrows, Home, End),
 * grouped sections, per-row read/unread toggle, mark-all, live announcements, empty state, motion.
 * Deltas (DELTA-P08W.md): controlled by the shared Priorities store, Dismiss + Undo removed (PD-03),
 * exact unread count, row link + due badge + alert-history slots, Apple tokens, RTL, copy, no card wrapper.
 */
import * as React from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  ClipboardList,
  Mail,
  UserRound,
  UtensilsCrossed,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import type { PriorityKind } from '../../lib/priorities/contract';
import { fillTemplate } from '../../lib/priorities/present';

const subscribe = () => () => {};

function useHydratedReducedMotion() {
  const reduce = useReducedMotion() ?? false;
  const mounted = React.useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return mounted ? reduce : false;
}

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export type FeedActivity = {
  id: string;
  label: string;
  time: string;
  read: boolean;
};

export type FeedItem = {
  id: string;
  /** Person or subject; falls back to the kind label. */
  title: string;
  /** Kind sentence. */
  description: string;
  /** Right-aligned time (due date or relative arrival). */
  time: string;
  groupId: string;
  groupLabel: string;
  kind: PriorityKind;
  read: boolean;
  href: string | null;
  badge?: React.ReactNode;
  activities: FeedActivity[];
};

export type FeedCopy = {
  title: string;
  description: string;
  markAll: string;
  markAllProgress: string;
  filterLabel: string;
  filterAll: string;
  filterUnread: string;
  markRead: string;
  markUnread: string;
  markReadNamed: string;
  markUnreadNamed: string;
  unread: string;
  open: string;
  activityShow: string;
  activityHide: string;
  activityTitle: string;
  groupCountLabel: string;
  emptyAll: string;
  emptyAllHint: string;
  emptyUnread: string;
  emptyUnreadHint: string;
  unloadedUnreadTitle: string;
  unloadedUnreadHint: string;
  loadMore: string;
};

type Filter = 'all' | 'unread';

const KIND_STYLES: Record<
  PriorityKind,
  { icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  approval: { icon: UserRound, tone: 'bg-blue text-on-color' },
  payment: { icon: Calendar, tone: 'bg-red text-on-color' },
  plan: { icon: ClipboardList, tone: 'bg-orange text-on-color' },
  review: { icon: CheckCheck, tone: 'bg-green text-on-color' },
  replacement: { icon: UtensilsCrossed, tone: 'bg-orange text-on-color' },
  notice: { icon: Bell, tone: 'bg-gray text-on-color' },
};

function fill(template: string, name: string) {
  return template.replace('{name}', name);
}

export function PriorityFeed({
  items,
  totalCount,
  unreadCount,
  hasMore,
  loadingMore = false,
  markAllProgress = null,
  copy,
  dir,
  busy,
  announcement,
  onReadChange,
  onMarkAllRead,
  onLoadMore,
  banner,
  footer,
  className,
}: {
  items: FeedItem[];
  /** Exact open-item count for the whole feed (not loaded rows). */
  totalCount: number;
  /** Exact unread-open count for the whole feed (not loaded rows). */
  unreadCount: number;
  hasMore: boolean;
  loadingMore?: boolean;
  markAllProgress?: { done: number; total: number } | null;
  copy: FeedCopy;
  dir: 'ltr' | 'rtl';
  busy: boolean;
  announcement: string;
  onReadChange: (id: string, read: boolean) => void;
  onMarkAllRead: () => void;
  onLoadMore?: () => void;
  banner?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  const reduce = useHydratedReducedMotion();
  const prefix = React.useId().replace(/[^a-zA-Z0-9-]/g, '');
  const panelId = `priorities-panel-${prefix}`;
  const tabId = (id: Filter) => `priorities-tab-${prefix}-${id}`;
  const [filter, setFilter] = React.useState<Filter>('all');
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});

  const visible = React.useMemo(
    () => (filter === 'unread' ? items.filter((item) => !item.read) : items),
    [filter, items],
  );

  const grouped = React.useMemo(() => {
    const order: string[] = [];
    const map: Record<string, { label: string; items: FeedItem[] }> = {};
    for (const item of visible) {
      if (!map[item.groupId]) {
        map[item.groupId] = { label: item.groupLabel, items: [] };
        order.push(item.groupId);
      }
      map[item.groupId]!.items.push(item);
    }
    return order.map((id) => ({ id, ...map[id]! }));
  }, [visible]);

  const filters: { id: Filter; label: string; count: string }[] = [
    {
      id: 'all',
      label: copy.filterAll,
      count: String(totalCount),
    },
    { id: 'unread', label: copy.filterUnread, count: String(unreadCount) },
  ];
  const activeTabId = tabId(filter);

  const handleTabKey = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    current: Filter,
  ) => {
    const keys = [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
    ];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const currentIndex = filters.findIndex((entry) => entry.id === current);
    let nextIndex: number;
    if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = filters.length - 1;
    else {
      const backward = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
      const delta = event.key === backward || event.key === 'ArrowUp' ? -1 : 1;
      nextIndex = (currentIndex + delta + filters.length) % filters.length;
    }
    const next = filters[nextIndex]?.id;
    if (!next) return;
    setFilter(next);
    tabRefs.current[next]?.focus();
  };

  const toggleExpanded = (id: string) =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div
      data-slot="priority-feed"
      data-filter={filter}
      dir={dir}
      className={cn('flex w-full flex-col gap-5', className)}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-tint-fill text-on-tint"
            aria-hidden="true"
          >
            <Bell className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="m-0 text-title-1 font-bold text-label">
              {copy.title}
            </h1>
            <p className="m-0 text-subheadline text-label-secondary">
              {copy.description}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onMarkAllRead}
          disabled={unreadCount === 0 || busy}
          aria-busy={busy || undefined}
          className="inline-flex min-h-[var(--control-lg)] shrink-0 items-center gap-1.5 rounded-lg px-3 text-subheadline font-medium text-[var(--tint-text)] transition-colors hover:bg-fill-quaternary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint disabled:pointer-events-none disabled:opacity-40 [@media(pointer:coarse)]:min-h-11"
        >
          <CheckCheck className="size-4" aria-hidden="true" />
          {busy && markAllProgress
            ? fillTemplate(copy.markAllProgress, markAllProgress)
            : copy.markAll}
        </button>
      </div>

      <div
        role="tablist"
        aria-label={copy.filterLabel}
        className="relative inline-flex w-fit rounded-xl bg-fill-tertiary p-1"
      >
        {filters.map((entry) => {
          const selected = filter === entry.id;
          return (
            <button
              key={entry.id}
              id={tabId(entry.id)}
              ref={(node) => {
                tabRefs.current[entry.id] = node;
              }}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              onClick={() => setFilter(entry.id)}
              onKeyDown={(event) => handleTabKey(event, entry.id)}
              className={cn(
                'relative min-h-[var(--control-lg)] rounded-lg px-3 text-subheadline font-medium outline-none transition-colors [@media(pointer:coarse)]:min-h-11',
                'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tint',
                selected
                  ? 'text-label'
                  : 'text-label-secondary hover:text-label',
              )}
            >
              {selected ? (
                <motion.span
                  layoutId={`priorities-pill-${prefix}`}
                  className="absolute inset-0 rounded-lg bg-grouped-secondary"
                  transition={
                    reduce
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 420, damping: 34 }
                  }
                />
              ) : null}
              <span className="relative z-10 flex items-center gap-1.5">
                {entry.label}
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-caption-2 font-semibold tabular-nums',
                    selected
                      ? 'bg-tint-fill text-on-tint'
                      : 'bg-fill-quaternary text-label-secondary',
                  )}
                >
                  <bdi dir="ltr">{entry.count}</bdi>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {banner}

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={activeTabId}
        className="flex flex-col gap-5"
      >
        {grouped.length === 0 ? (
          filter === 'unread' && unreadCount > 0 && hasMore ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <span
                className="flex size-10 items-center justify-center rounded-full bg-fill-tertiary text-label-secondary"
                aria-hidden="true"
              >
                <Bell className="size-5" />
              </span>
              <p className="m-0 text-headline text-label">
                {fillTemplate(copy.unloadedUnreadTitle, {
                  count: unreadCount,
                })}
              </p>
              <p className="m-0 text-subheadline text-label-secondary">
                {copy.unloadedUnreadHint}
              </p>
              {onLoadMore ? (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                  className="mt-2 inline-flex min-h-[var(--control-lg)] items-center rounded-lg bg-fill-tertiary px-4 text-subheadline font-medium text-label transition-colors hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint disabled:opacity-40 [@media(pointer:coarse)]:min-h-11"
                >
                  {copy.loadMore}
                </button>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
              <span
                className="flex size-10 items-center justify-center rounded-full bg-tint-fill text-on-tint"
                aria-hidden="true"
              >
                <CheckCheck className="size-5" />
              </span>
              <p className="m-0 text-headline text-label">
                {filter === 'unread' ? copy.emptyUnread : copy.emptyAll}
              </p>
              <p className="m-0 text-subheadline text-label-secondary">
                {filter === 'unread' ? copy.emptyUnreadHint : copy.emptyAllHint}
              </p>
            </div>
          )
        ) : (
          grouped.map((group) => (
            <section
              key={group.id}
              aria-labelledby={`${panelId}-${group.id}`}
              className="flex flex-col gap-1"
            >
              <h2
                id={`${panelId}-${group.id}`}
                className="m-0 flex items-center gap-2 px-3 text-footnote font-semibold text-label-secondary"
              >
                {group.label}
                <span
                  aria-hidden="true"
                  className="rounded-full bg-fill-quaternary px-1.5 py-0.5 text-caption-2 font-semibold tabular-nums"
                >
                  <bdi dir="ltr">{group.items.length}</bdi>
                </span>
                <span className="sr-only">
                  {' '}
                  (
                  {fillTemplate(copy.groupCountLabel, {
                    count: group.items.length,
                  })}
                  )
                </span>
              </h2>
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                <AnimatePresence initial={false}>
                  {group.items.map((item) => {
                    const kind = KIND_STYLES[item.kind];
                    const Icon = kind.icon;
                    const isUnread = !item.read;
                    const isOpen = expanded.has(item.id);
                    const detailsId = `${panelId}-${item.id.replace(/[^a-zA-Z0-9]/g, '')}`;
                    return (
                      <motion.li
                        key={item.id}
                        layout={!reduce}
                        data-unread={isUnread || undefined}
                        data-kind={item.kind}
                        initial={reduce ? false : { opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={
                          reduce
                            ? { opacity: 0 }
                            : { opacity: 0, x: dir === 'rtl' ? -16 : 16 }
                        }
                        transition={{ duration: reduce ? 0 : 0.26, ease: EASE }}
                        className={cn(
                          'group rounded-xl px-3 py-2.5 transition-colors',
                          'hover:bg-fill-quaternary',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={cn(
                              'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg',
                              kind.tone,
                            )}
                            aria-hidden="true"
                          >
                            <Icon className="size-4" />
                          </span>

                          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                            {item.href ? (
                              <Link
                                href={item.href}
                                className={cn(
                                  'group/link flex min-w-0 flex-col gap-0.5 rounded-md py-0.5 no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:justify-center',
                                )}
                              >
                                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span
                                    className={cn(
                                      'min-w-0 break-words text-subheadline group-hover/link:underline',
                                      isUnread
                                        ? 'font-semibold text-label'
                                        : 'font-medium text-label-secondary',
                                    )}
                                  >
                                    <bdi>{item.title}</bdi>
                                  </span>
                                  {isUnread ? (
                                    <span
                                      role="img"
                                      aria-label={copy.unread}
                                      className="size-2 shrink-0 rounded-full bg-blue"
                                    />
                                  ) : null}
                                  {item.badge}
                                  <span className="sr-only">
                                    {' '}
                                    — {copy.open}
                                  </span>
                                </span>
                                <span className="text-footnote text-label-secondary">
                                  {item.description}
                                </span>
                              </Link>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <span
                                    className={cn(
                                      'min-w-0 break-words text-subheadline',
                                      isUnread
                                        ? 'font-semibold text-label'
                                        : 'font-medium text-label-secondary',
                                    )}
                                  >
                                    <bdi>{item.title}</bdi>
                                  </span>
                                  {isUnread ? (
                                    <span
                                      role="img"
                                      aria-label={copy.unread}
                                      className="size-2 shrink-0 rounded-full bg-blue"
                                    />
                                  ) : null}
                                  {item.badge}
                                </div>
                                <p className="m-0 text-footnote text-label-secondary">
                                  {item.description}
                                </p>
                              </>
                            )}
                            <time className="text-caption-1 tabular-nums text-label-secondary sm:hidden">
                              <bdi>{item.time}</bdi>
                            </time>
                            {item.activities.length > 0 ? (
                              <div className="mt-1">
                                <button
                                  type="button"
                                  aria-expanded={isOpen}
                                  aria-controls={detailsId}
                                  onClick={() => toggleExpanded(item.id)}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-md pe-2 text-footnote font-medium text-[var(--tint-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tint [@media(pointer:coarse)]:min-h-11"
                                >
                                  <ChevronDown
                                    className={cn(
                                      'size-3.5 transition-transform motion-reduce:transition-none',
                                      isOpen && 'rotate-180',
                                    )}
                                    aria-hidden="true"
                                  />
                                  {isOpen
                                    ? copy.activityHide
                                    : copy.activityShow}
                                  <span className="tabular-nums">
                                    (
                                    <bdi dir="ltr">
                                      {item.activities.length}
                                    </bdi>
                                    )
                                  </span>
                                </button>
                                {isOpen ? (
                                  <ol
                                    id={detailsId}
                                    aria-label={copy.activityTitle}
                                    className="m-0 mt-1 flex list-none flex-col gap-1.5 border-s border-separator ps-3"
                                  >
                                    {item.activities.map((activity) => (
                                      <li
                                        key={activity.id}
                                        className="flex items-baseline justify-between gap-3 text-footnote text-label-secondary"
                                      >
                                        <span>{activity.label}</span>
                                        <time className="shrink-0 tabular-nums">
                                          <bdi>{activity.time}</bdi>
                                        </time>
                                      </li>
                                    ))}
                                  </ol>
                                ) : null}
                              </div>
                            ) : null}
                          </div>

                          <div className="flex shrink-0 items-center gap-2 pt-0.5">
                            <time className="hidden text-caption-1 tabular-nums text-label-secondary sm:inline">
                              <bdi>{item.time}</bdi>
                            </time>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onReadChange(item.id, !item.read)}
                              aria-label={fill(
                                isUnread
                                  ? copy.markReadNamed
                                  : copy.markUnreadNamed,
                                item.title,
                              )}
                              title={isUnread ? copy.markRead : copy.markUnread}
                              className="grid size-8 place-items-center rounded-md text-label-secondary transition-colors hover:bg-fill-tertiary hover:text-label focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tint disabled:opacity-40 [@media(pointer:coarse)]:size-11"
                            >
                              {isUnread ? (
                                <Check className="size-4" aria-hidden="true" />
                              ) : (
                                <Mail className="size-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </section>
          ))
        )}
      </div>

      {footer}

      <p
        className="sr-only"
        role="status"
        aria-live="polite"
        data-priorities-live=""
      >
        {announcement}
      </p>
    </div>
  );
}
