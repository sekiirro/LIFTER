'use client';

import { pageKeyAllowed } from '../deck/pageKeys';

/**
 * Payments: the next one. A plain list in the order it should be dealt with, late first, and one payment in hand beside it: who,
 * their instalments as steps, the day they paid, one button. Recording one brings the next, so seven late ones are seven presses
 * of Enter. Over both, every day of the month and the ones to come, on one line.
 */
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDays,
  daysBetween,
  egpOf,
  lengthOf,
  mineOf,
  read,
  round,
  type Client,
  type Cur,
  type Due,
  type Payment,
  type Refund,
} from './model';
import { OUT } from './motion';
import { pts } from './parts';
import { useFin } from './store';
import { useUnit } from './ui';
import { Caption, egp, useAmount } from './bits';
import { Cal } from './Cal';
import { DayLine, type Bar, type Mark } from './DayLine';
import { Deal, type DealKind } from './Deal';
import type { Found } from './port';
import { dayText, money, put, weekday, whole } from './words';

/** One refund that gave back several payments is one line. */
function together(list: Refund[]): Refund[] {
  const by = new Map<string, Refund>();
  for (const r of list) {
    const k = r.undo ? r.id : (r.op ?? r.id),
      had = by.get(k);
    by.set(
      k,
      had
        ? { ...had, minor: had.minor + r.minor, share: had.share + r.share }
        : r,
    );
  }
  return [...by.values()];
}
/** The same before and after it is recorded. */
const keyOf = (id: string) => id.replace(/^[dp]-/, '');
export type Item = {
  /** The same before and after it is recorded. */ key: string;
  kind: 'in' | 'due' | 'late' | 'back' | 'none';
  client: Client;
  ws: string;
  minor: number;
  cur: Cur;
  on: string | null;
  seq: number;
  of: number;
  yours: number;
  pay?: Payment;
  due?: Due;
  back?: Refund;
  norate?: boolean;
  pack?: string;
};
type Group = {
  id: string;
  kind: 'late' | 'today' | 'day' | 'in' | 'none';
  on: string | null;
  ws?: string;
  items: Item[];
};
/** Over this many late ones, a workspace is what the eye looks for, not a name. */
const CROWD = 20,
  SIDE = 900;
export type PayState = ReturnType<typeof usePay>;
const toggled = (s: Set<string>, id: string) => {
  const c = new Set(s);
  if (!c.delete(id)) c.add(id);
  return c;
};

