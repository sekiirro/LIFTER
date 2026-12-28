'use client';

/**
 * Performance: the team's month, one lane per coach. The faces of Team stand at the start of the lanes and every check-in is one
 * mark. A lane that is pressed comes forward and becomes that coach's page; the way back ends on the same lane.
 */
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Lock,
} from 'lucide-react';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { Person } from '../../../../lib/platform-owner/people';
import {
  closesItself,
  counted,
  countOf,
  dayAt,
  daysOf,
  ENOUGH,
  fairOf,
  here,
  HOUR,
  last,
  LENSES,
  markOf,
  middle,
  monthMarks,
  phaseOf,
  pointsOf,
  rateIn,
  rateOf,
  repliesOf,
  replyMarks,
  resultsOf,
  scaleOf,
  shift,
  SORTS,
  strikesOf,
  waitingOf,
  worthOf,
  type Book,
  type CheckIn,
  type Counts,
  type Lens,
  type Mark,
  type Sort,
  type Spot,
} from '../../../../lib/platform-owner/performance';
import { count, put } from '../copy';
import { figureFor, type Figure } from '../figure';
import { Peep } from '../Peep';
import { Sign } from '../Sign';
import { useTeam } from '../store';
import { Find, NoteBar, Pop, Segments, WsTile } from '../ui';
import { bare, monthName } from '../words';
import { Close } from './Close';
import { Coach } from './Coach';
import { Axis, Columns } from './Columns';
import { Keys, useKeys } from './keys';
import { standOf, travel, type Flight, type Stand } from './flight';
import { Load, loadOf, LoadToggle } from './Load';
import { Sales } from './Sales';
import { useBook, useWork } from './store';
import { Views } from './Views';
import { draftKey, useDraft } from './drafts';
import {
  checks,
  dayOf,
  dayText,
  follows,
  lensName,
  monthShort,
  own,
  say,
  sortName,
  span,
} from './words';
import { You } from './You';
import '../people.css';
import '../profile.css';
import './work.css';

export const NOBODY = 'nobody';
/** From here on a coach is quicker found by name. */
export const MANY = 12;
const GLIDE = 'cubic-bezier(0.32, 0.72, 0, 1)';
export type Lane = {
  id: string;
  p: Person | null;
  list: CheckIn[];
  n: Counts;
  /** Clients they have here today. */
  clients: number;
  /** In time, 0 to 1, of the check-ins that count. */
  rate: number | null;
  /** The same in the month before, when both months have enough to be compared. */
  before: number | null;
  /** The usual reply, in milliseconds. */
  reply: number | null;
  plans: number;
  results: number | null;
  points: number;
  note: string;
};
export const marksOf = (b: Book, x: Lane, lens: Lens): Mark[] =>
  lens === 'days'
    ? daysOf(x.list, b.month, b.now)
    : lens === 'reply'
      ? replyMarks(x.list, b.now)
      : monthMarks(b, x.p ? x.id : '');
export const ratesOf = (b: Book, x: Lane) =>
  b.months.map((m) => {
    const t = b.trend[`${x.p ? x.id : ''}|${m}`];
    return t && fairOf(t) >= ENOUGH ? rateIn(t) : null;
  });

