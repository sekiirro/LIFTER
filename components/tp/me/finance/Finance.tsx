'use client';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { useDeckPage } from '../../../po/deck/context';
import { History } from './History';
import {
  money,
  type Gym,
  type LinesPort,
  type Me,
  type WorkRead,
} from './model';
import { Num, useLang } from './parts';
import { amountOf, isKnown, PayCard, stateOf } from './Pay';
import { PointsCard, PointsLost, type Place } from './Points';
import { WorkCard } from './Work';
import { monthYear } from './words';
import './fin.css';

/** Where a salary was read from before its points were opened. */
type Was = Place & { y: number; focus: string };
type Left = {
  place: Place;
  paid: string;
  was: Was | null;
};

/* The frame starts a page again for every gym, so nothing of the last one can stay. Points and salary belong to the
   person: what was open is carried over here (no names, no figures), and the movement goes on where it was. */
const TRAVEL = 480;
let flips: { at: number; ws: string }[] = [];
let left: Left | null = null;
/** Each step of the browser's history as it was left. A step back or forward finds it; a new visit opens fresh. */
const kept = new Map<string, Left>();
const entry = () =>
  (window as { navigation?: { currentEntry?: { key: string } | null } })
    .navigation?.currentEntry?.key ?? '';
/** The gym row that was pressed, so the focus finds it again. */
let pressed = '';
const useLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Another person at this screen begins at the beginning. */
export function forget() {
  flips = [];
  left = null;
  kept.clear();
  pressed = '';
}

/** Runs every movement under `el` on to where it would be after `ms`. */
function runOn(el: HTMLElement, ms: number) {
  const inside = [...el.querySelectorAll('number-flow-react')].flatMap(
    (x) => x.shadowRoot?.getAnimations?.() ?? [],
  );
  for (const a of [...el.getAnimations({ subtree: true }), ...inside])
    if (typeof a.currentTime === 'number') a.currentTime = a.currentTime + ms;
}

