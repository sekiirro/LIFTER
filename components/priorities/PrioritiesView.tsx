'use client';

/*
 * /priority workspace (spec 033), a port of the approved Priorities prototype:
 * grouped directory with a sliding selection plate, docked/slide-over inspector,
 * toolbar, keyboard model and read-state choreography. Data and read state come
 * from the same store as the bell panel.
 */
import { PageHeader } from '../ds/PageHeader';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import {
  copyFor,
  extractPriorityClientIds,
  FAMILY,
  fill,
  fTime,
  GROUP_TONE,
  KIND_TONE_GROUP,
  GROUPS,
  KIND_ICON,
  KINDS,
  normalize,
  rowLabel,
  summarize,
  toRow,
  type GroupId,
  type Lang,
  type PriorityRow,
  type VKind,
  plural,
} from '../../lib/priorities/model';
import { formatPriorityAnnouncement } from '../../lib/priorities/present';
import {
  loadMorePriorities,
  loadPriorities,
  markAllPrioritiesRead,
  peekPriorities,
  setPriorityRead,
  usePriorities,
  type PrioritiesState,
} from '../../lib/priorities/store';
import { ownerHref } from '../shell/owner-navigation';
import { useShellCopy } from '../shell/wo/hooks';
import { useMediaQuery } from '../shell/wo/useMediaQuery';
import { Art, Icon } from './icons';
import { Inspector } from './Inspector';
import { frameHasKeys } from '../po/deck/pageKeys';
import {
  ConfirmPopover,
  reducedMotion,
  ThemeStyle,
  useClientFacts,
  useNow,
  useSegPill,
} from './shared';

const GROUP_LIMIT = 12;
const KIND_LIMIT = 50;
const ENTER_KEY = 'lifter-prio-entered';

const noSubscribe = () => () => {};
const hit = (root: ParentNode | null, key: string) =>
  root?.querySelector<HTMLElement>(`[data-hit="${CSS.escape(key)}"]`) ?? null;
const reveal = (root: ParentNode | null, key: string) =>
  hit(root, key)?.closest('.row')?.scrollIntoView?.({ block: 'nearest' });

function SkeletonBar() {
  return (
    <div className="bar">
      <span className="sk" style={{ width: 190, height: 32 }} />
      <span className="sk" style={{ width: '46%', height: 30 }} />
      <span style={{ flex: 1 }} />
      <span className="sk" style={{ width: 140, height: 32 }} />
    </div>
  );
}

function SkeletonRows() {
  return (
    <>
      <div className="gh">
        <span className="sk" style={{ width: 120, height: 12 }} />
      </div>
      {Array.from({ length: 9 }, (_, i) => (
        <div className="skrow" key={i}>
          <span />
          <span className="sk t" />
          <span>
            <span className="sk" style={{ width: '44%', height: 13 }} />
            <span
              className="sk"
              style={{ width: '68%', height: 11, marginTop: 8 }}
            />
          </span>
          <span className="sk" style={{ width: '100%', height: 22 }} />
          <span className="sk" style={{ width: '80%', height: 11 }} />
          <span />
        </div>
      ))}
    </>
  );
}

function SkeletonInspector() {
  return (
    <aside className="insp" aria-hidden="true">
      <div className="ib-in">
        <div className="ih">
          <span className="sk" style={{ width: 28, height: 28 }} />
          <span className="sk" style={{ width: '40%', height: 12 }} />
        </div>
        <div className="iwho">
          <span
            className="sk"
            style={{ width: 44, height: 44, borderRadius: '50%' }}
          />
          <span style={{ flex: 1 }}>
            <span className="sk" style={{ width: '60%', height: 18 }} />
          </span>
        </div>
        <span
          className="sk"
          style={{ width: '92%', height: 13, marginTop: 18 }}
        />
        <span
          className="sk"
          style={{ width: '70%', height: 13, marginTop: 8 }}
        />
      </div>
    </aside>
  );
}

export function PrioritiesSkeleton({ label }: { label?: string }) {
  return (
    <main className="pr prio" role="status" aria-busy="true" aria-label={label}>
      <ThemeStyle />
      <SkeletonBar />
      <div className="work">
        <section className="listwrap">
          <div className="list">
            <SkeletonRows />
          </div>
        </section>
        <SkeletonInspector />
      </div>
    </main>
  );
}

