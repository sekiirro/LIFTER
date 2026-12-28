'use client';

/* A picture in an update. It arrives whole; then the part that changed rises out of it on the light, large enough to
   read. A press puts it back and shows the picture as it is. Without such a part the whole picture stands there. */
import { Maximize2, Minimize2 } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { Block } from '../../../lib/platform-owner/releases';
import type { Lang } from '../../../lib/releases/model';
import { beam, rise, type Lift } from './lift';

export type Shown = Extract<Block, { type: 'image' }> & { lift?: Lift };
type Shape = 'wide' | 'tall' | 'small';
/** While writing: somebody draws the box on the picture itself. `busy` puts the raised part back for that time. */
export const AimAs = createContext<
  ((block: Shown, busy: (on: boolean) => void) => ReactNode) | null
>(null);

function useShape(src: string) {
  const [is, set] = useState<{
    src: string;
    shape: Shape;
    ratio: number;
  } | null>(null);
  const read = (el: HTMLImageElement | null) => {
    if (!el?.complete || !el.naturalWidth || is?.src === src) return;
    const ratio = el.naturalWidth / el.naturalHeight;
    set({
      src,
      ratio,
      shape:
        el.naturalWidth < 420 && ratio > 0.8
          ? 'small'
          : ratio < 0.95
            ? 'tall'
            : 'wide',
    });
  };
  return [is?.src === src ? is : null, read] as const;
}
const pc = (n: number) => `${(n * 100).toFixed(3)}%`;

/** The raised part with its light; also used on covers. */
export function Raised({
  src,
  lift,
  ratio,
  up,
  press,
  flat,
}: {
  src: string;
  lift: Lift;
  ratio: number;
  up: boolean;
  press?: { label: string; on: () => void };
  /** Only a picture, for a place that is a button itself. */ flat?: boolean;
}) {
  const r = rise(lift, ratio);
  const from = r.above ? 1 : 0;
  const piece = (
    // eslint-disable-next-line @next/next/no-img-element -- the same picture, a part of it
    <img
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      style={{
        inlineSize: pc(1 / lift.w),
        blockSize: pc(1 / lift.h),
        left: pc(-lift.x / lift.w),
        top: pc(-lift.y / lift.h),
      }}
    />
  );
  const place = {
    left: pc(r.x),
    top: pc(r.y),
    inlineSize: pc(r.w),
    blockSize: pc(r.h),
    '--tx': pc((lift.x - r.x) / r.w),
    '--ty': pc((lift.y - r.y) / r.h),
    '--s': 1 / r.s,
  } as CSSProperties;
  return (
    <>
      <svg
        className="ms-beam"
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        aria-hidden
        data-up={up || undefined}
      >
        <defs>
          <linearGradient
            id={`bm${from}`}
            x1="0"
            x2="0"
            y1={from}
            y2={1 - from}
          >
            <stop stopColor="#3ea3e1" stopOpacity=".95" />
            <stop offset="1" stopColor="#d8f5f3" stopOpacity=".78" />
          </linearGradient>
        </defs>
        <polygon
          points={beam(lift, r)
            .map((p) => p.join(','))
            .join(' ')}
          fill={`url(#bm${from})`}
        />
      </svg>
      {!flat ? (
        // The same element before and after it comes to life, so the picture is not read again.
        <button
          type="button"
          className="ms-up"
          data-up={up || undefined}
          style={place}
          tabIndex={press ? 0 : -1}
          aria-hidden={press ? undefined : true}
          aria-label={press?.label}
          title={press?.label}
          onClick={press?.on}
        >
          {piece}
        </button>
      ) : (
        <span
          className="ms-up"
          data-up={up || undefined}
          style={place}
          aria-hidden
        >
          {piece}
        </span>
      )}
    </>
  );
}

export function Shot({
  block,
  lang,
  still,
  whole,
  onWhole,
  words,
}: {
  block: Shown;
  lang: Lang;
  still?: boolean;
  whole: boolean;
  onWhole?: (o: boolean) => void;
  words: { near: string; whole: string };
}) {
  const reduced = useReducedMotion();
  const aim = useContext(AimAs);
  const [shape, read] = useShape(block.src);
  const [near, setNear] = useState(Boolean(still));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (still || !shape) return;
    const t = window.setTimeout(() => setNear(true), reduced ? 0 : 520);
    return () => window.clearTimeout(t);
  }, [still, shape, reduced]);
  const lift = shape && shape.shape !== 'small' ? block.lift : undefined;
  const up = Boolean(lift) && near && !whole && !busy;
  return (
    <div
      className="ms-shot"
      data-shape={shape?.shape ?? 'wide'}
      data-ready={shape ? '' : undefined}
      data-up={up || undefined}
      style={{ '--ratio': shape?.ratio ?? 1.6 } as CSSProperties}
    >
      <div className="ms-sheet">
        {/* eslint-disable-next-line @next/next/no-img-element -- the author's own picture, of unknown size */}
        <img
          ref={read}
          onLoad={(e) => read(e.currentTarget)}
          src={block.src}
          alt={block.alt[lang] || block.alt.en}
          draggable={false}
          decoding="async"
        />
        {lift ? (
          <i
            className="ms-slot"
            data-above={rise(lift, shape!.ratio).above || undefined}
            aria-hidden
            style={{
              left: pc(lift.x),
              top: pc(lift.y),
              inlineSize: pc(lift.w),
              blockSize: pc(lift.h),
            }}
          />
        ) : null}
      </div>
      {lift && shape ? (
        <Raised
          src={block.src}
          lift={lift}
          ratio={shape.ratio}
          up={up}
          press={
            onWhole
              ? { label: words.whole, on: () => onWhole(true) }
              : undefined
          }
        />
      ) : null}
      {aim && shape && shape.shape !== 'small' ? aim(block, setBusy) : null}
      {onWhole && shape?.shape !== 'small' && (whole || !lift) ? (
        <button
          type="button"
          className="ms-eye"
          aria-pressed={whole}
          aria-label={whole ? words.near : words.whole}
          title={whole ? words.near : words.whole}
          onClick={() => onWhole(!whole)}
        >
          {whole ? (
            <Minimize2 size={17} aria-hidden />
          ) : (
            <Maximize2 size={17} aria-hidden />
          )}
        </button>
      ) : null}
    </div>
  );
}
