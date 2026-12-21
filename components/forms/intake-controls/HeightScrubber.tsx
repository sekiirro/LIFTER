'use client';

/**
 * Adapted from Bencho Time Scrubber (https://bencho.dev/blocks/time-scrubber) — MIT License, Copyright (c) Bencho <https://bencho.dev> (holder per upstream attribution; verify). See THIRD_PARTY_NOTICES.md.
 * Source files: Scrub.tsx + Scrub.css
 * Archived verbatim: components/vendor/bencho__time-scrubber/upstream/Scrub.tsx & Scrub.css
 * LIFTER adaptations: Apple/S91 semantic tokens, height range (120..230 cm),
 * preserved single near-critical inertial throw+snap spring, radial wheel-perspective tick fade,
 * rolling blur-smear digits, sideways trackpad wheel, tap-to-type numeric editing, and explicit
 * Confirm button when unanswered (so default visual preview is never auto-recorded).
 */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { normalizeLocalizedNumberInput } from '../../../lib/forms/client-answer-state';
import { formatUiNumber } from '../../../lib/i18n/format-digits';
import styles from './IntakeControls.module.css';

const PX_PER_CM = 10;
const HALF_WIDTH = 160;
const DEFAULT_PREVIEW_CM = 178;

const clampNum = (v: number, a: number, b: number) =>
  Math.min(b, Math.max(a, v));

function ScrubDigit({ d }: { d: string }) {
  const prevRef = useRef(d);
  const flipRef = useRef(false);
  const stripRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (prevRef.current === d) return;
    prevRef.current = d;
    flipRef.current = !flipRef.current;
    if (stripRef.current) {
      stripRef.current.dataset.flip = flipRef.current ? 'a' : 'b';
    }
  }, [d]);
  return (
    <span className={styles.tmsCol} aria-hidden="true">
      <span
        ref={stripRef}
        className={styles.tmsStrip}
        style={{ transform: `translateY(${-Number(d) * 1.5}em)` }}
      >
        {'0123456789'.split('').map((n) => (
          <span key={n}>{n}</span>
        ))}
      </span>
    </span>
  );
}

