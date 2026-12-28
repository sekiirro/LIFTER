'use client';

/*
 * Global bell (S93-PO-5: one system, two views). Badge with the exact unread count and the
 * compact Priorities panel; data and read state come from the shared Priorities store.
 */
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { copyFor, fill, type Lang } from '../../../lib/priorities/model';
import {
  invalidatePriorities,
  loadPriorities,
  usePriorities,
} from '../../../lib/priorities/store';
import { BellPanel } from '../../priorities/BellPanel';
import { Icon } from '../../priorities/icons';
import {
  reducedMotion,
  RollingBadge,
  badgeText,
  ThemeStyle,
} from '../../priorities/shared';
import { useShellCopy } from './hooks';

export function NotificationsControl({
  size,
  workspaceId,
}: {
  size: number;
  workspaceId?: string;
}) {
  const { locale, dir } = useShellCopy();
  const lang: Lang = locale === 'ar' ? 'ar' : 'en';
  const c = copyFor(lang);
  const pathname = usePathname();
  const prevPathRef = useRef(pathname);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const [panel, setPanel] = useState<'closed' | 'open' | 'closing'>('closed');
  const store = usePriorities(workspaceId, {
    mode: panel === 'closed' ? 'count' : 'full',
  });
  const unread = store.unreadCount;

  // Refresh on route transitions so resolved items disappear without reload (P08W-05).
  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (workspaceId) invalidatePriorities(workspaceId);
    }
  }, [pathname, workspaceId]);

  const close = (restoreFocus: boolean) => {
    setPanel((p) => (p === 'open' ? 'closing' : p));
    window.setTimeout(
      () => setPanel((p) => (p === 'closing' ? 'closed' : p)),
      reducedMotion() ? 0 : window.innerWidth <= 719 ? 220 : 140,
    );
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  };

  const label = unread > 0 ? fill(c.bellL, { n: badgeText(unread) }) : c.bell0;
  return (
    <>
      <ThemeStyle />
      <span className="pr pr-bell" dir={dir}>
        <button
          ref={trigger}
          type="button"
          className="ib bell"
          aria-label={label}
          title={label}
          aria-expanded={panel === 'open'}
          aria-haspopup="dialog"
          data-testid="staff-notifications-bell"
          style={{ width: size, height: size }}
          onClick={() => {
            if (panel === 'open') return close(true);
            setPanel('open');
            if (workspaceId) void loadPriorities(workspaceId, { silent: true });
          }}
        >
          <Icon n="bell" />
          <RollingBadge value={unread} />
        </button>
      </span>
      {panel !== 'closed' && workspaceId ? (
        <BellPanel
          workspaceId={workspaceId}
          store={store}
          lang={lang}
          trigger={trigger}
          closing={panel === 'closing'}
          onClose={close}
        />
      ) : null}
    </>
  );
}
