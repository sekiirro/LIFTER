'use client';

/**
 * How things move on this page. One rule: layout happens once, before anything moves, and the movement itself is only
 * transform, clip-path and opacity. Each movement is a spring sampled into keyframes and handed to the browser, so a busy
 * main thread cannot make it stutter, and a change of mind halfway carries on from the same place at the same speed.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react';

/** Progress from 0 to 1 of a spring that never overshoots by itself. `speed` is where it was already heading, per second. */
export function spring(response: number, speed = 0) {
  const w = (2 * Math.PI) / response;
  const c = speed - w;
  return {
    at: (t: number) => 1 + (c * t - 1) * Math.exp(-w * t),
    speed: (t: number) => (c + w - w * c * t) * Math.exp(-w * t),
  };
}
type Curve = ReturnType<typeof spring>;

/** When the rest of the way is too small to see. */
function lasts(curve: Curve, distance: number) {
  const seen = 1 / Math.max(80, distance);
  let end = 0.05;
  for (let t = 0; t < 1.2; t += 1 / 120)
    if (Math.abs(1 - curve.at(t)) > seen) end = t + 1 / 120;
  return end;
}

export type Shape = Record<string, number>;
type Part<S> = {
  el: Element | null | undefined;
  /** The look of this element for a given shape. Only transform, clip-path and opacity belong here. */
  look: (s: S) => Record<string, string | number>;
};

/** One thing with a shape, and everything drawn from that shape. */
export class Mover<S extends Shape> {
  private from: S;
  private to: S;
  private curve: Curve = spring(0.3);
  private clock: Animation | null = null;
  private running: Animation[] = [];
  constructor(
    start: S,
    /** Which numbers are pixels: the longest of them decides the pace. */
    private pixels: readonly (keyof S & string)[],
  ) {
    this.from = start;
    this.to = start;
  }
  get target() {
    return this.to;
  }
  private time() {
    return Number(this.clock?.currentTime ?? 0) / 1000;
  }
  now(): S {
    if (!this.clock) return this.to;
    const k = this.curve.at(this.time());
    const s: Shape = {};
    for (const n in this.to)
      s[n] = this.from[n]! + (this.to[n]! - this.from[n]!) * k;
    return s as S;
  }
  private stop() {
    this.clock = null;
    for (const a of this.running) a.cancel();
    this.running = [];
  }
  jump(to: S, parts: readonly Part<S>[]) {
    this.stop();
    this.from = to;
    this.to = to;
    for (const p of parts) if (p.el) put(p.el, p.look(to));
  }
  /** Resolves true when it arrives, false when something else took over. */
  async go(to: S, response: number, parts: readonly Part<S>[]) {
    const from = this.now();
    let far = 1;
    let speed = 0;
    for (const n of this.pixels) {
      const d = to[n]! - from[n]!;
      if (Math.abs(d) <= far) continue;
      far = Math.abs(d);
      speed = this.clock
        ? ((this.to[n]! - this.from[n]!) * this.curve.speed(this.time())) / d
        : 0;
    }
    /* A last push against a very short way back would fling it. */
    speed = Math.max(-14, Math.min(14, speed));
    const old = this.running;
    this.from = from;
    this.to = to;
    this.curve = spring(response, speed);
    const end = lasts(this.curve, far);
    const steps = Math.min(48, Math.max(12, Math.ceil(end * 72)));
    const shapes = Array.from({ length: steps + 1 }, (_, i) => {
      const k = i === steps ? 1 : this.curve.at((end * i) / steps);
      const s: Shape = {};
      for (const n in to) s[n] = from[n]! + (to[n]! - from[n]!) * k;
      return s as S;
    });
    this.running = [];
    for (const p of parts) {
      if (!p.el) continue;
      put(p.el, p.look(to));
      this.running.push(
        p.el.animate(
          shapes.map((s) => p.look(s)),
          { duration: end * 1000, easing: 'linear' },
        ),
      );
    }
    for (const a of old) a.cancel();
    const mine = (this.clock = this.running[0] ?? null);
    if (!mine) return true;
    try {
      await mine.finished;
    } catch {
      return false;
    }
    if (this.clock !== mine) return false;
    this.clock = null;
    this.running = [];
    return true;
  }
  end() {
    this.stop();
  }
}
function put(el: Element, look: Record<string, string | number>) {
  for (const n in look)
    (el as HTMLElement).style[n as 'opacity'] = String(look[n]);
}

/** Where along a movement something else should have finished: 0 before `from`, 1 after `to`. */
export const part = (k: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (k - from) / (to - from)));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export const fadeIn = (el: Element, ms = 180) =>
  el.animate({ opacity: [0, 1] }, { duration: ms, easing: 'ease-out' });