export function usePay({ W, on }: { W: number; on: boolean }) {
  const f = useFin(),
    {
      TODAY,
      THIS_MONTH,
      book,
      month,
      ws,
      now: full,
      client,
      param,
      setParam,
      act,
      wsOf,
      say,
      locale,
      x,
    } = f;
  const lone = on ? param('only') : null,
    now = useMemo(
      () => (lone ? read(book, month, lone) : full),
      [book, full, lone, month],
    ),
    live = month === THIS_MONTH,
    /* Before the page is measured the style decides, so nothing jumps when it is. */ side =
      !W || W >= SIDE;
  const [q, setQ] = useState(''),
    [term, setTerm] = useState(''),
    [picks, setPicks] = useState<Set<string>>(() => new Set()),
    [day, setDay] = useState(TODAY),
    [flip, setFlip] = useState<Set<string>>(() => new Set()),
    [shown, setShown] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState<{
      keys: string[];
      who: string;
      a: number;
      cur: Cur;
    } | null>(null),
    [lost, setLost] = useState(false),
    [news, setNews] = useState<string | null>(null),
    [elsewhere, setElsewhere] = useState<{ q: string; list: Found[] } | null>(
      null,
    );
  useEffect(() => {
    const t = window.setTimeout(
      () => setTerm(q.trim().toLowerCase()),
      q ? 180 : 0,
    );
    return () => window.clearTimeout(t);
  }, [q]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- another month or workspace starts with nothing picked
    setPicks(new Set());
    setDone(null);
    setFlip(new Set());
    setShown(null);
  }, [month, on, lone]);
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(null), 9000);
    return () => window.clearTimeout(t);
  }, [done]);

  const items = useMemo(
    (): Item[] =>
      !on
        ? []
        : [
            ...now.pays.map((p): Item => ({
              key: keyOf(p.id),
              kind: 'in',
              client: client(p.client),
              ws: p.ws,
              minor: p.minor,
              cur: p.cur,
              on: p.on,
              seq: p.seq,
              of: p.of,
              yours: p.share,
              pack: p.pack,
              pay: p,
              norate: p.rate === null,
            })),
            ...together(now.refunds).map((r): Item => ({
              key: `r${r.op ?? r.id}`,
              kind: 'back',
              client: client(r.client),
              pack: r.pack,
              ws: r.ws,
              minor: -r.minor,
              cur: r.cur,
              on: r.on,
              seq: 1,
              of: 1,
              yours: -r.share,
              back: r,
            })),
            ...(live
              ? now.dues.map((d): Item => ({
                  key: keyOf(d.id),
                  kind: !d.on ? 'none' : d.on < TODAY ? 'late' : 'due',
                  client: client(d.client),
                  ws: d.ws,
                  minor: d.minor,
                  cur: d.cur,
                  on: d.on,
                  seq: d.seq,
                  of: d.of,
                  yours: d.share,
                  pack: d.pack,
                  due: d,
                }))
              : []),
          ],
    [on, now, live, client, TODAY],
  );
  const all = useMemo(() => new Map(items.map((i) => [i.key, i])), [items]);
  useEffect(() => {
    if (!news) return;
    const t = window.setTimeout(() => setNews(null), 9000);
    return () => window.clearTimeout(t);
  }, [news]);
  const hit = useCallback(
    (i: Item) =>
      !term ||
      i.client.name.toLowerCase().includes(term) ||
      wsOf(i.ws).name.toLowerCase().includes(term),
    [term, wsOf],
  );

  /** Late, today, the days to come, and then what is already in, the newest day first. */
  const groups = useMemo((): Group[] => {
    const seen = items.filter(hit),
      by = (k: Item['kind'][], d?: string | null) =>
        seen.filter(
          (i) => k.includes(i.kind) && (d === undefined || i.on === d),
        ),
      big = (i: Item) => Math.abs(i.minor) * (i.cur === 'EGP' ? 1 : 50),
      sort = (l: Item[]) =>
        l.sort(
          (p, r) =>
            Number(p.kind === 'in' || p.kind === 'back') -
              Number(r.kind === 'in' || r.kind === 'back') ||
            big(r) - big(p) ||
            p.key.localeCompare(r.key),
        );
    const late = by(['late']).sort(
        (p, r) => p.on!.localeCompare(r.on!) || p.key.localeCompare(r.key),
      ),
      out: Group[] = [];
    if (late.length > CROWD && !term) {
      const ws = [...new Set(late.map((i) => i.ws))]
        .map((w) => late.filter((i) => i.ws === w))
        .sort((p, r) => r.length - p.length);
      ws.forEach((l) =>
        out.push({
          id: `late:${l[0]!.ws}`,
          kind: 'late',
          on: null,
          ws: l[0]!.ws,
          items: l,
        }),
      );
    } else if (late.length)
      out.push({ id: 'late', kind: 'late', on: null, items: late });
    const today = live
      ? sort(seen.filter((i) => i.on === TODAY && i.kind !== 'none'))
      : [];
    if (today.length)
      out.push({ id: TODAY, kind: 'today', on: TODAY, items: today });
    for (const d of [...new Set(by(['due']).map((i) => i.on!))]
      .filter((d) => d > TODAY)
      .sort())
      out.push({ id: d, kind: 'day', on: d, items: sort(by(['due'], d)) });
    const none = by(['none']);
    if (none.length)
      out.push({ id: 'none', kind: 'none', on: null, items: sort(none) });
    for (const d of [...new Set(by(['in', 'back']).map((i) => i.on!))]
      .filter((d) => !live || d < TODAY)
      .sort()
      .reverse())
      out.push({
        id: d,
        kind: 'in',
        on: d,
        items: sort(by(['in', 'back'], d)),
      });
    return out;
  }, [items, hit, live, term, TODAY]);
  const boundedSummary = book.monthSummaries?.[month] ?? null;
  const boundedOpen = book.openSummary ?? null;
  const [boundedPage, setBoundedPage] = useState(1);
  const [boundedTotalPages, setBoundedTotalPages] = useState(1);
  const [duesPage, setDuesPage] = useState(1);
  const [duesTotalPages, setDuesTotalPages] = useState(1);
  const [loadingMoreLines, setLoadingMoreLines] = useState(false);
  const [linesError, setLinesError] = useState(false);
  const boundedSeq = useRef(0);
  /* Another object with every drawing. As a reason to ask again it would ask for ever: each answer draws the page. */
  const reads = useRef(act);
  useEffect(() => {
    reads.current = act;
  });
  const gym = ws?.id ?? null;

  // When viewing a bounded large month (>2,000 lines) or bounded open dues (>1,000 dues), fetch matching server rows on search/workspace change.
  useEffect(() => {
    if (!on || (!boundedSummary && !boundedOpen)) return;
    if (!term && !gym) return;
    const seq = ++boundedSeq.current;
    let active = true;
    void Promise.all([
      boundedSummary
        ? reads.current.loadLines({
            month,
            workspaceId: gym,
            search: term || null,
            page: 1,
            pageSize: 50,
          })
        : Promise.resolve(null),
      boundedOpen
        ? reads.current.loadDues({
            workspaceId: gym,
            search: term || null,
            page: 1,
            pageSize: 50,
          })
        : Promise.resolve(null),
    ]).then(([linesRes, duesRes]) => {
      if (!active || boundedSeq.current !== seq) return;
      if ((boundedSummary && !linesRes) || (boundedOpen && !duesRes)) {
        setLinesError(true);
        return;
      }
      setLinesError(false);
      if (linesRes) {
        setBoundedPage(linesRes.page);
        setBoundedTotalPages(linesRes.totalPages);
      }
      if (duesRes) {
        setDuesPage(duesRes.page);
        setDuesTotalPages(duesRes.totalPages);
      }
    });
    return () => {
      active = false;
    };
  }, [on, boundedSummary, boundedOpen, month, gym, term]);

  const loadMoreBoundedLines = useCallback(() => {
    if ((!boundedSummary && !boundedOpen) || loadingMoreLines) return;
    const needLines = Boolean(
      boundedSummary &&
      (boundedPage < boundedTotalPages ||
        (!term &&
          !ws &&
          now.pays.length + now.refunds.length < boundedSummary.totalLines)),
    );
    const needDues = Boolean(
      boundedOpen &&
      (duesPage < duesTotalPages ||
        (!term && !ws && now.dues.length < boundedOpen.totalDues)),
    );
    if (!needLines && !needDues) return;
    const seq = ++boundedSeq.current;
    setLoadingMoreLines(true);
    setLinesError(false);
    void Promise.all([
      needLines
        ? act.loadLines({
            month,
            workspaceId: ws?.id ?? null,
            search: term || null,
            page: boundedPage + 1,
            pageSize: 50,
          })
        : Promise.resolve(null),
      needDues
        ? act.loadDues({
            workspaceId: ws?.id ?? null,
            search: term || null,
            page: duesPage + 1,
            pageSize: 50,
          })
        : Promise.resolve(null),
    ]).then(([linesRes, duesRes]) => {
      if (boundedSeq.current !== seq) return;
      setLoadingMoreLines(false);
      if ((needLines && !linesRes) || (needDues && !duesRes)) {
        setLinesError(true);
        return;
      }
      if (linesRes) {
        setBoundedPage(linesRes.page);
        setBoundedTotalPages(linesRes.totalPages);
      }
      if (duesRes) {
        setDuesPage(duesRes.page);
        setDuesTotalPages(duesRes.totalPages);
      }
    });
  }, [
    boundedSummary,
    boundedOpen,
    loadingMoreLines,
    boundedPage,
    boundedTotalPages,
    duesPage,
    duesTotalPages,
    now.pays.length,
    now.refunds.length,
    now.dues.length,
    month,
    ws,
    term,
    act,
  ]);

  const hasMoreBoundedLines = Boolean(
    (boundedSummary &&
      (boundedPage < boundedTotalPages ||
        (!term &&
          !ws &&
          now.pays.length + now.refunds.length < boundedSummary.totalLines))) ||
    (boundedOpen &&
      (duesPage < duesTotalPages ||
        (!term && !ws && now.dues.length < boundedOpen.totalDues))),
  );

  /* Nobody by that name in this month: somebody who paid in another one is still found, with the way to it. */
  const ask = useRef(act.find),
    none = on && term.length > 1 && !groups.length;
  useEffect(() => {
    ask.current = act.find;
  });
  useEffect(() => {
    if (!none) return;
    let here = true;
    void ask.current(term).then((list) => {
      if (here) setElsewhere({ q: term, list: list ?? [] });
    });
    return () => {
      here = false;
    };
  }, [none, term]);
  const usual = useCallback(
    (g: Group) =>
      !!term ||
      (g.kind === 'late'
        ? !g.ws
        : g.kind === 'today' ||
          (g.kind === 'day' && g.on! <= addDays(TODAY, 7)) ||
          (g.kind === 'in' &&
            !live &&
            groups.filter((h) => h.kind === 'in').indexOf(g) < 4)),
    [groups, live, term, TODAY],
  );
  const asked = on ? param('at') : null,
    grown = on ? param('open') : null,
    isOpen = (g: Group) => usual(g) !== flip.has(g.id);

  /* ---- the one in hand */
  const picked = grown ? (all.get(grown) ?? null) : null,
    first =
      groups.find((g) => g.kind === 'late')?.items[0] ??
      groups.find((g) => g.kind === 'today')?.items.find((i) => i.due) ??
      (term || !live ? groups[0]?.items[0] : undefined) ??
      null,
    hand = picked ?? (side ? first : null);
  /** A client owes the older one first, whichever was pressed. */
  const target = hand?.due
    ? now.dues
        .filter((d) => d.client === hand.client.id)
        .sort(
          (p, r) => (p.on ?? '9').localeCompare(r.on ?? '9') || p.seq - r.seq,
        )[0]!
    : null;
  const setHand = useCallback(
    (k: string | null) => {
      setLost(false);
      setParam('do', null);
      setParam('open', k);
    },
    [setParam],
  );
  /** Money back, or a bigger package, for the one in hand. Part of the address, so a refresh keeps it open. */
  const said = on ? param('do') : null,
    deal: DealKind | null =
      hand && (said === 'refund' || said === 'upgrade') ? said : null;
  const from = useRef<DealKind | null>(null);
  const setDeal = (k: DealKind | null) => {
    setNews(null);
    setLost(false);
    if (k && hand) setParam('open', hand.key);
    from.current = k ? null : deal;
    setParam('do', k);
  };
  /* Closed again: the reader is back on the button that opened it. */
  useEffect(() => {
    if (deal || !from.current) return;
    document
      .querySelector<HTMLElement>(`[data-deal='${from.current}']`)
      ?.focus({ preventScroll: true });
    from.current = null;
  }, [deal]);
  const pick = (k: string) =>
    setPicks((s) => {
      const c = new Set(s);
      if (!c.delete(k)) c.add(k);
      return c;
    });

  const record = async (keys: string[]) => {
    const list = keys.flatMap((k) => {
      const i = all.get(k);
      return i?.due && !i.due.waits ? [i] : [];
    });
    if (!list.length || busy) return;
    /* Whoever stood after it in the late ones is next; after the last of them nobody is. */
    const line = groups
        .filter((g) => g.kind === 'late')
        .flatMap((g) => g.items.map((i) => i.key)),
      rest = line.filter((k) => !keys.includes(k)),
      after =
        line.slice(line.indexOf(keys[0]!) + 1).find((k) => rest.includes(k)) ??
        rest[0] ??
        null;
    setLost(false);
    setBusy(true);
    let ok = true;
    for (const i of list) ok = (await act.record(i.due!, day)) && ok;
    if (!ok) {
      setBusy(false);
      setLost(true);
      return;
    }
    const one = list[0]!;
    if (list.length === 1) setParam('open', one.key);
    setPicks(new Set());
    setDone({
      keys,
      who: one.client.name,
      a: list.reduce((n, i) => n + i.minor, 0),
      cur: one.cur,
    });
    /* Long enough to see its step filled, then the next one. */
    window.setTimeout(
      () => {
        setBusy(false);
        setParam(
          'open',
          line.includes(one.key) || list.length > 1 ? after : null,
        );
      },
      list.length === 1 &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 320
        : 0,
    );
  };
  const undo = async (keys: string[]) => {
    let ok = true;
    for (const k of keys) {
      const p = book.payments.find((y) => keyOf(y.id) === k && !y.undone);
      if (p) ok = (await act.undo(p)) && ok;
    }
    if (!ok) {
      setLost(true);
      return;
    }
    setDone(null);
    if (keys.length === 1) setHand(keys[0]!);
    say(x.undone);
  };

  /* ---- the days */
  const line = useMemo(() => {
    if (!on) return null;
    const last = live
        ? items.reduce(
            (m, i) => (i.kind === 'due' && i.on! > m ? i.on! : m),
            `${month}-${lengthOf(month)}`,
          )
        : `${month}-${lengthOf(month)}`,
      days: string[] = [];
    for (
      let d = `${month}-01`;
      d <= last && days.length < 62;
      d = addDays(d, 1)
    )
      days.push(d);
    const at = new Map(
      days.map((d) => [
        d,
        { in: [] as Item[], due: [] as Item[], late: 0, back: [] as Item[] },
      ]),
    );
    for (const i of items) {
      const c = i.on ? at.get(i.on) : null;
      if (!c) continue;
      if (i.kind === 'late') c.late += 1;
      else if (i.kind === 'in' || i.kind === 'due' || i.kind === 'back')
        c[i.kind].push(i);
    }
    /* As tall as there are payments. Pounds and dollars can't be put on one scale. */
    const most = Math.max(
      1,
      ...[...at.values()].map((c) => Math.max(c.in.length, c.due.length)),
    );
    const bars = days.map((d): Bar => {
      const c = at.get(d)!,
        past = d <= TODAY,
        k = past && (d < TODAY || c.in.length) ? c.in.length : c.due.length;
      return {
        id: d,
        h: k / most,
        kind: !k ? 'none' : past && c.in.length ? 'in' : 'due',
        now: live && d === TODAY,
        late: c.late > 0,
      };
    });
    const today = live ? days.indexOf(TODAY) : days.length - 1,
      marks: Mark[] = [{ i: 0, text: dayText(days[0]!, locale) }];
    if (live && today > 3 && today < days.length - 3)
      marks.push({ i: today, text: x.today, now: true });
    const turn = days.findIndex((d, i) => i > 0 && d.endsWith('-01'));
    if (turn > 0 && turn - today > 4 && days.length - turn > 5)
      marks.push({ i: turn, text: dayText(days[turn]!, locale) });
    marks.push({
      i: days.length - 1,
      text: dayText(days[days.length - 1]!, locale),
      now: live && today === days.length - 1,
    });
    return { days, at, bars, marks, today };
  }, [on, items, live, month, locale, x, TODAY]);
  const spot = asked && line ? line.days.indexOf(asked) : -1;
  /** To a day: its group opens where it is, and comes to the top of what can be seen. */
  const goto = useCallback(
    (d: string | null) => {
      setQ('');
      if (!d || d === TODAY) {
        setParam('at', null);
        if (live)
          window.scrollTo({
            top: 0,
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'auto'
              : 'smooth',
          });
        return;
      }
      setParam('at', d);
      const g = groups.find((h) => h.id === d);
      if (!g) return;
      if (!isOpen(g)) setFlip((s) => toggled(s, g.id));
      if (side) setParam('open', g.items[0]!.key);
      window.setTimeout(
        () =>
          document.getElementById(`pay-${d}`)?.scrollIntoView({
            block: 'start',
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'auto'
              : 'smooth',
          }),
        40,
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what is open follows from what was pressed and searched
    [groups, live, setParam, side, flip, term, TODAY],
  );
  const step = (by: number) => {
    if (!line) return;
    const i = Math.max(
      0,
      Math.min(line.days.length - 1, (spot >= 0 ? spot : line.today) + by),
    );
    goto(line.days[i]!);
  };
  /* A link to one day, from another page. */
  const came = useRef(false);
  useEffect(() => {
    if (!on) {
      came.current = false;
      return;
    }
    if (came.current || !W) return;
    came.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a link to one day is answered once, when the page has been measured
    if (asked && asked !== 'late' && line?.days.includes(asked)) goto(asked);
  }, [on, W, asked, line, goto]);
  /* A link to one payment: the day it stands in is opened, once, or a phone would show nothing of it. */
  if (W && grown !== shown && (!grown || picked)) {
    setShown(grown);
    const g = grown
      ? groups.find((h) => h.items.some((i) => i.key === grown))
      : null;
    if (g && !isOpen(g)) setFlip((f) => toggled(f, g.id));
  }
  const back = () => {
    if (deal) {
      setDeal(null);
      return;
    }
    if (picks.size) {
      setPicks(new Set());
      return;
    }
    if (q) {
      setQ('');
      return;
    }
    if (grown) {
      setHand(null);
      return;
    }
    if (asked) {
      goto(null);
      return;
    }
    if (lone) setParam('only', null);
  };
  return {
    on,
    W,
    side,
    now,
    live,
    items,
    all,
    groups,
    isOpen,
    toggle: (g: Group) => setFlip((s) => toggled(s, g.id)),
    q,
    setQ,
    term,
    hasMoreBoundedLines,
    loadingMoreLines,
    linesError,
    loadMoreBoundedLines,
    picks,
    pick,
    setPicks,
    day: day > TODAY ? TODAY : day,
    setDay,
    grown,
    hand,
    target,
    setHand,
    record,
    undo,
    busy,
    done,
    lost,
    news,
    deal,
    setDeal,
    /** Saved: the form gives way to what was done. */
    settled: (text: string) => {
      from.current = null;
      setParam('do', null);
      setNews(text);
    },
    elsewhere: none && elsewhere?.q === term ? elsewhere.list : null,
    lone,
    line,
    spot,
    goto,
    step,
    back,
  };
}

const totals = (items: Item[], k: 'minor' | 'yours' = 'minor') => {
  const m = new Map<Cur, number>();
  for (const i of items)
    if (i.kind !== 'back') m.set(i.cur, (m.get(i.cur) ?? 0) + i[k]);
  return [...m].filter((q) => q[1]).sort((p) => (p[0] === 'EGP' ? -1 : 1));
};
function useSum() {
  const a = useAmount();
  return (items: Item[], k?: 'minor' | 'yours') =>
    totals(items, k)
      .map(([c, m]) => a(m, c))
      .join(' + ');
}

/* ------------------------------------------------- the number and the days */

export function PayTop({ s }: { s: PayState }) {
  const f = useFin(),
    { TODAY, locale, n, wsOf, mName, month, x } = f,
    a = useAmount(),
    sum = useSum(),
    l = s.line;
  if (!l) return null;
  const due = s.items.filter((i) => i.due),
    got = s.items.filter((i) => i.kind === 'in'),
    gave = s.items.filter((i) => i.kind === 'back'),
    w = s.lone ? wsOf(s.lone).name : null,
    comma = locale === 'ar' ? '، ' : ', ';
  const num = (items: Item[]) => ({
    minor: totals(items).find(([c]) => c === 'EGP')?.[1] ?? 0,
    aside: (() => {
      const t = totals(items)
        .filter(([c]) => c !== 'EGP')
        .map(([c, m]) => a(m, c))
        .join(' + ');
      return t ? <span className="sx-plus">+ {t}</span> : null;
    })(),
  });
  const sumBack = (l: Item[]) =>
    totals(l.map((i) => ({ ...i, kind: 'in' as const, minor: -i.minor })))
      .map(([c, m]) => a(m, c))
      .join(' + ');
  const only = w ? (
    <button
      type="button"
      className="pay-all"
      onClick={() => f.setParam('only', null)}
    >
      {x.showAll}
      <X size={14} aria-hidden />
    </button>
  ) : null;
  const seen = s.term ? s.groups.flatMap((g) => g.items) : null,
    fd = seen?.filter((i) => i.due) ?? [],
    fg = seen?.filter((i) => i.kind === 'in') ?? [],
    q = s.q.trim();
  const cap = seen ? (
    seen.length ? (
      <Caption
        id="found"
        name={
          fd.length
            ? put(x.found, { q })
            : put(x.foundOnly, { n: n(fg.length, 'payment'), q })
        }
        {...num(fd.length ? fd : fg)}
        say={[
          fd.length
            ? put(x.foundDue, { b: sum(fd, 'yours') })
            : put(x.cameSay, { b: sum(fg, 'yours') || '0' }),
          fd.length && fg.length ? put(x.foundPaid, { a: sum(fg) }) : '',
        ]
          .filter(Boolean)
          .join(' ')}
      />
    ) : (
      <Caption
        id="nobody"
        name=""
        minor={null}
        raw={<strong data-word>{put(x.foundNone, { q })}</strong>}
        say={
          <>
            {s.elsewhere?.length ? (
              <span className="pay-else">
                {x.foundElse}{' '}
                {s.elsewhere.map((c) => (
                  <button
                    key={c.client}
                    type="button"
                    className="sx-door"
                    onClick={() => {
                      s.setQ('');
                      f.setParam('month', c.on.slice(0, 7));
                      f.setParam('open', c.open);
                    }}
                  >
                    <bdi>{c.name}</bdi>{' '}
                    <small>
                      {put(x.stepPaid, { d: dayText(c.on, locale) })}
                    </small>
                  </button>
                ))}
              </span>
            ) : null}
            <button
              type="button"
              className="sx-door"
              onClick={() => s.setQ('')}
            >
              {x.clear}
            </button>
          </>
        }
      />
    )
  ) : s.live ? (
    <Caption
      id={`come${w ?? ''}`}
      name={
        <>
          {w ? `${w}. ${x.come}` : x.come}
          {only}
        </>
      }
      {...num(due)}
      say={
        due.some((i) => i.kind === 'late')
          ? put(x.dueSay, { b: sum(due, 'yours') || '0' })
          : put(x.comeSayNone, { b: sum(due, 'yours') || '0' })
      }
    />
  ) : (
    <Caption
      id={`in${month}${w ?? ''}`}
      name={
        <>
          {w ? `${w}. ` : ''}
          {put(x.cameMonth, { m: mName() })}
          {only}
        </>
      }
      {...num(got)}
      say={
        <>
          {put(x.cameSay, { b: sum(got, 'yours') || '0' })}{' '}
          {gave.length ? put(x.backSay, { a: sumBack(gave) }) : null}
        </>
      }
    />
  );
  /** One day in words. What came in and what is still to come are never one number. */
  const read = (i: number) => {
    const d = l.days[i]!,
      c = l.at.get(d)!,
      past = d <= TODAY,
      bits = [
        c.in.length
          ? `${x.legendPaid}: ${n(c.in.length, 'payment')}${comma}${sum(c.in)}`
          : past && !(d === TODAY && c.due.length)
            ? x.nobodyPaidDay
            : '',
        c.due.length
          ? `${x.legendDue}: ${n(c.due.length, 'payment')}${comma}${sum(c.due)}`
          : past
            ? ''
            : x.nothingDue,
        c.late ? put(x.lateCount, { n: c.late }) : '',
      ].filter(Boolean);
    return {
      day:
        d === TODAY ? x.today : `${weekday(d, locale)} ${dayText(d, locale)}`,
      text: bits.join(comma),
    };
  };
  return (
    <div className="pay-top">
      {cap}
      <DayLine
        bars={l.bars}
        marks={l.marks}
        at={s.spot >= 0 ? s.spot : Math.max(0, l.today)}
        onAt={(i) => s.goto(i === null ? null : l.days[i]!)}
        back={s.spot >= 0 ? (s.live ? x.toToday : x.toEnd) : null}
        label={x.allDays}
        read={read}
        say={(i) => {
          const r = read(i);
          return `${r.day}, ${r.text}`;
        }}
      />
      {s.term ? null : <Pulse s={s} />}
    </div>
  );
}

/** The month's days in one sentence: how many brought money, the best of them, and what a day is worth on average. In pounds, refunds left out. */
function Pulse({ s }: { s: PayState }) {
  const { TODAY, locale, month, x } = useFin(),
    a = useAmount();
  const by = new Map<string, number>();
  for (const p of s.now.pays)
    by.set(p.on, (by.get(p.on) ?? 0) + (p.egp ?? egpOf(p.minor, p.rate) ?? 0));
  if (!by.size) return null;
  const gone = s.live ? Number(TODAY.slice(8)) : lengthOf(month),
    sum = [...by.values()].reduce((n, q) => n + q, 0),
    best = [...by].sort((p, q) => q[1] - p[1] || p[0].localeCompare(q[0]))[0]!;
  return (
    <p className="pay-pulse">
      {put(x.daysSay, { n: by.size, b: gone })}{' '}
      {sum
        ? put(x.daysBest, {
            d: dayText(best[0], locale),
            a: a(round(best[1])),
            m: a(round(sum / gone)),
          })
        : null}
    </p>
  );
}

/* ---------------------------------------------------------------- the list */

export function PayPlace({ s }: { s: PayState }) {
  const { x, locale } = useFin(),
    shown = s.groups.length > 0,
    firstIn =
      s.live && !s.term ? s.groups.find((g) => g.kind === 'in')?.id : null;
  return (
    <div
      className="pay"
      data-side={s.side || undefined}
      data-picking={s.picks.size > 0 || undefined}
    >
      <div className="pay-list">
        {s.groups.map((g, i) => (
          <div key={g.id}>
            {g.id === firstIn ? (
              <h2 className="pay-past">{x.paidTitle}</h2>
            ) : null}
            {g.ws && !i ? (
              <h2 className="pay-past" data-first>
                {x.late}
              </h2>
            ) : null}
            <Days g={g} s={s} />
          </div>
        ))}
        {s.linesError ? (
          <div
            role="alert"
            className="pay-past"
            style={{ padding: '0.75rem 0' }}
          >
            {locale === 'ar'
              ? 'تعذر تحميل المزيد من المعاملات.'
              : 'Could not load additional transactions.'}{' '}
            <button
              type="button"
              onClick={s.loadMoreBoundedLines}
              style={{ textDecoration: 'underline', cursor: 'pointer' }}
            >
              {locale === 'ar' ? 'إعادة المحاولة' : 'Retry'}
            </button>
          </div>
        ) : null}
        {s.hasMoreBoundedLines ? (
          <div style={{ padding: '0.75rem 0', textAlign: 'center' }}>
            <button
              type="button"
              disabled={s.loadingMoreLines}
              onClick={s.loadMoreBoundedLines}
              style={{ cursor: 'pointer', padding: '0.4rem 1rem' }}
            >
              {s.loadingMoreLines
                ? locale === 'ar'
                  ? 'جاري التحميل…'
                  : 'Loading…'
                : locale === 'ar'
                  ? 'عرض المزيد من المعاملات'
                  : 'Load more transactions'}
            </button>
          </div>
        ) : null}
      </div>
      {s.side && shown ? (
        <aside className="pay-hand" aria-live="polite">
          {s.picks.size ? (
            <Several s={s} />
          ) : s.hand ? (
            <Hand s={s} i={s.hand} />
          ) : (
            <Rest s={s} />
          )}
        </aside>
      ) : null}
      {!s.side && s.picks.size ? (
        <div className="pay-hand pay-float">
          <Several s={s} />
        </div>
      ) : null}
    </div>
  );
}

function Days({ g, s }: { g: Group; s: PayState }) {
  const { TODAY, THIS_MONTH, locale, n, wsOf, x } = useFin(),
    sum = useSum(),
    open = s.isOpen(g),
    tomorrow = addDays(TODAY, 1),
    due = g.items.filter((i) => i.due && !i.due.waits),
    id = `pay-${g.id}`;
  const name = g.ws
    ? wsOf(g.ws).name
    : g.kind === 'late'
      ? x.late
      : g.kind === 'none'
        ? x.noDate
        : g.on === TODAY
          ? x.today
          : g.on === tomorrow
            ? x.tomorrow
            : g.on === addDays(TODAY, -1)
              ? x.yesterday
              : `${weekday(g.on!, locale)} ${g.on!.slice(0, 7) === THIS_MONTH || !s.live ? Number(g.on!.slice(8)) : dayText(g.on!, locale)}`;
  /* One late payment needs no sum: it is written on its own line. */
  /* What is owed today and what is already in are never one number. */
  const got = g.items.filter((i) => i.kind === 'in'),
    total =
      open && g.items.length < 2
        ? ''
        : g.kind === 'today'
          ? [sum(due), got.length ? `${x.tPaid} ${sum(got)}` : '']
              .filter(Boolean)
              .join(locale === 'ar' ? '، ' : ', ')
          : sum(g.items);
  return (
    <section
      className="pay-day"
      id={id}
      data-kind={g.kind}
      data-open={open || undefined}
      data-at={(s.spot >= 0 && s.line?.days[s.spot] === g.id) || undefined}
    >
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-l`}
          onClick={() => s.toggle(g)}
        >
          <span>
            <bdi>{name}</bdi>{' '}
            {open && g.kind !== 'late' ? null : (
              <small>{n(g.items.length, 'payment')}</small>
            )}
            <ChevronDown size={16} aria-hidden />
          </span>{' '}
          <em>{total}</em>
        </button>
        {g.ws && open && due.length > 1 ? (
          <button
            type="button"
            className="pay-every"
            onClick={() =>
              s.setPicks(new Set([...s.picks, ...due.map((i) => i.key)]))
            }
          >
            {put(x.pickAll, { n: due.length })}
          </button>
        ) : null}
      </h3>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.ul
            key="l"
            id={`${id}-l`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: OUT }}
          >
            <AnimatePresence initial={false}>
              {g.items.map((i) => (
                <Row key={i.key} i={i} s={s} />
              ))}
            </AnimatePresence>
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function Row({ i, s }: { i: Item; s: PayState }) {
  const { TODAY, locale, wsOf, n, x } = useFin(),
    unit = useUnit(),
    on = s.hand?.key === i.key && !s.picks.size,
    picked = s.picks.has(i.key),
    me = useRef<HTMLLIElement>(null),
    late = i.kind === 'late' ? n(daysBetween(i.on!, TODAY), 'day') : null;
  const part = i.of > 1 ? put(x.of, { a: i.seq, b: i.of }) : '',
    /* It counts on the day it was recorded. When the client paid on another day, the line says so. */ other =
      i.pay?.paidOn
        ? put(x.stepPaid, { d: dayText(i.pay.paidOn, locale) })
        : '';
  const kind = i.pay?.why === 'upgrade' ? x.why1.upgrade : '';
  const note =
    late ??
    (i.norate
      ? x.noRateYet
      : i.kind === 'back'
        ? i.back?.undo
          ? x.tookBack
          : x.why4.back
        : kind || other || part);
  /* Opened in its own line: all of it can be seen, the button too. */
  const inline = on && !s.side;
  useEffect(() => {
    if (!inline) return;
    const t = window.setTimeout(
      () =>
        me.current?.scrollIntoView({
          block: 'nearest',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        }),
      300,
    );
    return () => window.clearTimeout(t);
  }, [inline]);
  const keys = (e: React.KeyboardEvent) => {
    if (
      e.code === 'KeyX' &&
      !e.shiftKey &&
      pageKeyAllowed(e.nativeEvent) &&
      i.due &&
      !i.due.waits
    ) {
      e.preventDefault();
      s.pick(i.key);
    }
    const by = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const all = [...document.querySelectorAll<HTMLElement>('.pay-go')],
      to = all[all.indexOf(e.currentTarget as HTMLElement) + by];
    to?.focus();
    if (to && s.side) s.setHand(to.dataset.key!);
  };
  return (
    <motion.li
      ref={me}
      className="pay-row"
      data-on={on || undefined}
      data-kind={i.kind}
      data-picked={picked || undefined}
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.2, ease: OUT }}
    >
      <div>
        {i.due && !i.due.waits ? (
          <button
            type="button"
            className="pay-pick"
            role="checkbox"
            aria-checked={picked}
            aria-label={put(x.pick, { p: i.client.name })}
            onClick={() => s.pick(i.key)}
          >
            <i aria-hidden>
              <Check size={11} strokeWidth={4} />
            </i>
          </button>
        ) : (
          <span className="pay-got" aria-hidden>
            {i.kind === 'in' ? (
              <Check size={14} strokeWidth={2.6} />
            ) : i.due ? null : (
              <RotateCcw size={13} strokeWidth={2.4} />
            )}
          </span>
        )}
        <button
          type="button"
          className="pay-go"
          data-key={i.key}
          aria-expanded={s.side ? undefined : on}
          aria-current={(s.side && on) || undefined}
          onKeyDown={keys}
          onClick={() => s.setHand(!s.side && on ? null : i.key)}
        >
          <span className="pay-who" dir="auto">
            {i.client.name}
          </span>{' '}
          <span className="pay-ws" dir="auto" title={wsOf(i.ws).name}>
            {wsOf(i.ws).name}
            {kind && i.norate ? <span>, {kind}</span> : null}
          </span>{' '}
          <span className="pay-note" data-mark={i.norate || undefined}>
            {note}
          </span>{' '}
          <b>
            <bdi dir="ltr">
              {i.kind === 'back' ? money(i.minor) : egp(i.minor)}
            </bdi>{' '}
            <small>{i.cur === 'EGP' ? '' : unit(i.cur)}</small>
          </b>
        </button>
      </div>
      {!s.side ? (
        <AnimatePresence initial={false}>
          {on ? (
            <motion.div
              key="h"
              className="pay-in"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.26, ease: OUT }}
            >
              <div className="pay-hand">
                <Hand s={s} i={i} bare />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      ) : null}
    </motion.li>
  );
}

/** The chosen day inside a sentence: "as paid today". */
function useDay(on: string) {
  const { TODAY, locale, x } = useFin(),
    t = on === TODAY ? x.today : on === addDays(TODAY, -1) ? x.yesterday : null;
  return t ? (locale === 'en' ? t.toLowerCase() : t) : dayText(on, locale);
}

/* ------------------------------------------------------------ the one in hand */

/** Every instalment of the plan this payment belongs to: what is paid, what this one is, what comes after it. */
function usePlan(i: Item) {
  const { TODAY, book } = useFin();
  return useMemo(() => {
    /* What the server knows about this purchase, step by step. */
    const plan = book.plans[(i.pay ?? i.due)?.plan ?? ''];
    if (plan)
      return plan.map((p) => {
        const me = p.seq === i.seq;
        return {
          seq: p.seq,
          minor: p.minor,
          on: me && i.pay ? (i.pay.paidOn ?? i.pay.on) : (p.paid ?? p.due),
          paid: me ? i.kind === 'in' : !!p.paid,
          me,
        };
      });
    return Array.from({ length: Math.max(1, i.of) }, (_, k) => {
      const seq = k + 1;
      if (seq === i.seq)
        return {
          seq,
          minor: Math.abs(i.minor),
          on: i.kind === 'in' ? (i.pay!.paidOn ?? i.pay!.on) : i.on,
          paid: i.kind === 'in',
          me: true,
        };
      const same = <T extends { client: string; seq: number; of: number }>(
          l: T[],
        ) =>
          l.filter(
            (p) => p.client === i.client.id && p.seq === seq && p.of === i.of,
          ),
        pay = same(book.payments)
          .filter(
            (p) =>
              !p.undone &&
              (seq < i.seq
                ? !i.on || p.on <= (i.pay?.on ?? TODAY)
                : !!i.pay && p.on >= i.pay.on),
          )
          .sort((p, q) =>
            seq < i.seq ? q.on.localeCompare(p.on) : p.on.localeCompare(q.on),
          )[0],
        due = same(book.dues)[0];
      return pay
        ? { seq, minor: pay.minor, on: pay.on, paid: true, me: false }
        : {
            seq,
            minor: due?.minor ?? null,
            on: due?.on ?? null,
            paid: false,
            me: false,
          };
    });
  }, [TODAY, book, i]);
}

function Hand({
  s,
  i,
  bare,
}: {
  s: PayState;
  i: Item;
  /** Its name is already on the line above it. */ bare?: boolean;
}) {
  const f = useFin(),
    { TODAY, locale, wsOf, n, x } = f,
    a = useAmount(),
    plan = usePlan(i),
    t = s.target,
    pack = i.pack ?? i.client.pack,
    /* Its plan has not started, or money was given back on it. */ waits =
      !!t?.waits && !!i.due,
    other = !!(i.due && t && keyOf(t.id) !== i.key),
    sent =
      s.busy ||
      (s.done?.keys.length === 1 &&
        s.done.keys[0] === i.key &&
        i.kind === 'in'),
    many = plan.length > 3;
  const amt =
      i.due && t
        ? { minor: t.minor, cur: t.cur }
        : { minor: i.minor, cur: i.cur },
    day = useDay(s.day);
  const yours =
    i.kind === 'back'
      ? null
      : i.norate
        ? put(x.yoursLater, { d: dayText(i.pay!.day ?? i.on!, locale) })
        : put(i.due ? x.willYours : x.yours, {
            a: a(
              i.pay && i.cur !== 'EGP'
                ? round(mineOf(i.pay) ?? i.yours)
                : i.yours,
              i.pay && i.cur !== 'EGP' ? 'EGP' : i.cur,
            ),
          });
  return (
    <form
      className="pay-one"
      onSubmit={(e) => {
        e.preventDefault();
        /* Enter inside a refund or an upgrade must never record a payment. */
        if (!s.deal && t && i.due) void s.record([keyOf(t.id)]);
      }}
    >
      {bare ? (
        <p className="pay-where">{pack}</p>
      ) : (
        <>
          <h2>
            <bdi>{i.client.name}</bdi>
            {i.kind === 'late' ? (
              <span className="pay-late">
                <i aria-hidden />
                {put(x.lateBy, { n: n(daysBetween(i.on!, TODAY), 'day') })}
              </span>
            ) : null}
          </h2>
          <p className="pay-where">
            <bdi>{wsOf(i.ws).name}</bdi>
            {locale === 'ar' ? '، ' : ', '}
            <bdi>{pack}</bdi>
          </p>
        </>
      )}
      {s.deal ? (
        <Deal key={`${i.key}${s.deal}`} s={s} i={i} kind={s.deal} />
      ) : (
        <Facts {...{ s, i, plan, many, yours, other, waits, sent, amt, day }} />
      )}
    </form>
  );
}
/** What the page knows about the one in hand, and what can be done with it. */
function Facts({
  s,
  i,
  plan,
  many,
  yours,
  other,
  waits,
  sent,
  amt,
  day,
}: {
  s: PayState;
  i: Item;
  plan: ReturnType<typeof usePlan>;
  many: boolean;
  yours: string | null;
  other: boolean;
  waits: boolean;
  sent: boolean;
  amt: { minor: number; cur: Cur };
  day: string;
}) {
  const f = useFin(),
    { locale, x } = f,
    a = useAmount(),
    t = s.target,
    /* Something was paid on this purchase, so something can go back. */ paid =
      i.kind === 'in' || (!!i.due && plan.some((p) => p.paid));
  return (
    <>
      {i.kind === 'back' ? null : (
        <ol
          key={i.key}
          className="pay-steps"
          dir="ltr"
          data-many={many || undefined}
          style={{ '--n': plan.length } as React.CSSProperties}
        >
          {plan.map((p, k) => (
            <li
              key={p.seq}
              data-paid={p.paid || undefined}
              data-me={p.me || undefined}
              style={{ '--i': k } as React.CSSProperties}
            >
              <i aria-hidden />
              <b dir="ltr">{p.minor === null ? '' : egp(p.minor)}</b>
              <span dir="auto">
                {p.paid
                  ? put(x.stepPaid, { d: dayText(p.on!, locale) })
                  : p.on
                    ? put(x.stepDue, { d: dayText(p.on, locale) })
                    : x.stepWait}
              </span>
            </li>
          ))}
        </ol>
      )}
      {i.kind === 'back' ? (
        <p className="pay-yours">
          {put(i.back?.undo ? x.undidOn : x.gave, {
            d: dayText(i.on!, locale),
          })}
          {i.back?.moved ? (
            <small className="pay-typed">
              {put(x.refundMoved, { p: `\u2068${i.back.moved}\u2069` })}
            </small>
          ) : null}
          {i.back?.said ? (
            <small className="pay-typed">
              {x.why} <bdi>{i.back.said}</bdi>
            </small>
          ) : null}
          {i.back?.coach ? (
            <small className="pay-typed">
              {put(x.refundTook, {
                p: `\u2068${i.back.coach}\u2069`,
                n: pts(i.back.points ?? 0),
              })}
            </small>
          ) : null}
        </p>
      ) : (
        <p className="pay-yours">
          {yours}
          {i.norate && !i.pay?.bankMay ? (
            <button
              type="button"
              onClick={() => f.go('money', { show: 'rate' })}
            >
              {x.rateGo}
              <ArrowRight size={14} aria-hidden />
            </button>
          ) : null}
          {i.pay?.typed && i.pay.rate ? (
            <small className="pay-typed">
              {put(x.rateTyped, {
                a: (i.pay.rate / 10_000).toFixed(2),
                d: dayText(i.pay.typed, locale),
              })}
            </small>
          ) : null}
        </p>
      )}
      {other && t!.on ? (
        <p className="pay-older">
          <i aria-hidden />
          {put(x.oldest, { d: dayText(t!.on, locale) })}
        </p>
      ) : null}
      {waits ? (
        <p className="pay-older" data-calm>
          {t!.waits === 'back' ? x.waitsBack : x.waitsPlan}
        </p>
      ) : i.due || sent ? (
        <>
          <When s={s} />
          <button
            type="submit"
            className="pay-do"
            data-sent={sent || undefined}
            aria-disabled={sent || undefined}
          >
            {sent && i.kind === 'in' ? (
              <>
                <Check size={17} strokeWidth={2.8} aria-hidden />
                {x.stepPaid.replace('{d}', day)}
              </>
            ) : (
              <span>
                {put(x.recordA, { a: a(amt.minor, amt.cur) })}{' '}
                <small>{put(x.onDay, { d: day })}</small>
              </span>
            )}
          </button>
          <Later s={s} />
        </>
      ) : null}
      {i.kind === 'in' && !sent && !i.pay?.kept ? (
        <button
          type="button"
          className="sx-quiet pay-undo"
          onClick={() => void s.undo([i.key])}
        >
          <RotateCcw size={15} aria-hidden />
          {x.undo}
        </button>
      ) : null}
      {!sent ? (
        <div className="pay-acts">
          {i.kind === 'in' ? (
            <button
              type="button"
              className="sx-quiet"
              data-deal="upgrade"
              onClick={() => s.setDeal('upgrade')}
            >
              {x.upgradeGo}
            </button>
          ) : null}
          {paid ? (
            <button
              type="button"
              className="sx-quiet"
              data-deal="refund"
              onClick={() => s.setDeal('refund')}
            >
              {x.refundGo}
            </button>
          ) : null}
          <a
            className="sx-quiet"
            href={`/clients/${i.client.id}?workspace=${i.ws}`}
          >
            {x.openClient}
          </a>
        </div>
      ) : null}
      <Said s={s} not={i.kind === 'in' ? i.key : null} />
    </>
  );
}

function Several({ s }: { s: PayState }) {
  const { locale, n, x } = useFin(),
    sum = useSum(),
    items = [...s.picks].flatMap((k) => s.all.get(k) ?? []),
    day = useDay(s.day);
  return (
    <form
      className="pay-one"
      onSubmit={(e) => {
        e.preventDefault();
        void s.record([...s.picks]);
      }}
    >
      <h2>{put(x.picked, { n: n(items.length, 'payment') })}</h2>
      <p className="pay-sum">{sum(items)}</p>
      <p className="pay-where">
        {items.slice(0, 5).map((i, k) => (
          <span key={i.key}>
            {k ? (locale === 'ar' ? '، ' : ', ') : ''}
            <bdi>{i.client.name}</bdi>
          </span>
        ))}
        {items.length > 5 ? ` ${put(x.andMore, { n: items.length - 5 })}` : ''}
      </p>
      <p className="pay-yours">
        {put(x.willYours, { a: sum(items, 'yours') })}
      </p>
      <When s={s} />
      <button
        type="submit"
        className="pay-do"
        aria-disabled={s.busy || undefined}
      >
        <span>
          {put(x.recordN, { n: whole(items.length) })}{' '}
          <small>{put(x.onDay, { d: day })}</small>
        </span>
      </button>
      <Later s={s} />
      <button
        type="button"
        className="sx-quiet pay-undo"
        onClick={() => s.setPicks(new Set())}
      >
        {x.cancel}
      </button>
      <Said s={s} not={null} />
    </form>
  );
}
function Rest({ s }: { s: PayState }) {
  const { TODAY, locale, x } = useFin(),
    next = s.groups.find((g) => g.kind === 'day')?.items[0];
  return (
    <div className="pay-one">
      <h2>{s.live ? x.restTitle : x.paidTitle}</h2>
      {!s.live ? null : (
        <p className="pay-where">
          {next
            ? put(x.restNext, {
                p: next.client.name,
                d:
                  next.on === addDays(TODAY, 1)
                    ? locale === 'en'
                      ? x.tomorrow.toLowerCase()
                      : x.tomorrow
                    : dayText(next.on!, locale),
              })
            : x.restNone}
        </p>
      )}
      <Said s={s} not={null} />
    </div>
  );
}

/** What was just done, and the way to take it back. */
/** The button that was held is gone, so the reader is taken to what it did. */
function News({ text }: { text: string }) {
  const me = useRef<HTMLParagraphElement>(null);
  useEffect(() => me.current?.focus({ preventScroll: true }), []);
  return (
    <p ref={me} className="pay-news" tabIndex={-1}>
      <Check size={16} strokeWidth={2.8} aria-hidden />
      {text}
    </p>
  );
}
function Said({ s, not }: { s: PayState; not: string | null }) {
  const { n, x, whyNot } = useFin(),
    a = useAmount(),
    d = s.done,
    busy = s.busy;
  return (
    <>
      {s.lost ? (
        <p className="sx-bad" role="alert">
          {whyNot}
        </p>
      ) : null}
      {s.news ? <News text={s.news} /> : null}
      <AnimatePresence initial={false}>
        {d && !busy && !(not && d.keys[0] === not) ? (
          <motion.p
            key={d.keys.join()}
            className="pay-said"
            role="status"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: OUT }}
          >
            <span>
              {d.keys.length > 1
                ? put(x.recordedN, { n: n(d.keys.length, 'payment') })
                : put(x.recorded, { p: d.who, a: a(d.a, d.cur) })}
            </span>
            <button type="button" onClick={() => void s.undo(d.keys)}>
              {x.undo}
            </button>
          </motion.p>
        ) : null}
      </AnimatePresence>
    </>
  );
}

/** The day, in words. It stays chosen for the next one, because a workspace tells you about a day, not about a client. */
function When({ s }: { s: PayState }) {
  const { TODAY, locale, x } = useFin(),
    YESTERDAY = addDays(TODAY, -1),
    other = s.day !== TODAY && s.day !== YESTERDAY;
  return (
    <div className="pay-when">
      <p>{x.whenPaid}</p>
      <div className="pay-seg" role="group" aria-label={x.whenPaid}>
        <button
          type="button"
          aria-pressed={s.day === TODAY}
          onClick={() => s.setDay(TODAY)}
        >
          {x.today}
        </button>
        <button
          type="button"
          aria-pressed={s.day === YESTERDAY}
          onClick={() => s.setDay(YESTERDAY)}
        >
          {x.yesterday}
        </button>
        <button
          type="button"
          aria-pressed={other}
          aria-expanded={other}
          onClick={() => {
            if (!other) s.setDay(addDays(TODAY, -2));
          }}
        >
          {other ? dayText(s.day, locale) : x.another}
        </button>
      </div>
    </div>
  );
}
/** The calendar opens under the button, so the button never moves. */
function Later({ s }: { s: PayState }) {
  const { TODAY, FIRST_MONTH } = useFin(),
    other = s.day !== TODAY && s.day !== addDays(TODAY, -1),
    box = useRef<HTMLDivElement>(null),
    had = useRef(other);
  /* Just opened: all of it can be seen. */
  useEffect(() => {
    if (had.current === other) return;
    had.current = other;
    if (!other) return;
    const t = window.setTimeout(
      () =>
        box.current?.scrollIntoView({
          block: 'nearest',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
        }),
      280,
    );
    return () => window.clearTimeout(t);
  }, [other]);
  return (
    <AnimatePresence initial={false}>
      {other ? (
        <motion.div
          ref={box}
          key="cal"
          className="pay-cal"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.26, ease: OUT }}
        >
          <Cal
            value={s.day}
            min={`${FIRST_MONTH}-01`}
            max={TODAY}
            onChange={s.setDay}
          />
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function FindClient({ s }: { s: PayState }) {
  const { x } = useFin(),
    box = useRef<HTMLInputElement>(null);
  return (
    <label className="sx-find" data-on={!!s.q || undefined}>
      <Search size={17} aria-hidden />
      <span className="sr-only">{x.find}</span>
      <input
        ref={box}
        data-find
        value={s.q}
        placeholder={x.find}
        autoComplete="off"
        onChange={(e) => s.setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            s.setQ('');
            box.current?.blur();
          }
          if (e.key === 'Enter' || e.key === 'ArrowDown') {
            e.preventDefault();
            document.querySelector<HTMLElement>('.pay-go')?.focus();
          }
        }}
      />
      {s.q ? (
        <button
          type="button"
          aria-label={x.clear}
          onClick={() => {
            s.setQ('');
            box.current?.focus();
          }}
        >
          <X size={15} aria-hidden />
        </button>
      ) : (
        <kbd>/</kbd>
      )}
    </label>
  );
}