function Row({
  row,
  lang,
  selected,
  tab,
  count,
  gone,
  fresh,
  index,
  onSelect,
  onRead,
}: {
  row: PriorityRow;
  lang: Lang;
  selected: boolean;
  tab: boolean;
  count: number;
  gone: boolean;
  fresh: boolean;
  index: number;
  onSelect: (key: string) => void;
  onRead: (key: string) => void;
}) {
  const c = copyFor(lang);
  return (
    <div
      className={`it${gone ? ' gone' : ''}${fresh ? ' new' : ''}`}
      role="listitem"
      style={{ '--i': Math.min(index, 18) } as React.CSSProperties}
    >
      <div className="rw">
        <div
          className={`row f-${FAMILY[row.kind]}${row.read ? ' read' : ''}${selected ? ' sel' : ''}`}
        >
          <button
            type="button"
            className="hit"
            data-hit={row.key}
            tabIndex={tab ? 0 : -1}
            aria-current={selected ? 'true' : undefined}
            aria-label={rowLabel(row, lang)}
            onClick={() => onSelect(row.key)}
          />
          <span className="udot" aria-hidden="true" />
          <span className="tile" aria-hidden="true">
            <Icon n={KIND_ICON[row.kind]} />
          </span>
          <span className="rmain">
            <span className="rl1">
              <bdi className="nm" dir="auto">
                {row.name}
              </bdi>
              {count > 1 ? (
                <span className="multi" title={fill(c.multi, { n: count })}>
                  <Icon n="layers" c="s12" />
                  {count}
                </span>
              ) : null}
            </span>
            <span className="rl2">
              {row.context}
              {row.trainer ? (
                <span className="who-in">
                  <span className="sep">·</span>
                  <bdi dir="auto">{row.trainer}</bdi>
                </span>
              ) : null}
            </span>
          </span>
          <span className="who">
            {row.trainer ? (
              <>
                <Icon n="user" c="s14" />
                <bdi className="cut" dir="auto">
                  {row.trainer}
                </bdi>
              </>
            ) : null}
          </span>
          <span className={`st ${row.status.tone}`}>
            <Icon n={row.status.icon} />
            <span>{row.status.label}</span>
          </span>
          <span className="tm">{row.time}</span>
          {row.read ? (
            <span />
          ) : (
            <button
              type="button"
              className="mr"
              tabIndex={-1}
              aria-label={fill(c.mr, { n: row.name })}
              title={c.markRead}
              onClick={() => onRead(row.key)}
            >
              <Icon n="cimg" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function PrioritiesView({ workspaceId }: { workspaceId: string }) {
  const { locale, m } = useShellCopy();
  const store = usePriorities(workspaceId);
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
      store.items.map((item) => toRow(item, locale, now, workspaceId, facts)),
    [store.items, locale, now, workspaceId, facts],
  );
  const onRead = useCallback(
    (key: string, read: boolean) => setPriorityRead(workspaceId, key, read),
    [workspaceId],
  );
  return (
    <PrioritiesDirectory
      rows={rows}
      store={store}
      workspaceId={workspaceId}
      now={now}
      onRead={onRead}
      onMarkAll={() => markAllPrioritiesRead(workspaceId)}
      onRetry={() => loadPriorities(workspaceId)}
      onRefresh={() => loadPriorities(workspaceId, { silent: true })}
      onLoadMore={() => loadMorePriorities(workspaceId)}
      onQueryChange={(nextQuery) =>
        loadPriorities(workspaceId, { silent: true, query: nextQuery })
      }
      getUnread={() => peekPriorities(workspaceId).unreadCount}
      announcement={formatPriorityAnnouncement(
        store.announcement,
        new Map(store.items.map((item) => [item.key, item])),
        m,
      )}
    />
  );
}

function PrioritiesDirectory({
  rows,
  store,
  now,
  workspaceId,
  onRead,
  onMarkAll,
  onRetry,
  onRefresh,
  onLoadMore,
  onQueryChange,
  getUnread,
  announcement: storeAnnouncement,
}: {
  rows: PriorityRow[];
  store: Pick<
    PrioritiesState,
    'status' | 'totalCount' | 'unreadCount' | 'updatedAt' | 'stale' | 'busy'
  > &
    Partial<
      Pick<
        PrioritiesState,
        | 'arrivals'
        | 'announcement'
        | 'nextCursor'
        | 'loadingMore'
        | 'loadMoreFailed'
        | 'kindCounts'
        | 'unreadKindCounts'
        | 'matchedCount'
      >
    >;
  now: number;
  workspaceId: string;
  onRead: (key: string, read: boolean) => Promise<boolean | void>;
  onMarkAll: () => Promise<boolean | void>;
  onRetry: () => unknown;
  onRefresh: () => unknown;
  onLoadMore?: () => unknown;
  onQueryChange?: (query: {
    unreadOnly?: boolean;
    kind?: string | null;
    search?: string | null;
  }) => unknown;
  getUnread: () => number;
  announcement?: string;
}) {
  const { m, locale: lang } = useShellCopy();
  const c = copyFor(lang);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const params = useSearchParams();
  const wide = useMediaQuery('(min-width: 1360px)');
  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);

  const [scope, setScope] = useState<'all' | 'unread'>('all');
  const [kind, setKind] = useState<VKind | null>(null);
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState(false);
  const [closed, setClosed] = useState<ReadonlySet<GroupId>>(new Set());
  const [limits, setLimits] = useState<Partial<Record<GroupId, number>>>({});
  const [kindLimit, setKindLimit] = useState(KIND_LIMIT);
  const [linger, setLinger] = useState<ReadonlySet<string>>(new Set());
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [marking, setMarking] = useState(false);
  const [pending, setPending] = useState(0);
  // The label keeps its last count while the pill slides away.
  const [pillCount, setPillCount] = useState(0);
  if (pending && pending !== pillCount) setPillCount(pending);
  const [confirm, setConfirm] = useState<HTMLElement | null>(null);
  const [keys, setKeys] = useState(false);
  const [toast, setToast] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [entering, setEntering] = useState(false);

  const root = useRef<HTMLElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const plate = useRef<HTMLDivElement | null>(null);
  const search = useRef<HTMLInputElement | null>(null);
  const timers = useRef<number[]>([]);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => {
    const pendingTimers = timers.current;
    return () => pendingTimers.forEach((t) => window.clearTimeout(t));
  }, []);

  /* The header lives in the shell toolbar row. */
  const mounted = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const slot = mounted ? document.getElementById('pr-head-slot') : null;
  const workspaceName = slot?.dataset.workspaceName ?? '';

  const q = normalize(query);
  const visible = useMemo(
    () =>
      rows.filter(
        (r) =>
          (scope === 'all' ||
            !r.read ||
            linger.has(r.key) ||
            r.key === selected) &&
          (!kind || r.kind === kind) &&
          (!q ||
            normalize(`${r.name} ${r.trainer} ${r.packageName}`).includes(q)),
      ),
    [rows, scope, kind, q, linger, selected],
  );

  const sections = useMemo(() => {
    if (kind)
      return visible.length
        ? [
            {
              group: null,
              items: visible.slice(0, kindLimit),
              total: visible.length,
            },
          ]
        : [];
    return GROUPS.map((group) => {
      const all = visible.filter((r) => r.group === group);
      return {
        group,
        items: all.slice(0, limits[group] ?? GROUP_LIMIT),
        total: all.length,
      };
    }).filter((s) => s.total);
  }, [visible, kind, kindLimit, limits]);
  const shown = useMemo(() => sections.flatMap((s) => s.items), [sections]);

  const lastServerQueryKey = useRef<string>('all||');
  useEffect(() => {
    if (!onQueryChange) return;
    const trimmed = query.trim();
    const key = `${scope}|${kind ?? ''}|${trimmed}`;
    if (key === lastServerQueryKey.current) return;
    lastServerQueryKey.current = key;
    void onQueryChange({
      unreadOnly: scope === 'unread',
      kind,
      search: trimmed || null,
    });
  }, [onQueryChange, scope, kind, query]);

  const summary = useMemo(() => {
    const local = summarize(rows);
    const serverAll = store.kindCounts;
    const serverUnread = store.unreadKindCounts;
    if (!serverAll || Object.keys(serverAll).length === 0) return local;
    const mergedKind = { ...local.kind };
    for (const k of KINDS) {
      if (typeof serverAll[k] === 'number') {
        mergedKind[k] = {
          all: serverAll[k]!,
          unread:
            typeof serverUnread?.[k] === 'number'
              ? serverUnread[k]!
              : mergedKind[k].unread,
        };
      }
    }
    return { ...local, kind: mergedKind };
  }, [rows, store.kindCounts, store.unreadKindCounts]);
  const unread = store.unreadCount;
  const clientCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows)
      if (r.clientId) counts.set(r.clientId, (counts.get(r.clientId) ?? 0) + 1);
    return counts;
  }, [rows]);

  const current = selected ? (byKey.get(selected) ?? null) : null;
  const others = current?.clientId
    ? rows.filter(
        (r) => r.clientId === current.clientId && r.key !== current.key,
      )
    : [];
  const overlayOpen = detail && !wide && current !== null;

  const placePlate = useCallback((instant: boolean) => {
    const box = list.current;
    const mark = plate.current;
    if (!box || !mark) return;
    const row = box.querySelector<HTMLElement>('.row.sel');
    if (!row || row.closest('.grp.closed') || row.closest('.it.gone')) {
      mark.classList.remove('on');
      return;
    }
    const top =
      row.getBoundingClientRect().top -
      box.getBoundingClientRect().top +
      box.scrollTop;
    const jump = instant || !mark.classList.contains('on') || reducedMotion();
    mark.classList.toggle('jump', jump);
    mark.style.transform = `translateY(${Math.round(top)}px)`;
    mark.style.height = `${row.offsetHeight}px`;
    mark.classList.add('on');
  }, []);

  /* Selection slides the plate; data and layout changes re-place it instantly. */
  const lastSelected = useRef<string | null>(null);
  useLayoutEffect(() => {
    const moved = lastSelected.current !== selected;
    lastSelected.current = selected;
    placePlate(!moved);
  });
  useEffect(() => {
    const box = content.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => placePlate(true));
    observer.observe(box);
    return () => observer.disconnect();
  }, [placePlate, store.status]);

  /* Fill the viewport below the toolbar; list and inspector scroll on their own. */
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const size = () =>
      el.style.setProperty(
        '--pr-top',
        `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`,
      );
    size();
    window.addEventListener('resize', size);
    return () => window.removeEventListener('resize', size);
  }, [store.status]);

  /* One entrance per session. */
  const ready = store.status === 'ready';
  useEffect(() => {
    if (!ready || reducedMotion()) return;
    try {
      if (sessionStorage.getItem(ENTER_KEY) === '1') return;
      sessionStorage.setItem(ENTER_KEY, '1');
    } catch {
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntering(true);
    later(() => setEntering(false), 1500);
  }, [ready, later]);

  /* Bell row or summary chip: open with that item or group. */
  const wanted = params?.get('item') ?? null;
  const wantedGroup = params?.get('group') ?? null;
  useEffect(() => {
    if (!ready || (!wanted && !wantedGroup)) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setKind(null);
    setTyped('');
    setQuery('');
    const target = wanted ? byKey.get(wanted) : undefined;
    if (target) {
      if (target.read) setScope('all');
      setClosed((s) => new Set([...s].filter((g) => g !== target.group)));
      const index = rows
        .filter((r) => r.group === target.group)
        .findIndex((r) => r.key === target.key);
      setLimits((l) => ({
        ...l,
        [target.group]: Math.max(l[target.group] ?? GROUP_LIMIT, index + 1),
      }));
      setSelected(target.key);
      if (!wide) setDetail(true);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    const url = new URL(window.location.href);
    url.searchParams.delete('item');
    url.searchParams.delete('group');
    window.history.replaceState(null, '', url);
    later(() => {
      if (target) reveal(list.current, target.key);
      else if (wantedGroup)
        list.current
          ?.querySelector<HTMLElement>(
            `.grp[data-g="${CSS.escape(wantedGroup)}"]`,
          )
          ?.scrollIntoView?.({ block: 'start' });
    }, 60);
  }, [ready, wanted, wantedGroup, byKey, rows, wide, later]);

  /* Wide screens keep an item selected. */
  useEffect(() => {
    if (!ready || !wide || wanted) return;
    if (selected && byKey.has(selected)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelected(shown[0]?.key ?? null);
  }, [ready, wide, wanted, selected, byKey, shown]);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(typed), 120);
    return () => window.clearTimeout(timer);
  }, [typed]);

  /* New items: tint them, and offer a jump when the reader is further down. */
  useEffect(() => {
    if (!store.arrivals?.seq) return;
    const added = store.arrivals.keys;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFresh(new Set(added));
    later(() => setFresh(new Set()), 2200);
    if ((list.current?.scrollTop ?? 0) > 40)
      setPending((n) => n + added.length);
  }, [store.arrivals, later]);

  useEffect(() => {
    if (!store.announcement?.seq || !storeAnnouncement) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnnouncement(storeAnnouncement);
  }, [store.announcement?.seq, storeAnnouncement]);

  const say = useCallback(
    (message: string) => {
      setToast(message);
      later(() => setToast(''), 2800);
    },
    [later],
  );

  const collapse = useCallback(
    (key: string) => {
      const drop = (s: ReadonlySet<string>) =>
        new Set([...s].filter((k) => k !== key));
      setLinger((s) => new Set(s).add(key));
      setGone((s) => new Set(s).add(key));
      later(
        () => {
          setLinger(drop);
          setGone(drop);
        },
        reducedMotion() ? 0 : 300,
      );
    },
    [later],
  );

  const select = useCallback(
    (key: string, open = true) => {
      if (
        selected &&
        selected !== key &&
        scope === 'unread' &&
        byKey.get(selected)?.read
      )
        collapse(selected);
      setSelected(key);
      if (open && !wide) setDetail(true);
    },
    [selected, scope, byKey, collapse, wide],
  );

  const setRead = useCallback(
    (key: string, read: boolean) => {
      if (scope === 'unread' && read && key !== selected) {
        setLinger((s) => new Set(s).add(key));
        later(() => collapse(key), reducedMotion() ? 0 : 700);
      }
      void onRead(key, read).then((ok) => {
        if (ok === false) say(c.t_fail);
      });
    },
    [scope, selected, later, collapse, onRead, say, c.t_fail],
  );

  const markAll = () => {
    setConfirm(null);
    const count = getUnread();
    // Dots clear in a short wave; in Unread the rows stay, then leave together.
    const leaving =
      scope === 'unread'
        ? visible.filter((r) => !r.read && r.key !== selected).map((r) => r.key)
        : [];
    const still = reducedMotion();
    if (!still) {
      setMarking(true);
      setLinger((s) => new Set([...s, ...leaving]));
    }
    void onMarkAll().then((ok) => {
      say(ok === false ? c.t_fail : fill(c.t_allread, { n: count }));
      later(
        () => {
          setMarking(false);
          for (const key of leaving) {
            if (ok !== false) collapse(key);
            else setLinger((s) => new Set([...s].filter((k) => k !== key)));
          }
        },
        still ? 0 : 560,
      );
    });
  };

  const closeDetail = useCallback(() => {
    setDetail(false);
    later(() => {
      if (selected) hit(list.current, selected)?.focus({ preventScroll: true });
    }, 0);
  }, [selected, later]);

  /* Overlay inspector: focus stays inside. */
  useEffect(() => {
    if (!overlayOpen) return;
    const panel = root.current?.querySelector<HTMLElement>('.insp');
    const focusClose = () =>
      panel
        ?.querySelector<HTMLElement>(
          window.innerWidth <= 719 ? '.mback' : '.ib.x',
        )
        ?.focus({ preventScroll: true });
    later(focusClose, 40);
    const trap = (event: FocusEvent) => {
      const target = event.target as HTMLElement;
      if (
        panel &&
        !panel.contains(target) &&
        !target.closest('[data-pr-layer]')
      )
        focusClose();
    };
    document.addEventListener('focusin', trap);
    return () => document.removeEventListener('focusin', trap);
  }, [overlayOpen, later]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing =
        /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
        target.isContentEditable;
      if (event.key === 'Escape') {
        if (keys) setKeys(false);
        else if (overlayOpen) closeDetail();
        else if (target === search.current) {
          setTyped('');
          setQuery('');
        }
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || typing) return;
      if (target.closest?.('[role=dialog],[role=menu],[role=alertdialog]'))
        return;
      const box = list.current;
      if (!box) return;
      if (frameHasKeys()) return;
      const hits = [...box.querySelectorAll<HTMLElement>('.hit')].filter(
        (h) => !h.closest('.grp.closed,.it.gone'),
      );
      const inList = box.contains(target);
      const key = event.key;
      const at = hits.findIndex((h) =>
        inList && target.dataset.hit
          ? h === target
          : h.dataset.hit === selected,
      );
      const move = (to: number) => {
        const next = hits[Math.max(0, Math.min(hits.length - 1, to))];
        if (!next) return;
        event.preventDefault();
        if (wide) select(next.dataset.hit!, false);
        next.focus({ preventScroll: true });
        next.closest('.row')?.scrollIntoView?.({ block: 'nearest' });
      };
      if (inList && (key === 'ArrowDown' || key === 'j')) return move(at + 1);
      if (inList && (key === 'ArrowUp' || key === 'k')) return move(at - 1);
      if (inList && key === 'Home') return move(0);
      if (inList && key === 'End') return move(hits.length - 1);
      if (key === '/') {
        event.preventDefault();
        search.current?.focus();
        return;
      }
      if (key === '?') {
        event.preventDefault();
        setKeys((v) => !v);
        return;
      }
      const focused = target.dataset?.hit ?? selected;
      const row = focused ? byKey.get(focused) : undefined;
      if ((key === 'm' || key === 'M') && row && !row.read) {
        event.preventDefault();
        setRead(row.key, true);
        return;
      }
      if ((key === 'o' || key === 'O') && row?.href) {
        event.preventDefault();
        window.location.assign(row.href);
        return;
      }
      if (
        (key === 'j' || key === 'ArrowDown') &&
        !inList &&
        !target.closest?.('button,input,a')
      )
        move(Math.max(0, at));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [keys, overlayOpen, wide, closeDetail, selected, select, byKey, setRead]);

  const changeScope = (next: 'all' | 'unread') => {
    setScope(next);
    setLinger(new Set());
  };
  const changeKind = (next: VKind | null) => {
    setKind(next);
    setKindLimit(KIND_LIMIT);
    if (list.current) list.current.scrollTop = 0;
    if (wide) setSelected(null);
  };
  const toggleGroup = (group: GroupId) =>
    setClosed((s) => {
      const next = new Set(s);
      if (!next.delete(group)) next.add(group);
      return next;
    });
  const clearSearch = () => {
    setTyped('');
    setQuery('');
  };

  const segRef = useSegPill(`${scope}${lang}${rows.length}${unread}`);
  const loading = store.status === 'loading';
  const failed = store.status === 'error';
  const empty = ready && store.totalCount === 0 && rows.length === 0;
  const unreadHere = kind ? summary.kind[kind].unread : unread;
  const tabKey = shown.some((r) => r.key === selected)
    ? selected
    : (shown[0]?.key ?? null);

  const state = (
    art: 'err' | 'done' | 'empty',
    title: string,
    body: string,
    actions?: React.ReactNode,
  ) => (
    <div
      className={`lstate${art === 'err' ? ' err' : ''}`}
      role={art === 'err' ? 'alert' : 'status'}
    >
      <Art kind={art} />
      <h2>{title}</h2>
      <p>{body}</p>
      {actions ? <div className="acts">{actions}</div> : null}
    </div>
  );

  const renderRow = (row: PriorityRow, index: number) => (
    <Row
      key={row.key}
      row={row}
      lang={lang}
      selected={row.key === selected}
      tab={row.key === tabKey}
      count={row.clientId ? (clientCounts.get(row.clientId) ?? 0) : 0}
      gone={gone.has(row.key)}
      fresh={fresh.has(row.key)}
      index={index}
      onSelect={select}
      onRead={(key) => setRead(key, true)}
    />
  );

  let body: React.ReactNode;
  if (loading) body = <SkeletonRows />;
  else if (failed)
    body = state(
      'err',
      c.e_err_t,
      c.e_err_s,
      <button
        type="button"
        className="btn primary"
        onClick={() => void onRetry()}
      >
        <Icon n="retry" c="s14" />
        {c.retry}
      </button>,
    );
  else if (empty)
    body = state(
      'empty',
      c.e_none_t,
      c.e_none_s,
      <>
        <Link
          className="btn"
          href={`/registration-links?workspace=${workspaceId}`}
        >
          <Icon n="link" c="s14" />
          {c.e_links}
        </Link>
        <Link className="btn ghost" href={ownerHref('clients', workspaceId)}>
          {c.e_clients}
        </Link>
      </>,
    );
  else if (!sections.length)
    body = query
      ? state(
          'empty',
          c.e_match_t,
          fill(c.e_match_s, { q: query }),
          <button type="button" className="btn" onClick={clearSearch}>
            {c.clear}
          </button>,
        )
      : kind
        ? state(
            'empty',
            c.e_match_t,
            fill(c.e_kind_s, { k: c[`kc_${kind}`] }),
            <button
              type="button"
              className="btn"
              onClick={() => changeKind(null)}
            >
              {c.e_allTypes}
            </button>,
          )
        : state(
            'done',
            c.e_read_t,
            fill(c.e_read_s, { n: plural(rows.length, 'prio', lang) }),
            <button
              type="button"
              className="btn"
              onClick={() => changeScope('all')}
            >
              {c.e_read_a}
            </button>,
          );
  else
    body = sections.map((section, s) => {
      const offset = sections
        .slice(0, s)
        .reduce((n, x) => n + x.items.length, 0);
      const more = section.total - section.items.length;
      if (!section.group)
        return (
          <div key="flat">
            <div role="list" aria-label={c[`kc_${kind!}`]}>
              {section.items.map((r, i) => renderRow(r, offset + i))}
            </div>
            {more ? (
              <div className="lfoot">
                <span>
                  {fill(c.showing, {
                    a: section.items.length,
                    b: section.total,
                  })}
                </span>
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => setKindLimit((n) => n + KIND_LIMIT)}
                >
                  {fill(c.gMore, { n: Math.min(KIND_LIMIT, more) })}
                </button>
              </div>
            ) : null}
          </div>
        );
      const group = section.group;
      const isClosed = closed.has(group);
      const name = c[`g_${group}`];
      return (
        <section
          key={group}
          className={`grp${isClosed ? ' closed' : ''}`}
          data-g={group}
          style={{ '--fam': GROUP_TONE[group] } as React.CSSProperties}
        >
          <div className="gh" onClick={() => toggleGroup(group)}>
            <span className="gm" aria-hidden="true" />
            <h2 id={`gh-${group}`}>{name}</h2>
            <span className="gk">{section.total}</span>
            <span className="gd">{c[`gd_${group}`]}</span>
            <button
              type="button"
              className="tg"
              aria-expanded={!isClosed}
              aria-label={fill(isClosed ? c.gExp : c.gCol, { g: name })}
            >
              <Icon n="down" c="s14" />
            </button>
          </div>
          <div className="gbody" inert={isClosed}>
            <div>
              <div role="list" aria-labelledby={`gh-${group}`}>
                {section.items.map((r, i) => renderRow(r, offset + i))}
              </div>
              {more ? (
                <div className="gmore">
                  <button
                    type="button"
                    className="lnk"
                    onClick={() =>
                      setLimits((l) => ({
                        ...l,
                        [group]: (l[group] ?? GROUP_LIMIT) + GROUP_LIMIT * 2,
                      }))
                    }
                  >
                    {fill(c.gMore, { n: Math.min(GROUP_LIMIT * 2, more) })}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      );
    });

  const head = (
    <PageHeader
      className="pr pr-head"
      icon={<Icon n="bolt" />}
      title={c.title}
      subtitle={
        <span className="subtitle">
          {workspaceName ? (
            <>
              <span dir="auto" className="wsl">
                {workspaceName}
              </span>
              <span className="dot" aria-hidden="true" />
            </>
          ) : null}
          <span
            className={`live${failed || loading || store.stale ? ' off' : ''}`}
          >
            <i aria-hidden="true" />
            {loading
              ? c.loading
              : failed || store.stale || !store.updatedAt
                ? c.refreshFail
                : fill(c.updated, { t: fTime(store.updatedAt, lang) })}
          </span>
        </span>
      }
      actions={
        <div className="rel">
          <button
            type="button"
            className="ib kbd-btn"
            aria-label={c.kbd}
            title={c.kbd}
            aria-haspopup="dialog"
            aria-expanded={keys}
            onClick={() => setKeys((v) => !v)}
          >
            <Icon n="kbd" />
          </button>
          {keys ? (
            <div className="pop kpop" role="dialog" aria-label={c.kbd}>
              <div className="lbl">{c.kbd}</div>
              {(
                [
                  [['↑', '↓'], c.k_move],
                  [['↵'], c.k_open],
                  [['O'], c.k_go],
                  [['M'], c.k_read],
                  [['/'], c.k_search],
                  [['Esc'], c.k_close],
                  [['?'], c.k_help],
                ] as const
              ).map(([cap, text]) => (
                <div className="kr" key={text}>
                  <span>{text}</span>
                  <span>
                    {cap.map((k) => (
                      <kbd className="k" key={k}>
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      }
    />
  );

  const solo = failed || empty;
  return (
    <main
      className={`pr prio${entering ? ' entering' : ''}${marking ? ' marking' : ''}`}
      dir={dir}
      ref={root}
    >
      <ThemeStyle />
      {slot ? createPortal(head, slot) : <h1 className="sr">{c.title}</h1>}
      {solo ? null : loading ? (
        <SkeletonBar />
      ) : (
        <div className="bar">
          <div
            className="seg scope"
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
                tabIndex={scope === value ? 0 : -1}
                onClick={() => changeScope(value)}
                onKeyDown={(e) => {
                  if (!e.key.startsWith('Arrow')) return;
                  e.preventDefault();
                  e.stopPropagation();
                  changeScope(value === 'all' ? 'unread' : 'all');
                  (
                    (e.currentTarget.nextElementSibling ??
                      e.currentTarget.parentElement?.children[1]) as HTMLElement
                  )?.focus();
                }}
              >
                {value === 'all' ? c.all : c.unread}
                <span className="n">
                  {value === 'all' ? store.totalCount : unread}
                </span>
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label={c.kindsL}>
            <button
              type="button"
              className="chip all"
              aria-pressed={!kind}
              onClick={() => changeKind(null)}
            >
              {c.allTypes}
              <span className="k">
                {scope === 'all' ? store.totalCount : unread}
              </span>
            </button>
            {KINDS.filter((k) => summary.kind[k].all).map((k) => {
              const n =
                scope === 'all' ? summary.kind[k].all : summary.kind[k].unread;
              const group = KIND_TONE_GROUP[k];
              return (
                <button
                  type="button"
                  className="chip"
                  key={k}
                  aria-pressed={kind === k}
                  disabled={!n && kind !== k}
                  style={{ '--fam': GROUP_TONE[group] } as React.CSSProperties}
                  onClick={() => changeKind(kind === k ? null : k)}
                >
                  <span className="sw" aria-hidden="true" />
                  {c[`kc_${k}`]}
                  <span className="k">{n}</span>
                </button>
              );
            })}
          </div>
          <div className="search">
            <Icon n="search" c="s14" />
            <input
              ref={search}
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder={c.searchP}
              aria-label={c.searchL}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            {typed ? (
              <button
                type="button"
                className="ib clr"
                aria-label={c.clear}
                onClick={() => {
                  clearSearch();
                  search.current?.focus();
                }}
              >
                <Icon n="x" c="s14" />
              </button>
            ) : null}
            <kbd aria-hidden="true">/</kbd>
          </div>
          {/* No bulk-by-type RPC yet: the type action stays visible but unavailable. */}
          <button
            type="button"
            className="btn sm mark-all"
            disabled={!unreadHere || store.busy || Boolean(kind)}
            title={kind ? c.markKindNo : undefined}
            aria-label={kind ? fill(c.markKind, { n: unreadHere }) : c.markAll}
            onClick={(e) => setConfirm(e.currentTarget)}
          >
            <Icon n="checks" c="s14" />
            <span className="lb">
              {kind ? fill(c.markKind, { n: unreadHere }) : c.markAll}
            </span>
          </button>
        </div>
      )}
      {store.stale && ready ? (
        <div className="banner" role="status">
          <Icon n="alert" c="s14" />
          <span>{c.stale}</span>
          <button
            type="button"
            className="lnk"
            onClick={() => void onRefresh()}
          >
            {c.retry}
          </button>
        </div>
      ) : null}
      <div className={`work${solo ? ' solo' : ''}`}>
        <section className="listwrap" aria-label={c.title}>
          <button
            type="button"
            className={pending ? 'newpill show' : 'newpill'}
            tabIndex={pending ? 0 : -1}
            aria-hidden={!pending}
            onClick={() => {
              setPending(0);
              list.current?.scrollTo({ top: 0 });
            }}
          >
            <Icon n="up" c="s14" />
            {pillCount > 1 ? fill(c.newN, { n: pillCount }) : c.newOne}
          </button>
          <div
            className="list"
            ref={list}
            aria-busy={loading || undefined}
            onScroll={(e) => {
              if (pending && e.currentTarget.scrollTop <= 40) setPending(0);
            }}
          >
            <div className="plate" ref={plate} aria-hidden="true" />
            <div className="lc" ref={content}>
              {body}
              {ready && store.nextCursor && onLoadMore ? (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'center',
                    padding: '0.75rem 0 1.25rem',
                  }}
                >
                  <button
                    type="button"
                    className="btn sm"
                    disabled={store.loadingMore}
                    onClick={() => void onLoadMore()}
                  >
                    {store.loadingMore
                      ? lang === 'ar'
                        ? 'جاري التحميل…'
                        : 'Loading…'
                      : lang === 'ar'
                        ? 'عرض المزيد'
                        : 'Load more'}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </section>
        {solo ? null : loading ? (
          <SkeletonInspector />
        ) : (
          <Inspector
            row={current}
            others={others}
            lang={lang}
            now={now}
            messages={m}
            open={overlayOpen}
            onClose={closeDetail}
            onRead={setRead}
            onSelect={(key) => {
              const target = byKey.get(key);
              if (!target) return;
              setKind(null);
              clearSearch();
              setClosed(
                (s) => new Set([...s].filter((g) => g !== target.group)),
              );
              setLimits((l) => ({ ...l, [target.group]: rows.length }));
              select(key);
              later(() => reveal(list.current, key), 60);
            }}
          />
        )}
      </div>
      <div
        className={`backdrop${overlayOpen ? ' show' : ''}`}
        data-over-frame={overlayOpen || undefined}
        onClick={closeDetail}
      />
      {confirm ? (
        <ConfirmPopover
          anchor={confirm}
          count={unread}
          lang={lang}
          onCancel={() => {
            confirm.focus();
            setConfirm(null);
          }}
          onConfirm={markAll}
        />
      ) : null}
      <div className={`toast${toast ? ' show' : ''}`} role="status">
        {toast}
      </div>
      <div className="sr" aria-live="polite">
        {announcement}
      </div>
    </main>
  );
}
