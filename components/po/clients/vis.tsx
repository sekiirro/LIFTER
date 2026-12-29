'use client';
/** What every section draws with: one curve, one rolling number, one face. */
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from 'react';
import { useDeckContext } from '../deck/context';
import { pageKeyAllowed } from '../deck/pageKeys';
import { Peep } from '../people/Peep';
import type { Look } from '../../../lib/platform-owner/look';
import { at, between, type Reading } from './model';

export const DAY = 86_400_000;
export const SPRING = { type: 'spring', bounce: 0, duration: 0.5 } as const;
export const SNAP = { type: 'spring', bounce: 0.12, duration: 0.35 } as const;
export const OUT = [0.23, 1, 0.32, 1] as const;

/** The width it really has, so strokes and circles stay true at every size. */
export function useWide<T extends HTMLElement>(
  first = 1000,
): [RefObject<T | null>, number] {
  const ref = useRef<T>(null),
    [w, set] = useState(first);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const o = new ResizeObserver(([e]) =>
      set(Math.max(1, Math.round(e!.contentRect.width))),
    );
    set(ref.current.clientWidth || first);
    o.observe(ref.current);
    return () => o.disconnect();
  }, [first]);
  return [ref, w];
}

const phone = '(max-width: 767px)';
/** The same line where the styles change to one column. */
export const usePhone = () =>
  useSyncExternalStore(
    (f) => {
      const m = matchMedia(phone);
      m.addEventListener('change', f);
      return () => m.removeEventListener('change', f);
    },
    () => matchMedia(phone).matches,
    () => false,
  );

/** True once a third of it was on the screen, and from then on. A drawing below the fold waits for its reader. */
export function useSeen<T extends HTMLElement>(): [
  RefObject<T | null>,
  boolean,
] {
  const ref = useRef<T>(null),
    [seen, set] = useState(false);
  useEffect(() => {
    if (!ref.current || seen) return;
    const el = ref.current,
      o = new IntersectionObserver(
        ([e]) => {
          if (
            e!.isIntersecting &&
            e!.intersectionRect.height >=
              Math.min(el.offsetHeight, innerHeight) * 0.3
          )
            set(true);
        },
        { threshold: [0, 0.1, 0.2, 0.3, 0.5, 1] },
      );
    o.observe(el);
    return () => o.disconnect();
  }, [seen]);
  return [ref, seen];
}

