'use client';

import { PageHeader } from '../../ds/PageHeader';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  registrationApprovalDetailAction,
  registrationApprovalInboxAction,
} from '../../../app/(app)/registration-approvals/actions';
import type { Locale } from '../../../lib/design/preferences';
import type { Messages } from '../../../lib/i18n';
import type {
  DetailData,
  InboxData,
  InboxItem,
  InboxQuery,
  InboxStatus,
} from '../../../lib/registration-approval/read';
import { createApprovalRequestKeyStore } from '../../registration-approval/approval-request-keys';
import { ApproveDialog, Portal, RejectDialog } from '../studio/Dialogs';
import { Inspector } from '../studio/Inspector';
import {
  PAGE_SIZE,
  cairoDay,
  money,
  reducedMotion,
  translator,
  type Tr,
} from '../studio/model';
import { Art, Avatar, Icon, Money, Sprite, Tween } from '../studio/ui';
import { amountText } from './format';
import '../studio/studio.css';

const TABS = [
  ['pending-approval', 'pending'],
  ['approved', 'approved'],
  ['rejected', 'rejected'],
] as const;
const SHORTCUTS = [
  ['k_move', '↑', '↓'],
  ['k_open', '↵'],
  ['k_appr', 'A'],
  ['k_rej', 'R'],
  ['k_tabs', '1', '2', '3'],
  ['k_search', '/'],
  ['k_close', 'Esc'],
  ['k_confirm', 'Ctrl', '↵'],
];
const ENTER_KEY = 'lifter-ra-entered';
type Pop = 'filter' | 'sort' | 'kbd' | null;
type DialogState = {
  kind: 'approve' | 'reject' | 'reconsider';
  d: DetailData;
} | null;

const tabName = (status: InboxStatus) => TABS.find(([s]) => s === status)![1];
const wide = () => window.innerWidth >= 1360;

function urlFor(query: InboxQuery): string {
  const params = new URLSearchParams({ workspace: query.workspaceId });
  if (query.status !== 'pending-approval') params.set('tab', query.status);
  if (query.search) params.set('q', query.search);
  if (query.packageName) params.set('package', query.packageName);
  if (query.currency) params.set('currency', query.currency);
  if (
    query.sort !== (query.status === 'pending-approval' ? 'oldest' : 'newest')
  )
    params.set('sort', query.sort);
  if (query.page > 1) params.set('page', String(query.page));
  return `/registration-approvals?${params.toString()}`;
}

/** Menu pattern: focus the current choice on open, arrows move between items. */
const focusChecked = (menu: HTMLElement | null) =>
  menu?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();

function menuKeys(e: React.KeyboardEvent<HTMLElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
  const at = items.indexOf(document.activeElement as HTMLElement);
  const to: Record<string, number> = {
    ArrowDown: at + 1,
    ArrowUp: at - 1,
    Home: 0,
    End: -1,
  };
  if (!(e.key in to)) return;
  e.preventDefault();
  e.stopPropagation();
  items.at(to[e.key]! % items.length)?.focus();
}

function pageList(page: number, last: number): (number | null)[] {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  const out: (number | null)[] = [1];
  if (page > 3) out.push(null);
  for (let i = Math.max(2, page - 1); i <= Math.min(last - 1, page + 1); i++)
    out.push(i);
  if (page < last - 2) out.push(null);
  out.push(last);
  return out;
}

