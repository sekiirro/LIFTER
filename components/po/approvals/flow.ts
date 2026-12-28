'use client';

/** Moving on this page: layout happens once, then things travel from where they were seen to where they belong. */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { fadeIn, spring } from '../priorities/glide';

/** Spring response in seconds, shared by everything that has to arrive together. */
export const PACE = 0.32;

export const SWIFT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const CURVES =
  typeof CSS !== 'undefined' &&
  CSS.supports('transition-timing-function', 'linear(0, 1)');

type Trip = { d: number; curve: ReturnType<typeof spring>; run: Animation };
const trips = new WeakMap<Element, Trip>();
/** Where a thing is on its way right now, and how fast. */
function under(el: Element) {
  const t = trips.get(el);
  if (!t || t.run.playState !== 'running') return { at: 0, v: 0 };
  const s = Number(t.run.currentTime ?? 0) / 1000;
  return { at: t.d * (1 - t.curve.at(s)), v: -t.d * t.curve.speed(s) };
}
export function travel(el: HTMLElement, d: number, v = 0, pace = PACE) {
  trips.get(el)?.run.cancel();
  if (Math.abs(d) < 1) return;
  const curve = spring(pace, Math.max(-14, Math.min(14, -v / d)));
  let end = 0.05;
  for (let t = 0; t < 1.2; t += 1 / 120)
    if (Math.abs(1 - curve.at(t)) * Math.abs(d) > 0.5) end = t + 1 / 120;
  /* One curve and two keyframes: a long list of rows with dozens of keyframes each is what makes a press feel late. */
  const n = Math.min(40, Math.ceil(end * 60));
  const points = Array.from({ length: n + 1 }, (_, i) =>
    i === n ? 1 : +curve.at((end * i) / n).toFixed(4),
  );
  const run = el.animate(
    { transform: [`translateY(${d}px)`, 'none'] },
    {
      duration: end * 1000,
      easing: CURVES ? `linear(${points.join()})` : SWIFT,
    },
  );
  trips.set(el, { d, curve, run });
}

/** The very thing that was there is here now: it comes over from where it was last seen. */
export function comeFrom(el: HTMLElement, from: DOMRect) {
  const to = el.getBoundingClientRect();
  if (!to.width) return;
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  const curve = spring(0.42);
  const points = Array.from({ length: 31 }, (_, i) =>
    i === 30 ? 1 : +curve.at((0.56 * i) / 30).toFixed(4),
  );
  el.animate(
    {
      transform: [
        `translate(${x}px, ${y}px) scale(${from.width / to.width})`,
        'none',
      ],
    },
    { duration: 560, easing: CURVES ? `linear(${points.join()})` : SWIFT },
  );
}

/**
 * Keeps a list continuous. `anchorRef` is the one that was pressed: the page scrolls by exactly as much as needed to keep it
 * under the finger, and everything else moves around it.
 */
export function useFlow(
  root: RefObject<HTMLElement | null>,
  still: boolean,
  when: readonly unknown[],
  anchorRef?: RefObject<string | null>,
) {
  const last = useRef(new Map<string, { top: number; el: HTMLElement }>());
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const old = last.current;
    const all = [...el.querySelectorAll<HTMLElement>('[data-flow]')];
    const scroll = window.scrollY;
    const base = el.getBoundingClientRect().top + scroll;
    /* Offsets leave transforms out, so a movement still under way does not disturb the measuring. */
    const next = new Map(
      all.map((x) => [x.dataset.flow!, { top: base + x.offsetTop, el: x }]),
    );
    last.current = next;
    if (!old.size) return;
    const seen = new Map(all.map((x) => [x, under(x)]));
    let moved = 0;
    const a = anchorRef?.current;
    if (anchorRef) anchorRef.current = null;
    if (a && old.has(a) && next.has(a)) {
      const by = next.get(a)!.top - old.get(a)!.top;
      if (Math.abs(by) > 1) {
        window.scrollTo({ top: scroll + by, behavior: 'instant' });
        moved = window.scrollY - scroll;
      }
    }
    if (still) return;
    const near = (y: number) =>
      y > scroll - 160 && y < scroll + innerHeight + 160;
    /* One person leaving is worth seeing. A new page or tab is not. */
    const lost = [...old].filter(([id]) => !next.has(id));
    if (lost.length === 1 && next.size) {
      const { top, el: x } = lost[0]![1];
      const copy = x.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.setAttribute('aria-hidden', 'true');
      copy.removeAttribute('data-flow');
      copy.classList.add('ar-gone');
      copy.style.top = `${top - base + moved}px`;
      el.append(copy);
      copy.animate(
        { opacity: [1, 0] },
        { duration: 130, easing: 'ease-out', fill: 'forwards' },
      ).onfinish = () => copy.remove();
    }
    for (const [id, { top, el: x }] of next) {
      const was = old.get(id);
      if (!was) {
        fadeIn(x, 200);
        continue;
      }
      const { at, v } = was.el === x ? seen.get(x)! : { at: 0, v: 0 };
      const d = was.top - top + moved + at;
      if (near(top) || near(was.top)) travel(x, d, v);
      else trips.get(x)?.run.cancel();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller says which changes move things
  }, [...when, still]);
  /* Something inside may grow on its own. The next movement starts from what is on screen, not from what was. */
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const seen = new ResizeObserver(() => {
      const base = el.getBoundingClientRect().top + window.scrollY;
      for (const x of el.querySelectorAll<HTMLElement>('[data-flow]')) {
        const known = last.current.get(x.dataset.flow!);
        if (known?.el === x) known.top = base + x.offsetTop;
      }
    });
    seen.observe(el);
    return () => seen.disconnect();
  });
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (run) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', run);
      return () => m.removeEventListener('change', run);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
/** A phone, upright or on its side. */
export const PHONE =
  '(max-width: 719px), (max-height: 480px) and (pointer: coarse)';
