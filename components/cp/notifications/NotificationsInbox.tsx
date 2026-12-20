'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { useState, useTransition } from 'react';
import {
  Bell,
  CalendarClock,
  Check,
  ClipboardList,
  Dumbbell,
  Inbox,
  Salad,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import type { ClientNoticeKind } from '../../../lib/client-access/notices-projection';
import { cpCopy } from '../../../lib/client-portal/copy';
import type { NotificationItem } from '../../../lib/client-portal/notifications';
import {
  formatUiNumber,
  localizeUiDigits,
} from '../../../lib/i18n/format-digits';
import { spring } from '../core/motion';
import { usePrefersReducedMotion } from '../core/usePrefersReducedMotion';
import styles from './NotificationsInbox.module.css';

type Result = { status: string };
export type NoticeAction = (noticeId: string) => Promise<Result>;

const ICON: Record<ClientNoticeKind, LucideIcon> = {
  workout_delivered: Dumbbell,
  workout_delivered_activated: Dumbbell,
  nutrition_delivered: Salad,
  nutrition_delivered_activated: Salad,
  food_replacement_resolved: UtensilsCrossed,
  subscription_activated: CalendarClock,
  subscription_expiring_t3: CalendarClock,
  subscription_expiring_t3_short_lead: CalendarClock,
  subscription_expiring_t1: CalendarClock,
  subscription_expired: CalendarClock,
  checkin_reminder_day_of: ClipboardList,
  checkin_reminder_followup: ClipboardList,
  checkin_submission_deadline: ClipboardList,
};
const TONE: Partial<Record<ClientNoticeKind, string>> = {
  subscription_expiring_t1: 'warn',
  subscription_expiring_t3: 'warn',
  subscription_expiring_t3_short_lead: 'warn',
  subscription_expired: 'warn',
  checkin_reminder_day_of: 'orange',
  checkin_reminder_followup: 'orange',
  checkin_submission_deadline: 'orange',
};

function when(item: NotificationItem, locale: Locale) {
  const d = new Date(item.createdAt);
  const opts: Intl.DateTimeFormatOptions = item.today
    ? { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' }
    : { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' };
  return localizeUiDigits(
    new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
      opts,
    ).format(d),
    locale,
  );
}

/**
 * P7-7 — client inbox (structure from 21st Notification Center 47830):
 * All/Unread filter, Today/Earlier groups, unread dot, per-row mark-read and
 * dismiss through the existing F22 notice calls. Opening a row marks it read.
 * Approved copy only (resolved on the server).
 */
export function NotificationsInbox({
  locale,
  items: initial,
  labels,
  markRead,
  dismiss,
  mode = 'live',
}: {
  locale: Locale;
  items: NotificationItem[];
  labels: { title: string; empty: string; markRead: string; dismiss: string };
  markRead: NoticeAction;
  dismiss: NoticeAction;
  /** 'demo' (showcase): keep the optimistic state instead of re-reading synthetic data. */
  mode?: 'live' | 'demo';
}) {
  const t = cpCopy(locale);
  const router = useRouter();
  const reduce = usePrefersReducedMotion();
  const [items, setItems] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setItems(initial);
  }
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [error, setError] = useState(false);
  const [, start] = useTransition();
  const unread = items.filter((i) => !i.read).length;
  const shown = filter === 'unread' ? items.filter((i) => !i.read) : items;
  const groups = [
    {
      key: 'today',
      label: t('notifications.today'),
      list: shown.filter((i) => i.today),
    },
    {
      key: 'earlier',
      label: t('notifications.earlier'),
      list: shown.filter((i) => !i.today),
    },
  ].filter((g) => g.list.length);

  const run = (
    id: string,
    action: NoticeAction,
    apply: (list: NotificationItem[]) => NotificationItem[],
    ok: string,
  ) => {
    const before = items;
    setError(false);
    setItems(apply(items));
    start(async () => {
      let status = 'denied';
      try {
        status = (await action(id)).status;
      } catch {
        status = 'denied';
      }
      if (status === ok || status === 'not_found') {
        if (mode === 'live') router.refresh();
      } else {
        setItems(before);
        setError(true);
      }
    });
  };
  const read = (id: string) =>
    run(
      id,
      markRead,
      (l) => l.map((i) => (i.id === id ? { ...i, read: true } : i)),
      'read',
    );
  const drop = (id: string) =>
    run(id, dismiss, (l) => l.filter((i) => i.id !== id), 'dismissed');

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{labels.title}</h1>
          {unread ? (
            <span className={styles.count}>
              {localizeUiDigits(
                t('nav.unread', { n: formatUiNumber(unread, locale) }),
                locale,
              )}
            </span>
          ) : null}
        </div>
        <div
          className={styles.filter}
          role="group"
          aria-label={t('notifications.filter')}
        >
          {(['all', 'unread'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={styles.filterBtn}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {filter === f ? (
                <motion.span
                  layoutId="cp-notif-filter"
                  className={styles.thumb}
                  transition={spring.ui}
                  aria-hidden
                />
              ) : null}
              <span className={styles.filterLabel}>
                {t(`notifications.${f}`)}
              </span>
            </button>
          ))}
        </div>
      </header>
      <p className={styles.live} role="status" aria-live="polite">
        {error ? t('notifications.failed') : ''}
      </p>
      {groups.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden>
            {filter === 'unread' ? (
              <Bell size={26} strokeWidth={1.8} />
            ) : (
              <Inbox size={26} strokeWidth={1.8} />
            )}
          </span>
          <p className={styles.emptyTitle}>
            {filter === 'unread' && items.length
              ? t('notifications.noUnread')
              : labels.empty}
          </p>
          {filter === 'unread' && items.length ? (
            <button
              type="button"
              className={styles.recover}
              onClick={() => setFilter('all')}
            >
              {t('notifications.all')}
            </button>
          ) : (
            <Link href="/home" className={styles.recover}>
              {t('nav.today')}
            </Link>
          )}
        </div>
      ) : (
        groups.map((g) => (
          <section
            key={g.key}
            className={styles.group}
            aria-labelledby={`notif-${g.key}`}
          >
            <h2 id={`notif-${g.key}`} className={styles.groupTitle}>
              {g.label}
            </h2>
            <ul className={styles.list}>
              <AnimatePresence initial={false}>
                {g.list.map((item) => {
                  const Icon = ICON[item.kind] ?? Bell;
                  return (
                    <motion.li
                      key={item.id}
                      layout={!reduce}
                      className={styles.item}
                      data-unread={item.read ? undefined : ''}
                      exit={{
                        opacity: 0,
                        transition: { duration: reduce ? 0 : 0.15 },
                      }}
                    >
                      <Link
                        href={item.href}
                        className={styles.link}
                        onClick={() => {
                          if (!item.read) read(item.id);
                        }}
                      >
                        <span
                          className={styles.icon}
                          data-tone={TONE[item.kind]}
                          aria-hidden
                        >
                          <Icon size={18} />
                        </span>
                        <span className={styles.main}>
                          <span className={styles.itemTitle}>
                            {item.title}
                            {item.read ? null : (
                              <span className={styles.srOnly}>
                                {' '}
                                — {t('notifications.unreadDot')}
                              </span>
                            )}
                          </span>
                          {item.body ? (
                            <span className={styles.body}>{item.body}</span>
                          ) : null}
                          <time
                            className={styles.time}
                            dateTime={item.createdAt}
                          >
                            {when(item, locale)}
                          </time>
                        </span>
                        {item.read ? null : (
                          <span className={styles.dot} aria-hidden />
                        )}
                      </Link>
                      <span className={styles.actions}>
                        {item.read ? null : (
                          <button
                            type="button"
                            className={`${styles.action} cp-press`}
                            aria-label={`${labels.markRead}: ${item.title}`}
                            title={labels.markRead}
                            onClick={() => read(item.id)}
                          >
                            <Check size={16} aria-hidden />
                          </button>
                        )}
                        <button
                          type="button"
                          className={`${styles.action} cp-press`}
                          aria-label={`${labels.dismiss}: ${item.title}`}
                          title={labels.dismiss}
                          onClick={() => drop(item.id)}
                        >
                          <X size={16} aria-hidden />
                        </button>
                      </span>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

/** Read failure: approved generic error copy, nothing fabricated. */
export function NotificationsError({
  locale,
  title,
  heading,
  body,
}: {
  locale: Locale;
  title: string;
  heading: string;
  body: string;
}) {
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{title}</h1>
      <div className={styles.empty} role="alert">
        <span className={styles.emptyIcon} aria-hidden>
          <Inbox size={26} strokeWidth={1.8} />
        </span>
        <p className={styles.emptyTitle}>{heading}</p>
        <p className={styles.body}>{body}</p>
        <button
          type="button"
          className={styles.recover}
          onClick={() => window.location.reload()}
        >
          {cpCopy(locale)('common.retry')}
        </button>
      </div>
    </div>
  );
}
