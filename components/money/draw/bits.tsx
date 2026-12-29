'use client';

/** What the drawings of the Money page share: the head of the page, groups, how wide the room is. */
import {
  ChevronLeft,
  ChevronRight,
  Share,
  type LucideIcon,
} from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { sumsOf, type Money, type Month } from '../model';
import { whole, type Words } from '../words';
import '../css';
import { MonthPick } from './MonthPick';

export const useIso =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Width of an element, before the first paint and whenever it changes. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useIso(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setW(Math.round(el.clientWidth));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, w] as const;
}
/** The widths the styles know. An attribute, not a container query: those are asked again for the whole page at every change. */
const ROOMS = [1160, 940, 760, 620, 300];
export function useRoom() {
  const ref = useRef<HTMLElement>(null);
  useIso(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const s = getComputedStyle(el);
      const wide =
        el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      el.dataset.room = ROOMS.filter((x) => wide <= x).join(' ');
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return ref;
}
/** True once, when a third of it has been on the screen. */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return;
        setSeen(true);
        watch.disconnect();
      },
      { threshold: 0.3 },
    );
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, seen] as const;
}
/** A value the latest callback reads without being made again. */
export function useLatest<A extends unknown[], R>(run: (...a: A) => R) {
  const ref = useRef(run);
  useIso(() => {
    ref.current = run;
  });
  return useCallback((...a: A) => ref.current(...a), []);
}

/** One length with two cuts in it. */
export function Mark() {
  return (
    <span className="mn-mark" aria-hidden>
      <svg viewBox="0 0 52 52">
        <rect x="11" y="20" width="19" height="12" rx="2.5" />
        <rect x="33" y="20" width="4.500" height="12" rx="1.200" />
        <rect x="40" y="20" width="2" height="12" rx="1" />
      </svg>
    </span>
  );
}
export function Head({
  w,
  money,
  go,
  send,
}: {
  w: Words;
  money: Money;
  /** Another month. Without it the arrows rest. */
  go?: (month: string) => void;
  send?: () => void;
}) {
  const { t, monthName } = w;
  const { month, months } = money;
  const at = months.indexOf(month.month);
  const [next, before] = [months[at - 1], months[at + 1]];
  const name = monthName(month.month);
  const arrow = (to: string | undefined, label: string, Icon: LucideIcon) => (
    <button
      type="button"
      className="mn-icon"
      aria-label={to ? `${label}, ${monthName(to)}` : label}
      aria-disabled={!to || !go || undefined}
      onClick={() => to && go?.(to)}
    >
      <Icon size={18} className="mn-back" aria-hidden />
    </button>
  );
  return (
    <header className="mn-head" data-tour="wo-reports-title">
      <Mark />
      <div className="mn-name">
        <h1 tabIndex={-1}>{t.money}</h1>
        <div className="mn-month">
          {arrow(before, t.monthBack, ChevronRight)}
          <MonthPick
            w={w}
            money={money}
            label={
              month.upTo < month.length
                ? t.upTo(month.upTo, name)
                : t.whole30(name)
            }
            go={(m) => go?.(m)}
          />
          {arrow(next, t.monthNext, ChevronLeft)}
        </div>
      </div>
      <button
        type="button"
        className="mn-chip mn-send"
        aria-label={t.send}
        onClick={send}
      >
        <Share size={16} strokeWidth={2.2} aria-hidden />
        <span>{t.send}</span>
      </button>
    </header>
  );
}
export function Sign({
  icon: Icon,
  n,
  children,
}: {
  icon: LucideIcon;
  n?: number;
  children: ReactNode;
}) {
  return (
    <h2 className="mn-sign">
      <i aria-hidden>
        <Icon size={18} strokeWidth={2.2} />
      </i>
      <span>{children}</span>
      {n === undefined ? null : <b>{n.toLocaleString('en-US')}</b>}
    </h2>
  );
}

/** What is open lives in the address, so Back, a copied link and a return from a client's file all find the same place. */
export function useAddress() {
  const params = useSearchParams();
  const path = usePathname();
  const put = useCallback(
    (next: Record<string, string | null>, how: 'push' | 'replace' = 'push') => {
      const q = new URLSearchParams(window.location.search);
      for (const [k, v] of Object.entries(next)) {
        if (v === null) q.delete(k);
        else q.set(k, v);
      }
      window.history[how === 'push' ? 'pushState' : 'replaceState'](
        null,
        '',
        `${path}?${q}`,
      );
    },
    [path],
  );
  return [params, put] as const;
}

/** The lit ground under the chosen cut. It travels there, at the pace of the pieces. */
export function Marker({ at }: { at: string }) {
  const ref = useRef<HTMLElement>(null);
  useIso(() => {
    const el = ref.current!;
    const box = el.parentElement!;
    const read = () => {
      const b = box.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!b) return;
      el.style.transform = `translateX(${b.offsetLeft}px)`;
      el.style.inlineSize = `${b.offsetWidth}px`;
    };
    read();
    /* From now on it moves; the first place it only has. */
    const x = requestAnimationFrame(() => (el.dataset.ready = ''));
    const watch = new ResizeObserver(read);
    watch.observe(box);
    return () => {
      cancelAnimationFrame(x);
      watch.disconnect();
    };
  }, [at]);
  return <i className="mn-marker" ref={ref} aria-hidden />;
}

/**
 * The card under the drawing changes hands when the pieces above have come apart enough to be recognized, not at the press. Below
 * the screen it waits until the movement has ended, so a slow phone does one thing at a time. Everything else it is told at once.
 */
export function useBelow<T extends { cut: string }>(
  now: T,
  hold: (from: string, to: string) => number,
) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(true);
  const [late, setLate] = useState(now);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const watch = new IntersectionObserver(([e]) => setSeen(e!.isIntersecting));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const same = late.cut === now.cut;
  const ms = !seen ? 700 : same ? 0 : hold(late.cut, now.cut);
  useEffect(() => {
    const wait = setTimeout(() => setLate(now), ms);
    return () => clearTimeout(wait);
  }, [now, ms]);
  return [ref, seen && same ? now : late] as const;
}

/** What the month stands at after this money. Money without an exchange rate isn't in the month's figure yet, and says so. */
export function MonthNow({
  cur,
  month,
  today,
  w,
}: {
  cur: string | undefined;
  month: Month;
  today: string;
  w: Words;
}) {
  if (month.month !== today.slice(0, 7)) return null;
  if (cur && cur !== 'EGP')
    return (
      <p className="cl-now" data-out>
        {w.t.monthNotYet(w.monthName(month.month))}
      </p>
    );
  return (
    <p className="cl-now">
      <span>{w.t.monthNow(w.monthName(month.month))}</span>
      <b dir="ltr">{whole(sumsOf(month).net)}</b>
    </p>
  );
}
