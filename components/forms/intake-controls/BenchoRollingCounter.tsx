'use client';

/**
 * Adapted from Bencho Rolling Counter (https://bencho.dev/licence) — MIT License, Copyright (c) Bencho (holder per upstream attribution; verify). See THIRD_PARTY_NOTICES.md.
 * Supplied verbatim by PO.
 * Archived verbatim: components/vendor/bencho__rolling-counter/upstream/po-supplied-source.txt
 *
 * LIFTER adaptations for B04 current weight:
 *   - Supports decimal weight (schema min/max/step, unit badge)
 *   - Preserves per-column spring with stagger + blur smear, press-and-hold repeat,
 *     and vertical drag + fling gestures
 *   - Adds optional wheel step ONLY when focused/hovered without hijacking page scroll
 *     (only horizontal/Shift or when pointer is actively pressed/focused)
 *   - Adds click/tap/keyboard direct decimal editing (Enter/blur commits, Escape cancels)
 *   - Supports localized Arabic-Indic digits via normalizeLocalizedNumberInput
 *   - Never silently initializes an unanswered value
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Locale } from '../../../lib/design/preferences';
import { normalizeLocalizedNumberInput } from '../../../lib/forms/client-answer-state';
import styles from './ExactSources.module.css';

/* ══ Rolling counter ══════════════════════════════════════
   A number between a minus and a plus. Every digit is a strip
   of 0–9 behind a window, and changing the number rolls the
   strips to their new digits like an odometer.

   ── EACH COLUMN COUNTS, IT DOES NOT SHOW ───────────────
   A column's target is not its digit but the number of whole
   tens, hundreds… in the value: 1284 is 1284 for the ones
   column, 128 for the tens, 12 for the hundreds. So 9 → 10 is
   the ones column moving FORWARD one more step (9 → 0) and the
   tens moving forward one — never a strip running back down
   through eight digits to reach zero. The strip is 0–9 and a
   second 0, and where it sits is the count taken round ten.

   ── ONE SPRING PER COLUMN, AND THEY GO IN TURN ─────────
   A change reaches the ones first and each column to the left
   a little later — Stagger — so a carry reads as a carry,
   rippling up the number, rather than the whole row jumping.

   ── THREE WAYS TO CHANGE IT ────────────────────────────
   Press a button for one step; hold it and it repeats, faster
   and in bigger steps the longer you hold. Or take the number
   itself and drag it up or down, a step every few pixels; let
   go while it is moving and it keeps rolling and runs down. */

/* ── inlined from lab/spring ──────────────────────── */
/* ── one spring, for everything that settles ───────────────
   Frames, not milliseconds. `dt` is expressed in sixtieths of
   a second and the damping is RAISED to it rather than
   multiplied by it, so a dropped frame decays the same amount
   of energy as the two frames it replaced.

   The loop parks itself the moment the value has settled. */

/* The pair is chosen by DAMPING RATIO and then written back
   as stiffness and decay:
     zeta = -ln(d) / (2 * sqrt(k))
     0   → zeta ~0.85, heavy, arrives without a ring
     50  → zeta ~0.41, near where Humidity and Brightness sit
     100 → zeta ~0.20, lively, two visible rebounds */
const springOf = (tune: number) => ({
  /* stiffness: how hard it is pulled toward the target */
  k: 0.08 + (tune / 100) * 0.16,
  /* decay, per frame: how much of the velocity survives */
  d: 0.62 + (tune / 100) * 0.2,
});

/* Read once, the way the wheel and the pill nav do. */
const stillness = () =>
  typeof window !== 'undefined' &&
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/* the window a digit is seen through, and the type in it */
const CELL = 46;
/* a step of drag, px */
const PX = 12;
/* the slab's inset round the buttons */
const PAD = 5;
/* the buttons are upright keys the full height of the inside of
   the box, the same height as the window the digits roll in, so
   every edge of the box is the same 5px from something */
const BTN = CELL;
const H = BTN + PAD * 2;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

type Col = {
  pos: number;
  vel: number;
  target: number;
  due: number[];
  next: number[];
};

const INT_PLACES = 3; // up to 999