export type P = { x: number; y: number };
/** Bends between readings and never past one: no peak appears that nobody measured. (Fritsch–Carlson) */
export function curve(p: P[]): string {
  if (!p.length) return '';
  if (p.length === 1) return `M${p[0]!.x} ${p[0]!.y}`;
  const n = p.length,
    d: number[] = [],
    m: number[] = [];
  for (let i = 0; i < n - 1; i++)
    d.push((p[i + 1]!.y - p[i]!.y) / (p[i + 1]!.x - p[i]!.x || 1));
  m.push(d[0]!);
  for (let i = 1; i < n - 1; i++)
    m.push(
      d[i - 1]! * d[i]! <= 0
        ? 0
        : (2 * d[i - 1]! * d[i]!) / (d[i - 1]! + d[i]!),
    );
  m.push(d[n - 2]!);
  let s = `M${p[0]!.x.toFixed(1)} ${p[0]!.y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (p[i + 1]!.x - p[i]!.x) / 3;
    s += `C${(p[i]!.x + h).toFixed(1)} ${(p[i]!.y + m[i]! * h).toFixed(1)} ${(p[i + 1]!.x - h).toFixed(1)} ${(p[i + 1]!.y - m[i + 1]! * h).toFixed(1)} ${p[i + 1]!.x.toFixed(1)} ${p[i + 1]!.y.toFixed(1)}`;
  }
  return s;
}
/** A line breaks where the wait was more than twice the usual one for this measurement: nobody knows what happened between. */
export function runs(points: Reading[], all: Reading[] = points): Reading[][] {
  const waits = all
      .slice(1)
      .map((p, i) => between(all[i]!.on, p.on))
      .sort((a, b) => a - b),
    FAR = Math.max(
      35,
      Math.min(60, 2.1 * (waits[Math.floor(waits.length / 2)] ?? 0)),
    );
  const out: Reading[][] = [];
  for (const p of points) {
    const last = out[out.length - 1],
      q = last?.[last.length - 1];
    if (q && between(q.on, p.on) <= FAR) last!.push(p);
    else out.push([p]);
  }
  return out;
}
export const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const near = (points: Reading[], d: string) =>
  points.reduce<Reading | null>(
    (b, p) =>
      !b || Math.abs(at(p.on) - at(d)) < Math.abs(at(b.on) - at(d)) ? p : b,
    null,
  );
export const round = (v: number) => Math.round(v * 100) / 100;

/** A number whose changed digits are replaced in front of you, and that stands still when the page opens. */
export const Roll = memo(function Roll({ text }: { text: string }) {
  const [first] = useState(text),
    [moved, setMoved] = useState(false);
  if (!moved && text !== first) setMoved(true);
  const chars = [...text],
    n = chars.length;
  return (
    <span className="roll" dir="ltr" data-moved={moved || undefined}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {chars.map((c, i) => (
          <span className="roll-d" key={`${n - i}${c}`}>
            {c}
          </span>
        ))}
      </span>
    </span>
  );
});

const NOBODY: Look = {
  head: 'Short 1',
  face: 'Calm',
  body: 'Tee 1',
  skin: 2,
  hair: 4,
  wear: 1,
  ground: 1,
};
/** A member of the team, as they are drawn in Team. Somebody without a drawing keeps their first letters. */
export const Face = memo(function Face({
  who,
  size,
  className = '',
}: {
  who: { name: string; look: Look | null } | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`face ${className}`}
      data-paint="colour"
      data-letters={who && !who.look ? '' : undefined}
      style={size ? ({ '--w': `${size}px` } as CSSProperties) : undefined}
      aria-hidden
    >
      {who?.look ? (
        <Peep f={who.look} />
      ) : who ? (
        <b>
          {who.name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => [...w][0])
            .join('\u200c')}
        </b>
      ) : (
        <Peep f={NOBODY} tone="flat" />
      )}
    </span>
  );
});

/** Drag a strip with the mouse; fingers and wheels already know how. */
export function useDrag(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let from = 0,
      left = 0,
      on = false,
      moved = false,
      v = 0,
      last = 0,
      raf = 0;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button) return;
      on = true;
      moved = false;
      from = last = e.clientX;
      left = el.scrollLeft;
      v = 0;
      cancelAnimationFrame(raf);
    };
    const move = (e: PointerEvent) => {
      if (!on) return;
      if (!moved && Math.abs(e.clientX - from) < 5) return;
      if (!moved) {
        moved = true;
        el.dataset.drag = '';
        el.style.scrollSnapType = 'none';
      }
      v = 0.7 * v + 0.3 * (e.clientX - last);
      last = e.clientX;
      el.scrollLeft = left - (e.clientX - from);
    };
    const up = () => {
      if (!on) return;
      on = false;
      if (!moved) return;
      delete el.dataset.drag;
      const glide = () => {
        v *= 0.94;
        el.scrollLeft -= v;
        if (Math.abs(v) > 0.4) raf = requestAnimationFrame(glide);
        else el.style.scrollSnapType = '';
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches)
        el.style.scrollSnapType = '';
      else raf = requestAnimationFrame(glide);
    };
    const click = (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    el.addEventListener('click', click, true);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      el.removeEventListener('click', click, true);
    };
  }, [ref]);
}

/** True when the keyboard event is part of an IME composition session. */
export function isImeKey(
  e: Pick<KeyboardEvent, 'isComposing' | 'key' | 'keyCode'>,
): boolean {
  return e.isComposing || e.key === 'Process' || e.keyCode === 229;
}

const INTERACTIVE =
  'a[href], button, summary, input, textarea, select, [contenteditable], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], [role="slider"], [role="combobox"], [role="textbox"], [role="searchbox"], [role="spinbutton"], [tabindex]:not([tabindex="-1"])';

function isInteractive(el: EventTarget | null): boolean {
  return el instanceof Element && Boolean(el.closest(INTERACTIVE));
}

/** One letter, wherever it sits on an Arabic or English keyboard. Never while typing, never under a dialog or a menu. */
export function useKeys(map: {
  [code: string]: (() => boolean | void) | undefined;
}) {
  const deck = useDeckContext();
  const now = useRef(map),
    deckRef = useRef(deck);
  useEffect(() => {
    now.current = map;
    deckRef.current = deck;
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!pageKeyAllowed(e)) return;
      const d = deckRef.current;
      if (d) {
        if (!d.single || d.hinting) return;
      } else {
        try {
          if (localStorage.getItem('clients:keys') === 'off') return;
        } catch {
          /* Storage blocked: leave shortcuts enabled. */
        }
      }
      if (
        e.code === 'Enter' &&
        (isInteractive(e.target) || isInteractive(document.activeElement))
      )
        return;
      const f =
        now.current[(e.shiftKey ? 'S+' : '') + e.code] ??
        (e.key === '?' || e.key === '؟' ? now.current['?'] : undefined);
      if (f && f() !== false) e.preventDefault();
    };
    /* Before the shell hears it: `?` and `H` open one list with its keys and ours. */
    window.addEventListener('keydown', on, true);
    return () => window.removeEventListener('keydown', on, true);
  }, []);
}
