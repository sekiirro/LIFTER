'use client';

/*
 * Trainer notifications (T11-1). Source: read_staff_notices (recipient-only, coaching-access wall).
 * Opening a notice marks it read; it never resolves the underlying request or task (prompt2 §31).
 * Actionable deadlines live in Priorities, not here (TP-BG-07).
 */
import { Bell, BellOff, RotateCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../../ds/Overlays';
import { useShellCopy } from '../../shell/wo/hooks';
import { markTrainerNoticeReadAction } from '../../../app/(app)/trainer-actions';
import { type StaffNotice } from '../../../lib/progress-coaching/food-replacement/notice-projection';
import {
  noticeHref,
  noticesIn,
  noticeText,
} from '../../../lib/trainer-portal/notices';
import { useTpPreview, useTpPreviewData } from './preview';

const bellCopy = {
  en: {
    title: 'Notifications',
    empty: 'You’re all caught up.',
    error: 'Notifications didn’t load.',
    retry: 'Try again',
    unread: '{n} unread',
    hint: 'Reading a notification doesn’t complete the task behind it.',
  },
  ar: {
    title: 'الإشعارات',
    empty: 'مفيش إشعارات جديدة.',
    error: 'معرفناش نحمّل الإشعارات.',
    retry: 'جرّب تاني',
    unread: '{n} مش مقروء',
    hint: 'قراية الإشعار مش بتقفل المهمة اللي وراه.',
  },
} as const;

/**
 * Not the server action itself: the page would not come to life until its answer is there. See the route.
 * `signed_out`: the session ran out, and the answer would be the sign-in page.
 */
async function readNotices(
  workspaceId?: string,
): Promise<StaffNotice[] | 'signed_out' | null> {
  const answer = await fetch(
    `/api/trainer-notices?workspace=${encodeURIComponent(workspaceId ?? '')}`,
    {
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    },
  );
  if (answer.type === 'opaqueredirect') return 'signed_out';
  return noticesIn(await answer.json());
}

export function TrainerBell({
  size,
  workspaceId,
}: {
  size: number;
  workspaceId?: string;
}) {
  const { m, locale } = useShellCopy();
  const c = bellCopy[locale === 'ar' ? 'ar' : 'en'];
  const preview = useTpPreview();
  const previewData = useTpPreviewData();
  const router = useRouter();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  // Preview: synthetic notices held in memory (reads are simulated). Live: fetched + polled.
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ok'; notices: StaffNotice[] }
  >(() =>
    preview
      ? {
          status: 'ok',
          notices: (previewData?.notices ?? []).filter(
            (n) => !workspaceId || n.workspaceId === workspaceId,
          ),
        }
      : { status: 'loading' },
  );
  const [, startTransition] = useTransition();

  /** Then nobody is asked every minute any more. Try again still asks. */
  const signedOut = useRef(false);
  const fetchNotices = useCallback(() => {
    if (preview) return;
    readNotices(workspaceId)
      .then((notices) => {
        signedOut.current = notices === 'signed_out';
        if (notices !== 'signed_out')
          return setState(
            notices ? { status: 'ok', notices } : { status: 'error' },
          );
        // What is on the screen stays; the next thing they press leads to the sign-in page.
        setState((was) => (was.status === 'ok' ? was : { status: 'error' }));
      })
      .catch(() => setState({ status: 'error' }));
  }, [preview, workspaceId]);

  const retry = () => {
    setState({ status: 'loading' });
    fetchNotices();
  };

  useEffect(() => {
    if (preview) return;
    fetchNotices();
    // Light polling while the tab is visible (same cadence class as the WO bell).
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !signedOut.current)
        fetchNotices();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [fetchNotices, preview]);

  const unread =
    state.status === 'ok' ? state.notices.filter((n) => !n.readAt).length : 0;

  const fmt = new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en',
    {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Africa/Cairo',
    },
  );

  const textOf = (notice: StaffNotice) =>
    noticeText(m as Record<string, string>, notice);
  const hrefOf = (notice: StaffNotice) => noticeHref(notice, preview);

  const openNotice = (notice: StaffNotice) => {
    setOpen(false);
    if (!notice.readAt) {
      setState((prev) =>
        prev.status === 'ok'
          ? {
              status: 'ok',
              notices: prev.notices.map((n) =>
                n.noticeId === notice.noticeId
                  ? { ...n, readAt: new Date().toISOString() }
                  : n,
              ),
            }
          : prev,
      );
      if (!preview)
        startTransition(async () => {
          const ok = await markTrainerNoticeReadAction(notice.noticeId).catch(
            () => false,
          );
          if (!ok) fetchNotices();
        });
    }
    router.push(hrefOf(notice));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* The count badge sits beside the trigger, not inside it, so the button's accessible
          name ("Notifications — 31 unread") never conflicts with the clipped "9+" text. */}
      <span className="tp-bell-wrap" style={{ width: size, height: size }}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="tp-icon-btn relative"
            style={{ width: size, height: size }}
            aria-label={
              unread
                ? `${c.title} — ${c.unread.replace('{n}', String(unread))}`
                : c.title
            }
          >
            <Bell size={18} aria-hidden />
          </button>
        </PopoverTrigger>
        {unread ? (
          <span className="tp-bell-badge" dir="ltr" aria-hidden>
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </span>
      <PopoverContent
        aria-labelledby={titleId}
        align="end"
        className="tp-bell-panel w-[360px] max-w-[calc(100vw-24px)] p-0"
      >
        <div className="flex items-center justify-between px-4 pb-2 pt-3">
          <h2 id={titleId} className="m-0 text-headline font-semibold">
            {c.title}
          </h2>
          {unread ? (
            <span className="text-footnote text-label-secondary">
              {c.unread.replace('{n}', String(unread))}
            </span>
          ) : null}
        </div>
        {state.status === 'loading' ? (
          <ul className="m-0 grid list-none gap-1 px-2 pb-3" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="tp-skel h-14 rounded-lg" />
            ))}
          </ul>
        ) : state.status === 'error' ? (
          <div
            className="grid justify-items-start gap-2 px-4 pb-4"
            role="alert"
          >
            <p className="m-0 text-subheadline text-label-secondary">
              {c.error}
            </p>
            <button type="button" className="tp-btn-secondary" onClick={retry}>
              <RotateCw size={14} aria-hidden />
              {c.retry}
            </button>
          </div>
        ) : state.notices.length === 0 ? (
          <div className="grid justify-items-center gap-2 px-4 pb-6 pt-3 text-center">
            <BellOff size={22} className="text-label-tertiary" aria-hidden />
            <p className="m-0 text-subheadline text-label-secondary">
              {c.empty}
            </p>
          </div>
        ) : (
          <ul className="m-0 max-h-[60vh] list-none overflow-y-auto p-1">
            {state.notices.map((notice) => (
              <li key={notice.noticeId}>
                <button
                  type="button"
                  className="tp-notice"
                  data-unread={!notice.readAt || undefined}
                  onClick={() => openNotice(notice)}
                >
                  <span className="tp-notice-dot" aria-hidden />
                  <span className="grid min-w-0 gap-0.5 text-start">
                    <span className="text-subheadline text-label">
                      {textOf(notice)}
                    </span>
                    <time
                      dateTime={notice.createdAt}
                      className="text-footnote text-label-secondary"
                    >
                      {fmt.format(new Date(notice.createdAt))}
                    </time>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 border-t border-separator px-4 py-2 text-caption-1 text-label-secondary">
          {c.hint}
        </p>
      </PopoverContent>
    </Popover>
  );
}
