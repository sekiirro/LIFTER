'use client';

import { Search, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { personOf, useLive, useToday, useWords } from './ctx';
import { Bones, Owing } from './Below';
import {
  bandOf,
  DAY,
  SOON,
  sum,
  type Figure,
  type Item,
  type Kind,
  type Owed,
  type Person,
} from './model';
import { Face, Failed, FileLink, Go, KindIcon, Name, Telegram } from './parts';
import { Answers, Facts, Matter } from './Place';
import type { OwedPage, Page } from './port';
import {
  clock,
  dateNo,
  formsN,
  gap,
  kindMany,
  long,
  num,
  task,
  tasksN,
  urgency,
  weekday,
  when,
  type Lang,
} from './words';

/**
 * The Platform Owner's focused view (components/po/overview/next, "Sheet"), carried over with its structure and its
 * timing: two sheets of the gym's colour lead the panel in and end up behind it; on a phone it comes from below and can be
 * pulled away. One difference: a browser-modal dialog makes every element of the page inert, which restyles the whole
 * Deck and holds the first frame of the entrance; here the panel stands in the same top layer and keeps the focus itself.
 */
const LEAVES = 360;
const STOPS =
  'button:not(:disabled), a[href], input, [tabindex]:not([tabindex="-1"])';
/** Back to what opened it; when that is gone, to the next thing to do. */
function backTo(was: HTMLElement | null) {
  if (!was) return;
  const next =
    was.isConnected && was !== document.body && was.getClientRects().length
      ? was
      : [
          ...document.querySelectorAll<HTMLElement>(
            '.tdy-place .tdy-go, .tdy-heroacts .tdy-go, .tdy h1',
          ),
        ].find((x) => x.offsetParent);
  next?.focus({ preventScroll: true });
}
export function Sheet({
  open,
  title,
  sub,
  onClose,
  children,
  lead,
  tools,
  foot,
}: {
  open: boolean;
  title: ReactNode;
  sub?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  lead?: ReactNode;
  /** Stays in place while the list under it scrolls. */
  tools?: ReactNode;
  foot?: ReactNode;
}) {
  const { l } = useToday();
  const w = useWords();
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pull = useRef<{ y: number; at: number } | null>(null);
  /* What it holds is on the page only while it can be seen, the way out included. */
  const [there, setThere] = useState(open);
  if (open && !there) setThere(true);
  const isOpen = () => !!ref.current?.matches(':popover-open');
  useEffect(() => {
    const el = ref.current!;
    if (open && !isOpen()) {
      opener.current = document.activeElement as HTMLElement;
      el.removeAttribute('data-pull');
      el.showPopover();
      el.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    }
    if (open) return;
    if (isOpen()) {
      /* The page has its focus back before the panel is gone, so a next panel can take it from there. */
      const mine = el.contains(document.activeElement);
      el.hidePopover();
      if (mine || document.activeElement === document.body)
        backTo(opener.current);
      opener.current = null;
    }
    const t = setTimeout(() => setThere(false), LEAVES);
    return () => clearTimeout(t);
  }, [open]);
  /* The page behind keeps its place: only the panel scrolls. */
  useEffect(() => {
    const el = ref.current!;
    const still = (e: Event) => {
      const body = (e.target as Element).closest?.('.tdy-sheet-body');
      if (!body || body.scrollHeight <= body.clientHeight) e.preventDefault();
    };
    el.addEventListener('wheel', still, { passive: false });
    return () => el.removeEventListener('wheel', still);
  }, []);
  const drop = (e: PointerEvent) => {
    const from = pull.current;
    pull.current = null;
    if (!from || !ref.current || !panel.current) return;
    const by = e.clientY - from.y;
    const speed = by / Math.max(1, e.timeStamp - from.at);
    /* Let go: it carries on from where the finger left it, either home or away. */
    panel.current.style.removeProperty('translate');
    if (by > 120 || (by > 24 && speed > 0.5)) onClose();
    else ref.current.removeAttribute('data-pull');
  };
  return (
    <div
      ref={ref}
      popover="manual"
      role="dialog"
      /* A closed panel is still in the page; the frame must not take it for an open one and hold the keys back. */
      aria-modal={open || undefined}
      data-state={open ? 'open' : 'closed'}
      className="tdy-sheet"
      aria-labelledby={id}
      dir={l === 'ar' ? 'rtl' : 'ltr'}
      lang={l}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          return onClose();
        }
        if (e.key !== 'Tab') return;
        const all = [
          ...e.currentTarget.querySelectorAll<HTMLElement>(STOPS),
        ].filter((x) => x.getClientRects().length);
        const at = all.indexOf(document.activeElement as HTMLElement);
        const end = e.shiftKey ? at <= 0 : at === all.length - 1;
        if (!end) return;
        e.preventDefault();
        all.at(e.shiftKey ? -1 : 0)?.focus();
      }}
    >
      <i className="tdy-shade" aria-hidden onClick={onClose} />
      <div className="tdy-side">
        <i className="tdy-sheet-layer" aria-hidden />
        <i className="tdy-sheet-layer" aria-hidden />
        <div className="tdy-sheet-in" ref={panel} tabIndex={-1}>
          {there ? (
            <>
              <header
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse') return;
                  if ((e.target as Element).closest('button, input, label'))
                    return;
                  pull.current = { y: e.clientY, at: e.timeStamp };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  if (!pull.current || !ref.current || !panel.current) return;
                  if (innerWidth > 700) return;
                  const by = e.clientY - pull.current.y;
                  ref.current.dataset.pull = '';
                  panel.current.style.translate = `0 ${by > 0 ? by : by / 6}px`;
                }}
                onPointerUp={drop}
                onPointerCancel={drop}
              >
                {lead}
                <div className="tdy-sheet-title">
                  <h2 id={id} tabIndex={-1}>
                    <span>{title}</span>
                  </h2>
                  {sub ? <p>{sub}</p> : null}
                </div>
                <button
                  type="button"
                  className="tdy-icon"
                  data-close
                  aria-label={w('close')}
                  onClick={onClose}
                >
                  <X aria-hidden />
                </button>
                {tools}
              </header>
              <div className="tdy-sheet-body">{children}</div>
              {foot ? <footer>{foot}</footer> : null}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
