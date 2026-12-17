// @ts-nocheck
"use client";

/**
 * PrequelUI Animate — MIT — https://prequeluianimate.terravidhal.me
 */

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  AtSign,
  Bell,
  Check,
  CheckCheck,
  Mail,
  MessageSquare,
  X,
} from "lucide-react";

type ClassValue = string | number | null | false | undefined;

function cn(...inputs: ClassValue[]): string {
  return inputs.filter(Boolean).join(" ");
}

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

export type NotificationKind = "message" | "mention" | "system" | "alert";

export type AppNotification = {
  id: string;
  title: string;
  description?: string;
  /** Short relative time, e.g. "12m" or "2h". */
  time: string;
  /** Group heading, e.g. "Today". */
  day: string;
  kind: NotificationKind;
  read?: boolean;
  /** Optional initials shown instead of the type icon. */
  actor?: string;
};

export type NotificationCenterProps = React.ComponentProps<"div"> & {
  /** Notifications to render. Updating the identity resets the inbox. */
  notifications: AppNotification[];
  /** Panel heading. @default "Notifications" */
  title?: string;
  /** Sentence under the heading. */
  description?: string;
  /** Show the All and Unread filters. @default true */
  showFilters?: boolean;
  /** Called when a single notification is read or unread. */
  onReadChange?: (id: string, read: boolean) => void;
  /** Called when a notification is dismissed. */
  onDismiss?: (id: string) => void;
  /** Called when a dismissed notification is restored with Undo. */
  onRestore?: (notification: AppNotification) => void;
  /** Called when the "mark all" action runs. */
  onMarkAllRead?: () => void;
  /** Optional line under the list. */
  footerNote?: string;
};

type Filter = "all" | "unread";

const KIND_STYLES: Record<
  NotificationKind,
  { icon: React.ComponentType<{ className?: string }>; tone: string }
