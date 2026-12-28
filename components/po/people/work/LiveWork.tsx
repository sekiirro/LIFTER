'use client';

/**
 * Team's second view on real data. Every change goes through a server action that answers with the workspace and month as they
 * are afterwards, so what stands here is always what the database says. The address says where the page is.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  agreeAction,
  closeMonthAction,
  doubtAction,
  readBookAction,
  refundAction,
  refuseAction,
  settleAction,
  strikeAction,
  writeResultsAction,
  type Done,
  type ResultPart,
} from '../../../../app/(app)/(gated)/team/performance-actions';
import type { Trouble } from '../../../../lib/platform-owner/people';
import {
  hrefFor,
  isMonth,
  monthAt,
  openMonth,
  placeOf,
  spotFrom,
  START,
  type Book,
  type BookReading,
  type Spot,
} from '../../../../lib/platform-owner/performance';
import { firstName, put } from '../copy';
import { useTeam } from '../store';
import { monthName } from '../words';
import { WorkContext, type Work } from './store';
import { checks, follows, own, say } from './words';

const LAST = 'lifter.po.performance.workspace';
/** Longer than any answer takes. */
const PATIENCE = 25_000;
function inTime<T>(work: Promise<T>): Promise<T> {
  let id = 0;
  return Promise.race([
    work,
    new Promise<never>((_, no) => {
      id = window.setTimeout(() => no(new Error('no_answer')), PATIENCE);
    }),
  ]).finally(() => window.clearTimeout(id));
}
const remembered = () => {
  try {
    return localStorage.getItem(LAST) ?? '';
  } catch {
    return '';
  }
};
const keyOf = (ws: string, month: string) => `${ws}|${month}`;
type Got = Book | 'failed' | 'denied' | 'gone';

