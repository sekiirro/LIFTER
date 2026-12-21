'use client';

/*
 * Platform Owner global bell: reuses the approved WO BellPanelView implementation
 * (All/Unread tabs, group summary pills, row anatomy, mark-as-read & mark-all-read,
 * keyboard model, animations, and mobile sheet) adapted to cross-workspace PO priorities.
 */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import {
  markPoPriorityReadAction,
  readPoPrioritiesAction,
} from '../../../app/(app)/po-priorities-actions';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import {
  mapPoPrioritiesToRows,
  poPriorityCopy,
} from '../../../lib/platform-owner/priority-rows';
import type { PoPriorityPage } from '../../../lib/platform-owner/priority-types';
import type { Lang } from '../../../lib/priorities/model';
import { BellPanelView } from '../../priorities/BellPanel';
import {
  reducedMotion,
  RollingBadge,
  ThemeStyle,
} from '../../priorities/shared';
import { useShellCopy } from '../../shell/wo/hooks';

export function PoPriorityBell({ size = 32 }: { size?: number }) {
  const { locale, dir } = useShellCopy();
  const lang: Lang = locale === 'ar' ? 'ar' : 'en';
  const ar = lang === 'ar';
  const copy = poCopy(locale);
  const panelCopy = useMemo(() => poPriorityCopy(lang), [lang]);
  const router = useRouter();

  const [panel, setPanel] = useState<'closed' | 'open' | 'closing'>('closed');
  const [page, setPage] = useState<PoPriorityPage | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const trigger = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | null>(null);
  const hasOpened = useRef(false);

  useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const refreshUnreadCount = useCallback(async () => {
    const result = await readPoPrioritiesAction({ limit: 1 });
    if (result.ok) setUnreadCount(result.data.unreadCount);
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    const result = await readPoPrioritiesAction({ limit: 50 });
    setBusy(false);
    if (result.ok) {
      setPage(result.data);
      setUnreadCount(result.data.unreadCount);
      setFailed(false);
    } else {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void refreshUnreadCount());
  }, [refreshUnreadCount]);

  useEffect(() => {
    if (panel === 'open') {
      hasOpened.current = true;
      queueMicrotask(() => void load());
    } else if (panel === 'closed' && hasOpened.current) {
      queueMicrotask(() => void refreshUnreadCount());
    }
  }, [panel, load, refreshUnreadCount]);

  const closePanel = useCallback(
    (restoreFocus: boolean) => {
      setPanel((current) => (current === 'open' ? 'closing' : current));
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      closeTimer.current = window.setTimeout(
        () =>
          setPanel((current) => (current === 'closing' ? 'closed' : current)),
        reducedMotion() ? 0 : window.innerWidth <= 719 ? 220 : 140,
      );
      if (restoreFocus) trigger.current?.focus({ preventScroll: true });
    },
    [setPanel],
  );

  const rows = useMemo(
    () =>
      mapPoPrioritiesToRows(page?.items ?? [], ar).sort(
        (a, b) => b.arrived - a.arrived,
      ),
    [page, ar],
  );

  const markRead = useCallback(
    async (eventKey: string) => {
      const target = page?.items.find((item) => item.eventKey === eventKey);
      if (!target || target.read) return;
      setPage((old) =>
        old
          ? {
              ...old,
              unreadCount: Math.max(0, old.unreadCount - 1),
              items: old.items.map((item) =>
                item.eventKey === eventKey ? { ...item, read: true } : item,
              ),
            }
          : old,
      );
      setUnreadCount((count) => Math.max(0, count - 1));
      const result = await markPoPriorityReadAction({ eventKey, read: true });
      if (!result.ok) {
        await load();
      }
    },
    [page?.items, load],
  );

  const markAllRead = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      let cursor: string | null = null;
      const keys: string[] = [];
      do {
        const result = await readPoPrioritiesAction({ limit: 100, cursor });
        if (!result.ok) {
          setFailed(true);
          return;
        }
        keys.push(
          ...result.data.items
            .filter((item) => !item.read)
            .map((item) => item.eventKey),
        );
        cursor = result.data.nextCursor;
      } while (cursor);

      for (let i = 0; i < keys.length; i += 8) {
        const results = await Promise.all(
          keys
            .slice(i, i + 8)
            .map((eventKey) =>
              markPoPriorityReadAction({ eventKey, read: true }),
            ),
        );
        if (results.some((res) => !res.ok)) {
          setFailed(true);
          break;
        }
      }
      await load();
    } finally {
      setBusy(false);
    }
  }, [busy, load]);

  const navigate = (href: string) => {
    closePanel(false);
    router.push(href);
  };

  const status: 'loading' | 'ready' | 'error' = page
    ? 'ready'
    : failed
      ? 'error'
      : 'loading';

  const label = unreadCount
    ? fill(copy.poPriorityBellUnread, { n: unreadCount })
    : copy.poPrioritiesTitle;

  return (
    <>
      <ThemeStyle />
      <span className="pr pr-bell po-bell-wrap" dir={dir}>
        <button
          ref={trigger}
          type="button"
          className="po-icon-btn"
          aria-label={label}
          title={label}
          aria-expanded={panel === 'open'}
          aria-haspopup="dialog"
          data-tour="po-notifications"
          style={{ width: size, height: size }}
          onClick={() => {
            if (panel === 'open') return closePanel(true);
            setPanel('open');
          }}
        >
          <Bell size={18} strokeWidth={2} aria-hidden="true" />
          <RollingBadge value={unreadCount} />
        </button>
      </span>
      {panel !== 'closed' ? (
        <BellPanelView
          rows={rows}
          status={status}
          stale={failed && Boolean(page)}
          busy={busy}
          unreadCount={unreadCount}
          lang={lang}
          copy={panelCopy}
          trigger={trigger}
          closing={panel === 'closing'}
          onClose={closePanel}
          onOpenRow={(row) =>
            navigate(`/priority?item=${encodeURIComponent(row.key)}`)
          }
          onOpenGroup={(group) =>
            navigate(`/priority?group=${encodeURIComponent(group)}`)
          }
          onOpenAll={() => navigate('/priority')}
          onMarkRead={(key) => void markRead(key)}
          onMarkAllRead={() => void markAllRead()}
          onRetry={() => void load()}
          onRefresh={() => void load()}
        />
      ) : null}
    </>
  );
}