> = {
  message: {
    icon: MessageSquare,
    tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  mention: {
    icon: AtSign,
    tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  system: {
    icon: Bell,
    tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  alert: {
    icon: AlertCircle,
    tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
};

const ACTOR_TONES = [
  "bg-sky-500/[0.15] text-sky-700 dark:text-sky-300",
  "bg-violet-500/[0.15] text-violet-700 dark:text-violet-300",
  "bg-amber-500/[0.15] text-amber-700 dark:text-amber-300",
  "bg-emerald-500/[0.15] text-emerald-700 dark:text-emerald-300",
];

/**
 * A notification inbox with All and Unread filters, per-day groups, an animated
 * unread counter, individual read or unread toggles, dismissals with an
 * animated Undo bar, a mark-all action, live announcements and an empty state.
 * The filter tabs support arrows, Home and End.
 *
 * @requires react, motion/react, lucide-react
 */
export function NotificationCenter({
  notifications,
  title = "Notifications",
  description,
  showFilters = true,
  onReadChange,
  onDismiss,
  onRestore,
  onMarkAllRead,
  footerNote,
  className,
  ...props
}: NotificationCenterProps) {
  const reduce = useHydratedReducedMotion();
  const prefix = React.useId().replace(/[^a-zA-Z0-9-]/g, "");
  const panelId = `notifications-panel-${prefix}`;
  const tabId = (id: Filter) => `notifications-tab-${prefix}-${id}`;
  const [items, setItems] = React.useState<AppNotification[]>(notifications);
  const [filter, setFilter] = React.useState<Filter>("all");
  const [announcement, setAnnouncement] = React.useState("");
  const [lastDismissed, setLastDismissed] = React.useState<{
    item: AppNotification;
    index: number;
  } | null>(null);
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const undoTimer = React.useRef<number | null>(null);
  const notificationSignature = notifications
    .map((entry) =>
      [
        entry.id,
        entry.title,
        entry.description ?? "",
        entry.time,
        entry.day,
        entry.kind,
        entry.read ? "1" : "0",
        entry.actor ?? "",
      ].join(":"),
    )
    .join("|");

  const clearUndoTimer = React.useCallback(() => {
    if (undoTimer.current !== null) {
      window.clearTimeout(undoTimer.current);
      undoTimer.current = null;
    }
  }, []);

  React.useEffect(
    () => () => {
      clearUndoTimer();
    },
    [clearUndoTimer],
  );

  React.useEffect(() => {
    setItems(notifications);
    setLastDismissed(null);
    clearUndoTimer();
    // The signature only changes when the supplied inbox changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notificationSignature, clearUndoTimer]);

  const unread = items.filter((item) => !item.read).length;

  const visible = React.useMemo(
    () => (filter === "unread" ? items.filter((item) => !item.read) : items),
    [filter, items],
  );

  const grouped = React.useMemo(() => {
    const order: string[] = [];
    const map: Record<string, AppNotification[]> = {};
    for (const item of visible) {
      if (!map[item.day]) {
        map[item.day] = [];
        order.push(item.day);
      }
      map[item.day]!.push(item);
    }
    return order.map((day) => ({ day, items: map[day] ?? [] }));
  }, [visible]);

  const toggleRead = (item: AppNotification) => {
    const next = !item.read;
    setItems((previous) =>
      previous.map((entry) =>
        entry.id === item.id ? { ...entry, read: next } : entry,
      ),
    );
    onReadChange?.(item.id, next);
    setAnnouncement(
      next ? `Marked ${item.title} as read.` : `Marked ${item.title} as unread.`,
    );
  };

  const dismiss = (item: AppNotification) => {
    const index = items.findIndex((entry) => entry.id === item.id);
    setItems((previous) => previous.filter((entry) => entry.id !== item.id));
    onDismiss?.(item.id);
    setLastDismissed({ item, index: Math.max(0, index) });
    setAnnouncement(`Dismissed ${item.title}. Undo available.`);
    clearUndoTimer();
    undoTimer.current = window.setTimeout(() => {
      setLastDismissed(null);
      undoTimer.current = null;
    }, 6000);
  };

  const undoDismiss = () => {
    if (!lastDismissed) return;
    const { item, index } = lastDismissed;
    setItems((previous) => {
      if (previous.some((entry) => entry.id === item.id)) return previous;
      const next = [...previous];
      next.splice(Math.min(index, next.length), 0, item);
      return next;
    });
    onRestore?.(item);
    setLastDismissed(null);
    clearUndoTimer();
    setAnnouncement(`Restored ${item.title}.`);
  };

  const markAllRead = () => {
    if (unread === 0) return;
    setItems((previous) =>
      previous.map((entry) => ({ ...entry, read: true })),
    );
    onMarkAllRead?.();
    setAnnouncement("All notifications marked as read.");
  };

  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: items.length },
    { id: "unread", label: "Unread", count: unread },
  ];
  const activeTabId = tabId(filter);

  const handleTabKey = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    current: Filter,
  ) => {
    const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const currentIndex = filters.findIndex((entry) => entry.id === current);
    let nextIndex: number;
    if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = filters.length - 1;
    } else {
      const delta =
        event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
      nextIndex = (currentIndex + delta + filters.length) % filters.length;
    }
    const next = filters[nextIndex]?.id;
    if (!next) return;
    setFilter(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div
      data-slot="notification-center"
      data-filter={filter}
      className={cn(
        "flex w-full max-w-xl flex-col gap-4 rounded-2xl border bg-card p-5 text-card-foreground shadow-sm sm:p-6",
        className,
      )}
      {...props}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Bell className="size-5" aria-hidden="true" />
            <AnimatePresence initial={false}>
              {unread > 0 ? (
                <motion.span
                  key={unread}
                  initial={reduce ? false : { scale: 0.5, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={reduce ? { opacity: 0 } : { scale: 0.5, opacity: 0 }}
                  transition={
                    reduce
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 480, damping: 20 }
                  }
                  className="absolute -right-1.5 -top-1.5 flex min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 py-0.5 text-[10px] font-semibold tabular-nums text-white"
                >
                  {unread > 9 ? "9+" : unread}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h3 className="text-base font-semibold tracking-[-0.01em]">
              {title}
            </h3>
            {description ? (
              <p className="text-sm leading-5 text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          onClick={markAllRead}
          disabled={unread === 0}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
        >
          <CheckCheck className="size-4" aria-hidden="true" />
          Mark all read
        </button>
      </div>

      {showFilters ? (
        <div
          role="tablist"
          aria-label="Filter notifications"
          className="relative inline-flex w-fit rounded-lg bg-muted p-1"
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
                  "relative rounded-md px-3 py-1.5 text-sm font-medium transition-colors outline-none",
                  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-muted",
                  selected
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {selected ? (
                  <motion.span
                    layoutId={`notifications-pill-${prefix}`}
                    className="absolute inset-0 rounded-md bg-background shadow-sm"
                    transition={
                      reduce
                        ? { duration: 0 }
                        : { type: "spring", stiffness: 420, damping: 34 }
                    }
                  />
                ) : null}
                <span className="relative z-10 flex items-center gap-1.5">
                  {entry.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                      selected
                        ? "bg-primary/10 text-primary"
                        : "bg-background/70 text-muted-foreground",
                    )}
                  >
                    {entry.count}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        id={panelId}
        role={showFilters ? "tabpanel" : undefined}
        aria-labelledby={showFilters ? activeTabId : undefined}
        className="flex flex-col gap-3"
      >
        {grouped.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-10 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCheck className="size-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium">
              {filter === "unread" ? "You're all caught up" : "No notifications"}
            </p>
            <p className="text-xs text-muted-foreground">
              {filter === "unread"
                ? "New activity will appear here."
                : "Nothing has happened yet."}
            </p>
          </div>
        ) : (
          grouped.map((group) => (
            <section key={group.day} className="flex flex-col gap-1.5">
              <h4 className="flex items-center gap-2 px-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {group.day}
                <span
                  className="h-px flex-1 bg-border"
                  aria-hidden="true"
                />
              </h4>
              <ul className="flex flex-col gap-1.5">
                <AnimatePresence initial={false}>
                  {group.items.map((item) => {
                    const kind = KIND_STYLES[item.kind];
                    const Icon = kind.icon;
                    const isUnread = !item.read;
                    return (
                      <motion.li
                        key={item.id}
                        layout
                        data-unread={isUnread || undefined}
                        initial={reduce ? false : { opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={
                          reduce ? { opacity: 0 } : { opacity: 0, x: 16 }
                        }
                        transition={{
                          duration: reduce ? 0 : 0.26,
                          ease: EASE,
                        }}
                        className={cn(
                          "group flex items-start gap-3 rounded-xl border p-3 transition-colors",
                          isUnread
                            ? "border-primary/20 bg-primary/[0.03]"
                            : "border-border/70 bg-background hover:bg-muted/40",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold",
                            item.actor
                              ? ACTOR_TONES[
                                  Math.abs(
                                    item.actor
                                      .charCodeAt(0) + item.actor.length,
                                  ) % ACTOR_TONES.length
                                ]
                              : kind.tone,
                          )}
                          aria-hidden="true"
                        >
                          {item.actor ? (
                            item.actor
                          ) : (
                            <Icon className="size-4" />
                          )}
                        </span>

                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <div className="flex items-start gap-2">
                            <p
                              className={cn(
                                "min-w-0 flex-1 text-sm leading-5",
                                isUnread
                                  ? "font-medium text-foreground"
                                  : "text-foreground/90",
                              )}
                            >
                              {item.title}
                              {isUnread ? (
                                <>
                                  <span
                                    className="ml-1.5 inline-block size-1.5 -translate-y-px rounded-full bg-primary align-middle"
                                    aria-hidden="true"
                                  />
                                  <span className="sr-only">Unread</span>
                                </>
                              ) : null}
                            </p>
                          </div>
                          {item.description ? (
                            <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">
                              {item.description}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <time className="text-[10px] tabular-nums text-muted-foreground">
                            {item.time}
                          </time>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => toggleRead(item)}
                              aria-label={
                                isUnread
                                  ? `Mark ${item.title} as read`
                                  : `Mark ${item.title} as unread`
                              }
                              title={isUnread ? "Mark as read" : "Mark as unread"}
                              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {isUnread ? (
                                <Check className="size-3.5" aria-hidden="true" />
                              ) : (
                                <Mail className="size-3.5" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => dismiss(item)}
                              aria-label={`Dismiss ${item.title}`}
                              title="Dismiss"
                              className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-background hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-rose-400"
                            >
                              <X className="size-3.5" aria-hidden="true" />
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

      <AnimatePresence initial={false}>
        {lastDismissed ? (
          <motion.div
            key="dismiss-undo"
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
            transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}
            className="flex items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2 text-xs"
          >
            <span className="min-w-0 truncate text-muted-foreground">
              Dismissed “{lastDismissed.item.title}”.
            </span>
            <button
              type="button"
              onClick={undoDismiss}
              className="shrink-0 rounded-md px-2 py-1 font-semibold text-foreground transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Undo
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {footerNote ? (
        <p className="border-t pt-3 text-xs text-muted-foreground">
          {footerNote}
        </p>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
}

export default NotificationCenter;
