'use client';

import { pageKeyAllowed, tellPageKeys } from '../deck/pageKeys';

/**
 * Daylight. Every workspace is a sheet of light that reaches as far as it does in whatever was chosen, and the bright line it
 * stands on is LIFTER's part. Opening one does not go anywhere: its own sheet grows until it is the page, the others draw back
 * to the side the light comes from, and going back is the same movement the other way.
 */
import {
  Archive,
  Armchair,
  CalendarDays,
  CirclePause,
  Hourglass,
  Info,
  Link2,
  PackageOpen,
  Plus,
  Search,
  UsersRound,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  sketchOf,
  type Draft,
  type Workspace,
} from '../../../lib/platform-owner/directory';
import { leftOver } from './edit';
import { Pie, Sign } from './glyphs';
import { Inside, Parts, sizeOf, travel, type From } from './Inside';
import type { Light } from './light';
import { ageOf, geometry, List, sheetOf, type Geo, type Row } from './List';
import { Make, MAKE, type Made } from './Make';
import { RISE, Sky, SPRINGS } from './Sky';
import { useDay } from './store';
import { Tip } from './Tip';
import { css, Logo, Seg, still, useWide } from './ui';
import { monthYear, monthName, ONLY, SHOWS, whole } from './words';

const NEW = 'new';
const ICON = {
  waiting: Hourglass,
  full: Armchair,
  closed: PackageOpen,
  suspended: CirclePause,
  archived: Archive,
};
/** The address remembers what is being looked at, so it can be sent, come back to and read again. */
function remember(next: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(next))
    if (v) url.searchParams.set(k, v);
    else url.searchParams.delete(k);
  if (url.href !== window.location.href)
    window.history.replaceState(window.history.state, '', url);
}