export type Lost = { points?: boolean; pay?: boolean };
/** My work, points and salary. One salary and one set of points for the person; work for the gym that is open. */
export function Finance({
  me,
  ws: open,
  goTo,
  names,
  work,
  port,
  both,
  at,
  lost,
  retry,
}: {
  me: Me;
  /** The gym in the address. */
  ws: string;
  /** Opens another gym, on this same page. */
  goTo: (ws: string) => void;
  names: Record<string, string>;
  work: (ws: string) => WorkRead;
  port: LinesPort;
  both?: boolean;
  at?: string;
  lost: Lost;
  retry: (what: 'points' | 'pay' | 'work') => Promise<void>;
}) {
  const { l, t } = useLang();
  const deck = useDeckPage();
  const root = useRef<HTMLElement>(null);
  const last = me.points.at(-1)!.month,
    lastPay = me.pay.at(-1)?.month ?? '';
  const start = (): Place => ({
    month: at && me.points.some((p) => p.month === at) ? at : last,
    view: 'days',
    row: null,
    sign: null,
    pin: null,
  });
  /* A step of the browser back to this page: it opens as it was left. */
  const [again] = useState(() =>
    typeof window === 'undefined' ? null : (kept.get(entry()) ?? null),
  );
  /* Another gym was just opened: the page goes on where the person was. */
  const [came] = useState(() => {
    if (typeof window === 'undefined' || deck.arrival !== 'switch' || !left)
      return null;
    const now = performance.now();
    const fresh = flips.filter((f) => now - f.at < TRAVEL);
    const from = flips.findLast((f) => now - f.at >= TRAVEL);
    /* Opened from the frame, or by a step back: the same journey, begun now. */
    if (!fresh.length && from && from.ws !== open)
      fresh.push({ at: now, ws: open });
    return {
      left,
      trail: fresh.length ? [...(from ? [from] : []), ...fresh] : [],
    };
  });
  const [n, setN] = useState(0);
  const [place, setPlace] = useState<Place>(
    () => came?.left.place ?? again?.place ?? start(),
  );
  const [chosen, setPaid] = useState(came?.left.paid ?? again?.paid ?? '');
  /* Until one is chosen it is the newest, also when the salaries only arrive later. */
  const paid = chosen || lastPay;
  const [was, setWas] = useState<Was | null>(
    came?.left.was ?? again?.was ?? null,
  );
  const trail = came?.trail ?? [];
  const ws = n < trail.length - 1 ? trail[n]!.ws : open;

  useLayout(() => {
    if (!came || !trail.length || !root.current) return;
    const { trail: tr } = came;
    if (n < tr.length - 1) {
      if (n > 0) runOn(root.current, tr[n + 1]!.at - tr[n]!.at);
      setN(n + 1);
    } else {
      /* The last change begins as it is seen; time the browser spent on the page itself is not movement. */
      const last = flips.at(-1);
      if (last) last.at = performance.now();
    }
  }, [n]);
  /* Back on this page from another one: where the person was stands in this very step of the browser's history. */
  useLayout(() => {
    if (came) {
      const f = pressed;
      pressed = '';
      if (f && document.activeElement === document.body)
        root.current
          ?.querySelector<HTMLElement>(`[data-key="${f}"]`)
          ?.focus({ preventScroll: true });
      return;
    }
    flips = [{ at: performance.now() - TRAVEL, ws: open }];
  }, []);
  useEffect(() => {
    left = { place, paid: chosen, was };
    if (entry()) kept.set(entry(), left);
    const last = flips.at(-1);
    if (last && last.ws !== open)
      flips = [...flips.slice(-6), { at: performance.now(), ws: open }];
  }, [place, chosen, was, open]);

  /* The opening is played once. A line drawn later, after a tab or on the way back, is simply there. */
  const [opening, setOpening] = useState(!came && !again);
  useEffect(() => {
    if (!opening) return;
    const id = setTimeout(() => setOpening(false), 1100);
    return () => clearTimeout(id);
  }, [opening]);

  /* Carried over from the last gym: what did not change must not arrive again. */
  const [still, setStill] = useState(!!came || !!again);
  useEffect(() => {
    if (!still) return;
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setStill(false));
    });
    return () => cancelAnimationFrame(id);
  }, [still]);

  const narrow = () => matchMedia('(max-width: 899px)').matches;
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const focus = (key: string) =>
    root.current
      ?.querySelector<HTMLElement>(`[data-key="${key}"]`)
      ?.focus({ preventScroll: true });
  const pay = me.pay.find((p) => p.month === paid) ?? null;
  const from = pay
    ? me.points.find((p) => p.month === pay.pointsFrom)
    : undefined;
  const i = me.points.findIndex((p) => p.month === place.month);
  const m = me.points[i]!;
  const set = (p: Partial<Place>) => {
    setOpening(false);
    setPlace((x) => ({ ...x, ...p }));
  };

  const back = () => {
    if (!was) return;
    const { y, focus: key, ...p } = was;
    setPlace(p);
    setWas(null);
    requestAnimationFrame(() => {
      focus(key);
      if (narrow()) scrollTo({ top: y, behavior: calm() ? 'auto' : 'smooth' });
    });
  };
  /** From a salary to what earned its points: the same month if it is already here, and always the way back. */
  const source = (key: string) => {
    if (was) return back();
    if (!from) return;
    setWas({ ...place, y: scrollY, focus: key });
    setPlace({
      month: from.month,
      view: 'why',
      row: null,
      /* A month that ended below zero is explained by what was taken off. */
      sign: from.net < 0 ? -1 : null,
      pin: null,
    });
    requestAnimationFrame(() => {
      root.current
        ?.querySelector<HTMLElement>(
          '.fin-rows [data-on] button, .fin-ledger > [aria-pressed="true"]',
        )
        ?.focus({ preventScroll: true });
      if (narrow())
        root.current?.querySelector('#fin-points')?.scrollIntoView({
          block: 'start',
          behavior: calm() ? 'auto' : 'smooth',
        });
    });
  };
  const pick = (x: string) => {
    const p = me.pay.find((q) => q.month === x);
    const src = me.points.find((q) => q.month === p?.pointsFrom);
    setWas(null);
    setPaid(x);
    if (src && src.month !== place.month) set({ month: src.month, pin: null });
  };
  const home = () => {
    setWas(null);
    setPaid('');
    set({ month: last, pin: null });
  };
  const gym = (g: Gym) => {
    if (g.left) return set({ row: g.ws });
    set({ row: null });
    if (g.ws === ws) return;
    /* Offline, or a gym that is suspended: the frame refuses, in its own words. */
    if (!navigator.onLine || deck.byId.get(g.ws)?.status) {
      deck.visit(deck.inWorkspace(g.ws));
      return;
    }
    deck.guard(() => {
      flips = [...flips.slice(-6), { at: performance.now(), ws: g.ws }];
      pressed = `row-${g.ws}`;
      goTo(g.ws);
    });
  };
  const today = (late: boolean) => {
    const to = {
      ...deck.inWorkspace(ws, { key: 'home' }),
      ...(late ? { keep: 'band=late' } : {}),
    };
    return {
      href: deck.href(to),
      onClick: (e: MouseEvent<HTMLAnchorElement>) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault();
        deck.visit(to);
      },
    };
  };
  /* Escape is the way back, wherever the hand is. */
  const latest = useRef(back);
  useEffect(() => {
    latest.current = back;
  });
  useEffect(() => {
    if (!was) return;
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) latest.current();
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [was]);
  const move = (by: number) => {
    const to = me.points[i + by];
    return to ? () => set({ month: to.month, pin: null }) : undefined;
  };
  /* One way back at a time: beside the salaries when another one is chosen, beside the points when only they moved. */
  const awayPay = !was && paid !== lastPay;
  const awayPoints = !was && !awayPay && place.month !== last;
  /* Another gym changes nothing here, so nothing here is drawn again while the page moves to it. */
  const pays = useMemo(
    () => (
      <>
        <PayCard
          p={lost.pay ? (pay ? { ...pay, status: 'failed' } : null) : pay}
          now={me.now}
          from={lost.points ? undefined : from}
          open={() => source('slip')}
          traced={!!was}
          both={both}
          retry={() => retry('pay')}
        />
        <History
          me={me}
          both={both}
          month={paid}
          pick={pick}
          open={() => source(narrow() ? `src-${paid}` : `src-${paid}-w`)}
          home={awayPay ? home : undefined}
          traced={was?.focus ?? null}
          failed={!!lost.pay}
          retry={() => retry('pay')}
        />
      </>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what these two cards say depends on these alone
    [me, place, paid, was, lost, both, l],
  );
  return (
    <main
      ref={root}
      className="fin"
      data-arrive={opening || undefined}
      data-still={still || undefined}
    >
      <h1>{t('شغلي', 'My work')}</h1>
      {lost.points ? (
        <PointsLost
          month={monthYear(m.month, me.now, l)}
          retry={() => retry('points')}
        />
      ) : (
        <PointsCard
          m={m}
          now={me.now}
          place={place}
          set={set}
          ws={ws}
          gym={gym}
          step={{ before: move(-1), after: move(1) }}
          trace={was ? paid : null}
          back={back}
          home={awayPoints ? home : undefined}
          port={port}
          peek={
            pay && isKnown(pay) && !lost.pay ? (
              <a className="fin-peek" href="#fin-pay">
                <span>
                  {t(
                    `مرتب ${monthYear(pay.month, me.now, l)}`,
                    `${monthYear(pay.month, me.now, l)} salary`,
                  )}
                </span>
                <b>
                  <Num>{money(amountOf(pay))}</Num>{' '}
                  <small>{pay.currency}</small>
                </b>
                <em>
                  {pay.approved
                    ? stateOf(pay, l)
                    : t('من غير قيمة النقط', 'without points value')}
                </em>
              </a>
            ) : null
          }
        />
      )}
      {pays}
      <WorkCard
        w={work(ws)}
        name={names[ws] ?? deck.byId.get(ws)?.label ?? ''}
        now={me.now}
        today={today}
        retry={() => retry('work')}
      />
    </main>
  );
}
