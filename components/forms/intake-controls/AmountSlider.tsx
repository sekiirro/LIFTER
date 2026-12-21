'use client';

/**
 * Source port: 21st.dev @serafimcloud/components/amount-slider (id 22007)
 * Archived verbatim: components/vendor/serafimcloud__amount-slider/upstream/mcp-payload.md
 * LIFTER adaptations: radix-ui unified Slider primitive, live shimmering square canvas grid
 * with 5-tone N11 hunger colors, magnetic stops 0..10, rolling-digit readout, neutral unanswered
 * state, explicit `0` selection support, AR/EN labels, and full prefers-reduced-motion pause.
 */
import { Slider as SliderPrimitive } from 'radix-ui';
import { motion } from 'motion/react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import {
  getN11Band,
  type HungerBandTone,
} from '../../../lib/forms/n11-feedback';
import { formatUiNumber } from '../../../lib/i18n/format-digits';
import styles from './IntakeControls.module.css';

const CELL = 6;
const GAP = 1;
const THUMB = 24;

function hash(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

const TONE_COLORS: Readonly<Record<HungerBandTone, string>> = {
  blue: 'var(--sys-blue)',
  teal: 'var(--sys-teal)',
  yellow: 'var(--sys-yellow)',
  orange: 'var(--sys-orange)',
  red: 'var(--sys-red)',
};

const TONE_TEXT: Readonly<Record<HungerBandTone, string>> = {
  blue: 'var(--sys-blue-text)',
  teal: 'var(--sys-teal-text)',
  yellow: 'var(--sys-yellow-text)',
  orange: 'var(--sys-orange-text)',
  red: 'var(--sys-red-text)',
};

function RollingDigit({ digit }: { digit: number }) {
  return (
    <span aria-hidden="true" className={styles.amtDigitCol}>
      <span
        className={styles.amtDigitStrip}
        style={{ transform: `translateY(-${digit}em)` }}
      >
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((c) => (
          <span key={c} className={styles.amtDigitCell}>
            {c}
          </span>
        ))}
      </span>
    </span>
  );
}