const RESPONSE = 0.36;
type Spot = { top: number; d: number; curve: Curve; run: Animation | null };

/**
 * When the page around something changes, whatever stayed travels to its new place instead of jumping there.
 * Positions are read once after the change. Nothing is read or laid out while it moves.
 */
export function useGlide(
  root: RefObject<HTMLElement | null>,
  /** Attribute naming each thing, e.g. `data-glide="row:1"`. */
  name: string,
  still: boolean,
  when: readonly unknown[],
  /** Drawn behind everything and as tall as the root: it keeps its lower edge company. */
  ground?: RefObject<HTMLElement | null>,
  /** How quick, asked for at the moment something moves. */
  pace?: () => number,
) {
  const spots = useRef(new Map<string, Spot>());
  const tall = useRef(0);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) {
      spots.current.clear();
      return;
    }
    const old = spots.current;
    const next = new Map<string, Spot>();
    const response = pace?.() ?? RESPONSE;
    const things = [...el.querySelectorAll<HTMLElement>(`[${name}]`)];
    /* Offsets ignore transforms, so a glide still under way does not disturb the measuring. */
    const tops = things.map((x) => {
      let y = 0;
      for (
        let p: HTMLElement | null = x;
        p && p !== el;
        p = p.offsetParent as HTMLElement | null
      )
        y += p.offsetTop;
      return y;
    });
    const height = el.offsetHeight;
    const box = el.getBoundingClientRect().top;
    const seen = (y: number) => box + y > -120 && box + y < innerHeight + 120;
    things.forEach((x, i) => {
      const id = x.getAttribute(name)!;
      const top = tops[i]!;
      const was = old.get(id);
      const spot: Spot = { top, d: 0, curve: spring(response), run: null };
      next.set(id, spot);
      if (!old.size || still) return;
      if (!was) {
        if (seen(top)) fadeIn(x, 220);
        return;
      }
      const t = was.run ? Number(was.run.currentTime ?? 0) / 1000 : 0;
      const moving = was.run?.playState === 'running';
      const at = was.top + (moving ? was.d * (1 - was.curve.at(t)) : 0);
      const d = at - top;
      if (Math.abs(d) < 1 || !(seen(at) || seen(top))) return;
      const v = moving ? -was.d * was.curve.speed(t) : 0;
      spot.d = d;
      spot.curve = spring(response, Math.max(-14, Math.min(14, -v / d)));
      const end = lasts(spot.curve, Math.abs(d));
      const n = Math.min(40, Math.ceil(end * 60));
      was.run?.cancel();
      spot.run = x.animate(
        {
          transform: Array.from(
            { length: n + 1 },
            (_, s) =>
              `translateY(${s === n ? 0 : d * (1 - spot.curve.at((end * s) / n))}px)`,
          ),
        },
        { duration: end * 1000, easing: 'linear' },
      );
    });
    const g = ground?.current;
    if (g && old.size && !still && Math.abs(tall.current - height) > 1) {
      const c = spring(response);
      const end = lasts(c, Math.abs(tall.current - height));
      const n = Math.min(40, Math.ceil(end * 60));
      g.getAnimations().forEach((a) => a.cancel());
      g.animate(
        {
          transform: Array.from(
            { length: n + 1 },
            (_, s) =>
              `scaleY(${s === n ? 1 : mix(tall.current / height, 1, c.at((end * s) / n))})`,
          ),
        },
        { duration: end * 1000, easing: 'linear' },
      );
    }
    tall.current = height;
    spots.current = next;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller says which changes move things
  }, [...when, still]);
}

/** Route page keys to the inner scroller when focus is on the sheet chrome.
 * The root :modal rule locks the document for the entire dialog stack. */
export function useScrollKeys(dialog: RefObject<HTMLDialogElement | null>) {
  useLayoutEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const keys = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.isComposing
      )
        return;
      const el = e.target as HTMLElement;
      if (!/^(Page|Home|End|Arrow(Up|Down)$| $)/.test(e.key)) return;
      if (el.matches('input, select, textarea, button, a, [role=radio]'))
        if (!/^Page/.test(e.key)) return;
      const s = d.querySelector('.ln-scroll');
      if (s && s.scrollHeight > s.clientHeight + 1) {
        const by = /Up$/.test(e.key) ? -1 : 1;
        if (e.key === 'Home') s.scrollTo({ top: 0 });
        else if (e.key === 'End') s.scrollTo({ top: s.scrollHeight });
        else
          s.scrollBy({
            top: by * (/^Arrow/.test(e.key) ? 60 : s.clientHeight * 0.85),
          });
      }
      e.preventDefault();
    };
    d.addEventListener('keydown', keys);
    return () => {
      d.removeEventListener('keydown', keys);
    };
  }, [dialog]);
}
