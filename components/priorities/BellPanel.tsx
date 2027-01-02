'use client';

/*
 * The compact Priorities panel under the global bell, ported from the approved
 * prototype: All/Unread, group summary, seven latest rows, bottom sheet on phones.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  type GroupId,
  type Lang,
  type PriorityRow,
  copyFor,
  extractPriorityClientIds,
  FAMILY,
  fill,
  GROUP_TONE,
  GROUPS,
  KIND_ICON,
  rowLabel,
  summarize,
  toRow,
  plural,
} from '../../lib/priorities/model';
import type { PriorityCopy } from '../../lib/i18n/messages/s101-priorities.en';
import {
  loadPriorities,
  markAllPrioritiesRead,
  setPriorityRead,
  type PrioritiesState,
} from '../../lib/priorities/store';
import { ownerHref } from '../shell/owner-navigation';
import { Art, Icon } from './icons';
import {
  ConfirmPopover,
  reducedMotion,
  useClientFacts,
  useNow,
  useSegPill,
} from './shared';

const MAX_ROWS = 7;

export function BellPanel({
  workspaceId,
  store,
  lang,
  trigger,
  closing,
  onClose,
}: {
  workspaceId: string;
  store: PrioritiesState;
  lang: Lang;
  trigger: React.RefObject<HTMLButtonElement | null>;
  closing: boolean;
  onClose: (restoreFocus: boolean) => void;
}) {
  const router = useRouter();
  const now = useNow();
  const clientIds = useMemo(
    () => extractPriorityClientIds(store.items),
    [store.items],
  );
  const facts = useClientFacts(
    workspaceId,
    store.status === 'ready' ? (store.arrivals?.seq ?? 0) + 1 : 0,
    clientIds,
  );
  const rows = useMemo(
    () =>
      store.items
        .map((item) => toRow(item, lang, now, workspaceId, facts))
        .sort((a, b) => b.arrived - a.arrived),
    [store.items, lang, now, workspaceId, facts],
  );
  const go = (query: Record<string, string>) => {
    const href = ownerHref('priority', workspaceId);
    const extra = new URLSearchParams(query).toString();
    onClose(false);
    router.push(
      extra ? `${href}${href.includes('?') ? '&' : '?'}${extra}` : href,
    );
  };
  return (
    <BellPanelView
      rows={rows}
      status={store.status}
      stale={store.stale}
      busy={store.busy}
      unreadCount={store.unreadCount}
      lang={lang}
      trigger={trigger}
      closing={closing}
      onClose={onClose}
      onOpenRow={(row) => go({ item: row.key })}
      onOpenGroup={(group) => go({ group })}
      onOpenAll={() => go({})}
      onMarkRead={(key) => void setPriorityRead(workspaceId, key, true)}
      onMarkAllRead={() => void markAllPrioritiesRead(workspaceId)}
      onRetry={() => void loadPriorities(workspaceId)}
      onRefresh={() => void loadPriorities(workspaceId, { silent: true })}
    />
  );
}

export function BellPanelView({
  rows,
  status,
  stale,
  busy,
  unreadCount,
  lang,
  copy,
  trigger,
  closing,
  onClose,
  onOpenRow,
  onOpenGroup,
  onOpenAll,
  onMarkRead,
  onMarkAllRead,
  onRetry,
  onRefresh,
}: {
  rows: PriorityRow[];
  status: 'loading' | 'ready' | 'error';
  stale: boolean;
  busy: boolean;
  unreadCount: number;
  lang: Lang;
  copy?: PriorityCopy;
  trigger: React.RefObject<HTMLButtonElement | null>;
  closing: boolean;
  onClose: (restoreFocus: boolean) => void;
  onOpenRow: (row: PriorityRow) => void;
  onOpenGroup: (group: GroupId) => void;
  onOpenAll: () => void;
  onMarkRead: (key: string) => void;
  onMarkAllRead: () => void;
  onRetry: () => void;
  onRefresh: () => void;
}) {
  const c = copy ?? copyFor(lang);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const [scope, setScope] = useState<'all' | 'unread'>('all');
  const [linger, setLinger] = useState<ReadonlySet<string>>(new Set());
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [confirm, setConfirm] = useState<HTMLElement | null>(null);
  const panel = useRef<HTMLElement | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const pendingTimers = timers.current;
    return () => pendingTimers.forEach((t) => window.clearTimeout(t));
  }, []);

  const summary = useMemo(() => summarize(rows), [rows]);
  const list = rows.filter(
    (r) => scope === 'all' || !r.read || linger.has(r.key),
  );
  const shown = list.slice(0, MAX_ROWS);
  const rest = list.length - shown.length;
  const unread = unreadCount;
  const segRef = useSegPill(`${scope}${status}${unread}`);

  useLayoutEffect(() => {
    const place = () => {
      const box = panel.current;
      const button = trigger.current;
      if (!box || !button) return;
      if (window.innerWidth <= 719) {
        box.style.top = box.style.left = '';
        return;
      }
      const r = button.getBoundingClientRect();
      const w = box.offsetWidth || 400;
      let left = lang === 'ar' ? r.left - 4 : r.right - w + 4;
      left = Math.max(8, Math.min(window.innerWidth - w - 8, left));
      box.style.top = `${Math.round(r.bottom + 8)}px`;
      box.style.left = `${Math.round(left)}px`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [trigger, lang]);

  // D02-012: focus enters the dialog on open even while loading / empty.
  useEffect(() => {
    panel.current
      ?.querySelector<HTMLElement>('.bp-h .ib')
      ?.focus({ preventScroll: true });
  }, []);

  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || status !== 'ready') return;
    focused.current = true;
    const first =
      panel.current?.querySelector<HTMLElement>('.hit, .bp-f .btn') ??
      panel.current?.querySelector<HTMLElement>('.bp-h .ib');
    first?.focus({ preventScroll: true });
  }, [status]);

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement;
      if (
        panel.current?.contains(target) ||
        trigger.current?.contains(target) ||
        target.closest?.('.cpop')
      )
        return;
      onClose(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose(true);
        return;
      }
      if (
        event.key === 'Tab' &&
        panel.current &&
        !(event.target as HTMLElement).closest?.('.cpop')
      ) {
        // D02-012: contain Tab inside the dialog (loop first <-> last).
        const stops = [
          ...panel.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((el) => el.getClientRects().length > 0);
        if (stops.length === 0) {
          event.preventDefault();
          return;
        }
        const active = document.activeElement as HTMLElement | null;
        const at = active ? stops.indexOf(active) : -1;
        const last = stops.length - 1;
        if (
          at < 0 ||
          (event.shiftKey && at === 0) ||
          (!event.shiftKey && at === last)
        ) {
          event.preventDefault();
          stops[event.shiftKey ? last : 0]?.focus();
        }
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const hits = [
        ...(panel.current?.querySelectorAll<HTMLElement>('.hit') ?? []),
      ];
      const at = hits.indexOf(event.target as HTMLElement);
      if (at < 0) return;
      event.preventDefault();
      hits[
        Math.max(
          0,
          Math.min(hits.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)),
        )
      ]?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, trigger]);

  const read = (key: string) => {
    if (scope === 'unread') {
      const drop = (s: ReadonlySet<string>) =>
        new Set([...s].filter((k) => k !== key));
      setLinger((s) => new Set(s).add(key));
      const wait = reducedMotion() ? 0 : 700;
      timers.current.push(
        window.setTimeout(() => setGone((s) => new Set(s).add(key)), wait),
        window.setTimeout(() => {
          setLinger(drop);
          setGone(drop);
        }, wait + 300),
      );
    }
    onMarkRead(key);
  };

  const state = (
    art: 'err' | 'done' | 'empty',
    title: string,
    text: string,
    action?: React.ReactNode,
  ) => (
    <div className="bp-state" role={art === 'err' ? 'alert' : undefined}>
      <Art kind={art} />
      <h3>{title}</h3>
      <p>{text}</p>
      {action}
    </div>
  );

  const ready = status === 'ready';
  return createPortal(
    <>
      <div className="pr bp-scrim" onClick={() => onClose(true)} />
      <section
        className={`pr bpanel ${closing ? 'closing' : 'opening'}`}
        dir={dir}
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pr-bp-t"
        data-pr-layer
      >
        <div className="bp-h">
          <h2 id="pr-bp-t">{c.title}</h2>
          <span className="u">
            {ready ? (unread ? fill(c.bp_u, { n: unread }) : c.bp_u0) : ''}
          </span>
          <span className="sp" />
          {ready && unread ? (
            <button
              type="button"
              className="btn ghost sm"
              disabled={busy}
              onClick={(e) => setConfirm(e.currentTarget)}
            >
              {c.markAll}
            </button>
          ) : null}
          <button
            type="button"
            className="ib"
            aria-label={c.k_close}
            onClick={() => onClose(true)}
          >
            <Icon n="x" c="s14" />
          </button>
        </div>
        {stale && ready ? (
          <div className="banner" role="status">
            <Icon n="alert" c="s14" />
            <span>{c.stale}</span>
            <button type="button" className="lnk" onClick={onRefresh}>
              {c.retry}
            </button>
          </div>
        ) : null}
        {status === 'loading' ? (
          <div className="bp-list" aria-busy="true">
            {Array.from({ length: 4 }, (_, i) => (
              <div className="brow" key={i}>
                <span />
                <span className="sk" style={{ width: 26, height: 26 }} />
                <span>
                  <span className="sk" style={{ width: '50%', height: 12 }} />
                  <span
                    className="sk"
                    style={{ width: '80%', height: 10, marginTop: 7 }}
                  />
                </span>
                <span />
              </div>
            ))}
          </div>
        ) : status === 'error' ? (
          state(
            'err',
            c.e_err_t,
            c.e_err_s,
            <button type="button" className="btn" onClick={onRetry}>
              {c.retry}
            </button>,
          )
        ) : (
          <>
            <div className="bp-tabs">
              <div
                className="seg"
                role="radiogroup"
                aria-label={c.scopeL}
                ref={segRef}
              >
                <span className="seg-pill" />
                {(['all', 'unread'] as const).map((value) => (
                  <button
                    type="button"
                    role="radio"
                    key={value}
                    aria-checked={scope === value}
                    onClick={() => {
                      setScope(value);
                      setLinger(new Set());
                    }}
                  >
                    {value === 'all' ? c.all : c.unread}
                    {value === 'unread' ? (
                      <span className="n">{unread}</span>
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
            <div className="bp-sum">
              {GROUPS.filter((g) =>
                scope === 'all'
                  ? summary.group[g].all
                  : summary.group[g].unread,
              ).map((g) => (
                <button
                  type="button"
                  key={g}
                  style={{ '--fam': GROUP_TONE[g] } as React.CSSProperties}
                  title={fill(c.bp_go, { g: c[`g_${g}`] })}
                  onClick={() => onOpenGroup(g)}
                >
                  <span className="sw" aria-hidden="true" />
                  {c[`g_${g}`]}
                  <span className="k">
                    {scope === 'all'
                      ? summary.group[g].all
                      : summary.group[g].unread}
                  </span>
                </button>
              ))}
            </div>
            {shown.length ? (
              <div className="bp-list">
                <div className="bp-sec">{c.bp_latest}</div>
                <div role="list">
                  {shown.map((row) => (
                    <div
                      className={`bit${gone.has(row.key) ? ' gone' : ''}`}
                      role="listitem"
                      key={row.key}
                    >
                      <div>
                        <div
                          className={`brow f-${FAMILY[row.kind]}${row.read ? ' read' : ''}`}
                        >
                          <button
                            type="button"
                            className="hit"
                            aria-label={rowLabel(row, lang)}
                            onClick={() => onOpenRow(row)}
                          />
                          <span className="udot" aria-hidden="true" />
                          <span className="tile" aria-hidden="true">
                            <Icon n={KIND_ICON[row.kind]} />
                          </span>
                          <span className="bm">
                            <span className="bl1">
                              <bdi className="nm" dir="auto">
                                {row.name}
                              </bdi>
                              <span className="bt">{row.time}</span>
                            </span>
                            <span className="bl2">
                              <span className={`st ${row.status.tone}`}>
                                {row.status.tone === 'urgent' ? (
                                  <Icon n={row.status.icon} />
                                ) : null}
                                {row.status.label}
                              </span>
                              <span className="tx">{row.context}</span>
                            </span>
                          </span>
                          {row.read ? (
                            <span />
                          ) : (
                            <button
                              type="button"
                              className="mr"
                              aria-label={fill(c.mr, { n: row.name })}
                              title={c.markRead}
                              onClick={() => read(row.key)}
                            >
                              <Icon n="cimg" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              state(
                'done',
                rows.length ? c.e_read_t : c.e_none_t,
                rows.length
                  ? fill(c.e_read_s, { n: plural(rows.length, 'prio', lang) })
                  : c.e_none_s,
              )
            )}
            <div className="bp-f">
              <button type="button" className="btn primary" onClick={onOpenAll}>
                {c.bp_open}
              </button>
              {rest > 0 ? (
                <span className="mini">{fill(c.bp_more, { n: rest })}</span>
              ) : null}
            </div>
          </>
        )}
      </section>
      {confirm ? (
        <ConfirmPopover
          anchor={confirm}
          count={unread}
          lang={lang}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            onMarkAllRead();
          }}
        />
      ) : null}
    </>,
    document.body,
  );
}