export function AmountSlider({
  id,
  label,
  value,
  min = 0,
  max = 10,
  step = 1,
  minLabel,
  maxLabel,
  feedbackBands,
  locale,
  disabled = false,
  onChange,
}: {
  id: string;
  label: string;
  value: number | undefined;
  min?: number;
  max?: number;
  step?: number;
  minLabel?: string;
  maxLabel?: string;
  feedbackBands?: readonly { min: number; max: number; text: string }[];
  locale: Locale;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const trackRef = useRef<HTMLSpanElement | null>(null);
  const drawRef = useRef<((now: number) => void) | null>(null);

  const hasValue = typeof value === 'number' && Number.isFinite(value);
  const current = hasValue ? value : min;
  const fraction = hasValue
    ? Math.min(Math.max((current - min) / (max - min || 1), 0), 1)
    : 0;
  const fractionRef = useRef(fraction);
  const hasValueRef = useRef(hasValue);
  useEffect(() => {
    fractionRef.current = fraction;
    hasValueRef.current = hasValue;
  }, [fraction, hasValue]);

  const isN11 = id === 'N11';
  const band = hasValue && isN11 ? getN11Band(current) : null;
  const toneColor = hasValue
    ? band
      ? TONE_COLORS[band.tone]
      : 'var(--cp-accent, var(--tint))'
    : 'var(--cp-accent, var(--tint))';
  const toneText = band ? TONE_TEXT[band.tone] : 'var(--label)';
  const feedback = hasValue
    ? isN11
      ? (band?.[locale] ?? null)
      : feedbackBands?.find((b) => current >= b.min && current <= b.max)?.text
    : null;

  const stops = useMemo(() => {
    if (step === 1 && max - min <= 12) {
      return Array.from({ length: max - min + 1 }, (_, i) => min + i);
    }
    return null;
  }, [min, max, step]);

  const snap = (v: number) => {
    if (!stops) return v;
    let best = stops[0] ?? v;
    for (const s of stops) {
      if (Math.abs(s - v) < Math.abs(best - v)) best = s;
    }
    return best;
  };

  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Re-read computed accent color whenever value/tone or theme switches.
  const readAccentRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    readAccentRef.current?.();
    if (reduce) drawRef.current?.(performance.now());
  }, [toneColor, fraction, reduce]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const track = trackRef.current;
    if (!canvas || !track) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let running = true;
    let w = 0;
    let h = 0;

    let accent = 'rgb(37 99 235)';
    const readAccent = () => {
      const v = getComputedStyle(track).color.trim();
      if (v) accent = v;
    };
    readAccentRef.current = readAccent;
    readAccent();

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = track.clientWidth;
      h = track.clientHeight;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!running || reduce) drawRef.current?.(performance.now());
    };

    let last = performance.now();
    let phase = 0;
    let hintPhase = 0;

    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const fill = fractionRef.current;
      const active = hasValueRef.current;
      phase += dt * (0.3 + fill * 3.2);
      hintPhase += dt;
      ctx.clearRect(0, 0, w, h);
      if (w <= 0 || h <= 0) {
        if (running && !reduce) raf = requestAnimationFrame(draw);
        return;
      }

      const cols = Math.ceil(w / CELL);
      const rows = Math.ceil(h / CELL);
      const sq = CELL - GAP;
      const fillPx = active ? THUMB / 2 + fill * (w - THUMB) : 0;
      const bandPx = active ? fill * 0.65 * w : 0;
      const hintStrength = 0.16 * (1 - fill);

      for (let cx = 0; cx < cols; cx += 1) {
        const cellPx = cx * CELL + CELL / 2;
        let colBase: number;
        let isTail: boolean;
        if (active && cellPx <= fillPx) {
          if (bandPx <= 0.5) continue;
          const bandRatio = 1 - (fillPx - cellPx) / bandPx;
          if (bandRatio <= 0) continue;
          colBase = Math.max(0.22, bandRatio * bandRatio);
          isTail = true;
        } else {
          if (hintStrength <= 0.002) continue;
          const reach = w - fillPx;
          const along = reach > 0 ? (cellPx - fillPx) / reach : 0;
          const envelope = Math.sin(along * Math.PI);
          const pulse =
            0.5 + 0.5 * Math.sin((cellPx / w) * 5 - hintPhase * 4.5);
          colBase = hintStrength * envelope * pulse;
          if (colBase <= 0.002) continue;
          isTail = false;
        }
        for (let cy = 0; cy < rows; cy += 1) {
          const ph = hash(cx, cy) * Math.PI * 2;
          const stat = 0.6 + 0.4 * hash(cx + 7.3, cy - 3.1);
          const twinkle = 0.5 + 0.5 * Math.sin(phase * 1.7 + ph);
          let anim: number;
          if (reduce) {
            anim = 1;
          } else if (isTail) {
            const flicker = Math.sin(phase * 2.4 + cx * 0.9 + cy * 0.4 + ph);
            anim = 0.35 + 0.325 * (1 + flicker);
          } else {
            anim = 0.6 + 0.4 * twinkle;
          }
          let a = colBase * stat * anim;
          if (a < 0.015) continue;
          if (a > 1) a = 1;
          ctx.globalAlpha = a;
          ctx.fillStyle = accent;
          ctx.fillRect(cx * CELL, cy * CELL, sq, sq);
        }
      }
      ctx.globalAlpha = 1;
      if (running && !reduce) raf = requestAnimationFrame(draw);
    };

    drawRef.current = draw;
    resize();
    if (reduce) draw(performance.now());
    else raf = requestAnimationFrame(draw);

    const ro = new ResizeObserver(resize);
    ro.observe(track);

    const themeObserver = new MutationObserver(() => {
      readAccent();
      if (!running || reduce) draw(performance.now());
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style', 'data-theme'],
    });

    const io = new IntersectionObserver((entries) => {
      const visible = entries[0]?.isIntersecting ?? true;
      if (visible && !running && !reduce) {
        running = true;
        raf = requestAnimationFrame(draw);
      } else if (!visible && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    });
    io.observe(track);

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!reduce && !running) {
        running = true;
        raf = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      themeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      drawRef.current = null;
      readAccentRef.current = null;
    };
  }, [reduce]);

  const handleKeyDownCapture = (event: KeyboardEvent) => {
    if (!stops || disabled) return;
    const delta =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? -1
          : event.key === 'Home'
            ? 'home'
            : event.key === 'End'
              ? 'end'
              : null;
    if (delta === null) return;
    event.preventDefault();
    event.stopPropagation();
    const idx = hasValue ? stops.indexOf(snap(current)) : -1;
    const next =
      delta === 'home'
        ? 0
        : delta === 'end'
          ? stops.length - 1
          : idx < 0
            ? delta > 0
              ? 0
              : stops.length - 1
            : Math.min(stops.length - 1, Math.max(0, idx + delta));
    const chosen = stops[next];
    if (chosen !== undefined) onChange(chosen);
  };

  const scoreDigits = hasValue ? String(Math.round(current)).split('') : null;
  const activeStopIndex = stops
    ? stops.findIndex((s) => Math.abs(s - current) < 1e-6)
    : -1;
  const activeStopBand = isN11 && hasValue ? getN11Band(current) : null;
  const activeStopBg = activeStopBand
    ? TONE_COLORS[activeStopBand.tone]
    : 'var(--cp-accent, var(--tint-fill))';

  return (
    <div
      className={styles.amountWrap}
      data-control="amount-slider"
      data-answered={hasValue ? 'true' : 'false'}
    >
      <div
        className={styles.amountScore}
        style={{ color: hasValue ? toneText : 'var(--label-2)' }}
        aria-live="polite"
      >
        {scoreDigits ? (
          <bdi dir="ltr" className={styles.amtReadout}>
            {scoreDigits.map((d, i) => (
              <RollingDigit
                key={`${scoreDigits.length - i}`}
                digit={Number(d)}
              />
            ))}
            <span className={styles.amtDenominator}>
              /{formatUiNumber(max, locale)}
            </span>
          </bdi>
        ) : (
          <span className={styles.amtDenominator} dir="ltr">
            — / {formatUiNumber(max, locale)}
          </span>
        )}
      </div>

      <p
        className={styles.amountBand}
        role="status"
        style={{ color: hasValue ? toneText : 'var(--label-2)' }}
      >
        {feedback ??
          (locale === 'ar'
            ? 'حرّك المؤشر أو اضغط على رقم للاختيار'
            : 'Drag the slider or tap a number to select')}
      </p>

      <SliderPrimitive.Root
        data-slot="amount-slider"
        dir="ltr"
        min={min}
        max={max}
        step={step}
        value={[current]}
        disabled={disabled}
        aria-label={label}
        className={styles.amtSliderRoot}
        onValueChange={(vals) => {
          const next = vals[0];
          if (typeof next === 'number') onChange(snap(next));
        }}
        onKeyDownCapture={handleKeyDownCapture}
      >
        <SliderPrimitive.Track
          ref={trackRef}
          className={styles.amtTrack}
          style={{ color: toneColor }}
        >
          <canvas ref={canvasRef} className={styles.amtCanvas} aria-hidden />
          {stops?.map((s) => {
            const f = (s - min) / (max - min || 1);
            const active = hasValue && s <= current + 1e-6;
            return (
              <span
                key={s}
                className={styles.amtStopDot}
                data-active={active ? 'true' : undefined}
                style={{
                  left: `calc(${f} * (100% - ${THUMB}px) + ${THUMB / 2}px)`,
                }}
                aria-hidden
              />
            );
          })}
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={label}
          aria-valuetext={
            hasValue
              ? `${current} / ${max}${feedback ? ` — ${feedback}` : ''}`
              : locale === 'ar'
                ? 'لم يتم الاختيار'
                : 'Not selected'
          }
          className={styles.amtThumb}
          data-answered={hasValue ? 'true' : 'false'}
          style={hasValue ? { borderColor: toneColor } : undefined}
          onClick={() => {
            if (!hasValue && !disabled) onChange(current);
          }}
        />
      </SliderPrimitive.Root>

      {stops ? (
        <div
          className={styles.amountTicks}
          dir="ltr"
          role="group"
          aria-label={label}
        >
          {hasValue && activeStopIndex >= 0 ? (
            <motion.span
              aria-hidden
              className={styles.amountTickPill}
              initial={false}
              animate={{
                left: `calc(${activeStopIndex / Math.max(1, stops.length - 1)} * (100% - ${THUMB}px) + ${THUMB / 2}px)`,
                backgroundColor: activeStopBg,
              }}
              transition={
                reduce
                  ? { duration: 0.01 }
                  : {
                      left: {
                        type: 'spring',
                        stiffness: 460,
                        damping: 36,
                        mass: 0.65,
                      },
                      backgroundColor: {
                        duration: 0.22,
                        ease: [0.23, 1, 0.32, 1],
                      },
                    }
              }
              style={{
                boxShadow: `0 4px 14px -4px color-mix(in srgb, ${activeStopBg} 55%, transparent)`,
              }}
            />
          ) : null}
          {stops.map((tick, idx) => {
            const f = idx / Math.max(1, stops.length - 1);
            const active = hasValue && current === tick;
            return (
              <button
                key={tick}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                data-active={active ? 'true' : undefined}
                className={styles.amountTickBtn}
                style={{
                  left: `calc(${f} * (100% - ${THUMB}px) + ${THUMB / 2}px)`,
                }}
                onClick={() => onChange(tick)}
              >
                <bdi dir="ltr">{formatUiNumber(tick, locale)}</bdi>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className={styles.amountBounds} dir="ltr">
        <span>
          <bdi dir="ltr">{formatUiNumber(min, locale)}</bdi>
          {minLabel ? ` — ${minLabel}` : ''}
        </span>
        <span>
          <bdi dir="ltr">{formatUiNumber(max, locale)}</bdi>
          {maxLabel ? ` — ${maxLabel}` : ''}
        </span>
      </div>
    </div>
  );
}
