'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell } from 'lucide-react';
import {
  readPoPrioritiesAction,
  markPoPriorityReadAction,
} from '../../../app/(app)/po-priorities-actions';
import type { PoPriorityPage } from '../../../lib/platform-owner/priorities.server';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import { useShellCopy } from '../../shell/wo/hooks';
import { Icon } from '../../priorities/icons';
import { ThemeStyle } from '../../priorities/shared';

export function PoPriorityBell({ size = 32 }: { size?: number }) {
  const { locale, dir } = useShellCopy();
  const copy = poCopy(locale);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<PoPriorityPage | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const hasOpened = useRef(false);
  const refreshUnreadCount = useCallback(async () => {
    const result = await readPoPrioritiesAction({ limit: 1 });
    if (result.ok) setUnreadCount(result.data.unreadCount);
  }, []);
  const load = useCallback(async () => {
    setBusy(true);
    const result = await readPoPrioritiesAction({ limit: 7 });
    setBusy(false);
    if (result.ok) {
      setPage(result.data);
      setUnreadCount(result.data.unreadCount);
      setFailed(false);
    } else setFailed(true);
  }, []);
  useEffect(() => {
    queueMicrotask(() => void refreshUnreadCount());
  }, [refreshUnreadCount]);
  useEffect(() => {
    if (open) {
      hasOpened.current = true;
      queueMicrotask(() => void load());
    } else if (hasOpened.current) {
      queueMicrotask(() => void refreshUnreadCount());
    }
  }, [open, load, refreshUnreadCount]);
  const label = unreadCount
    ? fill(copy.poPriorityBellUnread, { n: unreadCount })
    : copy.poPrioritiesTitle;
  return (
    <>
      <ThemeStyle />
      <span className="po-bell-wrap">
        <button
          ref={trigger}
          type="button"
          className="po-icon-btn"
          aria-label={label}
          title={label}
          aria-expanded={open}
          aria-haspopup="dialog"
          data-tour="po-notifications"
          style={{ width: size, height: size }}
          onClick={() => setOpen((value) => !value)}
        >
          <Bell size={18} strokeWidth={2} aria-hidden="true" />
        </button>
        {unreadCount > 0 ? (
          <span className="po-bell-badge" aria-hidden="true">
            <bdi dir="ltr">{unreadCount > 99 ? '99+' : unreadCount}</bdi>
          </span>
        ) : null}
      </span>
      {open
        ? createPortal(
            <>
              <div className="pr bp-scrim" onClick={() => setOpen(false)} />
              <section
                className="pr bpanel opening"
                dir={dir}
                role="dialog"
                aria-label={copy.poPrioritiesTitle}
              >
                <div className="bp-h">
                  <h2>{copy.poPrioritiesTitle}</h2>
                  <span className="u">
                    {page
                      ? fill(copy.poPriorityUnreadCount, {
                          n: page.unreadCount,
                        })
                      : ''}
                  </span>
                  <span className="sp" />
                  <button
                    type="button"
                    className="ib"
                    aria-label={copy.poPriorityClose}
                    onClick={() => setOpen(false)}
                  >
                    <Icon n="x" c="s14" />
                  </button>
                </div>
                {busy && !page ? (
                  <div className="bp-state" role="status">
                    {copy.loading}
                  </div>
                ) : null}
                {failed ? (
                  <div className="bp-state" role="alert">
                    {copy.poPriorityLoadFailed}{' '}
                    <button type="button" onClick={() => void load()}>
                      {copy.retry}
                    </button>
                  </div>
                ) : null}
                {page ? (
                  <div className="bp-list" role="list">
                    {page.items.map((item) => (
                      <div className="bit" role="listitem" key={item.eventKey}>
                        <div
                          className={`brow f-${item.kind === 'registration' || item.kind === 'capacity' || item.kind === 'payroll' ? 'approval' : item.kind === 'release' ? 'notice' : 'payment'}${item.read ? ' read' : ''}`}
                        >
                          <span className="udot" aria-hidden="true" />
                          <span className="tile">
                            <Icon
                              n={item.kind === 'release' ? 'bell' : 'alert'}
                            />
                          </span>
                          <span className="bm">
                            <span className="bl1">
                              {
                                copy[
                                  `poPriorityKind${item.kind}` as keyof typeof copy
                                ]
                              }
                            </span>
                            <span className="bl2">
                              {item.workspaceName} · {item.quantity}
                            </span>
                          </span>
                          {!item.read ? (
                            <button
                              type="button"
                              className="hit"
                              aria-label={copy.poPriorityMarkRead}
                              onClick={async () => {
                                await markPoPriorityReadAction({
                                  eventKey: item.eventKey,
                                  read: true,
                                });
                                await load();
                              }}
                            />
                          ) : null}
                        </div>
                      </div>
                    ))}
                    {page.items.length === 0 ? (
                      <div className="bp-state">{copy.poPriorityEmpty}</div>
                    ) : null}
                    <div className="bp-foot">
                      <Link
                        className="btn primary"
                        href="/priority"
                        onClick={() => setOpen(false)}
                      >
                        {copy.poPriorityOpenAll}
                      </Link>
                    </div>
                  </div>
                ) : null}
              </section>
            </>,
            document.body,
          )
        : null}
    </>
  );
}
