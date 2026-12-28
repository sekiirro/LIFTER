'use client';

/* Drawing the box around what changed, on the picture itself. A hand draws it; the arrow keys move it and, with Shift,
   change its size. It never changes the picture. */
import { X } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { asLift, type Lift } from '../../releases/message/lift';
import type { Lang } from '../../../lib/releases/model';
import { deskCopy } from './copy';

const pc = (n: number) => `${(n * 100).toFixed(2)}%`;
export function Aim({
  value,
  onChange,
  onBusy,
  lang,
  over,
}: {
  value?: Lift;
  onChange: (l: Lift | undefined) => void;
  onBusy?: (on: boolean) => void;
  lang: Lang;
  /** On the picture in the update itself: it needs no picture of its own. */ over?: boolean;
}) {
  const c = deskCopy(lang);
  const from = useRef<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<Lift | null>(null);
  const at = (e: PointerEvent<HTMLElement>) => {
    // Within the element itself, so it also holds while the picture is turned.
    const el = e.currentTarget;
    if (e.target === el)
      return {
        x: e.nativeEvent.offsetX / el.offsetWidth,
        y: e.nativeEvent.offsetY / el.offsetHeight,
      };
    const r = el.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) / r.width,
      y: (e.clientY - r.top) / r.height,
    };
  };
  const stop = (keep: boolean) => {
    from.current = null;
    if (keep && box) onChange(box);
    setBox(null);
    onBusy?.(false);
  };
  const keys = (e: KeyboardEvent) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && value) {
      e.preventDefault();
      return onChange(undefined);
    }
    const d = {
      ArrowLeft: [-0.02, 0],
      ArrowRight: [0.02, 0],
      ArrowUp: [0, -0.02],
      ArrowDown: [0, 0.02],
    }[e.key];
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    const v = value ?? { x: 0.3, y: 0.35, w: 0.4, h: 0.2 };
    const [dx, dy] = d as [number, number];
    const next = e.shiftKey
      ? {
          ...v,
          w: Math.min(1 - v.x, Math.max(0.08, v.w + dx)),
          h: Math.min(1 - v.y, Math.max(0.04, v.h + dy)),
        }
      : {
          ...v,
          x: Math.min(1 - v.w, Math.max(0, v.x + dx)),
          y: Math.min(1 - v.h, Math.max(0, v.y + dy)),
        };
    onChange(next);
  };
  const shown = box ?? (over ? null : value);
  return (
    <>
      <div
        className="rd-draw"
        data-over={over || undefined}
        data-drawing={box ? '' : undefined}
        data-draw=""
        {...(over
          ? // Only for the hand: with keys the same is done in the picture's settings.
            { 'aria-hidden': true }
          : {
              role: 'slider',
              tabIndex: 0,
              'aria-label': c.draw,
              'aria-describedby': 'rd-draw-how',
              'aria-valuemin': 0,
              'aria-valuemax': 100,
              'aria-valuenow': Math.round((value?.x ?? 0) * 100),
              'aria-valuetext': value
                ? `${pc(value.x)}, ${pc(value.y)}, ${pc(value.w)} × ${pc(value.h)}`
                : c.drawNone,
            })}
        onPointerDown={(e) => {
          // With a finger the picture is chosen first; until then a finger moves the page or the apps.
          if (
            e.button !== 0 ||
            (over &&
              e.pointerType !== 'mouse' &&
              !e.currentTarget.closest('[data-on]'))
          )
            return;
          e.currentTarget.setPointerCapture(e.pointerId);
          from.current = at(e);
        }}
        onPointerMove={(e) => {
          if (!from.current) return;
          const p = at(e);
          const next = asLift(from.current.x, from.current.y, p.x, p.y);
          if (next && !box) onBusy?.(true);
          if (next) setBox(next);
        }}
        onPointerUp={() => stop(true)}
        onPointerCancel={() => stop(false)}
        onKeyDown={over ? undefined : keys}
      >
        {shown ? (
          <i
            aria-hidden
            style={{
              left: pc(shown.x),
              top: pc(shown.y),
              inlineSize: pc(shown.w),
              blockSize: pc(shown.h),
            }}
          />
        ) : null}
        {over && !box ? (
          <span className="rd-draw-say" aria-hidden>
            {value ? c.drawAgain : c.draw}
          </span>
        ) : null}
      </div>
      {over && value && !box ? (
        <button
          type="button"
          className="rd-draw-x"
          aria-label={c.drawOff}
          title={c.drawOff}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onChange(undefined);
          }}
        >
          <X size={15} aria-hidden />
        </button>
      ) : null}
    </>
  );
}