export function HeightScrubber({
  label,
  value,
  min = 120,
  max = 230,
  unit = 'cm',
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number | undefined;
  min?: number;
  max?: number;
  unit?: string;
  locale: Locale;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const hasValue = typeof value === 'number' && Number.isFinite(value);
  const initialPos = hasValue
    ? clampNum(Math.round(value), min, max)
    : DEFAULT_PREVIEW_CM;

  const [pos, setPos] = useState<number>(initialPos);
  const [editing, setEditing] = useState(false);
  const [textDraft, setTextDraft] = useState(String(initialPos));

  const pRef = useRef({ x: initialPos, v: 0, to: initialPos });
  const rafRef = useRef(0);
  const rulerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; t: number; v: number; k: number } | null>(
    null,
  );
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const prefersReduced = () =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  // Sync external controlled changes when not actively dragging.
  useEffect(() => {
    if (!hasValue || dragRef.current) return;
    const rounded = clampNum(Math.round(value), min, max);
    if (Math.abs(pRef.current.to - rounded) > 0.01) {
      pRef.current.to = rounded;
      pRef.current.x = rounded;
      setPos(rounded);
    }
  }, [hasValue, value, min, max]);

  const setPosSafe = (x: number) => {
    const clamped = clampNum(x, min, max);
    pRef.current.x = clamped;
    setPos(clamped);
  };

  const runSpring = () => {
    if (rafRef.current) return;
    let prev = 0;
    const tick = (t: number) => {
      const dt = prev ? clampNum((t - prev) / 16.67, 0, 2.5) : 1;
      prev = t;
      const c = pRef.current;
      // Near-critical spring from bencho/time-scrubber
      c.v += ((c.to - c.x) * 0.022 - c.v * 0.26) * dt;
      const next = clampNum(c.x + c.v * dt, min, max);
      if (
        (Math.abs(c.to - next) < 0.02 && Math.abs(c.v) < 0.02) ||
        (next === min && c.to === min) ||
        (next === max && c.to === max)
      ) {
        c.v = 0;
        setPosSafe(c.to);
        rafRef.current = 0;
        onChangeRef.current(clampNum(Math.round(c.to), min, max));
        return;
      }
      setPosSafe(next);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    },
    [],
  );

  const goTo = (rawTo: number, v = pRef.current.v, emitNow = false) => {
    const to = clampNum(Math.round(rawTo), min, max);
    pRef.current.to = to;
    pRef.current.v = v;
    if (emitNow) onChangeRef.current(to);
    if (prefersReduced()) {
      pRef.current.v = 0;
      setPosSafe(to);
      if (!emitNow) onChangeRef.current(to);
      return;
    }
    runSpring();
  };

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* scripted pointer */
    }
    cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    const k =
      e.currentTarget.getBoundingClientRect().width /
      (e.currentTarget.offsetWidth || 1);
    dragRef.current = { x: e.clientX, t: performance.now(), v: 0, k };
    pRef.current.v = 0;
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const g = dragRef.current;
    if (!g || disabled) return;
    const now = performance.now();
    // Moving pointer left moves forward to taller heights (ruler moves under fixed center mark).
    const dm = -(e.clientX - g.x) / g.k / PX_PER_CM;
    const dt = Math.max(1, now - g.t) / 16.67;
    g.v = g.v * 0.5 + (dm / dt) * 0.5;
    g.x = e.clientX;
    g.t = now;
    const next = clampNum(pRef.current.x + dm, min, max);
    setPosSafe(next);
    const rounded = Math.round(next);
    if (rounded !== value) onChangeRef.current(rounded);
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const g = dragRef.current;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* never captured */
    }
    if (!g) return;
    // Inertial flick coast + snap to nearest cm
    const v = performance.now() - g.t > 80 ? 0 : clampNum(g.v, -8, 8);
    const land = clampNum(Math.round(pRef.current.x + v * 12), min, max);
    goTo(land, v * 0.55);
  }

  // Trackpad sideways wheel scrubbing (vertical page scroll passes straight through).
  useEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    let idle = 0;
    const onWheel = (e: WheelEvent) => {
      if (disabled || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      const next = clampNum(pRef.current.x + e.deltaX / PX_PER_CM, min, max);
      setPosSafe(next);
      window.clearTimeout(idle);
      idle = window.setTimeout(() => {
        goTo(Math.round(pRef.current.x), 0);
      }, 120);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(idle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, min, max]);

  function commitTyped() {
    const norm = normalizeLocalizedNumberInput(textDraft);
    const parsed = Number(norm);
    if (norm !== '' && Number.isFinite(parsed)) {
      goTo(Math.round(parsed), 0, true);
    }
    setEditing(false);
  }

  const displayed = clampNum(Math.round(pos), min, max);
  const digits = String(displayed).split('');

  // Render only ticks inside the visible dial window (upstream optimization).
  const spanCm = HALF_WIDTH / PX_PER_CM + 12;
  const ticks: {
    cm: number;
    x: number;
    f: number;
    kind: 'major' | 'mid' | 'minor';
  }[] = [];
  const startCm = Math.max(min, Math.floor(pos - spanCm));
  const endCm = Math.min(max, Math.ceil(pos + spanCm));
  for (let cm = startCm; cm <= endCm; cm += 1) {
    const x = (cm - pos) * PX_PER_CM;
    const f = clampNum(1 - Math.pow(Math.abs(x) / HALF_WIDTH, 2), 0, 1);
    ticks.push({
      cm,
      x,
      f,
      kind: cm % 10 === 0 ? 'major' : cm % 5 === 0 ? 'mid' : 'minor',
    });
  }

  return (
    <div
      className={styles.heightCard}
      data-control="height-scrubber"
      data-answered={hasValue ? 'true' : 'false'}
    >
      {editing ? (
        <input
          type="text"
          inputMode="numeric"
          dir="ltr"
          autoFocus
          aria-label={label}
          value={textDraft}
          className={styles.heightInput}
          onChange={(e) => setTextDraft(e.currentTarget.value)}
          onBlur={commitTyped}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitTyped();
            } else if (e.key === 'Escape') {
              setEditing(false);
            }
          }}
        />
      ) : (
        <button
          type="button"
          disabled={disabled}
          className={styles.heightValueBtn}
          aria-label={
            locale === 'ar'
              ? `اضغط لكتابة الطول يدويًا، القيمة الحالية ${displayed} ${unit}`
              : `Tap to type height, current value ${displayed} ${unit}`
          }
          onClick={() => {
            setTextDraft(String(displayed));
            setEditing(true);
          }}
        >
          <span className={styles.tmsRead} dir="ltr">
            {digits.map((d, i) => (
              <ScrubDigit key={digits.length - i} d={d} />
            ))}
          </span>
          <span className={styles.heightUnit} dir="ltr">
            {unit}
          </span>
        </button>
      )}

      <div
        ref={rulerRef}
        dir="ltr"
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={hasValue ? displayed : undefined}
        aria-valuetext={`${displayed} ${unit}`}
        className={styles.tmsRuler}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            goTo(pRef.current.to + 1, 0, true);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            goTo(pRef.current.to - 1, 0, true);
          } else if (e.key === 'PageUp') {
            e.preventDefault();
            goTo(pRef.current.to + 5, 0, true);
          } else if (e.key === 'PageDown') {
            e.preventDefault();
            goTo(pRef.current.to - 5, 0, true);
          } else if (e.key === 'Home') {
            e.preventDefault();
            goTo(min, 0, true);
          } else if (e.key === 'End') {
            e.preventDefault();
            goTo(max, 0, true);
          }
        }}
      >
        <div className={styles.tmsTrack} aria-hidden>
          {ticks.map((t) => (
            <span
              key={t.cm}
              className={styles.tmsTick}
              data-kind={t.kind}
              style={{
                transform: `translateX(${t.x.toFixed(2)}px) scaleY(${(0.55 + 0.45 * t.f).toFixed(3)})`,
                opacity: 0.18 + 0.82 * t.f,
              }}
            />
          ))}
          {ticks
            .filter((t) => t.kind === 'major')
            .map((t) => (
              <span
                key={`lbl-${t.cm}`}
                className={styles.tmsMajorLabel}
                style={{
                  transform: `translateX(${t.x.toFixed(2)}px) translateX(-50%)`,
                  opacity: 0.15 + 0.85 * t.f,
                }}
              >
                {t.cm}
              </span>
            ))}
        </div>
        <span className={styles.tmsMark} aria-hidden />
      </div>

      {!hasValue ? (
        <button
          type="button"
          disabled={disabled}
          className={styles.heightConfirmBtn}
          onClick={() => onChange(displayed)}
        >
          {locale === 'ar'
            ? `تأكيد الطول ${formatUiNumber(displayed, locale)} ${unit}`
            : `Confirm ${displayed} ${unit}`}
        </button>
      ) : (
        <p className={styles.helper}>
          {locale === 'ar'
            ? 'اسحب المسطرة أو اضغط على الرقم للكتابة اليدوية.'
            : 'Drag the ruler or tap the number to type.'}
        </p>
      )}
    </div>
  );
}