/** One lane of a book, whoever it is about. */
export function useLaneOf() {
  const { locale, personOf } = useTeam(),
    w = say(locale);
  return (b: Book, id: string, list: CheckIn[]): Lane => {
    const p = personOf(id) ?? null,
      r = resultsOf(b, id),
      at = p?.places.find((x) => x.ws === b.ws),
      left = p?.left.find((x) => x.ws === b.ws),
      n = countOf(list, b.now),
      old = b.trend[`${p ? id : ''}|${shift(b.month, -1)}`],
      since = at?.since.slice(0, 7);
    return {
      id,
      p,
      list,
      n,
      clients: at?.clients ?? 0,
      rate: rateOf(n),
      before:
        old && n.fair >= ENOUGH && fairOf(old) >= ENOUGH ? rateIn(old) : null,
      reply: middle(repliesOf(list)),
      plans: counted(strikesOf(b, id)),
      results:
        last(r.transformation) || last(r.feedback)
          ? worthOf(last(r.transformation)) + worthOf(last(r.feedback))
          : null,
      points: pointsOf(b, id),
      note: !p
        ? w.nobodySub
        : left && !at
          ? put(w.leftHere, { d: dayText(Date.parse(left.until), locale) })
          : at && since === b.month
            ? put(w.newHere, { d: dayText(Date.parse(at.since), locale) })
            : b.month === b.thisMonth
              ? count(locale, at?.clients ?? 0, 'client')
              : put(w.clientsNow, {
                  n: count(locale, at?.clients ?? 0, 'client'),
                }),
    };
  };
}
const openIn = (list: readonly CheckIn[], now: number) => {
  const n = new Map<string, number>();
  for (const c of list)
    if (c.sent !== null && !c.done && now > c.sent + 24 * HOUR)
      n.set(c.coach ?? NOBODY, (n.get(c.coach ?? NOBODY) ?? 0) + 1);
  return n;
};
/** Everybody responsible for clients here in this month, in the order that was chosen. */
export function useLanes(): Lane[] {
  const { people } = useTeam(),
    { spot } = useWork(),
    b = useBook(),
    laneOf = useLaneOf(),
    of = `${b.ws}${b.month}`;
  /* Whoever has clients waiting stands first, as they were when the month was opened: answering one never moves anybody. */
  const [first, setFirst] = useState(() => ({ of, n: openIn(here(b), b.now) }));
  if (first.of !== of) setFirst({ of, n: openIn(here(b), b.now) });
  const lanes = useMemo(() => {
    const by = new Map<string, CheckIn[]>();
    for (const c of here(b)) {
      const id = c.coach ?? NOBODY,
        l = by.get(id);
      if (l) l.push(c);
      else by.set(id, [c]);
    }
    for (const p of people)
      if (
        p.role === 'coach' &&
        !by.has(p.id) &&
        p.places.some((x) => x.ws === b.ws && x.since.slice(0, 7) <= b.month)
      )
        by.set(p.id, []);
    return [...by].map(([id, l]) => laneOf(b, id, l));
  }, [b, people]); // eslint-disable-line react-hooks/exhaustive-deps -- laneOf only adds words to what these two say
  return useMemo(() => {
    const abc = new Intl.Collator(['ar', 'en'], { sensitivity: 'base' }),
      name = (x: Lane, y: Lane) =>
        Number(!x.p) - Number(!y.p) ||
        abc.compare(x.p?.name ?? '', y.p?.name ?? ''),
      n = first.n,
      /* Nobody is ranked on a handful: they stand after the others, in the order of the alphabet. */
      by = (f: (x: Lane) => number | null) => (x: Lane, y: Lane) => {
        const a = f(x),
          c = f(y);
        return a === null || c === null
          ? Number(a === null) - Number(c === null) || name(x, y)
          : a - c || name(x, y);
      },
      how: Record<Sort, (x: Lane, y: Lane) => number> = {
        work: (x, y) =>
          (n.get(y.id) ?? 0) - (n.get(x.id) ?? 0) ||
          Number(!x.n.due && !x.n.on) - Number(!y.n.due && !y.n.on) ||
          name(x, y),
        rate: by((x) => (x.p && x.n.fair >= ENOUGH ? x.rate : null)),
        reply: by((x) =>
          x.p && x.reply !== null && x.n.fair >= ENOUGH ? -x.reply : null,
        ),
        clients: by((x) => (x.p ? -x.clients : null)),
        plans: by((x) => (x.p ? -x.plans : null)),
        points: by((x) => (x.p ? -x.points : null)),
        name,
      };
    return [...lanes].sort(how[spot.sort]);
  }, [lanes, first, spot.sort]);
}
export const useFigure = () => {
  const { people } = useTeam();
  return (id: string): Figure =>
    people.find((p) => p.id === id)?.look ?? figureFor(id, 0);
};
export function Performance() {
  const { locale, t, status: team } = useTeam(),
    { status, book, spot, want, moving, go, back, leave, retry } = useWork(),
    w = say(locale);
  const flight = useRef<Flight>({}),
    from = useRef<{ y: number; at: string } | null>(null);
  const [help, setHelp] = useState<HTMLElement | null>(null),
    helper = useRef<HTMLButtonElement>(null);
  const first = book?.spaces[want.ws]?.first ?? want.month,
    now = book?.thisMonth ?? want.month;
  const month = (by: number) => {
    const m = shift(want.month, by);
    if (!book || m < first || m > now) return false as const;
    go({ month: m, day: null, step: null, only: null });
  };
  useKeys(
    {
      KeyP: () => month(-1),
      KeyN: () => month(1),
      Digit1: () => go({ lens: 'days', step: null }),
      Digit2: () => go({ lens: 'reply', day: null }),
      Digit3: () => go({ lens: 'months', day: null, step: null }),
      KeyY: () => go({ sheet: 'you' }, true),
      KeyE: () =>
        book && phaseOf(book) === 'ended'
          ? go({ sheet: 'close' }, true)
          : false,
      KeyH: () => setHelp(helper.current),
      Escape: () => (spot.who ? back() : false),
    },
    status === 'ready' && !spot.sheet,
  );
  return (
    <main
      className="ptr-tm ptr-pp wk"
      lang={locale}
      data-paint="mono"
      /* A key that is held presses once. Without this it would also press whatever takes the focus next. */
      onKeyDownCapture={(e) => {
        if (
          e.repeat &&
          (e.key === 'Enter' || e.key === ' ') &&
          (e.target as HTMLElement).closest('button, a')
        )
          e.preventDefault();
      }}
    >
      <header className="ptr-tm-top">
        <Sign />
        <div className="ptr-tm-top-says">
          <h1>{t.people}</h1>
          <Where first={first} now={now} onMove={month} />
        </div>
        <Views at="work" onChange={() => leave()} />
      </header>
      {status === 'failed' || status === 'denied' || status === 'gone' ? (
        <div className="ptr-tm-state" role="alert">
          <h2>
            {status === 'gone'
              ? w.goneWs
              : status === 'denied'
                ? t.denied
                : w.loadFailed}
          </h2>
          {status === 'failed' ? (
            <button
              type="button"
              className="ptr-tm-btn"
              data-big
              onClick={retry}
            >
              {w.retry}
            </button>
          ) : status === 'gone' ? (
            <button
              type="button"
              className="ptr-tm-btn"
              data-big
              onClick={() => go({ ws: '', month: '', who: null })}
            >
              {w.goneGo}
            </button>
          ) : null}
        </div>
      ) : !book || status === 'loading' || team === 'loading' ? (
        <Bones says={w.reading} />
      ) : (
        <div
          className="wk-stage"
          data-moving={moving || undefined}
          aria-busy={moving || undefined}
        >
          {spot.who ? (
            <Coach key={b0(book)} flightRef={flight} />
          ) : (
            <Team flightRef={flight} fromRef={from} />
          )}
          {spot.sheet === 'you' ? <You key={b0(book)} /> : null}
          {spot.sheet === 'close' ? (
            <Close key={`${book.ws}${book.month}`} />
          ) : null}
          <footer className="wk-helps">
            <button
              ref={helper}
              type="button"
              className="ptr-tm-btn"
              data-quiet
              aria-haspopup="dialog"
              onClick={(e) => setHelp(e.currentTarget)}
            >
              <CircleHelp size={16} aria-hidden />
              {w.how}
              <kbd aria-hidden>H</kbd>
            </button>
          </footer>
        </div>
      )}
      {help ? (
        <Pop
          anchor={help}
          side="above"
          onClose={() => setHelp(null)}
          label={w.hTitle}
        >
          <div className="wk-how" tabIndex={-1} data-first>
            <section>
              <h2>{w.hTitle}</h2>
              <ul>
                {[w.h1, w.h2, w.h3, w.h6, w.h7, w.h4, w.h5].map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </section>
            <Keys one={!!spot.who} />
          </div>
        </Pop>
      ) : null}
      <NoteBar />
      <span className="ptr-ro-sr" role="status">
        {status === 'ready'
          ? moving
            ? w.reading
            : monthName(want.month || spot.month, locale)
          : ''}
      </span>
    </main>
  );
}
/** One page per workspace. Another month changes the marks on it, not the page. */
const b0 = (b: Book) => b.ws;

/* --------------------------------------------------------- where and when */
function Where({
  first,
  now,
  onMove,
}: {
  first: string;
  now: string;
  onMove: (by: number) => void | false;
}) {
  const { locale, workspaces, wsOf } = useTeam(),
    { want, book, go } = useWork(),
    w = say(locale);
  const [pick, setPick] = useState<HTMLElement | null>(null);
  if (!want.ws)
    return (
      <span
        className="ptr-tm-bone"
        style={{ inlineSize: 220, blockSize: 18 }}
      />
    );
  const same = book?.ws === want.ws && book.month === want.month ? book : null,
    open = (id: string) => same?.spaces[id]?.open ?? 0,
    more = workspaces.reduce(
      (n, x) => n + (x.id === want.ws ? 0 : open(x.id)),
      0,
    ),
    phase = same ? phaseOf(same) : null,
    shut = same?.closed[want.month];
  return (
    <div className="ptr-tm-facts wk-where">
      <button
        type="button"
        className="wk-ws"
        aria-haspopup="dialog"
        onClick={(e) => setPick(e.currentTarget)}
      >
        <WsTile ws={wsOf(want.ws)} small />
        <bdi>{wsOf(want.ws).name}</bdi>
        <ChevronDown size={14} aria-hidden />
      </button>
      {want.month ? (
        <span className="wk-month">
          <button
            type="button"
            aria-label={w.prevM}
            title={`${w.prevM} · P`}
            aria-keyshortcuts="P"
            disabled={want.month <= first}
            onClick={() => onMove(-1)}
          >
            <ChevronLeft size={16} className="ptr-pp-flip" aria-hidden />
          </button>
          <b aria-live="polite">{monthName(want.month, locale)}</b>
          <button
            type="button"
            aria-label={w.nextM}
            title={`${w.nextM} · N`}
            aria-keyshortcuts="N"
            disabled={want.month >= now}
            onClick={() => onMove(1)}
          >
            <ChevronRight size={16} className="ptr-pp-flip" aria-hidden />
          </button>
        </span>
      ) : null}
      {phase ? (
        <span className="wk-phase">
          {phase === 'closed' ? <Lock size={13} aria-hidden /> : null}
          {phase === 'closed'
            ? put(shut!.by ? w.closed : w.closedSelf, {
                d: dayText(shut!.at, locale),
              })
            : phase === 'ended'
              ? put(
                  dayOf(closesItself(want.month)) < same!.now
                    ? w.endedLate
                    : w.ended,
                  { d: dayText(dayOf(closesItself(want.month)), locale) },
                )
              : w.running}
        </span>
      ) : null}
      {more ? (
        <button
          type="button"
          className="wk-more"
          aria-haspopup="dialog"
          onClick={(e) => setPick(e.currentTarget)}
        >
          <i aria-hidden />
          <span>{put(w.elsewhere, { n: more })}</span>
          <span className="wk-short" aria-hidden>
            {put(w.elsewhereShort, { n: more })}
          </span>
        </button>
      ) : null}
      {pick ? (
        <Pop
          anchor={pick}
          from="start"
          onClose={() => setPick(null)}
          label={w.pickWs}
        >
          <ul className="ptr-pp-pick">
            {workspaces.map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  data-first={x.id === want.ws || undefined}
                  data-on={x.id === want.ws || undefined}
                  onClick={() => {
                    setPick(null);
                    go({
                      ws: x.id,
                      who: null,
                      vs: null,
                      day: null,
                      step: null,
                      only: null,
                      tab: 'checkins',
                      sheet: null,
                    });
                  }}
                >
                  <WsTile ws={x} />
                  <bdi>{x.name}</bdi>
                  {open(x.id) ? (
                    <i className="wk-openin">
                      {put(w.openIn, { n: open(x.id) })}
                    </i>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </Pop>
      ) : null}
    </div>
  );
}

/** Days, reply time, months: what the same marks stand on. */
export function Lenses() {
  const { locale } = useTeam(),
    { spot, go } = useWork(),
    w = say(locale);
  return (
    <Segments
      plain
      label={w.lens}
      value={spot.lens}
      items={LENSES.map((id) => ({ id, label: lensName(id, locale) }))}
      onChange={(lens) =>
        go({
          lens,
          ...(lens === 'days'
            ? { step: null }
            : lens === 'reply'
              ? { day: null }
              : { day: null, step: null }),
        })
      }
    />
  );
}

/* --------------------------------------------------------------- the team */
/** Whether the load is shown: it stays that way while the page is open. */
const loads = { open: false };
function useMarks(b: Book, lanes: Lane[], lens: Lens) {
  return useMemo(() => {
    const marks = new Map(lanes.map((x) => [x.id, marksOf(b, x, lens)]));
    return { marks, scale: scaleOf([...marks.values()].flat()) };
  }, [b, lanes, lens]);
}
function Team({
  flightRef,
  fromRef,
}: {
  flightRef: React.RefObject<Flight>;
  fromRef: React.RefObject<{ y: number; at: string } | null>;
}) {
  const { locale, people } = useTeam(),
    { spot, go, leave } = useWork(),
    b = useBook(),
    w = say(locale),
    lanes = useLanes(),
    M = monthName(b.month, locale);
  const root = useRef<HTMLDivElement>(null),
    [lit, setLit] = useState<string | null>(null),
    [order, setOrder] = useState<HTMLElement | null>(null),
    [q, setQ] = useState(''),
    [load, setLoad] = useState(loads.open),
    sorter = useRef<HTMLButtonElement>(null);
  const mine = waitingOf(b, b.month).follow.length,
    waits = waitingOf(b),
    waiting =
      waits.follow.length + waits.disputes.length + waits.refunds.length,
    phase = phaseOf(b);
  const open = lanes.filter((x) => x.n.open),
    most = [...open].sort((x, y) => y.n.open - x.n.open)[0],
    total = open.reduce((n, x) => n + x.n.open, 0),
    due = lanes.reduce((n, x) => n + x.n.due, 0);
  const { lens } = spot,
    { marks, scale } = useMarks(b, lanes, lens);
  const only = spot.waiting && open.length > 0,
    big = lanes.length > MANY,
    term = big ? q.trim().toLocaleLowerCase() : '',
    shown = (only ? open : lanes).filter(
      (x) =>
        !term || (x.p?.name ?? w.nobody).toLocaleLowerCase().includes(term),
    ),
    sellers = people.filter(
      (p) => p.role === 'sales' && p.places.some((x) => x.ws === b.ws),
    ),
    today = phase === 'running' ? dayAt(b.now) : null;
  const parts = loadOf(lanes, phase === 'running'),
    flip = () => {
      loads.open = !load;
      setLoad(!load);
    };
  const show = (id: string, more: Partial<Spot>, at: string) => {
    fromRef.current = { y: window.scrollY, at };
    go(
      {
        who: id,
        vs: null,
        tab: 'checkins',
        day: null,
        step: null,
        only: null,
        ...more,
      },
      true,
    );
  };
  const walk = (by: number) => {
    const all = [
      ...root.current!.querySelectorAll<HTMLElement>('.wk-lane > .wk-who'),
    ];
    if (!all.length) return false as const;
    const i = all.findIndex((x) =>
        x.closest('.wk-lane')!.contains(document.activeElement),
      ),
      next =
        all[
          i < 0
            ? by > 0
              ? 0
              : all.length - 1
            : Math.max(0, Math.min(all.length - 1, i + by))
        ]!;
    next.focus({ focusVisible: true } as FocusOptions);
    next.scrollIntoView({ block: 'nearest' });
  };
  useKeys(
    {
      ArrowDown: () => walk(1),
      ArrowUp: () => walk(-1),
      KeyU: () =>
        spot.role === 'coach' && total ? go({ waiting: !spot.waiting }) : false,
      KeyL: () => (spot.role === 'coach' && parts.length > 1 ? flip() : false),
      KeyS: () =>
        spot.role === 'coach' && sorter.current
          ? setOrder(sorter.current)
          : false,
    },
    !spot.sheet,
  );
  /* Back from somebody: the same place on the page, the same thing in hand, and their face and marks return to the lane. */
  useLayoutEffect(() => {
    const el = root.current!,
      was = fromRef.current,
      hero = flightRef.current.hero;
    fromRef.current = null;
    if (was) {
      window.scrollTo(0, was.y);
      el.querySelector<HTMLElement>(`[data-at="${CSS.escape(was.at)}"]`)?.focus(
        { preventScroll: true },
      );
    }
    const lane =
      hero &&
      el.querySelector<HTMLElement>(`[data-lane="${CSS.escape(hero.id)}"]`);
    if (lane) {
      travel(
        lane,
        hero.at,
        [
          ...el.querySelectorAll('.wk-bar, .wk-top, .wk-head, .wk-foot'),
          ...lane.querySelectorAll('.wk-name, .wk-cell'),
          ...[...el.querySelectorAll('[data-lane]')]
            .filter((x) => x !== lane)
            .slice(0, 24),
        ],
        250,
      );
    }
    flightRef.current = {};
    return () => {
      /* Only what is on the screen can be seen to move. */
      const lanes: Record<string, Stand> = {};
      for (const x of el.querySelectorAll<HTMLElement>('[data-lane]')) {
        const { top, bottom } = x.getBoundingClientRect();
        if (top > window.innerHeight) break;
        if (bottom > 0) lanes[x.dataset.lane!] = standOf(x);
      }
      flightRef.current = { lanes };
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* Another order: every lane goes to its new place, so it is seen who went where. */
  const tops = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const was = tops.current,
      all = [...root.current!.querySelectorAll<HTMLElement>('[data-lane]')],
      y = window.scrollY;
    tops.current = new Map(all.map((x) => [x.dataset.lane!, x.offsetTop]));
    if (!was || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const x of all) {
      const old = was.get(x.dataset.lane!),
        top = x.offsetTop;
      if (
        old === undefined ||
        old === top ||
        Math.min(old, top) > y + window.innerHeight * 1.5
      )
        continue;
      /* Whoever moves up passes over the others, on paper of their own, so no name is ever printed over another. */
      const over = { background: 'var(--card)', zIndex: old > top ? 2 : 1 };
      x.animate(
        [
          { transform: `translateY(${old - top}px)`, ...over },
          { transform: 'none', ...over },
        ],
        { duration: 360, easing: GLIDE },
      );
    }
  }, [spot.sort, only, term]);

  return (
    <div ref={root} className="wk-team">
      <div className="ptr-tm-bar wk-bar">
        <Segments
          label={w.performance}
          value={spot.role}
          items={[
            {
              id: 'coach' as const,
              label: w.coaches,
              n: lanes.filter((x) => x.p).length,
            },
            { id: 'sales' as const, label: w.sales, n: sellers.length },
          ]}
          onChange={(role) => go({ role })}
        />
        {spot.role === 'coach' && lanes.length ? <Lenses /> : null}
        <span className="ptr-tm-gap" />
        {spot.role === 'coach' && big ? (
          <Find value={q} onChange={setQ} hint={w.findCoach} />
        ) : null}
        {spot.role === 'coach' && lanes.length > 1 ? (
          <button
            ref={sorter}
            type="button"
            className="ptr-tm-btn wk-order"
            aria-haspopup="dialog"
            aria-keyshortcuts="S"
            title={`${w.sort} · S`}
            aria-label={`${w.sort}: ${only ? w.sortOnly : sortName(spot.sort, locale)}`}
            data-only={only || undefined}
            onClick={(e) => setOrder(e.currentTarget)}
          >
            <ArrowUpDown size={15} aria-hidden />
            <span>{only ? w.sortOnly : sortName(spot.sort, locale)}</span>
            <ChevronDown size={14} aria-hidden />
          </button>
        ) : null}
        {waiting ? (
          <button
            type="button"
            className="ptr-tm-btn wk-waits"
            data-at="you"
            aria-keyshortcuts="Y"
            title={`${w.yTitle} · Y`}
            onClick={() => go({ sheet: 'you' }, true)}
          >
            <i aria-hidden />
            <span>{put(w.waits, { n: waiting })}</span>
            <span className="wk-short" aria-hidden>
              {put(w.waitsShort, { n: waiting })}
            </span>
          </button>
        ) : null}
        {phase === 'ended' ? (
          <button
            type="button"
            className="ptr-tm-btn"
            data-main
            data-at="close"
            aria-keyshortcuts="E"
            title={`${put(w.review, { m: M })} · E`}
            onClick={() => go({ sheet: 'close' }, true)}
          >
            {put(w.review, { m: M })}
          </button>
        ) : null}
      </div>
      {order ? (
        <Pop
          anchor={order}
          from="start"
          onClose={() => setOrder(null)}
          label={w.sort}
        >
          <ul className="wk-orders">
            {SORTS.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  aria-pressed={spot.sort === s}
                  data-first={spot.sort === s || undefined}
                  onClick={() => {
                    setOrder(null);
                    go({ sort: s });
                  }}
                >
                  <span>
                    {sortName(s, locale)}
                    {s === 'work' ? (
                      <small>{w.sortWork}</small>
                    ) : s === 'rate' || s === 'reply' ? (
                      <small>{put(w.sortFew, { n: ENOUGH })}</small>
                    ) : null}
                  </span>
                  {spot.sort === s ? <Check size={16} aria-hidden /> : null}
                </button>
              </li>
            ))}
          </ul>
          {total ? (
            <button
              type="button"
              className="wk-toggle"
              aria-pressed={only}
              aria-keyshortcuts="U"
              onClick={() => go({ waiting: !spot.waiting })}
            >
              <span>{w.onlyOpen}</span>
              <i aria-hidden />
            </button>
          ) : null}
        </Pop>
      ) : null}

      {spot.role === 'sales' ? (
        <Sales />
      ) : !lanes.length ? (
        <div className="ptr-tm-state">
          <h2>{w.empty}</h2>
          <p>{w.emptyHelp}</p>
          <button type="button" className="ptr-tm-btn" onClick={() => leave()}>
            {w.emptyGo}
          </button>
        </div>
      ) : (
        <>
          <div className="wk-top">
            <p className="wk-say">
              {total ? (
                <>
                  <span>{put(w.sayOpen, { n: checks(total, locale) })}</span>{' '}
                  {most?.p && lanes.length > 1 ? (
                    <button
                      type="button"
                      data-at="say"
                      onClick={() => show(most.id, { only: 'open' }, 'say')}
                    >
                      {put(most.n.open === total ? w.sayAll : w.sayMost, {
                        k: most.n.open,
                        name: own(most.p.name),
                      })}
                      <ChevronRight
                        size={16}
                        className="ptr-pp-flip"
                        aria-hidden
                      />
                    </button>
                  ) : null}
                </>
              ) : (
                <span>
                  {put(
                    phase === 'running'
                      ? due
                        ? w.sayDoneNow
                        : w.sayNoneNow
                      : due
                        ? w.sayDone
                        : w.sayNone,
                    { m: M },
                  )}
                </span>
              )}
              {!total && phase !== 'closed' && mine ? (
                <button
                  type="button"
                  data-at="yes"
                  onClick={() => go({ sheet: 'you' }, true)}
                >
                  {put(mine === 1 ? w.sayYes1 : w.sayYes, {
                    n: follows(mine, locale),
                  })}
                  <ChevronRight size={16} className="ptr-pp-flip" aria-hidden />
                </button>
              ) : null}
            </p>
            {parts.length > 1 ? (
              <LoadToggle
                parts={parts}
                now={phase === 'running'}
                open={load}
                onOpen={flip}
              />
            ) : null}
            {parts.length > 1 && load ? (
              <Load
                parts={parts}
                lit={lit}
                onLit={setLit}
                onShow={(id) => show(id, {}, id)}
              />
            ) : null}
          </div>
          <section
            className="wk-sheet"
            aria-label={`${w.coaches}, ${M}`}
            data-lens={lens}
          >
            <Head today={today} />
            {shown.length ? null : <p className="wk-none">{w.noCoach}</p>}
            <ul className="wk-lanes" data-many={shown.length > 14 || undefined}>
              {shown.map((x) => (
                <Row
                  key={x.id}
                  x={x}
                  marks={marks.get(x.id)!}
                  max={scale.max}
                  onShow={show}
                  today={today}
                  lit={lit === x.id}
                  light={shown.length > 14}
                  onLit={setLit}
                />
              ))}
            </ul>
            <footer className="wk-foot">
              <Key cut={scale.cut && lens !== 'months'} lens={lens} />
            </footer>
          </section>
        </>
      )}
    </div>
  );
}
/** What the colours are, in words, in the order they are stacked. */
export function Key({ cut, lens }: { cut?: boolean; lens: Lens }) {
  const { locale } = useTeam(),
    w = say(locale);
  return (
    <p className="wk-key">
      <span data-s="in">{w.gIn}</span>
      <span data-s="late">{w.gLate}</span>
      <span data-s="open">{w.cOpen}</span>
      {lens === 'days' ? <span data-s="on">{w.gOn}</span> : null}
      {lens === 'reply' ? <span data-s="middle">{w.gMiddle}</span> : null}
      {lens === 'months' ? (
        <span data-s="whole">{put(w.gWhole, { n: ENOUGH })}</span>
      ) : null}
      {cut ? <span data-s="cut">{w.cutKey}</span> : null}
    </p>
  );
}
/** A heading that can put the lanes in its order. Pressed again, the usual order is back. */
function By({
  sort,
  sub,
  children,
}: {
  sort: Sort;
  sub?: string;
  children: ReactNode;
}) {
  const { locale } = useTeam(),
    { spot, go } = useWork(),
    on = spot.sort === sort;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => go({ sort: on ? 'work' : sort })}
      title={put(say(locale).sortBy, { x: sortName(sort, locale) })}
    >
      <span>
        {on ? (
          sort === 'rate' ? (
            <ArrowUp size={13} aria-hidden />
          ) : (
            <ArrowDown size={13} aria-hidden />
          )
        ) : null}
        {children}
      </span>
      {sub ? <small>{sub}</small> : null}
    </button>
  );
}
function Head({ today }: { today: number | null }) {
  const { locale } = useTeam(),
    { spot } = useWork(),
    b = useBook(),
    w = say(locale);
  return (
    <div className="wk-head">
      <By sort="clients">{w.cClients}</By>
      <Axis
        lens={spot.lens}
        month={b.month}
        months={b.months}
        today={today}
        says={
          spot.lens === 'days'
            ? w.cDay
            : spot.lens === 'reply'
              ? w.xReply
              : w.xMonths
        }
      />
      <By sort="work">{w.cOpen}</By>
      <span>{w.cLate}</span>
      <By sort="rate">{w.cRate}</By>
      <By sort="reply">{w.cReply}</By>
      <By sort="plans" sub={w.cPlansSub}>
        {w.cPlans}
      </By>
      <span>{w.cResults}</span>
      <By sort="points">{w.cPoints}</By>
    </div>
  );
}
/** A percentage, or how many of how many when there are too few for one. And how far it is from the month before. */
export function Rate({
  x,
  plain,
  full,
}: {
  x: Pick<Lane, 'rate' | 'before' | 'n'>;
  plain?: boolean;
  /** With the month it is compared with, where there is room for it. */ full?: boolean;
}) {
  const { locale } = useTeam(),
    b = useBook(),
    w = say(locale);
  if (x.rate === null) return <em>–</em>;
  const by =
      x.before === null
        ? 0
        : Math.round(x.rate * 100) - Math.round(x.before * 100),
    old = shift(b.month, -1),
    than = put(by > 0 ? w.better : w.worse, {
      n: Math.abs(by),
      m: monthName(old, locale),
    }),
    says = phaseOf(b) === 'running' ? put(w.soFar, { x: than }) : than;
  return x.n.fair < ENOUGH || plain ? (
    <em>{put(w.few, { k: x.n.in, n: x.n.fair })}</em>
  ) : (
    <>
      <b>{Math.round(x.rate * 100)}%</b>
      {by ? (
        <small className="wk-by" data-up={by > 0 || undefined} title={says}>
          {by > 0 ? (
            <ArrowUp size={12} aria-hidden />
          ) : (
            <ArrowDown size={12} aria-hidden />
          )}
          <span aria-hidden>{Math.abs(by)}</span>
          {full ? (
            <span className="wk-than" aria-hidden>
              {put(w.fromM, { m: monthShort(old, locale) })}
            </span>
          ) : null}
          <span className="ptr-ro-sr">{says}</span>
        </small>
      ) : null}
    </>
  );
}
function Row({
  x,
  marks,
  max,
  today,
  lit,
  light,
  onShow,
  onLit,
}: {
  x: Lane;
  marks: Mark[];
  max: number;
  today: number | null;
  lit: boolean;
  light: boolean;
  onShow: (id: string, more: Partial<Spot>, at: string) => void;
  onLit: (id: string | null) => void;
}) {
  const { locale } = useTeam(),
    { spot } = useWork(),
    b = useBook(),
    w = say(locale),
    figure = useFigure(),
    unsaved = !!useDraft(draftKey(b.ws, b.month, x.id)),
    name = x.p?.name ?? w.nobody,
    mark = markOf(x.plans),
    M = monthName(b.month, locale),
    running = phaseOf(b) === 'running',
    any = marks.some((d) => d.n);
  const label = `${name}, ${M}: ${x.n.due ? `${w.cOpen} ${x.n.open} ${put(w.of, { n: x.n.due })}, ${w.cLate} ${x.n.late}, ${w.gIn} ${x.n.in}` : w.nothing}`;
  /** A figure that can be opened. A zero that is fine stays quiet. */
  const cell = (
    at: string,
    more: Partial<Spot>,
    says: string,
    title: string,
    inner: ReactNode,
    hot?: 'open' | 'late' | 'look',
  ) => (
    <button
      type="button"
      className="wk-cell"
      data-c={at}
      data-hot={hot}
      data-at={`${x.id}-${at}`}
      aria-label={`${says}. ${put(w.openCoach, { name })}`}
      onClick={() => onShow(x.id, more, `${x.id}-${at}`)}
    >
      <i>{title}</i>
      {inner}
    </button>
  );
  const none = (
    c: string,
    title: string,
    says: ReactNode = <span aria-hidden>–</span>,
  ) => (
    <span className="wk-cell" data-c={c} data-none>
      <i>{title}</i>
      {says}
    </span>
  );
  return (
    <li
      className="wk-lane"
      data-lane={x.id}
      data-idle={!x.n.due && !x.n.on ? '' : undefined}
      data-lit={lit || undefined}
      onPointerEnter={(e) => e.pointerType === 'mouse' && onLit(x.id)}
      onPointerLeave={() => onLit(null)}
      onFocus={() => onLit(x.id)}
      onBlur={() => onLit(null)}
    >
      <button
        type="button"
        className="wk-who"
        data-at={x.id}
        aria-label={`${put(w.openCoach, { name })}. ${label}`}
        onClick={() => onShow(x.id, {}, x.id)}
      >
        <span className="wk-face">
          {x.p ? (
            <Peep f={figure(x.id)} />
          ) : (
            <Peep f={figureFor('nobody', 3)} tone="flat" />
          )}
        </span>
        <span className="wk-name">
          <b>
            <bdi>{name}</bdi>
          </b>
          <small>{x.note}</small>
        </span>
      </button>
      <div className="wk-plot">
        {any ? (
          <Columns
            lens={spot.lens}
            month={b.month}
            months={b.months}
            marks={marks}
            rates={spot.lens === 'months' ? ratesOf(b, x) : undefined}
            max={max}
            tall={44}
            today={today}
            middle={x.reply === null ? null : x.reply / HOUR}
            label={label}
            light={light}
          />
        ) : (
          <p className="wk-idle">{running ? w.nothingNow : w.nothing}</p>
        )}
      </div>
      {x.n.due ? (
        <>
          {cell(
            'open',
            { only: x.n.open ? 'open' : null },
            `${w.cOpen}: ${x.n.open} ${put(w.of, { n: x.n.due })}`,
            w.cOpen,
            <>
              <b>{x.n.open}</b>
              <small>{put(w.of, { n: x.n.due })}</small>
            </>,
            x.n.open ? 'open' : undefined,
          )}
          {cell(
            'late',
            { only: x.n.late ? 'late' : null },
            `${w.cLate}: ${x.n.late} ${put(w.of, { n: x.n.due })}`,
            w.cLate,
            <b>{x.n.late}</b>,
            x.n.late ? 'late' : undefined,
          )}
          {x.p
            ? cell(
                'rate',
                { lens: 'months' },
                `${w.cRate}: ${put(w.few, { k: x.n.in, n: x.n.fair })}`,
                w.cRate,
                <Rate x={x} />,
              )
            : none('rate', w.cRate, <Rate x={x} plain />)}
          {x.p && x.reply !== null
            ? cell(
                'reply',
                { lens: 'reply' },
                `${w.cReply}: ${span(x.reply, locale)}`,
                w.cReply,
                <em data-strong>{span(x.reply, locale)}</em>,
              )
            : none('reply', w.cReply)}
        </>
      ) : (
        <>
          {none('open', w.cOpen, w.noneDue)}
          {none('late', w.cLate)}
          {none('rate', w.cRate)}
          {none('reply', w.cReply)}
        </>
      )}
      {!x.p ? (
        <>
          <span className="wk-cell" data-c="plans" data-void />
          <span className="wk-cell" data-c="results" data-void />
          <span className="wk-cell" data-c="points" data-void />
        </>
      ) : (
        <>
          {cell(
            'plans',
            { tab: 'plans' },
            `${w.cPlans}, ${w.cPlansSub}: ${x.plans}${mark ? `. ${w.look}` : ''}`,
            w.cPlans,
            <>
              <b>{x.plans}</b>
              {mark ? <small>{w.look}</small> : null}
            </>,
            mark ? 'look' : undefined,
          )}
          {cell(
            'results',
            { tab: 'results' },
            `${w.cResults}: ${x.results === null ? w.notWritten : bare(x.results, true)}${unsaved ? `. ${w.draft}` : ''}`,
            w.cResults,
            <>
              {x.results === null ? (
                unsaved ? null : (
                  <em>{running ? '–' : w.notWritten}</em>
                )
              ) : (
                <b dir="ltr">{bare(x.results, true)}</b>
              )}
              {unsaved ? (
                <small className="wk-unsaved">{w.unsaved}</small>
              ) : null}
            </>,
          )}
          {cell(
            'points',
            { tab: 'points' },
            `${w.cPoints}: ${bare(x.points)}`,
            w.cPoints,
            <b dir="ltr">{bare(x.points)}</b>,
          )}
        </>
      )}
    </li>
  );
}
function Bones({ says }: { says: string }) {
  return (
    <div className="wk-bones" aria-busy>
      <span className="ptr-ro-sr" role="status">
        {says}
      </span>
      <span
        className="ptr-tm-bone"
        style={{ inlineSize: 250, blockSize: 44 }}
      />
      <span
        className="ptr-tm-bone"
        style={{ inlineSize: 'min(520px, 80%)', blockSize: 28 }}
      />
      <div className="wk-sheet" aria-hidden>
        {Array.from({ length: 7 }, (_, i) => (
          <span
            key={i}
            className="wk-bone"
            style={{ '--i': i } as CSSProperties}
          >
            <span className="ptr-tm-bone" />
            <span className="ptr-tm-bone" />
          </span>
        ))}
      </div>
    </div>
  );
}
