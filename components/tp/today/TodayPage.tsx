'use client';

/** Today of a coach, Hybrid D (T02-D-today). Phases 04 to 07 run on invented data; the reads come from T02-B. */
import { Check, ChevronDown } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import { flushSync, preload } from 'react-dom';
import { pageKeyAllowed, tellPageKeys } from '../../po/deck/pageKeys';
import { TodayUnavailable } from './TodayStates';
import { useShellCopy } from '../../shell/wo/hooks';
import { Days, Food, Owes } from './Below';
import {
  TodayProvider,
  personOf,
  useMore,
  type Preview,
  type Today,
} from './ctx';
import { Dial } from './Dial';
import { Flight } from './flight';
import { Lineup } from './Lineup';
import {
  absorb,
  DAY,
  bandOf,
  seats,
  sum,
  type Day,
  type Figure,
  type Item,
  type Kind,
  type Seat,
  type Source,
} from './model';
import { FileLink, Failed, Go, KindIcon, Name, Telegram } from './parts';
import { Matter, Place } from './Place';
import type { Answer, Question, TodayPort } from './port';
import { AllOwed, Everyone, Peek, type Scope } from './Sheets';
import type { Spot } from './spot';
import { Summary } from './Summary';
import {
  OPENS,
  W,
  clock,
  dateLong,
  dateShort,
  brief,
  task,
  urgency,
  type Lang,
  type Word,
  clientsN,
  tasksN,
  kindShort,
} from './words';
import './tdy.css';

/** The day draws itself once per visit; coming back to the page shows it as it was. */
let opened = false;
/* The drawings are asked for with the page itself, so people are there when their panels fill. */
const DRAWINGS = new URL('../../po/people/peeps.json', import.meta.url).href;

const own = (day: Day, who: string, item?: Item): Seat | null => {
  const all = day.items.filter((i) => i.who === who);
  const lead = item ?? all[0];
  return lead ? { who, lead, more: all.filter((i) => i.id !== lead.id) } : null;
};

/* What one line can walk through before "Show all" takes over. */
const LINE = 24;