export function RegistrationInbox({
  initialData,
  initialQuery,
  locale,
  initialNow,
  initialReviewId,
  workspaceName = '',
  role = 'workspace_owner',
}: {
  initialData: InboxData;
  initialQuery: InboxQuery;
  locale: Locale;
  messages: Messages;
  initialNow: number;
  initialReviewId?: string;
  workspaceName?: string;
  role?: 'platform_owner' | 'workspace_owner';
}) {
  const tr = useMemo(() => translator(locale), [locale]);
  const { t, num, ar } = tr;
  const { workspaceId } = initialQuery;
  const ws = `?workspace=${encodeURIComponent(workspaceId)}`;
  const [query, setQuery] = useState(initialQuery);
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState(initialQuery.search);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [updated, setUpdated] = useState(initialNow);
  const [now, setNow] = useState(initialNow);
  const [details, setDetails] = useState<Record<string, DetailData | 'error'>>(
    {},
  );
  const [sel, setSel] = useState<string | null>(initialReviewId ?? null);
  const [drawer, setDrawer] = useState(Boolean(initialReviewId));
  const [swap, setSwap] = useState(0);
  const [pop, setPop] = useState<Pop>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [live, setLive] = useState('');
  const [entering, setEntering] = useState(false);
  const [direction, setDirection] = useState('');
  const sequence = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const requested = useRef(new Set<string>());
  const [keys] = useState(() => createApprovalRequestKeyStore());

  const today = cairoDay(now);
  const tab = query.status;
  const pending = tab === 'pending-approval';
  const items = data.items;
  const last = Math.max(1, Math.ceil(data.matched / PAGE_SIZE));
  const filterCount = Number(!!query.packageName) + Number(!!query.currency);
  const filtered = Boolean(query.search || filterCount);
  const selected = sel ? details[sel] : undefined;
  const detail = selected && selected !== 'error' ? selected : null;
  const emptyWorkspace =
    !data.totals.pending && !data.totals.approved && !data.totals.rejected;

  const fetchDetail = useCallback(
    async (clientId: string) => {
      requested.current.add(clientId);
      let next: DetailData | 'error' = 'error';
      try {
        const read = await registrationApprovalDetailAction({
          workspaceId,
          clientId,
        });
        if (read.status === 'ok') next = read.item;
      } catch {}
      setDetails((all) => ({ ...all, [clientId]: next }));
    },
    [workspaceId],
  );

  const load = useCallback(async (next: InboxQuery) => {
    const mine = ++sequence.current; // stale responses never replace newer results
    setQuery(next);
    setFailed(false);
    window.history.replaceState(window.history.state, '', urlFor(next));
    try {
      const read = await registrationApprovalInboxAction(next);
      if (mine !== sequence.current) return null;
      if (read.status === 'ok') {
        requested.current.clear();
        setData(read);
        setUpdated(Date.now());
        if (read.page !== next.page) setQuery({ ...next, page: read.page });
        setLoading(false);
        return read;
      }
      setFailed(true);
    } catch {
      if (mine !== sequence.current) return null;
      setFailed(true);
    }
    setLoading(false);
    return null;
  }, []);

  /** Reload and keep the selection on a row that is still listed. */
  const refine = async (patch: Partial<InboxQuery>, selectFirst = false) => {
    const read = await load({ ...query, search, page: 1, ...patch });
    if (!read) return;
    setSel((current) => {
      if (
        !selectFirst &&
        current &&
        read.items.some((x) => x.client_id === current)
      )
        return current;
      return wide() ? (read.items[0]?.client_id ?? null) : null;
    });
    setLive(t('results', { n: num(read.matched) }));
  };

  useEffect(() => {
    if (search === query.search) return;
    const timer = setTimeout(() => void refine({ search }), 160);
    return () => clearTimeout(timer);
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  // First view: select the first row on wide screens; entrance plays once per session.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depends on the viewport
    if (wide()) setSel((s) => s ?? initialData.items[0]?.client_id ?? null);
    let played = true;
    try {
      played = sessionStorage.getItem(ENTER_KEY) === '1';
      sessionStorage.setItem(ENTER_KEY, '1');
    } catch {}
    if (played || reducedMotion()) return;
    setEntering(true);
  }, [initialData]);
  // The entrance class must come off, or its filled animations override later ones.
  useEffect(() => {
    if (!entering) return;
    const timer = setTimeout(() => setEntering(false), 1600);
    return () => clearTimeout(timer);
  }, [entering]);

  // Rows need plan and receipt facts that the list read does not carry.
  useEffect(() => {
    for (const item of items)
      if (!requested.current.has(item.client_id))
        void fetchDetail(item.client_id);
  }, [items, fetchDetail]);
  useEffect(() => {
    if (sel && !requested.current.has(sel)) void fetchDetail(sel);
  }, [sel, fetchDetail]);

  // Full-height work area under the shell's top bar.
  useLayoutEffect(() => {
    const measure = () => {
      const el = root.current;
      if (el)
        el.style.setProperty(
          '--ra-top',
          `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`,
        );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  // Sliding segmented-control pill.
  useLayoutEffect(() => {
    const place = () => {
      const on = tabs.current?.querySelector<HTMLElement>(
        '[aria-selected="true"]',
      );
      if (!on || !pill.current) return;
      pill.current.style.left = `${on.offsetLeft}px`;
      pill.current.style.width = `${on.offsetWidth}px`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [tab, data.totals, emptyWorkspace, locale]);

  const select = (clientId: string, focus = false) => {
    if (clientId !== sel) {
      setSel(clientId);
      setSwap((v) => v + 1);
      void fetchDetail(clientId); // always re-read: another person may have decided it
    }
    if (!wide()) setDrawer(true);
    root.current?.querySelector(`[data-open="${clientId}"]`)?.scrollIntoView?.({
      block: 'nearest',
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
    if (focus)
      requestAnimationFrame(() => document.getElementById('ra-inspT')?.focus());
  };
  const closeDrawer = () => {
    setDrawer(false);
    root.current?.querySelector<HTMLElement>(`[data-open="${sel}"]`)?.focus();
  };
  const step = async (delta: number) => {
    const at = items.findIndex((x) => x.client_id === sel);
    const near = items[at < 0 ? 0 : at + delta];
    if (near) return select(near.client_id);
    const page = query.page + delta;
    if (page < 1 || page > last) return;
    const read = await load({ ...query, page });
    const item = delta > 0 ? read?.items[0] : read?.items.at(-1);
    if (item) select(item.client_id);
  };
  const setTab = (status: InboxStatus) => {
    if (status === tab) return;
    const order =
      TABS.findIndex(([s]) => s === status) -
      TABS.findIndex(([s]) => s === tab);
    setDirection(order > 0 ? ' from-e' : ' from-s');
    setLoading(true);
    setDrawer(false);
    setSel(null);
    void refine(
      { status, sort: status === 'pending-approval' ? 'oldest' : 'newest' },
      true,
    );
    setLive(
      t('tabNow', {
        t: t(`tab_${tabName(status)}`),
        n: num(data.totals[tabName(status)]),
      }),
    );
  };
  const clearFilters = () => {
    setSearch('');
    void refine({ search: '', packageName: null, currency: null });
    searchRef.current?.focus();
  };
  const openDialog = (kind: 'approve' | 'reject' | 'reconsider') => {
    if (detail) setDialog({ kind, d: detail });
  };

  /** Server confirmed: the row collapses, then counts, totals and the list reconcile. */
  const decided = (clientId: string) => {
    const index = items.findIndex((x) => x.client_id === clientId);
    setLeaving(clientId);
    setTimeout(
      async () => {
        const read = await load(query);
        setLeaving(null);
        setDetails((all) => {
          const rest = { ...all };
          delete rest[clientId];
          return rest;
        });
        const neighbour =
          read?.items[Math.min(Math.max(index, 0), read.items.length - 1)]
            ?.client_id;
        setSel((current) =>
          current === clientId
            ? wide()
              ? (neighbour ?? null)
              : null
            : current,
        );
        if (!wide()) setDrawer(false);
      },
      reducedMotion() ? 0 : 300,
    );
  };
  const refreshStale = () => {
    if (sel) void fetchDetail(sel);
    void load(query);
  };

  // Page shortcuts. A and R only open the dialogs.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (dialog) return;
      const target = e.target as HTMLElement;
      const inField = /INPUT|TEXTAREA|SELECT/.test(target.tagName);
      if (e.key === 'Escape') {
        if (pop) {
          setPop(null);
          document.getElementById(`ra-${pop}-btn`)?.focus();
        } else if (drawer) closeDrawer();
        else if (inField && search) setSearch('');
        return;
      }
      if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
      if (failed || emptyWorkspace) return;
      if (
        target.closest?.(
          '[role="menu"],[role="dialog"],[data-shell-topbar],[data-sidebar]',
        )
      )
        return;
      const key = e.key.toLowerCase();
      if (key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (key === '?') setPop(pop === 'kbd' ? null : 'kbd');
      else if (key === '1' || key === '2' || key === '3')
        setTab(TABS[Number(key) - 1]![0]);
      else if (key === 'arrowdown' || key === 'j') {
        e.preventDefault();
        void step(1);
      } else if (key === 'arrowup' || key === 'k') {
        e.preventDefault();
        void step(-1);
      } else if (
        (key === 'a' || key === 'r') &&
        pending &&
        detail?.approval_state === 'pending-approval'
      ) {
        e.preventDefault();
        openDialog(key === 'a' ? 'approve' : 'reject');
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    if (!pop) return;
    const outside = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.rel')) setPop(null);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [pop]);

  const at = items.findIndex((x) => x.client_id === sel);
  const position = at < 0 ? 0 : (data.page - 1) * PAGE_SIZE + at + 1;
  const nextPending =
    dialog && pending
      ? items.find((x) => x.client_id !== dialog.d.client_id)
      : undefined;
  const sortLabel = pending
    ? t(query.sort === 'newest' ? 'sort_new' : 'sort_old')
    : t(query.sort === 'oldest' ? 'sort_oldest' : 'sort_recent');
  // Name order needs a server sort that does not exist yet.
  const sorts: [string, 'oldest' | 'newest' | null][] = pending
    ? [
        ['sort_old', 'oldest'],
        ['sort_new', 'newest'],
        ['sort_name', null],
      ]
    : [
        ['sort_recent', 'newest'],
        ['sort_oldest', 'oldest'],
        ['sort_name', null],
      ];
  const chips = [
    ...(query.currency
      ? [{ label: query.currency, patch: { currency: null } }]
      : []),
    ...(query.packageName
      ? [{ label: query.packageName, patch: { packageName: null } }]
      : []),
  ];
  const listState = (
    kind: 'done' | 'err' | 'find' | 'empty',
    title: string,
    sub: string,
    actions?: React.ReactNode,
  ) => (
    <div className="lstate" role={kind === 'err' ? 'alert' : 'status'}>
      <Art kind={kind} />
      <h2>{title}</h2>
      <p>{sub}</p>
      {actions && <div className="la">{actions}</div>}
    </div>
  );
  const listBody = () => {
    if (failed)
      return listState(
        'err',
        t('e_err_t'),
        t('e_err_s'),
        <button
          type="button"
          className="btn primary"
          onClick={() => void load(query)}
        >
          <Icon n="retry" c="s14" />
          {t('retry')}
        </button>,
      );
    if (loading)
      return Array.from({ length: 9 }, (_, i) => (
        <div className="skrow" key={i} aria-hidden="true">
          <span className="sk av0" />
          <span>
            <span className="sk" style={{ width: '42%', height: 13 }} />
            <span
              className="sk"
              style={{ width: '64%', height: 11, marginTop: 8 }}
            />
          </span>
          <span className="sk" style={{ width: '70%', height: 13 }} />
          <span className="sk" style={{ width: '60%', height: 11 }} />
        </div>
      ));
    if (items.length)
      return (
        <div className={`rows${direction}`} key={`${tab}-${data.page}`}>
          {items.map((item, i) => (
            <Row
              key={item.client_id}
              item={item}
              index={i}
              d={details[item.client_id]}
              tr={tr}
              now={now}
              selected={item.client_id === sel}
              leaving={item.client_id === leaving}
              onSelect={(focus) => select(item.client_id, focus)}
            />
          ))}
        </div>
      );
    if (filtered)
      return listState(
        'find',
        t('e_f_t'),
        t('e_f_s'),
        <button type="button" className="btn" onClick={clearFilters}>
          {t('f_reset')}
        </button>,
      );
    if (pending)
      return listState(
        'done',
        t('e_p_t'),
        t('e_p_s'),
        <>
          <Link className="btn" href={`/registration-links${ws}`}>
            <Icon n="link" c="s14" />
            {t('e_p_a')}
          </Link>
          <button
            type="button"
            className="btn ghost"
            onClick={() => setTab('approved')}
          >
            {t('e_p_b')}
          </button>
        </>,
      );
    return listState(
      'empty',
      t(`e_${tabName(tab)}_t`),
      t(`e_${tabName(tab)}_s`),
    );
  };

  const inspector = () => {
    if (detail)
      return (
        <Inspector
          key={`${detail.client_id}-${swap}`}
          d={detail}
          tr={tr}
          today={today}
          role={role}
          workspaceId={workspaceId}
          tab={tab}
          position={position}
          total={data.matched}
          stale={detail.approval_state !== tab && !dialog && !leaving}
          onStep={(delta) => void step(delta)}
          onClose={closeDrawer}
          onRefresh={refreshStale}
          onOpen={openDialog}
        />
      );
    if (selected === 'error')
      return (
        <div className="inone" role="alert">
          <Icon n="alert" />
          <p>{t('e_err_t')}</p>
          <button
            type="button"
            className="btn"
            onClick={() => void fetchDetail(sel!)}
          >
            {t('retry')}
          </button>
        </div>
      );
    if (sel)
      return (
        <div className="ib-in" aria-busy="true">
          <div className="skhd">
            <span
              className="sk"
              style={{ width: 48, height: 48, borderRadius: '50%' }}
            />
            <span style={{ flex: 1 }}>
              <span className="sk" style={{ width: '60%', height: 16 }} />
              <span
                className="sk"
                style={{ width: '40%', height: 12, marginTop: 8 }}
              />
            </span>
          </div>
          <span
            className="sk"
            style={{ height: 168, borderRadius: 18, marginTop: 22 }}
          />
          <span
            className="sk"
            style={{ height: 110, borderRadius: 14, marginTop: 18 }}
          />
        </div>
      );
    return (
      <div className="inone">
        <Icon n="person" />
        <p>{items.length ? t('pickOne') : ''}</p>
      </div>
    );
  };

  return (
    <div
      className={`ra ra-page${entering ? ' entering' : ''}`}
      ref={root}
      data-testid="approval-queue"
    >
      <Sprite />
      <PageHeader
        className="approval-header"
        icon={<Icon n="check-user" />}
        titleId="ra-h1"
        title={t('title')}
        subtitle={
          <span className="subtitle">
            <span dir="auto" className="wsl">
              {workspaceName}
            </span>
            <span className="dot" aria-hidden="true" />
            <span className="live" suppressHydrationWarning>
              <i aria-hidden="true" />
              {t('updated', { t: tr.time(updated) })}
            </span>
          </span>
        }
        actions={
          <div className="head-actions">
            <div className="rel">
              <button
                type="button"
                className="ib"
                id="ra-kbd-btn"
                aria-label={t('kbd')}
                title={t('kbd')}
                aria-haspopup="dialog"
                aria-expanded={pop === 'kbd'}
                onClick={() => setPop(pop === 'kbd' ? null : 'kbd')}
              >
                <Icon n="kbd" />
              </button>
              {pop === 'kbd' && (
                <div className="pop kpop" role="dialog" aria-label={t('kbdT')}>
                  <div className="lbl">{t('kbdT')}</div>
                  {SHORTCUTS.map(([label, ...k]) => (
                    <div className="kr" key={label}>
                      <span>{t(label!)}</span>
                      <span>
                        {k.map((x) => (
                          <kbd className="k" key={x}>
                            {x}
                          </kbd>
                        ))}
                      </span>
                    </div>
                  ))}
                  <p className="fine">{t('k_note')}</p>
                </div>
              )}
            </div>
          </div>
        }
      />

      {emptyWorkspace && !filtered ? (
        <div className="page">
          <div className="ews">
            <Art kind="empty" />
            <h2>{t('e_ws_t')}</h2>
            <p>{t('e_ws_s')}</p>
            <div className="ews-a">
              <Link className="btn primary" href={`/registration-links${ws}`}>
                <Icon n="link" c="s14" />
                {t('e_ws_a')}
              </Link>
            </div>
            <ol className="ews-steps">
              {[1, 2, 3].map((i) => (
                <li key={i}>
                  <span className="n tnum">{i}</span>
                  <span>{t(`e_ws_${i}`)}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      ) : (
        <div className="page">
          <div className="bar">
            <div
              className="seg tabs"
              role="tablist"
              aria-label={t('tabsL')}
              ref={tabs}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                e.preventDefault();
                e.stopPropagation();
                const delta = (e.key === 'ArrowRight') !== ar ? 1 : -1;
                const i = (TABS.findIndex(([s]) => s === tab) + delta + 3) % 3;
                setTab(TABS[i]![0]);
                e.currentTarget
                  .querySelectorAll<HTMLElement>('[role="tab"]')
                  [i]!.focus();
              }}
            >
              <span className="seg-pill" ref={pill} />
              {TABS.map(([status, name]) => (
                <button
                  type="button"
                  key={status}
                  role="tab"
                  id={`ra-tab-${name}`}
                  aria-controls="ra-list"
                  aria-selected={tab === status}
                  tabIndex={tab === status ? 0 : -1}
                  onClick={() => setTab(status)}
                >
                  <span>{t(`tab_${name}`)}</span>
                  <span className="n tnum">
                    <Tween value={data.totals[name]} fmt={num} />
                  </span>
                </button>
              ))}
            </div>
            <div className="search" role="search">
              <Icon n="search" c="s14" />
              <input
                ref={searchRef}
                type="search"
                maxLength={200}
                autoComplete="off"
                placeholder={t('searchPh')}
                aria-label={t('searchL')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search ? (
                <button
                  type="button"
                  className="ib clr"
                  aria-label={t('clear')}
                  onClick={() => {
                    setSearch('');
                    searchRef.current?.focus();
                  }}
                >
                  <Icon n="x" c="s14" />
                </button>
              ) : (
                <kbd aria-hidden="true">/</kbd>
              )}
            </div>
            <div className="rel fw">
              <button
                type="button"
                id="ra-filter-btn"
                className={`btn ghost sm fbtn${filterCount ? ' on' : ''}`}
                aria-haspopup="dialog"
                aria-expanded={pop === 'filter'}
                aria-label={t('filters')}
                onClick={() => setPop(pop === 'filter' ? null : 'filter')}
              >
                <Icon n="sliders" c="s14" />
                <span className="lb">{t('filters')}</span>
                {filterCount > 0 && (
                  <span className="fn tnum">{filterCount}</span>
                )}
              </button>
              {pop === 'filter' && (
                <div
                  className="pop fpop"
                  role="dialog"
                  aria-label={t('filters')}
                >
                  <div className="fg">
                    <div className="lbl">{t('f_cur')}</div>
                    {data.currencies.map((c) => (
                      <Option
                        key={c}
                        label={c}
                        checked={query.currency === c}
                        onChange={() =>
                          void refine({
                            currency: query.currency === c ? null : c,
                          })
                        }
                      />
                    ))}
                  </div>
                  <div className="fg">
                    <div className="lbl">{t('f_plan')}</div>
                    {['plan_single', 'plan_inst'].map((k) => (
                      <label className="fopt" key={k} aria-disabled="true">
                        <input type="checkbox" disabled />
                        <span className="cb" aria-hidden="true" />
                        <span className="fl">{t(k)}</span>
                        <span className="fk">{t('unsupported')}</span>
                      </label>
                    ))}
                  </div>
                  <div className="fg">
                    <div className="lbl">{t('f_pkg')}</div>
                    {data.packages.map((p) => (
                      <Option
                        key={p}
                        label={p}
                        checked={query.packageName === p}
                        onChange={() =>
                          void refine({
                            packageName: query.packageName === p ? null : p,
                          })
                        }
                      />
                    ))}
                  </div>
                  <div className="fft">
                    <span className="fnote" />
                    <button
                      type="button"
                      className="btn ghost sm"
                      disabled={!filterCount}
                      onClick={clearFilters}
                    >
                      {t('f_reset')}
                    </button>
                  </div>
                </div>
              )}
            </div>
            <div className="rel sw">
              <button
                type="button"
                id="ra-sort-btn"
                className="btn ghost sm"
                aria-haspopup="menu"
                aria-expanded={pop === 'sort'}
                aria-label={`${t('sortBy')}: ${sortLabel}`}
                onClick={() => setPop(pop === 'sort' ? null : 'sort')}
              >
                <Icon n="sort" c="s14" />
                <span className="lb">{sortLabel}</span>
              </button>
              {pop === 'sort' && (
                <div
                  className="pop spop"
                  role="menu"
                  aria-label={t('sortBy')}
                  ref={focusChecked}
                  onKeyDown={menuKeys}
                >
                  <div className="lbl">{t('sortBy')}</div>
                  {sorts.map(([label, value]) => (
                    <button
                      type="button"
                      key={label}
                      role="menuitemradio"
                      aria-checked={query.sort === value}
                      aria-disabled={!value || undefined}
                      title={value ? undefined : t('unsupported')}
                      onClick={() => {
                        if (!value) return;
                        setPop(null);
                        void refine({ sort: value });
                        document.getElementById('ra-sort-btn')?.focus();
                      }}
                    >
                      <span>{t(label)}</span>
                      <span className="ck">
                        <Icon n="check" c="s14" />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {pending && !failed && data.totals.pending > 0 && (
            <div className="sum">
              <div className="sum-l">
                <span className="sum-t">{t('sum_t')}</span>
                <span className="sum-s">
                  {t(
                    data.matched === 1
                      ? filtered
                        ? 'sum_scopeF1'
                        : 'sum_scopeA1'
                      : filtered
                        ? 'sum_scopeF'
                        : 'sum_scopeA',
                    { n: num(data.matched) },
                  )}
                </span>
              </div>
              <div className="sum-v">
                {data.pending_first_payments.length ? (
                  data.pending_first_payments.map((x) => (
                    <div className="tot" key={x.currency}>
                      <span
                        className={`sw c-${x.currency}`}
                        aria-hidden="true"
                      />
                      <bdi dir="ltr" className="money">
                        <span className="mv tnum">
                          <Tween
                            value={Number(x.amount_minor)}
                            ms={520}
                            fmt={(v) => amountText(String(v))}
                          />
                        </span>{' '}
                        <span className="mc">{x.currency}</span>
                      </bdi>
                    </div>
                  ))
                ) : (
                  <span className="sum-s">{t('sum_none')}</span>
                )}
              </div>
              <button
                type="button"
                className="ib sum-i"
                aria-label={t('sum_info')}
                title={t('sum_infoT')}
                onClick={() => setToast(t('sum_infoT'))}
              >
                <Icon n="info" c="s14" />
              </button>
            </div>
          )}

          {chips.length > 0 && (
            <div className="fchips">
              {chips.map((c) => (
                <button
                  type="button"
                  key={c.label}
                  className="fchip"
                  aria-label={t('removeF', { f: c.label })}
                  onClick={() => void refine(c.patch)}
                >
                  <span dir="auto">{c.label}</span>
                  <Icon n="x" c="s12" />
                </button>
              ))}
              <button type="button" className="lnk" onClick={clearFilters}>
                {t('f_reset')}
              </button>
            </div>
          )}

          <div className="work">
            <section className="listwrap" aria-labelledby="ra-h1">
              <div
                className="list"
                id="ra-list"
                role="tabpanel"
                aria-labelledby={`ra-tab-${tabName(tab)}`}
                aria-busy={loading}
              >
                {!failed && (loading || items.length > 0) && (
                  <div className="lh" aria-hidden="true">
                    <span />
                    <span>{t('col_client')}</span>
                    <span>
                      {t(tab === 'rejected' ? 'col_payment' : 'col_first')}
                    </span>
                    <span>{t(pending ? 'col_wait' : 'col_signed')}</span>
                    <span />
                  </div>
                )}
                {listBody()}
              </div>
              {!failed && !loading && items.length > 0 && (
                <div className="lfoot">
                  <span className="pinfo tnum">
                    {t('showing', {
                      a: num((data.page - 1) * PAGE_SIZE + 1),
                      b: num((data.page - 1) * PAGE_SIZE + items.length),
                      n: num(data.matched),
                    })}
                  </span>
                  {last > 1 && (
                    <nav className="pager" aria-label={t('pages')}>
                      <button
                        type="button"
                        className="ib"
                        disabled={data.page === 1}
                        aria-label={t('prevPage')}
                        onClick={() => void refine({ page: data.page - 1 })}
                      >
                        <Icon n="chevl" c="s14 flip" />
                      </button>
                      {pageList(data.page, last).map((n, i) =>
                        n === null ? (
                          <span
                            className="pgap"
                            aria-hidden="true"
                            key={`g${i}`}
                          >
                            …
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="pg tnum"
                            key={n}
                            aria-current={n === data.page ? 'page' : undefined}
                            aria-label={t('pageN', { n: num(n) })}
                            onClick={() => void refine({ page: n })}
                          >
                            {num(n)}
                          </button>
                        ),
                      )}
                      <button
                        type="button"
                        className="ib"
                        disabled={data.page === last}
                        aria-label={t('nextPage')}
                        onClick={() => void refine({ page: data.page + 1 })}
                      >
                        <Icon n="chev" c="s14 flip" />
                      </button>
                    </nav>
                  )}
                </div>
              )}
            </section>
            <div
              className={`backdrop${drawer ? ' show' : ''}`}
              onClick={closeDrawer}
            />
            <aside
              className={`insp${drawer ? ' open' : ''}${swap ? ' swap' : ''}`}
              aria-label={
                detail ? t('reviewOf', { n: detail.name }) : t('review')
              }
              tabIndex={-1}
            >
              {inspector()}
            </aside>
          </div>
        </div>
      )}

      <div className="sr" aria-live="polite">
        {live}
      </div>
      <div className={`toast${toast ? ' show' : ''}`} role="status">
        {toast}
      </div>

      {dialog && (
        <Portal>
          {dialog.kind === 'reject' ? (
            <RejectDialog
              d={dialog.d}
              tr={tr}
              role={role}
              workspaceId={workspaceId}
              keys={keys}
              onDecided={(id) => {
                setDialog(null);
                setToast(t('r_done', { n: dialog.d.name }));
                setLive(t('r_done', { n: dialog.d.name }));
                decided(id);
              }}
              onStale={refreshStale}
              onClose={() => setDialog(null)}
            />
          ) : (
            <ApproveDialog
              key={dialog.d.client_id}
              d={dialog.d}
              mode={dialog.kind}
              tr={tr}
              today={today}
              workspaceId={workspaceId}
              keys={keys}
              next={
                nextPending
                  ? { id: nextPending.client_id, name: nextPending.name }
                  : null
              }
              onDecided={(id) => {
                setLive(
                  t('s_ann', {
                    n: dialog.d.name,
                    a: money(
                      dialog.d.installments[0]!.amount_minor,
                      dialog.d.currency,
                    ),
                  }),
                );
                decided(id);
              }}
              onStale={refreshStale}
              onNext={(id) => {
                setDialog(null);
                select(id, true);
              }}
              onClose={() => setDialog(null)}
            />
          )}
        </Portal>
      )}
    </div>
  );
}

function Option({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="fopt">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="cb" aria-hidden="true">
        <Icon n="check" c="s12" />
      </span>
      <span className="fl">
        <bdi dir="auto">{label}</bdi>
      </span>
    </label>
  );
}

function Row({
  item,
  index,
  d,
  tr,
  now,
  selected,
  leaving,
  onSelect,
}: {
  item: InboxItem;
  index: number;
  d: DetailData | 'error' | undefined;
  tr: Tr;
  now: number;
  selected: boolean;
  leaving: boolean;
  onSelect: (focus: boolean) => void;
}) {
  const { t, num } = tr;
  const today = cairoDay(now);
  const detail = d && d !== 'error' ? d : null;
  const signup = Date.parse(item.signup_time);
  const approved = item.approval_state === 'approved';
  let sub = ' ';
  if (item.approval_state === 'pending-approval' && detail)
    sub =
      detail.installments.length === 1
        ? t('plan_single')
        : t('plan_firstOf', { n: num(detail.installments.length) });
  if (approved && detail?.receipt_date)
    sub = t('row_recv', {
      d: tr.onDay(
        cairoDay(Date.parse(`${detail.receipt_date}T12:00:00Z`)),
        today,
      ),
    });
  return (
    <div
      className={`it${leaving ? ' gone' : ''}`}
      style={{ '--i': index } as React.CSSProperties}
    >
      <div className="rw">
        <button
          type="button"
          className="row"
          data-open={item.client_id}
          aria-current={selected}
          aria-label={`${item.name}, ${item.package_name}`}
          onClick={(e) => onSelect(e.detail === 0)}
        >
          <Avatar name={item.name} />
          <span className="rmain">
            <span className="rn cut" title={item.name}>
              <bdi dir="auto">{item.name}</bdi>
            </span>
            <span className="rp cut">
              <span dir="auto">{item.package_name}</span>
            </span>
          </span>
          {item.approval_state === 'rejected' ? (
            <span className="c3">
              <span className="nopay">{t('row_nopay')}</span>
              <span className="ps">
                {detail
                  ? t('row_price', {
                      p: money(detail.price_minor, detail.currency),
                    })
                  : ' '}
              </span>
            </span>
          ) : (
            <span className="c3">
              <Money minor={item.first_amount_minor} currency={item.currency} />
              <span className="ps">{sub}</span>
            </span>
          )}
          <span className="c4">
            {item.approval_state === 'pending-approval' ? (
              <>
                <span className="wt tnum" suppressHydrationWarning>
                  {tr.waited(now - signup)}
                </span>
                <span className="ps">{t('waiting')}</span>
              </>
            ) : (
              <>
                <span className={`stt ${approved ? 'ok' : 'no'}`}>
                  <Icon n={approved ? 'checkc' : 'xc'} c="s12" />
                  <span>{tr.calDay(cairoDay(signup), today)}</span>
                </span>
                <span className="ps">{t(`st_${item.approval_state}`)}</span>
              </>
            )}
          </span>
          <span className="go">
            <Icon n="chev" c="s14 flip" />
          </span>
        </button>
      </div>
    </div>
  );
}