export function Daylight() {
  const {
    n,
    locale,
    status,
    busy,
    retry,
    listing,
    rows: list,
    view,
    look,
    pending,
    warm,
    get,
    locate,
    want,
    hold,
    drafts,
  } = useDay();
  const query = useSearchParams();
  const { by: shows, only, q } = view;
  /* What the address asks for: one of them, a draft, or a new one. */
  const asked =
    query.get('new') === '1'
      ? NEW
      : (query.get('draft') ?? query.get('open') ?? query.get('workspace'));
  const [open, setOpen] = useState<Open | null>(() =>
    asked ? { id: asked, at: 0, from: null, way: 0 } : null,
  );
  const root = useRef<HTMLElement>(null);
  const sun = useRef<Light | null>(null);
  const ready = status === 'ready';
  const count = listing?.counts;
  const noMoney = listing?.money === false;
  const term = useDeferredValue(q).trim();
  const long = list.length > 40;
  const rows = useMemo<Row[]>(() => {
    if (!listing) return [];
    const { top, today } = listing;
    const worth = (w: Workspace) =>
      shows === 'clients'
        ? w.clients
        : shows === 'age'
          ? ageOf(w.opened, today)
          : shows === 'seats'
            ? Math.max(w.limit ?? 0, w.used)
            : (w.brought ?? 0);
    /* One scale for all of them, whatever part of the list is being read. The very few that are far beyond the rest leave the page, so the rest can still be told apart. */
    const most_ =
      shows === 'age' ? [top.since ? ageOf(top.since, today) : 0] : top[shows];
    const k =
      [1, 2, 3].find((i) => most_[i]! > 0 && most_[i - 1]! > most_[i]! * 5) ??
      0;
    const most = Math.max(1e-6, k ? most_[k]! * 1.15 : (most_[0] ?? 0));
    const put = (w: Workspace | null, i: number): Row => {
      if (!w) return { id: `hole-${i}`, kind: 'hole', v: 0, all: 0 };
      if (w.life !== 'live') return { id: w.id, w, kind: 'dark', v: 0, all: 0 };
      const over = worth(w) > most;
      if (shows === 'seats') {
        const v = Math.min(1, w.used / most);
        return w.limit === null
          ? { id: w.id, w, kind: 'open', v, all: 1 }
          : {
              id: w.id,
              w,
              kind: 'lit',
              v,
              all: Math.min(1, w.limit / most),
              over: over && v >= 1,
            };
      }
      return {
        id: w.id,
        w,
        kind: !w.offers && shows === 'brought' ? 'dark' : 'lit',
        v: Math.min(1, Math.max(0, worth(w) / most)),
        all: 0,
        over,
      };
    };
    const mine =
      only || q.trim()
        ? []
        : drafts.map((s): Row => ({
            id: s.id,
            s,
            kind: 'draft',
            v: 0,
            all: 0,
          }));
    /* At the end of a list that is seen whole, and at the start of one that is not. */
    return long ? [...mine, ...list.map(put)] : [...list.map(put), ...mine];
  }, [listing, list, long, shows, only, q, drafts]);

  const W = useWide(root);
  const geo = useMemo(
    () => geometry(W || 1200, rows.length, shows),
    [W, rows.length, shows],
  );
  const month = listing ? monthName(listing.month, locale) : '';
  const everything = listing?.everything ?? 0;
  const isDraft = (id: string) => drafts.some((x) => x.id === id);
  const tell = (id: string | null) =>
    remember({
      open: id && id !== NEW && !isDraft(id) ? id : null,
      draft: id && isDraft(id) ? id : null,
      new: id === NEW ? '1' : null,
      workspace: null,
    });
  const spot = (id: string): From => {
    const li = root.current?.querySelector(
      `.dl-list > li[data-id="${CSS.escape(id)}"]`,
    );
    const mark = li?.querySelector('.wx-logo');
    const name = li?.querySelector('.dl-name bdi');
    return mark && name
      ? {
          mark: mark.getBoundingClientRect(),
          name: name.getBoundingClientRect(),
          size: sizeOf(name),
        }
      : null;
  };
  /** What was there stays for a moment as a picture of itself while it leaves. */
  const ghost = (el: HTMLElement, ms: number, to: string, as: string) => {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    const it = el.cloneNode(true) as HTMLElement;
    it.inert = true;
    it.ariaHidden = 'true';
    it.classList.add('dl-shade', as);
    Object.assign(it.style, {
      inset: 'auto',
      translate: 'none',
      top: `${r.top}px`,
      left: `${r.left}px`,
      width: `${r.width}px`,
      height: `${Math.min(r.height, window.innerHeight * 1.5)}px`,
    });
    /* It is no longer inside the page it was part of, so it carries that page's measure with it. */
    for (const k of ['--inset', '--cut'])
      it.style.setProperty(k, getComputedStyle(el).getPropertyValue(k));
    root.current!.append(it);
    it.animate(
      [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: to },
      ],
      { duration: ms, easing: 'ease-out', fill: 'both' },
    ).onfinish = () => it.remove();
  };
  const show = (id: string) => {
    setLand(null);
    setOpen({ id, at: Math.round(window.scrollY), from: spot(id), way: 0 });
    tell(id);
  };
  /* Next and previous: the page stays, the light becomes the other one's, and only what is said about it changes hands. */
  const go = (id: string, way: 1 | -1) => {
    const box = root.current?.querySelector<HTMLElement>('.dl-in');
    if (open)
      sun.current?.swap(
        box?.classList.contains('dl-make') ? MAKE : open.id,
        id,
      );
    if (box && !still() && !box.classList.contains('dl-make'))
      for (const el of box.querySelectorAll<HTMLElement>(
        '.dl-who-in, .dl-earned, .dl-share, .dl-room, .dl-parts',
      ))
        ghost(el, 90, `translateY(${way * -12}px)`, 'dl-gone');
    /* Every one of them is met at its name, wherever the last one was left. */
    if (open && window.scrollY > open.at + 40) {
      const from = window.scrollY;
      window.scrollTo({ top: open.at, behavior: 'instant' });
      sun.current?.shift(window.scrollY - from);
    }
    setOpen((o) => (o ? { ...o, id, from: null, way } : o));
    tell(id);
  };
  /* Going back is the same movement the other way: the name returns to its line, and the page is exactly where it was. */
  const landing = useRef<{
    id: string;
    from: From;
    at: number;
    /** It was opened just now. */
    made: boolean;
  } | null>(null);
  /* The one on its way back to its line. The names it passes wait for it. */
  const [land, setLand] = useState<string | null>(null);
  useEffect(() => {
    if (!land) return;
    const id = window.setTimeout(() => setLand(null), RISE.duration);
    return () => window.clearTimeout(id);
  }, [land]);
  const back = (as?: string) => {
    if (!open) return;
    const box = root.current?.querySelector<HTMLElement>('.dl-in');
    const mark = box?.querySelector('.dl-mark');
    const name = box?.querySelector('h2 bdi, .dl-named');
    landing.current = {
      id: as ?? open.id,
      from:
        mark && name
          ? {
              mark: mark.getBoundingClientRect(),
              name: name.getBoundingClientRect(),
              size: sizeOf(name),
            }
          : null,
      at: open.lift ?? open.at,
      made: !!as,
    };
    if (box && !still()) ghost(box, 190, 'none', 'dl-ghost');
    setLand(as ?? open.id);
    setOpen(null);
    tell(null);
  };
  useLayoutEffect(() => {
    const l = landing.current;
    if (open || !l) return;
    landing.current = null;
    if (Math.abs(window.scrollY - l.at) > 1) {
      sun.current?.shift(l.at - window.scrollY);
      window.scrollTo({ top: l.at, behavior: 'instant' });
    }
    const li = root.current?.querySelector<HTMLElement>(
      `.dl-list > li[data-id="${CSS.escape(l.id)}"]`,
    );
    if (!li) return;
    const r = li.getBoundingClientRect();
    /* What is said about a new one stands at the end of the screen, and never on the one it is about. */
    const end = window.innerHeight - (l.made ? 150 : 10);
    if (r.top < 70 || r.bottom > end) {
      const from = window.scrollY;
      li.scrollIntoView({ block: 'center', behavior: 'instant' });
      sun.current?.shift(window.scrollY - from);
    }
    travel(
      [li.querySelector('.wx-logo'), l.from?.mark],
      [li.querySelector('.dl-name bdi'), l.from?.name, l.from?.size],
    );
    li.querySelector('button')?.focus({ preventScroll: true });
  }, [open]);
  /* The address may also be changed from outside, by the shell or by going back. */
  const [heard, setHeard] = useState(asked);
  useEffect(() => {
    if (asked === heard) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is outside, and what it asks for is answered once
    setHeard(asked);
    if (asked === (open?.id ?? null) || (open && isDraft(open.id))) return;
    if (asked) show(asked);
    else if (open) back();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the address says something else
  }, [asked]);
  /* Opened: its light goes to its place in the list, and the first link is offered once. */
  const [fresh, setFresh] = useState<Made | null>(null);
  const opened = (m: Made) => {
    const { id } = m.deal.row;
    sun.current?.rename(MAKE, id);
    remember({ q: null, only: null });
    if (!m.same) hold(id, leftOver(m.draft, m.deal));
    else if (!m.logo) hold(id, { logo: m.draft.logo });
    setFresh(m);
    back(id);
  };
  /* It opens where the list was left. Once it stands, that place becomes the top of the page: nothing is above it to scroll to. */
  const from = open?.at ?? 0;
  useEffect(() => {
    if (!from) return;
    const id = window.setTimeout(
      () => setOpen((o) => o && { ...o, at: 0, lift: o.at }),
      still() ? 0 : RISE.duration + 60,
    );
    return () => window.clearTimeout(id);
  }, [from]);
  const lift = open?.lift;
  useLayoutEffect(() => {
    if (!lift) return;
    const was = window.scrollY;
    window.scrollTo({ top: Math.max(0, was - lift), behavior: 'instant' });
    sun.current?.shift(-lift);
  }, [lift]);
  const draft = open ? drafts.find((x) => x.id === open.id) : undefined;
  const [mine, setMine] = useState<Draft | null>(null);
  if (draft && draft !== mine && mine?.id !== draft.id) setMine(draft);
  const making =
    !!open &&
    (open.id === NEW || !!draft || (mine?.id === open.id && !get(open.id)));
  const current = open && !making ? get(open.id) : undefined;
  /* What the shell has to know while this page is there. Not in the stylesheet: a rule that looks from the shell into the page is worked out again with every change on it. */
  useLayoutEffect(() => {
    /* The page scrolls with the window only. */
    const around = root.current?.closest<HTMLElement>(
      '[data-shell-page-content]',
    );
    if (around) around.style.overflow = 'visible';
    return () => {
      if (around) around.style.overflow = '';
    };
  }, []);
  /* The page is as long as what is open in it. Said as a plain height: a variable up here would be worked out again for everything below. */
  useEffect(() => {
    const page = root.current;
    const box = page?.querySelector<HTMLElement>('.dl-in');
    if (!page || !box) return;
    const ro = new ResizeObserver(([e]) => {
      page.style.blockSize = `${from + Math.ceil(e!.borderBoxSize[0]!.blockSize)}px`;
    });
    ro.observe(box);
    return () => {
      ro.disconnect();
      page.style.blockSize = '';
    };
  }, [open?.id, current, making, from]);
  /* One that is opened from outside may stand anywhere in the list, or nowhere. */
  const id = open?.id;
  useEffect(() => {
    if (!id || making) return;
    want(id);
    void locate(id);
  }, [id, making, want, locate]);
  /* Typing anywhere looks for a name. */
  const find = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open || !ready) return;
    const create = root.current?.querySelector<HTMLButtonElement>(
      '[data-tour="ws-create"], .dl-first button[data-main]',
    );
    const clear = tellPageKeys(n.title, [
      ...(find.current ? [[n.find, ['/']] as const] : []),
      ...(create ? [[n.open, ['N']] as const] : []),
    ]);
    const on = (e: KeyboardEvent) => {
      if (
        !pageKeyAllowed(e) ||
        e.key.length !== 1 ||
        e.key === ' ' ||
        e.key === '?' ||
        e.key === '؟'
      )
        return;
      if (!e.shiftKey && e.code === 'KeyN' && create) {
        e.preventDefault();
        create.click();
        return;
      }
      if (e.code === 'Slash' && !e.shiftKey && find.current) e.preventDefault();
      else if (
        ['KeyG', 'KeyW', 'KeyH', 'BracketLeft', 'BracketRight'].includes(
          e.code,
        ) &&
        !e.shiftKey
      )
        return;
      find.current?.focus();
    };
    document.addEventListener('keydown', on);
    return () => {
      clear();
      document.removeEventListener('keydown', on);
    };
  }, [open, ready, n, everything]);

  const options = useMemo(
    () =>
      SHOWS.map((key) => ({
        key,
        text: n.dim[key],
        glyph:
          key === 'brought' ? (
            <Pie v={0.25} />
          ) : key === 'seats' ? (
            <Armchair size={18} strokeWidth={1.9} aria-hidden />
          ) : key === 'clients' ? (
            <UsersRound size={18} strokeWidth={1.9} aria-hidden />
          ) : (
            <CalendarDays size={18} strokeWidth={1.9} aria-hidden />
          ),
      })),
    [n],
  );
  const search = (
    <label
      className="dl-find"
      data-tour="ws-search"
      data-has={q ? '' : undefined}
    >
      <Search size={17} strokeWidth={2.1} aria-hidden />
      <input
        ref={find}
        value={q}
        placeholder={W && W < 400 ? n.findShort : n.find}
        aria-label={n.find}
        autoComplete="off"
        onChange={(e) => {
          look({ q: e.target.value });
          remember({ q: e.target.value.trim() || null });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && rows[0]?.w && !pending) show(rows[0].id);
          if (e.key === 'Escape') {
            look({ q: '' });
            remember({ q: null });
            e.currentTarget.blur();
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            root.current
              ?.querySelector<HTMLElement>('.dl-list button')
              ?.focus();
          }
        }}
      />
      {q ? (
        <button
          type="button"
          aria-label={n.clear}
          onClick={() => {
            look({ q: '' });
            remember({ q: null });
            find.current?.focus();
          }}
        >
          <X size={15} strokeWidth={2.4} aria-hidden />
        </button>
      ) : (
        <kbd aria-hidden>/</kbd>
      )}
    </label>
  );
  /* A list that is longer than the page keeps its search with it. */
  const deep = everything > 40;
  const some = everything > 0;
  return (
    <main
      ref={root}
      className="wx dl"
      data-workspaces-page=""
      lang={locale}
      /* A name of its own: styles of other pages wait for `data-open`, and would be worked out for everything in here. */
      data-dl-open={open ? '' : undefined}
      data-phone={geo.phone || undefined}
      data-narrow={(!!W && W < 960) || undefined}
      data-fresh={(!!fresh && !open) || undefined}
      style={css({
        ...SPRINGS,
        '--pad': `${geo.pad}px`,
      })}
    >
      <Sky sunRef={sun} />
      <div
        className="dl-home"
        style={{ insetBlockStart: open?.lift ? -open.lift : undefined }}
      >
        {/* What can be reached here steps aside by itself: marking the whole list would restyle every row in the first frame of the movement. */}
        <header className="dl-top" inert={!!open}>
          <Sign v={rows.slice(0, 3).map((x) => x.v)} />
          <div className="dl-title">
            <h1>{n.title}</h1>
            <div className="dl-facts-row">
              {ready && some ? <span>{n.many(count!.live)}</span> : null}
              {ready && everything > 1
                ? ONLY.filter((k) => count![k]).map((k) => {
                    const I = ICON[k];
                    return (
                      <Tip key={k} text={n.onlyWhy[k]}>
                        <button
                          type="button"
                          aria-pressed={only === k}
                          data-asks={k === 'waiting' || undefined}
                          onClick={() => {
                            const v = only === k ? null : k;
                            look({ only: v });
                            remember({ only: v });
                          }}
                        >
                          <I size={14} strokeWidth={2.3} aria-hidden />
                          {n.only[k](count![k])}
                          {only === k ? (
                            <X size={14} strokeWidth={2.6} aria-hidden />
                          ) : null}
                        </button>
                      </Tip>
                    );
                  })
                : null}
            </div>
          </div>
          {ready && (some || drafts.length) ? (
            <div className="dl-do">
              {everything > 3 && !deep ? search : null}
              <button
                type="button"
                className="wx-btn dl-new"
                data-tour="ws-create"
                data-main
                aria-label={n.open}
                onClick={() => show(NEW)}
              >
                <Plus size={18} strokeWidth={2.4} aria-hidden />
                <span>{n.open}</span>
              </button>
            </div>
          ) : null}
        </header>
        {ready && everything > 1 ? (
          <div
            className="dl-by"
            data-tour="ws-light"
            inert={!!open}
            data-long={deep || undefined}
            aria-busy={pending || undefined}
            onPointerEnter={() => void warm()}
          >
            <Seg
              label={n.shows}
              options={options}
              value={shows}
              onChange={(k) => {
                look({ by: k });
                remember({ by: k });
              }}
            />
            {deep ? search : null}
            <p role="status">
              {term && !pending ? (
                <b>{n.found(rows.length)}</b>
              ) : (
                <span key={shows} className="dl-says">
                  {n.says[shows](month)}
                </span>
              )}
              {shows === 'brought' && !noMoney && !q && !only ? (
                <span className="dl-total">
                  {n.earned(`${whole(listing!.commission)} EGP`, month)}
                </span>
              ) : null}
              <Tip
                wide
                text={
                  <>
                    <span className="dl-says-too">{n.says[shows](month)}</span>
                    <span>{n.hem}</span>
                    {rows.some((x) => x.over) ? <span>{n.over}</span> : null}
                    {shows === 'seats' ? <span>{n.endless}</span> : null}
                    <span>{n.dark}</span>
                  </>
                }
              >
                <button type="button" className="dl-why" aria-label={n.shows}>
                  <Info size={16} strokeWidth={2.1} aria-hidden />
                </button>
              </Tip>
            </p>
          </div>
        ) : null}
        {noMoney ? (
          <div className="dl-note" role="status" inert={!!open}>
            <span>{n.partial}</span>
            <button
              type="button"
              className="wx-text"
              disabled={busy}
              onClick={() => void retry()}
            >
              {n.retry}
            </button>
          </div>
        ) : null}
        {ready && W && rows.length ? (
          <List
            rows={rows}
            shows={shows}
            geo={geo}
            sun={sun}
            away={open?.id ?? null}
            land={land}
            today={listing!.today}
            onOpen={show}
          />
        ) : null}
        {ready && !some && !drafts.length ? (
          <div className="dl-first" inert={!!open}>
            <Dawn sun={sun} geo={geo} on={!open} />
            <h2>{n.empty}</h2>
            <p>{n.emptyWhy}</p>
            <button
              type="button"
              className="wx-btn"
              data-main
              onClick={() => show(NEW)}
            >
              <Plus size={18} strokeWidth={2.4} aria-hidden />
              {n.open}
            </button>
          </div>
        ) : null}
        {status === 'failed' ? (
          <div className="dl-first" role="alert" inert={!!open}>
            <h2>{n.failed.title}</h2>
            <p>{n.failed.hint}</p>
            <button
              type="button"
              className="wx-btn"
              data-main
              disabled={busy}
              onClick={() => void retry()}
            >
              {busy ? <i className="wx-spin" /> : null}
              {n.retry}
            </button>
          </div>
        ) : null}
        {ready && some && !rows.length && !pending ? (
          <div className="dl-none" inert={!!open}>
            <p>{n.nothing(q.trim())}</p>
            <button
              type="button"
              className="wx-btn"
              onClick={() => {
                look({ q: '', only: null });
                remember({ q: null, only: null });
              }}
            >
              {n.all}
            </button>
          </div>
        ) : null}
      </div>
      {current && open ? (
        <Inside
          w={current}
          rows={
            rows.some((x) => x.id === current.id)
              ? rows
              : [
                  { id: current.id, w: current, kind: 'lit', v: 1, all: 0 },
                  ...rows,
                ]
          }
          geo={geo}
          sun={sun}
          at={open.at}
          from={open.from}
          way={open.way}
          onGo={go}
          onBack={() => back()}
        />
      ) : null}
      {open && !making && !current ? (
        <Nowhere id={open.id} at={open.at} onBack={() => back()} />
      ) : null}
      {ready && W && !open && list[0] ? <Warm w={list[0]} /> : null}
      {making && open && W ? (
        <Make
          key={open.id}
          start={open.id === NEW ? null : (draft ?? mine)}
          geo={geo}
          sun={sun}
          at={open.at}
          onEnd={() => back()}
          onOpened={opened}
        />
      ) : null}
      {fresh && !open ? (
        <Fresh made={fresh} onClose={() => setFresh(null)} />
      ) : null}
    </main>
  );
}
type Open = {
  id: string;
  /** Where on the page it begins. */
  at: number;
  /** How far the list behind it is out of the way. */
  lift?: number;
  from: From;
  way: 0 | 1 | -1;
};
/** Nothing is open yet: a first line of light, waiting. */
function Dawn({
  sun,
  geo: g,
  on,
}: {
  sun: RefObject<Light | null>;
  geo: Geo;
  on: boolean;
}) {
  const at = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const light = sun.current;
    if (!light || !g.W || !on) return;
    const y =
      at.current!.parentElement!.getBoundingClientRect().bottom -
      at.current!.closest('.dl')!.getBoundingClientRect().top -
      (g.phone ? 20 : 60);
    light.set(
      'dawn',
      {
        y,
        h: g.phone ? 240 : 360,
        tip: g.W * 0.66,
        reach: g.W * 0.66,
        hem: 3,
        gain: 0.5,
        open: 0.6,
        lit: 0,
      },
      'calm',
    );
    return () => light.drop('dawn', 'open');
  }, [sun, g, on]);
  return <span ref={at} hidden />;
}
/** While nobody is doing anything, what is inside one is drawn once out of sight, so the first opening is as smooth as the next ones. */
let warm = false;
function Warm({ w }: { w: Workspace }) {
  const { deal, want, n, locale } = useDay();
  const [on, setOn] = useState(false);
  const d = deal(w.id);
  useEffect(() => {
    if (warm) return;
    const id = window.setTimeout(() => want(w.id), 260);
    return () => window.clearTimeout(id);
  }, [w.id, want]);
  useEffect(() => {
    if (warm || !d) return;
    const id = window.setTimeout(() => {
      warm = true;
      startTransition(() => setOn(true));
    }, 420);
    return () => window.clearTimeout(id);
  }, [d]);
  useEffect(() => {
    if (!on) return;
    const id = window.setTimeout(() => setOn(false), 200);
    return () => window.clearTimeout(id);
  }, [on]);
  return on && d ? (
    <div className="dl-warm" inert aria-hidden>
      <div className="dl-in-top">
        <div className="dl-who-in">
          <h2>
            <bdi>{w.name}</bdi>
          </h2>
          <p>
            <span>{n.opened(monthYear(w.opened.slice(0, 7), locale))}</span>
            <bdi>{w.slug}</bdi>
          </p>
        </div>
      </div>
      <div className="dl-share">
        <span className="dl-num">
          0123456789<i>%</i>
        </span>
        <span>
          <span>{n.share}</span>
          <small>{n.taken(148)}</small>
        </span>
      </div>
      <Parts s={sketchOf(d)} set={() => undefined} w={w} d={d} />
    </div>
  ) : null;
}
/** Asked for by its address, and not here yet, or not at all. */
function Nowhere({
  id,
  at,
  onBack,
}: {
  id: string;
  at: number;
  onBack: () => void;
}) {
  const { n, lost, want } = useDay();
  const gone = lost[id] === 'missing';
  return (
    <div className="dl-in" style={{ insetBlockStart: at }}>
      {lost[id] ? (
        <div className="dl-first" role="alert">
          <h2>{gone ? n.rest.none : n.rest.title}</h2>
          <button
            type="button"
            className="wx-btn"
            data-main
            onClick={() => (gone ? onBack() : want(id, true))}
          >
            {gone ? n.all : n.retry}
          </button>
        </div>
      ) : (
        <div className="dl-first" aria-busy="true">
          <i className="wx-spin" />
        </div>
      )}
    </div>
  );
}
/** The light comes first. The names join it as they arrive. */
export function Waiting({
  sun,
  geo: g,
}: {
  sun: RefObject<Light | null>;
  geo: Geo;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const light = sun.current;
    if (!light || !g.W) return;
    const top =
      box.current!.getBoundingClientRect().top -
      box.current!.closest('.dl')!.getBoundingClientRect().top;
    [0.92, 0.66, 0.5, 0.42, 0.3, 0.22, 0.14].forEach((v, i) =>
      light.set(
        `wait-${i}`,
        sheetOf(
          { id: '', kind: 'lit', v, all: 0 },
          i,
          { ...g, pitch: 76 },
          top,
          0,
        ),
        'calm',
      ),
    );
  }, [sun, g]);
  return (
    <div ref={box} className="dl-wait" aria-busy="true">
      {Array.from({ length: 7 }, (_, i) => (
        <i key={i} style={css({ '--i': i })} />
      ))}
    </div>
  );
}
/** The whole page while it is still being read. */
export function Opening() {
  const root = useRef<HTMLElement>(null);
  const sun = useRef<Light | null>(null);
  const W = useWide(root);
  const geo = useMemo(() => geometry(W || 1200, 7, 'brought'), [W]);
  return (
    <main
      ref={root}
      className="wx dl"
      data-workspaces-page=""
      data-phone={geo.phone || undefined}
      data-narrow={(!!W && W < 960) || undefined}
      style={css({ ...SPRINGS, '--pad': `${geo.pad}px` })}
    >
      <Sky sunRef={sun} />
      <div className="dl-home">
        <div className="dl-top dl-top-later" aria-hidden>
          <Sign v={[1, 0.7, 0.5]} />
          <i />
        </div>
        <Waiting sun={sun} geo={geo} />
      </div>
    </main>
  );
}
/** Said once, where the eye already is: it is open, and this is how its first client gets in. */
function Fresh({ made, onClose }: { made: Made; onClose: () => void }) {
  const { deal, n, port, want } = useDay();
  const d = deal(made.deal.row.id) ?? made.deal;
  /* Its owner is on the way in. A moment later the list can say who it is. */
  const { id } = made.deal.row;
  const sending = d.next?.state === 'waiting';
  useEffect(() => {
    if (!sending) return;
    let turn = 0;
    const t = window.setInterval(() => {
      if (++turn > 8) return window.clearInterval(t);
      want(id, true);
    }, 1200);
    return () => window.clearInterval(t);
  }, [sending, want, id]);
  const w = d.row;
  const can = w.offers > 0;
  const mail = d.next?.email ?? (d.owner?.invite ? d.owner.email : null);
  return (
    <div className="dl-dock-at" data-page>
      <div className="dl-dock dl-fresh" role="status">
        <Logo name={w.name} mark={w.mark} size={34} />
        <p>
          <b>{n.isOpen(w.name)}</b>
          <small>
            {!made.same
              ? n.sameNot
              : !made.logo
                ? n.logoNot
                : can
                  ? n.linkWhy
                  : n.nobodyWhy}
            {mail && d.next?.state !== 'failed'
              ? ` ${n.invitedTo(mail)}`
              : null}
          </small>
        </p>
        {can ? (
          <Link className="wx-btn" data-small href={port.to(w.id, 'links')}>
            <Link2 size={16} strokeWidth={2.1} aria-hidden />
            {n.link}
          </Link>
        ) : null}
        <button
          type="button"
          className="wx-x"
          aria-label={n.close}
          onClick={onClose}
        >
          <X size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}
