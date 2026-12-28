'use client';

/** The few pieces every part of the page uses. */
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { contrastRatio, parseHex, type Hex } from '../../../lib/design/color';
import type { Mark } from '../../../lib/platform-owner/directory';

export const css = (v: Record<`--${string}`, string | number | undefined>) =>
  v as CSSProperties;
export const still = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The same without one of its parts. */
export const without = <T extends object, K extends PropertyKey>(
  from: T,
  key: K,
) =>
  Object.fromEntries(Object.entries(from).filter(([k]) => k !== key)) as Omit<
    T,
    K
  >;
/** Also where the browser gives no ready one, as on a phone that reaches a test server by its address. */
export const newId = () => {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 15) | 64;
  b[8] = (b[8]! & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/* ---------------------------------------------------------------- logo */

const LIFTER_BLUE = '#0071E3';
/** White reads on most brands; the few it does not read on get dark ink. */
function inkOn(colour: string | null) {
  const c = parseHex(colour ?? LIFTER_BLUE) ?? (LIFTER_BLUE as Hex);
  return contrastRatio('#FFFFFF', c) >= 4 ? 'light' : 'dark';
}
const letters =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter()
    : null;
const first = (s: string) =>
  letters
    ? ([...letters.segment(s)][0]?.segment ?? '')
    : (Array.from(s)[0] ?? '');
export function initials(name: string) {
  const words = name
    .trim()
    .split(/\s+/)
    .map((x) => x.replace(/[^\p{L}\p{M}\p{N}]/gu, ''))
    .filter(Boolean);
  if (!words.length) return '';
  /* Arabic letters join up, so two of them side by side read as a word. One is enough. */
  if (/[\u0600-\u06ff]/.test(words[0]!))
    return first(words[0]!.replace(/^ال(?=.)/, ''));
  return words.slice(0, 2).map(first).join('').toUpperCase();
}
export function Logo({
  name,
  mark,
  size,
}: {
  name: string;
  mark: Pick<Mark, 'colour' | 'corners' | 'logo'>;
  size: number;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const two = initials(name);
  const picture = mark.logo && broken !== mark.logo ? mark.logo : null;
  return (
    <span
      className="wx-logo"
      data-corners={mark.corners}
      data-picture={picture ? '' : undefined}
      data-ink={inkOn(mark.colour)}
      style={css({ '--z': `${size}px`, '--c': mark.colour ?? LIFTER_BLUE })}
      aria-hidden
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private picture behind the session, or one that was just chosen
        <img
          src={picture}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setBroken(picture)}
        />
      ) : (
        <b lang={/[\u0600-\u06ff]/.test(two) ? 'ar' : 'en'}>{two || '·'}</b>
      )}
    </span>
  );
}

/* ------------------------------------------------------------- choices */

export type Option<T extends string> = {
  key: T;
  text: string;
  glyph?: ReactNode;
};
/** One choice out of a few: a window slides over a second copy of the words, and the edge that leads moves first. */
export function Seg<T extends string>({
  label,
  options,
  value,
  onChange,
  calm,
}: {
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (v: T) => void;
  calm?: boolean;
}) {
  const row = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const was = useRef<number | null>(null);
  const at = options.findIndex((o) => o.key === value);
  useLayoutEffect(() => {
    const box = row.current!;
    const lid = top.current!;
    const place = () => {
      const el = box.children[at] as HTMLElement | undefined;
      if (!el) return;
      lid.style.setProperty('--wx-l', `${el.offsetLeft}px`);
      lid.style.setProperty(
        '--wx-r',
        `${box.offsetWidth - el.offsetLeft - el.offsetWidth}px`,
      );
    };
    const left = (box.children[at] as HTMLElement | undefined)?.offsetLeft ?? 0;
    lid.dataset.way = left >= (was.current ?? left) ? 'right' : 'left';
    was.current = left;
    place();
    const id = requestAnimationFrame(() => (lid.dataset.live = ''));
    const see = new ResizeObserver(place);
    see.observe(box);
    return () => {
      cancelAnimationFrame(id);
      see.disconnect();
    };
  }, [at, options]);
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const by = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: -1, ArrowRight: 1 }[
      e.key
    ];
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    const flip =
      /Left|Right/.test(e.key) &&
      getComputedStyle(e.currentTarget).direction === 'rtl';
    const n = options.length;
    const to = (Math.max(0, at) + (flip ? -by : by) + n) % n;
    onChange(options[to]!.key);
    (row.current!.children[to] as HTMLElement).focus();
  };
  const face = (o: Option<T>) => (
    <Fragment>
      {o.glyph}
      <span>{o.text}</span>
    </Fragment>
  );
  return (
    <div className="wx-seg" data-calm={calm || undefined}>
      <div
        ref={row}
        role="radiogroup"
        aria-label={label}
        className="wx-seg-row"
        onKeyDown={onKeyDown}
      >
        {options.map((o, i) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={i === at}
            tabIndex={i === Math.max(0, at) ? 0 : -1}
            onClick={() => onChange(o.key)}
          >
            {face(o)}
          </button>
        ))}
      </div>
      <div className="wx-seg-lift" aria-hidden>
        <div ref={top} className="wx-seg-row wx-seg-top">
          {options.map((o) => (
            <span key={o.key}>{face(o)}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- hooks */

/** Closes on Escape, from wherever the keyboard is. What opened last closes first, and only that. */
const layers: { current: () => void }[] = [];
const onKey = (e: globalThis.KeyboardEvent) => {
  if (
    e.key !== 'Escape' ||
    e.defaultPrevented ||
    !layers.length ||
    document.querySelector('dialog[open], [aria-modal="true"]')
  )
    return;
  e.preventDefault();
  layers.at(-1)!.current();
};
export function useEscape(on: boolean, close: () => void) {
  const last = useRef(close);
  useEffect(() => {
    last.current = close;
  });
  useEffect(() => {
    if (!on) return;
    if (!layers.length) window.addEventListener('keydown', onKey);
    layers.push(last);
    return () => {
      layers.splice(layers.indexOf(last), 1);
      if (!layers.length) window.removeEventListener('keydown', onKey);
    };
  }, [on]);
}
export function useWide(el: RefObject<HTMLElement | null>) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const see = () => setW(el.current!.clientWidth);
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el.current!);
    return () => ro.disconnect();
  }, [el]);
  return w;
}