export function TodayPage({
  first: given,
  port,
  spot,
  Review,
}: {
  first: Day;
  port: TodayPort;
  spot?: Spot;
  /** Showcase only: stands where the shared review page opens. */
  Review?: ComponentType<{
    item: Item | null;
    onClose: () => void;
    onDone: (item: Item) => void;
  }>;
}) {
  const { locale } = useShellCopy();
  const l: Lang = locale === 'ar' ? 'ar' : 'en';
  const w = (x: Word) => W[x][l];
  const [day, setDay] = useState<Day>(given);
  const [filter, setFilter] = useState<Figure | null>(spot?.band ?? null);
  const list = useMemo(
    () => seats(day.items, day.now, filter, day.finished),
    [day, filter],
  );
  const [sel, setSel] = useState<Seat | null>(
    () =>
      (spot?.item
        ? day.items
            .filter((i) => i.id === spot.item)
            .map((i) => own(day, i.who, i))[0]
        : spot?.client
          ? own(
              day,
              spot.client,
              day.items.find(
                (i) => i.who === spot.client && i.kind === 'checkin',
              ),
            )
          : null) ??
      seats(day.items, day.now, spot?.band ?? null, day.finished)[0] ??
      seats(day.items, day.now, null, [])[0] ??
      null,
  );
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [lost, setLost] = useState(false);
  const [preview, setPreview] = useState<Preview>('idle');
  const [sheet, setSheet] = useState<'all' | 'peek' | 'owed' | null>(
    spot?.kind && !spot.item ? 'all' : null,
  );
  const [scope, setScope] = useState<Scope & { nth: number }>({
    nth: 0,
    kind: spot?.kind,
  });
  const [follow, setFollow] = useState(true);
  const [review, setReview] = useState<Item | null>(null);
  const [receipt, setReceipt] = useState<{
    text: string;
    rest: string;
    on: boolean;
  } | null>(null);
  const [aside, setAside] = useState({ text: '', on: false });
  const [beat, setBeat] = useState(false);
  const turn = useRef(0);
  const root = useRef<HTMLElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const flight = useRef<Flight | null>(null);
  const keys = useRef(false);
  const [opening, setOpening] = useState(() => !opened);
  useEffect(() => {
    const t = setTimeout(() => setOpening(false), 1600);
    return () => clearTimeout(t);
  }, []);
  preload(DRAWINGS, { as: 'fetch', crossOrigin: 'anonymous' });

  /* Both layouts are in the first page the server sends; after that only the one that fits is kept. */
  const [narrow, setNarrow] = useState<boolean | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) =>
      setNarrow(e!.contentRect.width <= 640),
    );
    watch.observe(root.current!);
    return () => watch.disconnect();
  }, []);
  /* The last input decides whether anything travels: a key is answered at once, without a show. */
  useEffect(() => {
    opened = true;
    flight.current = new Flight(root.current!, layer.current!);
    const key = () => (keys.current = true);
    const hand = () => (keys.current = false);
    addEventListener('keydown', key, true);
    addEventListener('pointerdown', hand, true);
    return () => {
      flight.current?.stop();
      removeEventListener('keydown', key, true);
      removeEventListener('pointerdown', hand, true);
    };
  }, []);
  const move: Today['move'] = (change, how = {}) => {
    const f = flight.current;
    const calm =
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      (keys.current && !how.done);
    if (!f) return change();
    const was = calm ? null : f.before();
    flushSync(change);
    if (was) f.after(was, how);
    else f.fade();
  };
  /* One answer belongs to one press: a slow one for the person before never appears under the next. */
  const ask = () => {
    const mine = ++turn.current;
    const item = sel?.lead;
    if (!item) return;
    askFor(item, mine);
  };
  const askFor = (item: Item, mine: number) => {
    setPreview('loading');
    void port.preview(item).then((r) => {
      if (mine !== turn.current) return;
      setAnswers(r.status === 'ok' ? r.answers : []);
      setPreview(r.status);
      /* Somebody dealt with it meanwhile: the line is old. Refused: the gym may no longer be theirs, and only the first
         screen's own read can say so and take the clients off the page. */
      if (
        r.status === 'answered' ||
        r.status === 'gone' ||
        r.status === 'denied'
      )
        void acts.current.refresh();
    });
  };
  const hush = () => {
    turn.current += 1;
    setPreview('idle');
    setAnswers([]);
  };
  const choose = (seat: Seat | null, wants: boolean, stay = false) => {
    setBeat(false);
    hush();
    setFollow(!stay);
    setSel(seat);
    if (
      wants &&
      seat &&
      !seat.at &&
      seat.lead.kind === 'checkin' &&
      root.current?.querySelector<HTMLElement>('.tdy-place')?.offsetParent
    )
      askFor(seat.lead, ++turn.current);
  };
  const press = (item: Item, wants = true) =>
    move(() => {
      const done = day.finished.find((f) => f.id === item.id);
      if (done)
        return choose(
          { who: item.who, lead: item, more: [], at: done.at },
          false,
        );
      if (filter && bandOf(item, day.now) !== filter) setFilter(null);
      choose(own(day, item.who, item), wants);
    });
  const show = (f: Figure | null, ids?: string[]) =>
    move(() => {
      setFilter(f);
      const next = seats(day.items, day.now, f, day.finished);
      const meant = ids && next.find((s) => ids.includes(s.lead.id));
      if (meant) return choose(meant, false);
      if (!next.some((s) => s.who === sel?.who && s.at === sel?.at))
        choose(next[0] ?? null, false);
    });
  /* A finished client stays for a moment with their own check and name; only then the next one comes, whole. Any press
     goes ahead at once, and a key or reduced motion skips the moment. */
  const finish = (item: Item) => {
    const calm =
      matchMedia('(prefers-reduced-motion: reduce)').matches || keys.current;
    const last = !day.items.some((i) => i.who === item.who && i.id !== item.id);
    move(
      () => {
        finished(item, !calm);
        setBeat(!calm && last);
      },
      { done: `dn-${item.id}` },
    );
  };
  const first = (items: Item[]) =>
    seats(items, day.now, filter === 'done' ? null : filter, [])[0] ??
    seats(items, day.now, null, [])[0] ??
    null;
  const onward = () => move(() => choose(first(day.items), false));
  const finished = (item: Item, stay: boolean) => {
    setReview(null);
    setSheet(null);
    const b = bandOf(item, day.now);
    const items = day.items.filter((i) => i.id !== item.id);
    const totals = structuredClone(day.totals);
    totals[b][item.kind] -= 1;
    totals.done[item.kind] += 1;
    const heads = {
      ...day.heads,
      [b]: day.heads[b] - 1,
      done: day.heads.done + 1,
      all: day.heads.all - (items.some((i) => i.who === item.who) ? 0 : 1),
    };
    const d = item.due === null ? 0 : Math.floor(item.due / DAY);
    const next: Day = {
      ...day,
      items,
      totals,
      heads,
      finished: [
        ...day.finished,
        { id: `dn-${item.id}`, who: item.who, kind: item.kind, at: day.now },
      ],
      days: day.days.map((x) => (x.day === d ? { ...x, n: x.n - 1 } : x)),
    };
    setDay(next);
    const same = own(next, item.who);
    setReceipt({
      text:
        l === 'ar'
          ? `خلصت ${task(item, l)} · ${personOf(day, item.who).name}`
          : `Done: ${task(item, l)} · ${personOf(day, item.who).name}`,
      rest: same
        ? `${w('remains')}: ${[same.lead, ...same.more].map((i) => task(i, l)).join(l === 'ar' ? '، ' : ', ')}`
        : '',
      on: true,
    });
    choose(
      same ??
        (stay
          ? { who: item.who, lead: item, more: [], at: day.now }
          : first(items)),
      false,
      !!same || stay,
    );
  };
  /* What was just done is said above an open panel too. */
  const note = useRef<HTMLDivElement>(null);
  const says = !!receipt?.on || aside.on;
  useLayoutEffect(() => {
    const el = note.current;
    if (!el?.isConnected) return;
    if (says && el.matches(':popover-open')) el.hidePopover();
    if (!el.matches(':popover-open')) el.showPopover();
  }, [says]);
  useEffect(() => {
    if (!receipt?.on) return;
    const t = setTimeout(
      () => setReceipt((r) => r && { ...r, on: false }),
      4000,
    );
    return () => clearTimeout(t);
  }, [receipt]);
  useEffect(() => {
    if (!aside.on) return;
    const t = setTimeout(() => setAside((a) => ({ ...a, on: false })), 3600);
    return () => clearTimeout(t);
  }, [aside]);

  const open = (item: Item) => {
    if (sheet === 'peek') hush();
    setSheet(null);
    if (item.kind === 'checkin') setReview(item);
    else away(item.prepared ? 'publish' : item.kind, item.who);
  };
  const away: Today['away'] = (what, who) =>
    setAside({ text: OPENS[what](personOf(day, who).name, l), on: true });
  const today = useRef({ day, filter, sel });
  useLayoutEffect(() => {
    today.current = { day, filter, sel };
  });
  const denied = useCallback(() => setLost(true), []);
  const lineOf = (f: Figure): Question => ({
    bands: [f],
    by: 'client',
    limit: LINE,
  });
  const reading = useRef(false);
  /* The whole first screen again, with the open part of the line from the same moment. Who was chosen stays chosen; when
     their task was finished on another page, it says so and the next one comes. */
  const refresh = async (what: Source[] | null = null) => {
    if (reading.current) return false;
    reading.current = true;
    try {
      const got = await port.again(today.current.day, what);
      if (got === 'denied') denied();
      if (!got || got === 'denied') return false;
      const f = today.current.filter;
      const page =
        port.live && f && f !== 'done' && got.heads[f]
          ? await port.page(got, lineOf(f))
          : null;
      const next = page && page !== 'denied' ? absorb(got, page) : got;
      const was = today.current.sel;
      /* A first plan with one half delivered is work done today and still open: that is not finished. */
      const ended =
        was && !was.at && !next.items.some((i) => i.id === was.lead.id)
          ? next.finished.find((x) => x.id === `dn-${was.lead.id}`)
          : undefined;
      move(() => {
        setDay(next);
        if (ended && was)
          setReceipt({
            text:
              l === 'ar'
                ? `خلصت ${task(was.lead, l)} · ${personOf(next, was.who).name}`
                : `Done: ${task(was.lead, l)} · ${personOf(next, was.who).name}`,
            rest: '',
            on: true,
          });
        const same =
          was &&
          (was.at
            ? was
            : next.items.some((i) => i.id === was.lead.id)
              ? own(
                  next,
                  was.who,
                  next.items.find((i) => i.id === was.lead.id),
                )
              : own(next, was.who));
        if (same && next.people[same.who]) {
          if (same.lead.id !== was.lead.id) hush();
          setSel(same);
        } else {
          hush();
          setSel(
            (f && seats(next.items, next.now, f, next.finished)[0]) ||
              seats(next.items, next.now, null, [])[0] ||
              null,
          );
        }
      });
      return !what?.some((x) => next.failed.includes(x));
    } finally {
      reading.current = false;
    }
  };
  const again = (what: Source[]) => refresh(what);
  const load = async (q: Question) => {
    const { day: asked } = today.current;
    const p = await port.page(asked, q);
    if (p === 'denied') denied();
    if (!p || p === 'denied') return false;
    /* An answer about an older day is not mixed into a newer one. */
    if (today.current.day.stamp === asked.stamp) setDay((d) => absorb(d, p));
    return true;
  };
  const loadOwed = async () => {
    const p = await port.owed(today.current.day, null);
    if (p === 'denied') denied();
    if (!p || p === 'denied') return false;
    setDay((d) => ({
      ...d,
      people: { ...p.people, ...d.people },
      owed: p.rows,
      owedTotal: p.total,
    }));
    return true;
  };
  /* The address keeps the place, so Back, and a link somebody sends themselves, come to the same task. */
  const leave = (item?: Item) => {
    const q = new URLSearchParams(location.search);
    for (const k of ['item', 'band', 'kind', 'at', 'scope']) q.delete(k);
    const here = item ?? (sel && !sel.at ? sel.lead : undefined);
    if (here) q.set('item', here.id);
    if (filter) q.set('band', filter);
    q.set('at', 'back');
    history.replaceState(history.state, '', `${location.pathname}?${q}`);
    turn.current += 1;
  };
  /* The actions keep one identity and always call the newest version of themselves. */
  const acts = useRef({
    press,
    ask,
    hush,
    open,
    move,
    away,
    again,
    onward,
    refresh,
    load,
    loadOwed,
    leave,
  });
  useLayoutEffect(() => {
    acts.current = {
      press,
      ask,
      hush,
      open,
      move,
      away,
      again,
      onward,
      refresh,
      load,
      loadOwed,
      leave,
    };
  });
  /* Several presses inside one frame become the last of them, so a slow phone never works through a queue. */
  const next = useRef<(() => void) | null>(null);
  const soon = useCallback((run: () => void) => {
    if (!next.current)
      requestAnimationFrame(() => {
        const last = next.current;
        next.current = null;
        last?.();
      });
    next.current = run;
  }, []);
  useEffect(() => {
    if (!beat) return;
    const t = setTimeout(() => acts.current.onward(), 600);
    return () => clearTimeout(t);
  }, [beat]);
  const value: Today = useMemo(
    () => ({
      day,
      l,
      press: (...x) => soon(() => acts.current.press(...x)),
      ask: () => acts.current.ask(),
      hush: () => acts.current.hush(),
      open: (i) => acts.current.open(i),
      move: (...x) => acts.current.move(...x),
      away: (...x) => acts.current.away(...x),
      again: (x) => acts.current.again(x),
      port,
      denied,
      load: (q) => acts.current.load(q),
      loadOwed: () => acts.current.loadOwed(),
      leave: (i) => acts.current.leave(i),
    }),
    [day, l, soon, port, denied],
  );
  const showRef = useRef(show);
  useLayoutEffect(() => {
    showRef.current = show;
  });
  const showFixed = useCallback(
    (f: Figure | null, ids?: string[]) => showRef.current(f, ids),
    [],
  );
  const openList = useCallback((s: Scope) => {
    setScope((was) => ({ ...s, nth: was.nth + 1 }));
    setSheet('all');
  }, []);
  const allFood = useCallback(() => openList({ kind: 'food' }), [openList]);
  const allOwed = useCallback(() => setSheet('owed'), []);
  const ofSpan = useCallback(
    (from: number, to: number, n: number) =>
      openList({ day: 0, span: { from, to, n } }),
    [openList],
  );
  const allOf = useCallback((d: number) => openList({ day: d }), [openList]);
  const live = useMemo(
    () => ({ sel, preview, answers }),
    [sel, preview, answers],
  );
  /* The line of one figure: the first screen holds the most urgent people only. */
  const held = useMemo(
    () => (filter ? seats(day.items, day.now, filter, day.finished).length : 0),
    [day, filter],
  );
  const short =
    !!filter && port.live && held < Math.min(LINE, day.heads[filter]);
  const line = useMore(short ? `${day.stamp ?? ''}:${filter}` : null, () =>
    load(filter === 'done' ? { bands: ['done'], by: 'item' } : lineOf(filter!)),
  );
  if (filter && !sel && list.length) setSel(list[0]!);
  /* The clock goes on. A deadline that passes, and midnight, change what the server would say. */
  useEffect(() => {
    if (!port.live) return;
    const from = given.now;
    const t0 = performance.now();
    let base = { stamp: given.stamp, from, t0 };
    let last = Date.now();
    const tick = () => {
      const d = today.current.day;
      if (d.stamp !== base.stamp) {
        base = { stamp: d.stamp, from: d.now, t0: performance.now() };
        last = Date.now();
        return;
      }
      const now = base.from + (performance.now() - base.t0) / 60_000;
      if (Math.floor(now) === Math.floor(d.now)) return;
      const passed =
        now >= DAY ||
        d.items.some((i) => i.due !== null && i.due >= d.now && i.due < now);
      if (passed || Date.now() - last > 300_000) {
        last = Date.now();
        void acts.current.refresh();
      }
      setDay((x) => ({ ...x, now: Math.min(now, DAY - 1) }));
    };
    const seen = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - last > 20_000
      ) {
        last = Date.now();
        void acts.current.refresh();
      }
    };
    const t = setInterval(tick, 5_000);
    document.addEventListener('visibilitychange', seen);
    addEventListener('focus', seen);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', seen);
      removeEventListener('focus', seen);

      turn.current += 1;
    };
  }, [port, given.now, given.stamp]);
  /* Coming back, the browser may show the page as it was left. */
  const [seenBefore] = useState(() => opened);
  useEffect(() => {
    if (!port.live) return;
    if (seenBefore || spot?.back) void acts.current.refresh();
    if (spot?.back)
      [...root.current!.querySelectorAll<HTMLElement>('.tdy-go')]
        .find((x) => x.offsetParent)
        ?.focus({ preventScroll: true });
    if (!spot?.item || today.current.day.items.some((i) => i.id === spot.item))
      return;
    /* A task beyond the first screen, or one that is over: the page says which. */
    void port
      .page(today.current.day, {
        bands: ['late', 'today', 'later'],
        by: 'item',
        focus: spot.item,
        limit: 10,
      })
      .then((p) => {
        if (p === 'denied') return denied();
        if (!p) return;
        const i = p.items.find((x) => x.id === spot.item);
        if (i) {
          setDay((d) => absorb(d, p));
          acts.current.press(i, false);
        } else if (p.focus)
          setAside({
            text: W[
              p.focus === 'done'
                ? 'doneByYou'
                : p.focus === 'answered'
                  ? 'answeredAlready'
                  : p.focus === 'not_mine'
                    ? 'notYours'
                    : 'goneTask'
            ][l],
            on: true,
          });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the address the page was opened with
  }, []);
  const waiting =
    sum(day.totals.late) + sum(day.totals.today) + sum(day.totals.later);
  const blind = day.failed.filter(
    (f): f is Kind => f === 'checkin' || f === 'plan' || f === 'food',
  );
  const dead = blind.includes('checkin') && blind.includes('plan');
  const cant = blind
    .map((k) =>
      w(
        k === 'checkin'
          ? 'cantCheckin'
          : k === 'plan'
            ? 'cantPlan'
            : 'cantFood',
      ),
    )
    .join(l === 'ar' ? '، و' : ', and ');
  const total = day.heads[filter ?? 'all'];
  const then = useMemo(() => {
    const f = ({ late: 'today', today: 'later' } as const)[
      filter as 'late' | 'today'
    ];
    const f2 = f === 'today' && !day.heads.today ? 'later' : f;
    return f2
      ? { f: f2, n: day.heads[f2], seats: seats(day.items, day.now, f2, []) }
      : null;
  }, [day, filter]);

  /* The keys every coach page shares (COORDINATION 26). They walk and search; none of them finishes or sends anything. */
  const walk = useRef((way: number) => void way);
  useLayoutEffect(() => {
    walk.current = (way) => {
      const at = list.findIndex((s) => s.who === sel?.who && s.at === sel?.at);
      const to = list[at + way];
      if (!to) return;
      press(to.lead, false);
    };
  });
  useEffect(() => {
    if (!document.querySelector('[data-platform-shell]')) return;
    const clear = tellPageKeys(W.title[l], [
      [W.keyNext[l], ['J']],
      [W.keyPrev[l], ['K']],
      [W.keyFind[l], ['/']],
    ]);
    const on = (e: KeyboardEvent) => {
      if (e.shiftKey || !pageKeyAllowed(e)) return;
      if (e.code === 'KeyJ' || e.code === 'KeyK') {
        e.preventDefault();
        walk.current(e.code === 'KeyJ' ? 1 : -1);
      } else if (
        (e.code === 'Slash' || e.key === '/') &&
        e.key !== '?' &&
        e.key !== '\u061f'
      ) {
        e.preventDefault();
        openList({ band: today.current.filter });
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLInputElement>(
                '.tdy-sheet:popover-open .tdy-find input',
              )
              ?.focus(),
          ),
        );
      }
    };
    document.addEventListener('keydown', on);
    return () => {
      clear();
      document.removeEventListener('keydown', on);
    };
  }, [l, openList]);
  if (lost) return <TodayUnavailable reason="revoked" />;
  return (
    <TodayProvider value={value} live={live}>
      <main
        ref={root}
        className="tdy"
        data-tour="tp-title"
        lang={l}
        data-opening={opening || undefined}
      >
        <header className="tdy-head">
          <span className="tdy-mark" aria-hidden>
            <svg viewBox="4 4 40 40">
              <path d="M24 11.500a12.500 12.500 0 1 1-12.500 12.500" />
              <path d="M24 17v7l4.500 3" />
            </svg>
          </span>
          <div>
            <h1 tabIndex={-1}>{w('title')}</h1>
            <p>
              <span className="tdy-long">{dateLong(day.cal, l)}</span>
              <span className="tdy-short">{dateShort(day.cal, l)}</span>
              {dead || (blind.length && !waiting) ? (
                ''
              ) : (
                <>
                  <span className="tdy-dot"> · </span>
                  <b>
                    {waiting
                      ? l === 'ar'
                        ? `${tasksN(waiting, l)}${blind.length ? ` ${w('atLeast')}` : ''}`
                        : `${blind.length ? `${w('atLeast')} ` : ''}${tasksN(waiting, l)}`
                      : w('noneWait')}
                  </b>
                  {waiting && !blind.length ? (
                    <span className="tdy-long tdy-from">
                      {l === 'ar' ? ' من ' : ' from '}
                      {clientsN(day.heads.all, l)}
                    </span>
                  ) : null}
                </>
              )}
            </p>
          </div>
          <Summary filter={filter} onFilter={showFixed} />
        </header>

        {dead ? (
          <div className="tdy-clear" data-lost>
            <Dial
              shape="ring"
              filter={filter}
              onEnd={showFixed}
              onSpan={ofSpan}
            />
            <Failed what={day.failed} big>
              {w('cantAll')}
            </Failed>
          </div>
        ) : !sel && blind.length ? (
          <div className="tdy-clear" data-lost>
            <Dial
              shape="ring"
              filter={filter}
              onEnd={showFixed}
              onSpan={ofSpan}
            />
            <Failed what={blind} big>
              {cant}
            </Failed>
          </div>
        ) : !sel ? (
          <div className="tdy-clear">
            <Dial
              shape="ring"
              filter={filter}
              onEnd={showFixed}
              onSpan={ofSpan}
            />
            <div>
              <h2>{w('clear')}</h2>
              <p>{day.finished.length ? w('clearSub') : w('emptySub')}</p>
            </div>
          </div>
        ) : (
          <div className="tdy-stage" data-few={list.length === 1 || undefined}>
            {/* One client, one surface: what to do, and beside it who and when, next to the line they came from. */}
            <div className="tdy-one">
              <Place seat={sel} />
              <div className="tdy-sun">
                {narrow ? null : (
                  <Dial
                    shape="ring"
                    filter={filter}
                    onEnd={showFixed}
                    onSpan={ofSpan}
                  />
                )}
                {narrow === false ? null : (
                  <Dial
                    shape="arch"
                    filter={filter}
                    onEnd={showFixed}
                    onSpan={ofSpan}
                  />
                )}
                <div className="tdy-hero">
                  {/* A name too long to stand between the two counters goes under them. */}
                  <h2
                    data-long={
                      personOf(day, sel.who).name.length > 16 || undefined
                    }
                    data-wide={
                      personOf(day, sel.who).name.length > 12 || undefined
                    }
                  >
                    <Name who={sel.who} />
                  </h2>
                  <p
                    data-late={
                      (!sel.at &&
                        sel.lead.due !== null &&
                        sel.lead.due < day.now) ||
                      undefined
                    }
                  >
                    <b>{sel.at ? clock(sel.at) : urgency(sel.lead, day, l)}</b>
                  </p>
                  <div className="tdy-what">
                    <span>
                      <KindIcon kind={sel.lead.kind} />
                      {sel.lead.on ? brief(sel.lead, l) : task(sel.lead, l)}
                    </span>
                    {sel.at ? null : sel.lead.kind === 'plan' ? (
                      <Matter seat={sel} />
                    ) : (
                      <button
                        type="button"
                        className="tdy-ask"
                        aria-label={
                          sel.lead.prepared
                            ? `${w('instead')}: ${sel.lead.prepared[l]}`
                            : undefined
                        }
                        onClick={() => {
                          setSheet('peek');
                          if (sel.lead.kind === 'checkin') ask();
                        }}
                      >
                        {sel.lead.prepared
                          ? `${l === 'ar' ? '←' : '→'} ${sel.lead.prepared[l]}`
                          : w(sel.lead.kind === 'food' ? 'note' : 'answers')}
                        <ChevronDown aria-hidden />
                      </button>
                    )}
                    {sel.more.length ? (
                      <button
                        type="button"
                        className="tdy-plus"
                        aria-label={`${w('also')}: ${sel.more.map((i) => task(i, l)).join(l === 'ar' ? '، ' : ', ')}`}
                        onClick={() => press(sel.more[0]!, false)}
                      >
                        +<span>{kindShort(sel.more[0]!.kind, l)}</span>
                        {sel.more.length > 1 ? ` +${sel.more.length - 1}` : ''}
                      </button>
                    ) : null}
                  </div>
                  <div className="tdy-heroacts">
                    {sel.at ? null : (
                      <Go i={sel.lead}>
                        {w(
                          sel.lead.kind === 'checkin'
                            ? 'review'
                            : sel.lead.kind === 'plan'
                              ? 'write'
                              : sel.lead.prepared
                                ? 'publish'
                                : 'pick',
                        )}
                      </Go>
                    )}
                    <Telegram who={sel.who} icon />
                    <FileLink who={sel.who} icon />
                  </div>
                </div>
              </div>
            </div>
            <Lineup
              narrow={narrow}
              follow={follow}
              list={list}
              total={total}
              next={
                filter
                  ? null
                  : (list.find((x) => (x.lead.due ?? -1) >= day.now) ?? null)
              }
              waits={short && line.state === 'loading'}
              then={then}
              onThen={showFixed}
              title={filter ? w(filter) : w('lineAll')}
              onAll={() => openList({ band: filter })}
              notice={
                blind.some((k) => k !== 'food') ? (
                  <Failed what={blind.filter((k) => k !== 'food')}>
                    {cant}. {w('restShown')}
                  </Failed>
                ) : null
              }
            />
          </div>
        )}
        {dead ? null : (
          <div className="tdy-below">
            <Days onAll={allOf} />
            <Food onAll={allFood} />
            <Owes onAll={allOwed} />
          </div>
        )}
        <div ref={layer} className="tdy-layer" aria-hidden />
        <div
          ref={note}
          popover="manual"
          className="tdy-receipt"
          data-on={receipt?.on || aside.on ? '' : undefined}
          role="status"
        >
          {!aside.on && receipt?.on ? (
            <>
              <Check strokeWidth={3} aria-hidden />
              <span>
                {receipt.text}
                {receipt.rest ? <small>{receipt.rest}</small> : null}
              </span>
            </>
          ) : (
            <span>{aside.text}</span>
          )}
        </div>
        <Everyone
          key={scope.nth}
          open={sheet === 'all'}
          scope={scope}
          onClose={() => setSheet(null)}
          onPick={(i, page) => {
            setSheet(null);
            /* Somebody of the list may not be part of the first screen yet. */
            const known = day.items.some((x) => x.id === i.id);
            const over = day.finished.some((x) => x.id === i.id);
            if (known || over) return press(i);
            const next = absorb(day, {
              people: page.people,
              items: scope.band === 'done' ? [] : [i],
              finished:
                scope.band === 'done'
                  ? [{ id: i.id, who: i.who, kind: i.kind, at: i.from }]
                  : [],
            });
            flushSync(() => setDay(next));
            acts.current.press(i);
          }}
        />
        <AllOwed open={sheet === 'owed'} onClose={() => setSheet(null)} />
        <Peek
          open={sheet === 'peek'}
          onClose={() => {
            setSheet(null);
            hush();
          }}
        />
        {Review ? (
          <Review
            item={review}
            onClose={() => setReview(null)}
            onDone={finish}
          />
        ) : null}
      </main>
    </TodayProvider>
  );
}
