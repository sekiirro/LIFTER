'use client';

/**
 * Every day on one line, oldest on the left in both languages. What came in is solid, what is still to come is only drawn.
 *
 * Pointing at a day changes one thing: the sentence above the line, which always has the same room. Nothing else on the page
 * answers a passing hand, so nothing can move under it. Pressing a day goes there.
 */
import { useRef, useState, type ReactNode } from 'react';
import { useFin } from './store';

export type Bar = {
  id: string;
  /** 0 to 1. */ h: number;
  kind: 'in' | 'due' | 'back' | 'none';
  now?: boolean;
  /** Something that was due on this day is late. */ late?: boolean;
};
export type Mark = { i: number; text: string; now?: boolean };

export function DayLine({
  bars,
  marks,
  at,
  onAt,
  last,
  label,
  read,
  say,
  back,
  drag,
}: {
  bars: Bar[];
  marks: Mark[];
  /** The day the page stands on. */ at: number;
  /** Null gives today back. */ onAt: (i: number | null) => void;
  /** Days after this one cannot be chosen. */ last?: number;
  label: string;
  /** What is said about a day. */ read: (i: number) => {
    day: ReactNode;
    text: ReactNode;
  };
  /** The same for somebody who cannot see it. */ say: (i: number) => string;
  /** The way back, once another day was chosen. */ back?: string | null;
  /** The page follows while a hand is dragging. */ drag?: boolean;
}) {
  const { rtl } = useFin(),
    box = useRef<HTMLDivElement>(null),
    held = useRef(false),
    [over, setOver] = useState<number | null>(null),
    end = last ?? bars.length - 1,
    i = Math.min(over ?? at, bars.length - 1),
    now = read(i);
  const to = (x: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(end, Math.floor(((x - r.left) / r.width) * bars.length)),
    );
  };
  return (
    <div className="dl" data-over={over !== null || undefined}>
      <p className="dl-read" dir={rtl ? 'rtl' : 'ltr'}>
        <b>{now.day}</b>
        <span>{now.text}</span>
        {back ? (
          <button type="button" onClick={() => onAt(null)}>
            {back}
          </button>
        ) : null}
      </p>
      <div
        ref={box}
        className="dl-days"
        dir="ltr"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={end + 1}
        aria-valuenow={at + 1}
        aria-valuetext={say(at)}
        onPointerDown={(e) => {
          if (e.button) return;
          held.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const d = to(e.clientX);
          setOver(d);
          if (drag) onAt(d);
        }}
        onPointerMove={(e) => {
          const d = to(e.clientX);
          if (d !== over && (held.current || e.pointerType === 'mouse')) {
            setOver(d);
            if (held.current && drag) onAt(d);
          }
        }}
        onPointerUp={(e) => {
          if (!held.current) return;
          held.current = false;
          onAt(to(e.clientX));
          if (e.pointerType !== 'mouse') setOver(null);
        }}
        onPointerCancel={() => {
          held.current = false;
          setOver(null);
        }}
        onPointerLeave={() => {
          if (!held.current) setOver(null);
        }}
        onKeyDown={(e) => {
          const by =
              e.key === 'ArrowRight' || e.key === 'ArrowUp'
                ? 1
                : e.key === 'ArrowLeft' || e.key === 'ArrowDown'
                  ? -1
                  : 0,
            go =
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? end
                  : by
                    ? Math.max(0, Math.min(end, at + by))
                    : null;
          if (e.key === 'Escape' && back) {
            e.preventDefault();
            e.stopPropagation();
            onAt(null);
          }
          if (go === null) return;
          e.preventDefault();
          e.stopPropagation();
          setOver(null);
          onAt(go);
        }}
      >
        {bars.map((b, n) => (
          <i
            key={b.id}
            data-k={b.kind}
            data-now={b.now || undefined}
            data-at={(back && n === at) || undefined}
            data-over={n === over || undefined}
            style={{ '--h': b.h } as React.CSSProperties}
          >
            {b.late ? <u /> : null}
          </i>
        ))}
      </div>
      <div className="dl-marks" dir="ltr" aria-hidden>
        {marks.map((m) => (
          <span
            key={m.i}
            data-now={m.now || undefined}
            data-end={m.i === bars.length - 1 || undefined}
            data-start={m.i === 0 || undefined}
            /* Today stands so close to the end that both can't be read on a phone. */ data-tight={
              (m.i === bars.length - 1 &&
                !m.now &&
                marks.some((q) => q.now && (m.i - q.i) / bars.length < 0.24)) ||
              undefined
            }
            style={{ left: `${((m.i + 0.5) / bars.length) * 100}%` }}
          >
            {m.text}
          </span>
        ))}
      </div>
    </div>
  );
}