function decimalsOf(step: number): number {
  const s = String(step);
  const idx = s.indexOf('.');
  return idx >= 0 ? s.length - idx - 1 : 0;
}

export function BenchoRollingCounter({
  id,
  label,
  value,
  unit,
  min = 1,
  max = 300,
  step = 0.1,
  locale,
  disabled = false,
  /* how lively a digit lands, 0..100 */
  bounce = 45,
  /* ms between one column moving and the next, 0..120 */
  stagger = 45,
  /* how much a spinning digit smears, 0..100 */
  blur = 50,
  /* the slab's corner, px */
  corner = 16,
  onChange,
  onValidityChange,
}: {
  id: string;
  label: string;
  value: number | undefined;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  locale: Locale;
  disabled?: boolean;
  bounce?: number;
  stagger?: number;
  blur?: number;
  corner?: number;
  onChange: (next: number | undefined) => void;
  onValidityChange?: (valid: boolean) => void;
}) {
  const uid = useId();
  const inputId = `${uid}-${id}`;
  const hintId = `${uid}-hint`;
  const decimals = decimalsOf(step);
  const scale = 10 ** decimals;
  const maxScaled = Math.round(max * scale);
  const minScaled = Math.round(min * scale);
  const totalPlaces = INT_PLACES + decimals;

  const hasValue = typeof value === 'number' && Number.isFinite(value);
  const currentScaled = hasValue ? Math.round(value * scale) : 0;

  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const numRef = useRef<HTMLDivElement>(null);

  const valRef = useRef(currentScaled);
  const hasValRef = useRef(hasValue);
  const strips = useRef<(HTMLSpanElement | null)[]>([]);
  const cols = useRef<Col[]>(
    Array.from({ length: totalPlaces }, (_, p) => {
      const n = hasValue ? Math.floor(currentScaled / 10 ** p) : 0;
      return { pos: n, vel: 0, target: n, due: [], next: [] };
    }),
  );
  const raf = useRef(0);
  const knobs = useRef({ bounce, stagger, blur });
  useEffect(() => {
    knobs.current = { bounce, stagger, blur };
  }, [bounce, stagger, blur]);

  /* ── paint ─────────────────────────────────────────────── */
  const paint = () => {
    cols.current.forEach((c, p) => {
      const el = strips.current[p];
      if (!el) return;
      const m = ((c.pos % 10) + 10) % 10;
      const smear =
        Math.min(3, Math.abs(c.vel) * 2.4) * (knobs.current.blur / 50);
      el.style.transform = `translateY(${-m * CELL}px)`;
      el.style.filter = smear > 0.15 ? `blur(${smear.toFixed(2)}px)` : '';
    });
  };

  const run = () => {
    if (raf.current) return;
    let prev = 0;
    const tick = (t: number) => {
      const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
      prev = t;
      const { k, d } = springOf(knobs.current.bounce);
      const now = performance.now();
      let busy = false;
      for (const c of cols.current) {
        /* targets that have waited their turn */
        while (c.due.length && c.due[0]! <= now) {
          c.due.shift();
          c.target = c.next.shift()!;
        }
        if (c.due.length) busy = true;
        /* a column far from home jumps most of the way in whole
           turns first — it looks the same, and a flick does not
           leave the ones column spinning for a second */
        const gap = c.target - c.pos;
        if (Math.abs(gap) > 24)
          c.pos += Math.round((gap - Math.sign(gap) * 24) / 10) * 10;
        c.vel += (c.target - c.pos) * k * dt;
        c.vel *= Math.pow(d, dt);
        c.pos += c.vel * dt;
        if (Math.abs(c.target - c.pos) < 0.004 && Math.abs(c.vel) < 0.004) {
          c.pos = c.target;
          c.vel = 0;
        } else busy = true;
      }
      paint();
      raf.current = busy ? requestAnimationFrame(tick) : 0;
    };
    raf.current = requestAnimationFrame(tick);
  };

  // Sync external value changes (draft reload / direct edit commit / clear).
  useEffect(() => {
    hasValRef.current = hasValue;
    if (!hasValue) {
      valRef.current = 0;
      cols.current.forEach((c) => {
        c.pos = c.target = 0;
        c.vel = 0;
        c.due = [];
        c.next = [];
      });
      paint();
      return;
    }
    if (currentScaled === valRef.current) {
      paint();
      return;
    }
    const still = stillness();
    valRef.current = currentScaled;
    const now = performance.now();
    cols.current.forEach((c, p) => {
      const to = Math.floor(currentScaled / 10 ** p);
      if (still) {
        c.pos = c.target = to;
        c.vel = 0;
        c.due = [];
        c.next = [];
      } else {
        c.due.push(now + p * knobs.current.stagger);
        c.next.push(to);
      }
    });
    if (still) paint();
    else run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentScaled, hasValue, blur]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    },
    [],
  );

  useEffect(() => {
    if (editing && inputRef.current) {
      const el = inputRef.current;
      el.focus();
      const end = el.value.length;
      try {
        el.setSelectionRange(end, end);
      } catch {
        /* ignore non-text edge */
      }
    }
  }, [editing]);

  /* ── the one way the number changes ────────────────────── */
  // Notify parent when direct editor holds an invalid/uncommitted error so Next cannot silently advance on stale value.
  useEffect(() => {
    onValidityChange?.(!editError);
  }, [editError, onValidityChange]);
  useEffect(
    () => () => {
      onValidityChange?.(true);
    },
    [onValidityChange],
  );

  const bump = (scaledDelta: number) => {
    if (disabled) return;
    setEditError(null);
    const base = hasValRef.current
      ? valRef.current
      : scaledDelta >= 0
        ? Math.round(clamp(70, min, max) * scale) - scaledDelta
        : Math.round(clamp(70, min, max) * scale) - scaledDelta;
    const nextScaled = clamp(base + scaledDelta, minScaled, maxScaled);
    if (hasValRef.current && nextScaled === valRef.current) return;
    hasValRef.current = true;
    valRef.current = nextScaled;
    const nextVal = Number((nextScaled / scale).toFixed(decimals));
    onChange(nextVal);
    const still = stillness();
    const now = performance.now();
    cols.current.forEach((c, p) => {
      const to = Math.floor(nextScaled / 10 ** p);
      if (still) {
        c.pos = c.target = to;
        c.vel = 0;
        c.due = [];
        c.next = [];
      } else {
        c.due.push(now + p * knobs.current.stagger);
        c.next.push(to);
      }
    });
    if (still) paint();
    else run();
  };

  /* ── holding a button ──────────────────────────────────── */
  const hold = useRef({ t: 0, since: 0 });
  const pointerHandled = useRef(false);
  const release = () => {
    clearTimeout(hold.current.t);
    hold.current.t = 0;
  };
  useEffect(() => release, []);
  const press = (dir: 1 | -1) => {
    if (disabled || editing) return;
    pointerHandled.current = true;
    release();
    bump(dir);
    hold.current.since = performance.now();
    const repeat = () => {
      const held = performance.now() - hold.current.since;
      /* small step, then 10x step after a second and a half */
      bump(dir * (held > 1500 ? 10 : 1));
      hold.current.t = window.setTimeout(repeat, held > 900 ? 55 : 90);
    };
    hold.current.t = window.setTimeout(repeat, 380);
  };
  const activateClick = (dir: 1 | -1) => {
    if (pointerHandled.current) {
      pointerHandled.current = false;
      return;
    }
    bump(dir);
  };

  /* ── taking the number itself ──────────────────────────── */
  const drag = useRef<{
    y: number;
    startY: number;
    moved: boolean;
    acc: number;
    v: number;
    t: number;
  } | null>(null);
  const fling = useRef(0);
  useEffect(() => () => cancelAnimationFrame(fling.current), []);
  const steps = (acc: number) => {
    const n = acc > 0 ? Math.floor(acc / PX) : Math.ceil(acc / PX);
    if (n) bump(n);
    return acc - n * PX;
  };

  const openEditor = (seed?: string) => {
    if (disabled) return;
    setEditError(null);
    setDraftText(
      seed !== undefined
        ? seed
        : hasValue
          ? value.toFixed(decimals).replace(/\.0$/, decimals > 0 ? '.0' : '')
          : '',
    );
    setEditing(true);
  };

  const commitEditor = () => {
    const norm = normalizeLocalizedNumberInput(draftText).trim();
    if (norm === '') {
      setEditError(null);
      setEditing(false);
      onChange(undefined);
      return;
    }
    if (!/^\d+(?:\.\d*)?$/.test(norm) || norm === '.') {
      setEditError(
        locale === 'ar'
          ? 'أدخل رقمًا صحيحًا أو عشريًا صالحًا.'
          : 'Enter a valid decimal number.',
      );
      return;
    }
    const num = Number(norm);
    if (!Number.isFinite(num) || num < min || num > max) {
      setEditError(
        locale === 'ar'
          ? `أدخل قيمة بين ${min} و ${max}`
          : `Enter a value between ${min} and ${max}`,
      );
      return;
    }
    const rounded = Number(num.toFixed(decimals));
    setEditError(null);
    setEditing(false);
    onChange(rounded);
  };

  const cancelEditor = () => {
    setEditError(null);
    setEditing(false);
  };

  const onDown = (e: React.PointerEvent) => {
    if (disabled || editing) return;
    cancelAnimationFrame(fling.current);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* a scripted pointer */
    }
    drag.current = {
      y: e.clientY,
      startY: e.clientY,
      moved: false,
      acc: 0,
      v: 0,
      t: performance.now(),
    };
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    if (Math.abs(e.clientY - g.startY) > 4) g.moved = true;
    if (!g.moved) return;
    const now = performance.now();
    /* up is more */
    const dy = g.y - e.clientY;
    g.y = e.clientY;
    const dt = Math.max(1, now - g.t);
    g.t = now;
    g.v = g.v * 0.6 + (dy / dt) * 0.4;
    g.acc = steps(g.acc + dy);
  };
  const onUp = (e: React.PointerEvent) => {
    const g = drag.current;
    drag.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* never captured */
    }
    if (!g) return;
    if (!g.moved) {
      openEditor();
      return;
    }
    if (stillness()) return;
    /* a hand that stopped before letting go threw nothing */
    let v = performance.now() - g.t > 90 ? 0 : g.v * 16.67;
    if (Math.abs(v) < 2) return;
    let acc = g.acc;
    const coast = () => {
      acc = steps(acc + v);
      v *= 0.94;
      if (Math.abs(v) > 0.4) fling.current = requestAnimationFrame(coast);
    };
    fling.current = requestAnimationFrame(coast);
  };

  // Wheel adjusts only when focused so vertical page scrolling is never hijacked.
  useEffect(() => {
    const el = numRef.current;
    if (!el || editing) return;
    const onWheel = (e: WheelEvent) => {
      if (disabled) return;
      if (document.activeElement !== el && !e.shiftKey) return;
      e.preventDefault();
      const dir = e.deltaY < 0 || e.deltaX > 0 ? 1 : -1;
      bump(dir);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, editing]);

  const intVal = hasValue ? Math.floor(currentScaled / scale) : 0;
  const intShown = hasValue ? Math.max(1, String(intVal).length) : 0;
  const r = clamp(corner, 0, H / 2);
  const inner = Math.max(0, r - PAD);

  const hintText =
    locale === 'ar'
      ? 'اضغط على الرقم للكتابة مباشرة، أو اسحب لأعلى وأسفل'
      : 'Tap number to type, or drag up and down';

  return (
    <div className={styles.rctOuter} data-control="bencho-rolling-counter">
      <div className={styles.rctRow}>
        <div
          className={styles.rct}
          data-editing={editing ? 'true' : undefined}
          data-invalid={editError ? 'true' : undefined}
          style={
            {
              '--rct-r': `${r}px`,
              '--rct-in': `${inner}px`,
              '--rct-cell': `${CELL}px`,
            } as React.CSSProperties
          }
        >
          <button
            type="button"
            className={styles.rctBtn}
            disabled={
              disabled || editing || (hasValue && currentScaled <= minScaled)
            }
            aria-label={
              locale === 'ar' ? `تقليل ${label}` : `Decrease ${label}`
            }
            onPointerDown={() => press(-1)}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
            onClick={() => activateClick(-1)}
          >
            <Minus size={16} strokeWidth={2.2} aria-hidden />
          </button>

          {editing ? (
            <input
              ref={inputRef}
              id={inputId}
              type="text"
              inputMode="decimal"
              dir="ltr"
              aria-label={label}
              aria-describedby={hintId}
              aria-invalid={editError ? 'true' : undefined}
              value={draftText}
              placeholder={`${min}–${max}`}
              className={styles.rctDirectInput}
              onChange={(e) => {
                const raw = e.currentTarget.value;
                setDraftText(raw);
                const norm = normalizeLocalizedNumberInput(raw).trim();
                if (norm === '' || norm === '.') {
                  setEditError(null);
                  return;
                }
                if (!/^\d+(?:\.\d*)?$/.test(norm)) {
                  setEditError(
                    locale === 'ar'
                      ? 'أدخل رقمًا صحيحًا أو عشريًا صالحًا.'
                      : 'Enter a valid decimal number.',
                  );
                  return;
                }
                const num = Number(norm);
                if (!Number.isFinite(num) || num < min || num > max) {
                  setEditError(
                    locale === 'ar'
                      ? `أدخل قيمة بين ${min} و ${max}`
                      : `Enter a value between ${min} and ${max}`,
                  );
                  return;
                }
                setEditError(null);
              }}
              onBlur={commitEditor}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEditor();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelEditor();
                }
              }}
            />
          ) : (
            <div
              ref={numRef}
              className={styles.rctNum}
              data-empty={!hasValue ? 'true' : undefined}
              role="spinbutton"
              aria-valuenow={hasValue ? value : undefined}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuetext={
                hasValue
                  ? `${value} ${unit ?? ''}`.trim()
                  : locale === 'ar'
                    ? 'لم يتم الإدخال'
                    : 'Not entered'
              }
              aria-label={`${label}. ${hintText}`}
              aria-describedby={hintId}
              tabIndex={disabled ? -1 : 0}
              onKeyDown={(e) => {
                if (disabled) return;
                if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  bump(e.shiftKey ? 10 : 1);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  bump(e.shiftKey ? -10 : -1);
                } else if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openEditor();
                } else if (/^[0-9٠-٩.]$/.test(e.key)) {
                  e.preventDefault();
                  openEditor(e.key);
                }
              }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              {hasValue ? (
                Array.from({ length: totalPlaces }, (_, i) => {
                  const p = totalPlaces - 1 - i;
                  const on = p < decimals || p - decimals < intShown;
                  return (
                    <span key={p} className={styles.rctPair}>
                      <span className={styles.rctCol} data-on={on || undefined}>
                        <span
                          className={styles.rctStrip}
                          ref={(el) => {
                            strips.current[p] = el;
                          }}
                        >
                          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d, j) => (
                            <span key={j}>{d}</span>
                          ))}
                        </span>
                      </span>
                      {decimals > 0 && p === decimals ? (
                        <span className={styles.rctDot} data-on>
                          .
                        </span>
                      ) : null}
                    </span>
                  );
                })
              ) : (
                <span>—</span>
              )}
            </div>
          )}

          <button
            type="button"
            className={styles.rctBtn}
            disabled={
              disabled || editing || (hasValue && currentScaled >= maxScaled)
            }
            aria-label={
              locale === 'ar' ? `زيادة ${label}` : `Increase ${label}`
            }
            onPointerDown={() => press(1)}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
            onClick={() => activateClick(1)}
          >
            <Plus size={16} strokeWidth={2.2} aria-hidden />
          </button>
        </div>

        {unit ? (
          <span className={styles.rctUnit} dir="ltr">
            {unit}
          </span>
        ) : null}
      </div>

      <p id={hintId} className={styles.rctHint}>
        {hintText}
      </p>

      {editError ? (
        <p role="alert" className={styles.rctError}>
          {editError}
        </p>
      ) : null}
    </div>
  );
}