/** Which part of the work the full list opens at: the place it was opened from. */
export type Scope = {
  band?: Figure | null;
  kind?: Kind | null;
  day?: number;
  /** Within today: one stretch of it, with its true number. */
  span?: { from: number; to: number; n: number };
};
const PAGE = 30;
const further = (left: number, l: Lang) =>
  left <= PAGE
    ? l === 'ar'
      ? `كمان ${num(left)}`
      : `${num(left)} more`
    : l === 'ar'
      ? `كمان ${num(PAGE)} من ${num(left)}`
      : `${num(PAGE)} more of ${num(left)}`;

/** Rows that stay in the list slide to their new place when `on` changes. */
function useSettle(on: unknown) {
  const box = useRef<HTMLDivElement>(null);
  const tops = useRef(new Map<string, number>());
  const last = useRef(on);
  useLayoutEffect(() => {
    const rows = [
      ...(box.current?.querySelectorAll<HTMLElement>('li[data-row]') ?? []),
    ].slice(0, 24);
    const now = new Map(rows.map((r) => [r.dataset.row!, r.offsetTop]));
    if (
      last.current !== on &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      for (const r of rows) {
        const was = tops.current.get(r.dataset.row!);
        const by = was === undefined ? 0 : was - now.get(r.dataset.row!)!;
        if (by)
          r.animate([{ translate: `0 ${by}px` }, { translate: '0 0' }], {
            duration: 320,
            easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
          });
      }
    last.current = on;
    tops.current = now;
  });
  return box;
}

/** One long answer, read page by page. A newer question ends the older one, whatever arrives first. */
function usePages<T extends { next: string | null }, R>(
  key: string,
  ask: (after: string | null) => Promise<T | null>,
  rowsOf: (p: T) => R[],
  on: boolean,
) {
  const [got, setGot] = useState<{
    key: string;
    head: T;
    rows: R[];
    next: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const turn = useRef(0);
  const call = useRef(ask);
  useEffect(() => {
    call.current = ask;
  });
  const read = useCallback(
    async (after: string | null) => {
      const mine = ++turn.current;
      setBusy(true);
      setFailed(null);
      const p = await call.current(after);
      if (mine !== turn.current) return;
      setBusy(false);
      if (!p) return setFailed(key);
      setGot((was) => ({
        key,
        head: p,
        rows:
          after && was?.key === key ? [...was.rows, ...rowsOf(p)] : rowsOf(p),
        next: p.next,
      }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- how rows are taken from a page never changes
    [key],
  );
  useEffect(() => {
    if (!on) return;
    /* The first question at once; while somebody types, the last one after a breath. */
    const t = setTimeout(() => void read(null), turn.current ? 180 : 0);
    return () => {
      clearTimeout(t);
      turn.current += 1;
    };
  }, [on, read]);
  return {
    got,
    fresh: got?.key === key,
    busy,
    failed: failed === key,
    more: () => read(got!.next),
    retry: () => read(got?.key === key ? got.next : null),
  };
}

type Row = { i: Item; p: Person; at?: number };

/** All tasks of one scope: searched, filtered and paged where they are kept. One row is one task. */
export function Everyone({
  open,
  scope,
  onClose,
  onPick,
}: {
  open: boolean;
  scope: Scope;
  onClose: () => void;
  onPick: (i: Item, page: { people: Record<string, Person> }) => void;
}) {
  const { day, l, port, denied } = useToday();
  const w = useWords();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind | null>(scope.kind ?? null);
  const done = scope.band === 'done';
  const span = scope.span;
  const bands: Figure[] =
    scope.kind === 'food'
      ? ['later']
      : span
        ? ['late', 'today']
        : scope.day !== undefined
          ? ['later']
          : scope.band
            ? [scope.band]
            : ['late', 'today', 'later'];
  const list = usePages<Page, Row>(
    `${kind ?? ''}|${q.trim()}|${day.stamp ?? ''}`,
    async (after) => {
      const p = await port.page(day, {
        bands,
        kinds: kind ? [kind] : undefined,
        day: span ? undefined : scope.day,
        span: span && { from: span.from, to: span.to + 1 },
        search: q,
        after,
        by: 'item',
        limit: PAGE,
      });
      if (p === 'denied') denied();
      if (!p || p === 'denied') return null;
      return p;
    },
    (p) =>
      done
        ? p.finished.map((f) => ({
            i: { id: f.id, who: f.who, kind: f.kind, from: f.at, due: null },
            p: p.people[f.who]!,
            at: f.at,
          }))
        : p.items.map((i) => ({ i, p: p.people[i.who]! })),
    open,
  );
  const hits = list.got?.rows ?? [];
  /* The number of a group is the server's; one stretch or one day has the number of its own answer. */
  const totalOf = (b: Figure) =>
    kind ? day.totals[b][kind] : sum(day.totals[b]);
  const head = list.got?.head;
  const every =
    span || scope.day !== undefined
      ? (head?.total ?? span?.n ?? day.days.find((d) => d.day === scope.day)?.n)
      : bands.reduce((a, b) => a + totalOf(b), 0);
  const title = scope.span
    ? `${clock(scope.span.from)}–${clock(scope.span.to)}`
    : scope.day !== undefined
      ? `${weekday(day.cal, scope.day, l)} ${dateNo(day.cal, scope.day)}`
      : done
        ? w('finished')
        : scope.kind === 'food'
          ? w('food')
          : scope.band
            ? w(scope.band)
            : w('everyone');
  let count = 0;
  /* The time stands first and in one column, so a client and their deadline are read as one line. */
  const row = (s: Row, n: number) => {
    const i = s.i;
    const { p } = s;
    const late = !s.at && i.due !== null && i.due < day.now;
    const soon = !s.at && !late && i.due !== null && i.due - day.now < SOON;
    return (
      <li
        key={i.id}
        data-row={i.id}
        data-far={count++ > 13 || undefined}
        style={{ '--nth': Math.min(n, 9) } as CSSProperties}
      >
        <button
          type="button"
          onClick={() => onPick(i, { people: { [i.who]: p } })}
        >
          <Face who={i.who} of={p} />
          <span>
            <b>
              <Name who={i.who} of={p} />
            </b>
            <small>
              <KindIcon kind={i.kind} />
              {task(i, l)}
            </small>
          </span>
          <em data-late={late || undefined} data-soon={soon || undefined}>
            <b>
              {s.at
                ? clock(s.at)
                : late
                  ? urgency(i, day, l)
                  : i.due === null
                    ? long(gap(day.cal, i.from, day.now), l)
                    : clock(i.due)}
            </b>
            <small>
              {s.at
                ? w('done')
                : late
                  ? when(day.cal, i.due!, l)
                  : i.due === null
                    ? w('waitsShort')
                    : i.due < DAY
                      ? urgency(i, day, l)
                      : `${weekday(day.cal, Math.floor(i.due / DAY), l)} ${dateNo(day.cal, Math.floor(i.due / DAY))}`}
            </small>
          </em>
        </button>
      </li>
    );
  };
  const settle = useSettle(list.got?.key);
  const kinds = (['checkin', 'plan', 'food'] as const).filter(
    (k) =>
      !(
        k === 'food' &&
        (scope.day !== undefined ||
          scope.band === 'late' ||
          scope.band === 'today')
      ),
  );
  const at = kind ? kinds.indexOf(kind) + 1 : 0;
  return (
    <Sheet
      open={open}
      title={title}
      onClose={onClose}
      sub={
        list.fresh && q.trim()
          ? `${num(head!.matched)} ${w('of')} ${tasksN(every ?? 0, l)}`
          : every === undefined
            ? undefined
            : tasksN(every, l)
      }
      tools={
        <div className="tdy-find">
          <label>
            <Search aria-hidden />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={w('search')}
              aria-label={w('search')}
            />
            {q ? (
              <button
                type="button"
                className="tdy-wipe"
                aria-label={w('wipe')}
                onClick={(e) => {
                  setQ('');
                  e.currentTarget
                    .parentElement!.querySelector('input')!
                    .focus();
                }}
              >
                <X aria-hidden />
              </button>
            ) : null}
          </label>
          {scope.kind ? null : (
            <div
              role="group"
              aria-label={title}
              className="tdy-kinds"
              style={{ '--at': at, '--of': kinds.length + 1 } as CSSProperties}
            >
              <i aria-hidden />
              <button
                type="button"
                aria-pressed={!kind}
                onClick={() => setKind(null)}
              >
                {w('allKinds')}
              </button>
              {kinds.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => setKind(kind === k ? null : k)}
                >
                  {/* A label of its own, not a word in a sentence. */}
                  {kindMany(k, l).replace(/^[a-z]/, (c) => c.toUpperCase())}
                </button>
              ))}
            </div>
          )}
        </div>
      }
    >
      {/* Another kind is the same list with fewer or more people: who stays moves to their new place. */}
      <div
        className="tdy-list"
        ref={settle}
        aria-busy={list.busy || undefined}
        data-old={!list.fresh || undefined}
      >
        {!list.got ? (
          list.failed ? (
            <Failed onRetry={list.retry}>{w('cantList')}</Failed>
          ) : (
            <Bones n={6} />
          )
        ) : hits.length === 0 && list.fresh ? (
          <p className="tdy-quiet">{w(q.trim() ? 'noMatch' : 'noneOf')}</p>
        ) : (
          <>
            {bands.map((b) => {
              const its =
                done || bands.length === 1 || span
                  ? b === bands[0]
                    ? hits
                    : []
                  : hits.filter((s) => bandOf(s.i, day.now) === b);
              return its.length ? (
                <section key={b} data-k={b}>
                  {bands.length > 1 && !span ? (
                    <h3>
                      <i aria-hidden />
                      {w(b)}{' '}
                      {/* While somebody searches only the whole has a true number, and that stands above. */}
                      {q.trim() ? null : <b>{num(totalOf(b))}</b>}
                    </h3>
                  ) : null}
                  <ul>{its.map((s, n) => row(s, n))}</ul>
                </section>
              ) : null;
            })}
            {list.failed ? (
              <Failed onRetry={list.retry}>{w('cantList')}</Failed>
            ) : list.fresh && list.got.next ? (
              <button
                type="button"
                className="tdy-link"
                disabled={list.busy}
                onClick={list.more}
              >
                {further(head!.matched - hits.length, l)}
              </button>
            ) : null}
          </>
        )}
      </div>
    </Sheet>
  );
}

/** Every overdue form, the required ones first. */
export function AllOwed({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { day, l, port, denied } = useToday();
  const w = useWords();
  const list = usePages<OwedPage, { o: Owed; p: Person }>(
    `owed|${day.stamp ?? ''}`,
    async (after) => {
      const p = await port.owed(day, after);
      if (p === 'denied') denied();
      if (!p || p === 'denied') return null;
      return p;
    },
    (p) => p.rows.map((o) => ({ o, p: p.people[o.who]! })),
    open,
  );
  const total = list.got?.head.total ?? day.owedTotal;
  /* The server's order: required first, then the oldest. */
  const rows = list.got?.rows ?? [];
  return (
    <Sheet
      open={open}
      title={w('overdueForms')}
      sub={formsN(total, l)}
      onClose={onClose}
    >
      <div className="tdy-list tdy-owes">
        {list.got ? (
          <ul>
            {rows.map(({ o, p }) => (
              <Owing key={o.id} o={o} of={p} />
            ))}
          </ul>
        ) : list.failed ? null : (
          <Bones n={6} />
        )}
        {list.failed ? (
          <Failed onRetry={list.retry}>{w('cantOwed')}</Failed>
        ) : list.got?.next ? (
          <button
            type="button"
            className="tdy-link"
            disabled={list.busy}
            onClick={list.more}
          >
            {further(total - rows.length, l)}
          </button>
        ) : null}
      </div>
    </Sheet>
  );
}

/** Phone: the answers and what surrounds them, from below. */
export function Peek({
  open: shown,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { day, l } = useToday();
  const { sel } = useLive();
  const w = useWords();
  if (!sel) return null;
  return (
    <Sheet
      open={shown}
      title={personOf(day, sel.who).name}
      sub={task(sel.lead, l)}
      lead={<Face who={sel.who} />}
      onClose={onClose}
      foot={
        <>
          <Go i={sel.lead}>
            {w(
              sel.lead.kind === 'checkin'
                ? 'review'
                : sel.lead.prepared
                  ? 'publish'
                  : 'pick',
            )}
          </Go>
          <div className="tdy-acts2">
            <Telegram who={sel.who} />
            <FileLink who={sel.who} />
          </div>
        </>
      }
    >
      <Facts seat={sel} />
      {sel.lead.kind === 'food' ? <Matter seat={sel} /> : <Answers />}
    </Sheet>
  );
}