export function LiveWork({
  at,
  first,
  children,
}: {
  /** Where the address points. Null: Team's other view. */
  at: Spot | null;
  first: Promise<BookReading> | null;
  children: (view: 'people' | 'work') => ReactNode;
}) {
  const team = useTeam(),
    { locale, workspaces, say: tell, points, personOf } = team,
    w = say(locale);
  const [view, setView] = useState<'people' | 'work'>(at ? 'work' : 'people'),
    [spot, setSpot] = useState<Spot>(at ?? START),
    [books, setBooks] = useState<Record<string, Got>>({}),
    [shown, setShown] = useState<Book | null>(null);
  const now = useRef(spot),
    /** How many places of this view lie behind this one in the browser's history. */
    depth = useRef(0),
    asked = useRef(new Set<string>()),
    opened = useRef(new Set<string>()),
    busy = useRef(0);
  const place = useCallback((next: Spot) => {
    now.current = next;
    setSpot(next);
  }, []);

  /* ------------------------------------------------------------ the address */
  const put2 = useCallback((s: Spot, step: boolean) => {
    const url = hrefFor(s);
    if (step) {
      depth.current++;
      window.history.pushState(null, '', url);
    } else window.history.replaceState(null, '', url);
  }, []);
  const go = useCallback(
    (to: Partial<Spot>, step = false) => {
      const next = { ...now.current, ...to };
      place(next);
      setView('work');
      put2(next, step);
    },
    [place, put2],
  );
  const follow = useCallback(
    (s: Spot | null) => {
      if (!s) return setView('people');
      place({ ...s, ws: s.ws || now.current.ws });
      setView('work');
    },
    [place],
  );
  /* A press in the shell brings the page again with another address. */
  const from = JSON.stringify(at),
    seen = useRef(from);
  useEffect(() => {
    if (seen.current === from) return;
    seen.current = from;
    depth.current = 0;
    const next = JSON.parse(from) as Spot | null;
    void Promise.resolve().then(() => follow(next));
  }, [from, follow]);
  useEffect(() => {
    const pop = () => {
      if (window.location.pathname.replace(/\/$/, '') !== '/team') return;
      depth.current = Math.max(0, depth.current - 1);
      follow(spotFrom(new URLSearchParams(window.location.search)));
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [follow]);
  /* No workspace in the address: the one that was open last, or the first. */
  const known = spot.ws || workspaces.length === 0 || team.status === 'loading',
    { people } = team;
  useEffect(() => {
    if (view !== 'work' || known) return;
    const last = remembered(),
      staffed = (id: string) =>
        people.some(
          (p) => p.role === 'coach' && p.places.some((x) => x.ws === id),
        );
    /* The one that was open last, or else one with somebody to look at. */
    const ws = (
      workspaces.find((x) => x.id === last) ??
      workspaces.find((x) => x.open && staffed(x.id)) ??
      workspaces.find((x) => x.open) ??
      workspaces[0]!
    ).id;
    void Promise.resolve().then(() => go({ ws }));
  }, [view, known, workspaces, people, go]);

  /* ------------------------------------------------------------- reading */
  const keep = useCallback((ws: string, month: string, got: Got) => {
    setBooks((all) => ({ ...all, [keyOf(ws, month)]: got }));
    if (typeof got === 'string') return;
    const n = now.current;
    if (n.ws === got.ws && (n.month || got.thisMonth) === got.month) {
      setShown(got);
      /* The address gets the month it opened on, so it can be sent to somebody. */
      if (!n.month) {
        const next = { ...n, month: got.month };
        now.current = next;
        setSpot(next);
        if (spotFrom(new URLSearchParams(window.location.search)))
          window.history.replaceState(null, '', hrefFor(next));
      }
    }
  }, []);
  const read = useCallback(
    async (
      ws: string,
      month: string,
      quiet: boolean,
      given?: Promise<BookReading>,
    ) => {
      const key = keyOf(ws, month);
      if (asked.current.has(key)) return;
      asked.current.add(key);
      const opening = !opened.current.has(ws),
        was = busy.current;
      opened.current.add(ws);
      const got = await inTime(
        given ?? readBookAction(ws, month, opening),
      ).catch(() => ({ status: 'failed' }) as BookReading);
      asked.current.delete(key);
      /* A change that was saved meanwhile knows better. */
      if (quiet && (busy.current !== was || got.status !== 'ok')) return;
      if (got.status === 'ok') {
        keep(ws, got.book.month, got.book);
        /* What was asked for as "now", or lay in the future, has a name after all. */
        if (
          month !== got.book.month &&
          now.current.ws === ws &&
          now.current.month === month
        ) {
          place({ ...now.current, month: got.book.month });
          setShown(got.book);
        }
      } else keep(ws, month, got.status);
    },
    [keep, place],
  );
  const here = books[keyOf(spot.ws, spot.month)];
  const given = useRef(first);
  useEffect(() => {
    if (view !== 'work' || !spot.ws || here) return;
    const g = given.current ?? undefined;
    given.current = null;
    void read(spot.ws, spot.month, false, g);
  }, [view, spot.ws, spot.month, here, read]);
  useEffect(() => {
    if (!spot.ws || !here || typeof here === 'string') return;
    void Promise.resolve().then(() => setShown(here));
    try {
      localStorage.setItem(LAST, spot.ws);
    } catch {
      /* private window */
    }
  }, [here, spot.ws]);
  const refresh = useCallback(() => {
    const n = now.current;
    if (n.ws && n.month) void read(n.ws, n.month, true);
  }, [read]);
  useEffect(() => {
    if (view !== 'work') return;
    let at2 = Date.now();
    const look = () => {
      if (document.hidden || busy.current % 2 || Date.now() - at2 < 20_000)
        return;
      at2 = Date.now();
      refresh();
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => {
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
    };
  }, [view, refresh]);

  /* ------------------------------------------------------------- changing */
  /** The same press sent twice is one change: its key stays until it is answered with yes. */
  const keys = useRef(new Map<string, string>());
  const keyFor = useCallback((...what: unknown[]) => {
    const id = JSON.stringify(what),
      key = keys.current.get(id) ?? crypto.randomUUID();
    keys.current.set(id, key);
    return { key, spent: () => keys.current.delete(id) };
  }, []);
  const trouble = useCallback(
    (why: Trouble) =>
      tell({
        bad: true,
        text:
          {
            denied: w.denied,
            stale: w.stale,
            closed: w.closedNow,
            already_paid: w.paidNow,
            too_soon: w.tooEarly,
            invalid: w.invalid,
          }[why as string] ?? w.failed,
      }),
    [tell, w],
  );
  const change = useCallback(
    async <A extends Done>(
      at2: { ws: string; month: string },
      work: Promise<A>,
      text: string | ((a: A) => string),
      people: (string | null)[] = [],
    ): Promise<boolean> => {
      busy.current++;
      let got: A | null = null;
      try {
        got = await inTime(work);
      } catch {
        tell({ text: w.unsure, bad: true });
      }
      busy.current++;
      if (!got) {
        void read(at2.ws, at2.month, true);
        return false;
      }
      if (got.book) {
        /* Another month may carry what was just decided, so those are read again when they are opened. */
        setBooks((all) =>
          Object.fromEntries(
            Object.entries(all).filter(([k]) => !k.startsWith(`${at2.ws}|`)),
          ),
        );
        keep(at2.ws, at2.month, got.book);
      }
      if (!got.ok) {
        trouble(got.why);
        return false;
      }
      const said = typeof text === 'string' ? text : text(got);
      if (said) tell({ text: said });
      for (const p of new Set(people))
        if (p && points.of(p)) points.load(p, true);
      return true;
    },
    [keep, points, read, tell, trouble, w],
  );

  const book = shown;
  const value = useMemo((): Work => {
    const at2 = { ws: spot.ws, month: spot.month },
      nameOf = (id: string | null) =>
        own(firstName(personOf(id ?? '')?.name ?? w.nobody)),
      M = (m: string) => monthName(m, locale);
    const ready = !!here && typeof here !== 'string';
    return {
      book,
      status:
        typeof here === 'string'
          ? here
          : book
            ? 'ready'
            : team.status === 'failed' || team.status === 'denied'
              ? team.status
              : 'loading',
      moving: !ready && !!book,
      retry: () => {
        setBooks((all) => {
          const rest = { ...all };
          delete rest[keyOf(spot.ws, spot.month)];
          return rest;
        });
      },
      refresh,
      spot: book ? { ...spot, ws: book.ws, month: book.month } : spot,
      want: at2,
      go,
      back: () => {
        if (depth.current > 0) window.history.back();
        else if (now.current.sheet) go({ sheet: null });
        else
          go({
            who: null,
            vs: null,
            day: null,
            step: null,
            only: null,
            tab: 'checkins',
          });
      },
      enter: () => {
        depth.current = 0;
        go(
          {
            sheet: null,
            who: null,
            vs: null,
            day: null,
            step: null,
            only: null,
            tab: 'checkins',
          },
          true,
        );
      },
      leave: (person) => {
        setView('people');
        depth.current = 0;
        window.history.pushState(
          null,
          '',
          `/team${person ? `?person=${encodeURIComponent(person)}` : ''}`,
        );
      },
      bookOf: (month) => {
        const got = books[keyOf(spot.ws, month)];
        if (!got && isMonth(month))
          void Promise.resolve().then(() => read(spot.ws, month, false));
        return !got ? null : typeof got === 'string' ? 'failed' : got;
      },
      yes: (l) =>
        change(
          at2,
          agreeAction(
            at2,
            l.map((c) => c.id),
          ),
          l.length === 1
            ? w.saidYes1
            : put(w.saidYes, { n: follows(l.length, locale) }),
        ),
      no: (c, why) =>
        change(
          at2,
          refuseAction(at2, c.id, why),
          (a) =>
            a.month
              ? put(w.saidNo, { name: nameOf(c.coach), m: M(a.month) })
              : w.saidNoFree,
          [c.coach],
        ),
      mark: (c) => change(at2, agreeAction(at2, [c.id]), w.marked, [c.coach]),
      doubt: async (c, why) => {
        const { key, spent } = keyFor('doubt', c.id, why),
          ok = await change(at2, doubtAction(at2, c.id, why, key), w.doubting, [
            c.coach,
          ]);
        if (ok) spent();
        return ok;
      },
      settle: async (c, how, more) => {
        const { key, spent } = keyFor('settle', c.dispute?.id, how, more),
          ok = await change(
            at2,
            settleAction(
              at2,
              c.dispute?.id ?? '',
              how,
              more?.c ?? null,
              more?.why ?? null,
              key,
            ),
            w.settled,
            [c.coach],
          );
        if (ok) spent();
        return ok;
      },
      write: async (coach, was, x) => {
        const parts: ResultPart[] = [],
          t = was.transformation,
          f = was.feedback;
        if (
          x.change !== null &&
          (!t || t.good !== x.change || t.plus !== x.changeEach)
        )
          parts.push({
            of: 'transformation',
            good: x.change,
            bad: 0,
            plus: x.changeEach,
            minus: 0,
            after: t?.n ?? 0,
          });
        if (
          (x.good !== null || x.bad !== null) &&
          (!f ||
            f.good !== (x.good ?? 0) ||
            f.bad !== (x.bad ?? 0) ||
            f.plus !== x.goodEach ||
            f.minus !== x.badEach)
        )
          parts.push({
            of: 'feedback',
            good: x.good ?? 0,
            bad: x.bad ?? 0,
            plus: x.goodEach,
            minus: x.badEach,
            after: f?.n ?? 0,
          });
        if (!parts.length) return true;
        const { key, spent } = keyFor('results', at2, coach, parts),
          ok = await change(
            at2,
            writeResultsAction(at2, coach, parts, key),
            put(w.saved, { m: M(at2.month) }),
            [coach],
          );
        if (ok) spent();
        return ok;
      },
      strike: async (s, did, why, to) => {
        const { key, spent } = keyFor(
            'strike',
            s.id,
            s.log.length,
            did,
            why,
            to,
          ),
          ok = await change(
            at2,
            strikeAction(at2, s.id, did, why, to ?? null, key),
            w.planSaved,
          );
        if (ok) spent();
        return ok;
      },
      refund: async (r, off) => {
        const { key, spent } = keyFor('refund', r.id, off),
          ok = await change(
            at2,
            refundAction(at2, r.id, off, key),
            w.refundSaved,
            off.map((x) => x.person),
          );
        if (ok) spent();
        return ok;
      },
      close: () =>
        change(
          at2,
          closeMonthAction(at2),
          (a) =>
            a.unsettled
              ? put(w.kUnsettled, {
                  n: checks(a.unsettled, locale),
                  next: M(openMonth(book!, at2.month)),
                })
              : '',
          team.people.map((p) => p.id),
        ),
    };
  }, [
    book,
    books,
    change,
    go,
    here,
    keyFor,
    locale,
    personOf,
    read,
    refresh,
    spot,
    team.people,
    team.status,
    w,
  ]);

  return <WorkContext value={value}>{children(view)}</WorkContext>;
}
/** The month a check-in counts in, unless it is closed already. */
export const countsIn = (b: Book, c: Parameters<typeof placeOf>[0]) =>
  openMonth(b, monthAt(placeOf(c)));
