'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  readPoPrioritiesAction,
  markPoPriorityReadAction,
} from '../../../app/(app)/po-priorities-actions';
import {
  PriorityFeed,
  type FeedCopy,
  type FeedItem,
} from '../../priorities/PriorityFeed';
import { useShellCopy } from '../../shell/wo/hooks';
import { s101Ar } from '../../../lib/i18n/messages/s101-priorities.ar';
import { s101En } from '../../../lib/i18n/messages/s101-priorities.en';
import type {
  PoPriority,
  PoPriorityPage,
} from '../../../lib/platform-owner/priorities.server';
import '../workspaces/workspaces.css';

const label = (kind: PoPriority['kind'], ar: boolean) =>
  ({
    fx_pending: ar ? 'سعر صرف محتاج مراجعة' : 'FX snapshot pending',
    registration: ar
      ? 'تسجيلات مستنية الموافقة'
      : 'Registrations waiting for approval',
    capacity: ar ? 'سعة مساحة وصلت للحد' : 'Workspace capacity at its limit',
    payroll: ar ? 'شهر مرتبات محتاج اعتماد' : 'Payroll month awaiting approval',
    overdue: ar ? 'أقساط متأخرة' : 'Overdue installments',
    release: ar ? 'إصدار مجدول' : 'Scheduled release',
  })[kind];

export function PoPrioritiesWaiting({
  preview = false,
}: {
  preview?: boolean;
}) {
  const { locale, dir } = useShellCopy();
  const ar = locale === 'ar';
  const text = ar ? s101Ar : s101En;
  const [page, setPage] = useState<PoPriorityPage | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const load = useCallback(
    async (next: string | null = null, append = false) => {
      setBusy(true);
      const result = await readPoPrioritiesAction({ limit: 50, cursor: next });
      setBusy(false);
      if (!result.ok) {
        setError(true);
        return;
      }
      setError(false);
      setPage((old) =>
        append && old
          ? { ...result.data, items: [...old.items, ...result.data.items] }
          : result.data,
      );
      setCursor(result.data.nextCursor);
    },
    [],
  );
  useEffect(() => {
    if (!preview) queueMicrotask(() => void load());
  }, [load, preview]);

  const items = useMemo<FeedItem[]>(
    () =>
      (page?.items ?? []).map((item) => {
        const name =
          item.workspaceName === 'Platform'
            ? label(item.kind, ar)
            : item.workspaceName;
        const kind =
          item.kind === 'registration' ||
          item.kind === 'capacity' ||
          item.kind === 'payroll'
            ? 'approval'
            : item.kind === 'release'
              ? 'notice'
              : 'payment';
        return {
          id: item.eventKey,
          title: name,
          description: `${label(item.kind, ar)} · ${item.quantity}`,
          time: new Intl.DateTimeFormat(ar ? 'ar-EG-u-nu-latn' : 'en-US', {
            dateStyle: 'medium',
          }).format(new Date(item.createdAt)),
          groupId: item.kind,
          groupLabel: label(item.kind, ar),
          kind,
          read: item.read,
          href: item.href,
          activities: [],
        };
      }),
    [page, ar],
  );

  const copy: FeedCopy = {
    title: text.title,
    description: ar
      ? 'قرارات ومتابعات على مستوى المنصة.'
      : 'Decisions and follow-ups across the platform.',
    markAll: text.markAll,
    markAllProgress: ar ? 'بنعلّم العناصر كمقروءة…' : 'Marking items as read…',
    filterLabel: text.scopeL,
    filterAll: text.all,
    filterUnread: text.unread,
    markRead: text.markRead,
    markUnread: text.markUnread,
    markReadNamed: ar ? 'اعتبر {name} مقروءة' : 'Mark {name} as read',
    markUnreadNamed: ar ? 'رجّع {name} مش مقروءة' : 'Mark {name} as unread',
    unread: text.unread,
    open: text.go_approval,
    activityShow: text.stepsT,
    activityHide: text.stepsT,
    activityTitle: text.stepsT,
    groupCountLabel: text.showing,
    emptyAll: text.e_none_t,
    emptyAllHint: text.e_none_s,
    emptyUnread: text.e_read_t,
    emptyUnreadHint: text.e_read_s,
    unloadedUnreadTitle: text.e_read_t,
    unloadedUnreadHint: text.e_read_s,
    loadMore: ar ? 'اعرض المزيد' : 'Load more',
  };
  const setRead = async (id: string, read: boolean) => {
    const result = await markPoPriorityReadAction({ eventKey: id, read });
    if (!result.ok) {
      setError(true);
      return;
    }
    await load();
  };
  const markAll = async () => {
    setBusy(true);
    let next: string | null = null;
    const all: PoPriority[] = [];
    do {
      const result = await readPoPrioritiesAction({ limit: 100, cursor: next });
      if (!result.ok) {
        setError(true);
        setBusy(false);
        return;
      }
      all.push(...result.data.items);
      next = result.data.nextCursor;
    } while (next);
    for (let i = 0; i < all.length; i += 8) {
      const batch = all.slice(i, i + 8);
      const results = await Promise.all(
        batch.map((item) =>
          markPoPriorityReadAction({ eventKey: item.eventKey, read: true }),
        ),
      );
      if (results.some((result) => !result.ok)) {
        setError(true);
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    await load();
  };

  return (
    <main className="po-wd" dir={dir}>
      <header className="po-wd-head">
        <h1 className="m-0 text-large-title text-label">{text.title}</h1>
      </header>
      <PriorityFeed
        items={items}
        totalCount={page?.totalCount ?? 0}
        unreadCount={page?.unreadCount ?? 0}
        hasMore={!!cursor}
        loadingMore={busy}
        copy={copy}
        dir={dir}
        busy={busy}
        announcement=""
        onReadChange={(id, read) => void setRead(id, read)}
        onMarkAllRead={() => void markAll()}
        onLoadMore={() => cursor && void load(cursor, true)}
        banner={
          error ? (
            <p role="alert">
              {text.e_err_t} ·{' '}
              <button type="button" onClick={() => void load()}>
                {text.retry}
              </button>
            </p>
          ) : null
        }
      />
    </main>
  );
}
