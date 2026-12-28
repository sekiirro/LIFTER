'use client';

/**
 * Source port: 21st.dev @romanvasnev/components/time-ruler (id 40126)
 * Archived verbatim: docs/vendor-provenance/intake-controls.md
 * LIFTER adaptations: Apple/S91 semantic tokens, duration-only ruler (0m start, NO clock tabs,
 * NO easter eggs), AR/EN localized labels, presets 45/60/90/120, neutral unanswered state,
 * preserved spring cursor, proximity tick magnification, tilting spring badge, rolling digits,
 * wheel scrubbing, and prefers-reduced-motion.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { durationText } from '../../../lib/forms/duration';
import { PresetSegmentedControl } from './PresetSegmentedControl';
import styles from './IntakeControls.module.css';

const DEFAULT_PRESETS = [45, 60, 90, 120] as const;
const INSET = 6;
/** A session is measured in minutes. Anything longer (a night, a work day) is read in hours. */
const SESSION = 180;
const TICKS = [5, 10, 15, 30, 60] as const;
const MAJORS: Record<number, number> = {
  5: 30,
  10: 60,
  15: 60,
  30: 120,
  60: 240,
};

/** The ruler's marks for a range: never closer together than a session's own five minutes. */
export function rulerScale(scaleMax: number) {
  const minor =
    scaleMax <= SESSION
      ? 5
      : (TICKS.find((every) => scaleMax / every <= 48) ?? 60);
  const clock = (m: number) =>
    scaleMax <= SESSION
      ? `${m}m`
      : m % 60 === 0
        ? `${m / 60}h`
        : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  return {
    minor,
    major: MAJORS[minor] ?? 60,
    axis: [0, 1, 2, 3, 4].map((i) => {
      const m = Math.round((scaleMax * i) / 4);
      return m === 0 ? '0' : clock(m);
    }),
    clock,
  };
}

function RollingDigit({ d }: { d: number }) {
  return (
    <span className={styles.trDigitCol} aria-hidden="true">
      <span
        className={styles.trDigitStrip}
        style={{ transform: `translateY(${-d * 1.3}em)` }}
      >
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={styles.trDigitCell}>
            {i}
          </span>
        ))}
      </span>
    </span>
  );
}

function RollText({ text }: { text: string }) {
  const chars = text.split('');
  return (
    <span className={styles.trRollWrap} aria-hidden="true">
      {chars.map((c, i) => {
        const k = chars.length - i;
        return /\d/.test(c) ? (
          <RollingDigit key={`d${k}`} d={Number(c)} />
        ) : (
          <span key={`c${k}`} className={styles.trRollChar}>
            {c}
          </span>
        );
      })}
    </span>
  );
}

export function TimeRuler({
  label,
  value,
  min = 15,
  max = 180,
  step = 5,
  presets = DEFAULT_PRESETS,
  locale,
  disabled = false,
  onChange,
}: {
  label: string;
  value: number | undefined;
  min?: number;
  max?: number;
  step?: number;
  presets?: readonly number[];
  locale: Locale;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  const scaleMax = Math.max(max, SESSION);
  const scale = useMemo(() => rulerScale(scaleMax), [scaleMax]);
  const hasValue = typeof value === 'number' && Number.isFinite(value);
  const current = hasValue ? value : 0;

  const rootRef = useRef<HTMLDivElement>(null);
  const badgeLaneRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const tickRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [dragging, setDragging] = useState(false);

  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let v = 0; v <= scaleMax; v += scale.minor) out.push(v);
    return out;
  }, [scaleMax, scale.minor]);

  const sim = useRef({
    target: current,
    pos: current,
    vel: 0,
    bpos: current,
    bvel: 0,
    raf: 0,
  });

  const kick = useCallback(() => {
    const s = sim.current;
    if (s.raf) return;
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const applyVisuals = () => {
      const ruler = rulerRef.current;
      const root = rootRef.current;
      if (!ruler || !root) return;
      const span = Math.max(1, ruler.offsetWidth - INSET * 2);
      const toX = (v: number) => INSET + (v / scaleMax) * span;
      const cx = toX(s.pos);

      if (cursorRef.current) {
        cursorRef.current.style.transform = `translateX(${cx - 1.5}px)`;
      }
      tickRefs.current.forEach((el, i) => {
        if (!el) return;
        const d = Math.abs(toX(ticks[i] ?? 0) - cx) / 24;
        const g = Math.max(0, 1 - d * d);
        el.style.transform = `scaleY(${0.62 + g * 0.38})`;
        el.style.opacity = String(0.45 + g * 0.55);
      });
      const b = badgeRef.current;
      const lane = badgeLaneRef.current;
      if (b && lane) {
        const bw = b.offsetWidth;
        const laneRect = lane.getBoundingClientRect();
        const rulerRect = ruler.getBoundingClientRect();
        const rawCenter = hasValue
          ? rulerRect.left - laneRect.left + toX(s.bpos)
          : rulerRect.left - laneRect.left + rulerRect.width / 2;
        const bx = Math.min(
          laneRect.width - bw / 2,
          Math.max(bw / 2, rawCenter),
        );
        const tilt = reduce
          ? 0
          : Math.max(-7, Math.min(7, s.bvel * (360 / scaleMax) * 2.4));
        b.style.transform = `translateX(${bx - bw / 2}px) rotate(${tilt.toFixed(2)}deg)`;
      }
    };

    if (reduce) {
      s.pos = s.bpos = s.target;
      s.vel = s.bvel = 0;
      applyVisuals();
      return;
    }

    const loop = () => {
      s.vel = (s.vel + (s.target - s.pos) * 0.22) * 0.68;
      s.pos += s.vel;
      s.bvel = (s.bvel + (s.pos - s.bpos) * 0.12) * 0.74;
      s.bpos += s.bvel;
      applyVisuals();
      const settled =
        Math.abs(s.vel) < 0.02 &&
        Math.abs(s.target - s.pos) < 0.02 &&
        Math.abs(s.bvel) < 0.02 &&
        Math.abs(s.pos - s.bpos) < 0.02;
      if (settled) {
        s.pos = s.bpos = s.target;
        s.vel = s.bvel = 0;
        applyVisuals();
        s.raf = 0;
        return;
      }
      s.raf = requestAnimationFrame(loop);
    };
    s.raf = requestAnimationFrame(loop);
  }, [hasValue, scaleMax, ticks]);

  useEffect(() => {
    sim.current.target = current;
    sim.current.bvel += 0.0001;
    kick();
  }, [current, kick]);

  useEffect(() => {
    const ro = new ResizeObserver(() => kick());
    if (rootRef.current) ro.observe(rootRef.current);
    const s = sim.current;
    return () => {
      ro.disconnect();
      cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
  }, [kick]);

  const commit = useCallback(
    (raw: number) => {
      if (disabled) return;
      const snapped = Math.round(raw / step) * step;
      const clamped = Math.max(min, Math.min(max, snapped));
      onChange(clamped);
    },
    [disabled, max, min, onChange, step],
  );

  useEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (disabled) return;
      const horiz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (!horiz && Math.abs(e.deltaY) < 4) return;
      if (!horiz) return; // Let vertical page scroll pass through naturally.
      e.preventDefault();
      commit(
        (hasValue ? current : min) +
          Math.sign(e.deltaX) *
            Math.max(step, Math.min(30, Math.abs(e.deltaX) * 0.5)),
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [commit, current, disabled, hasValue, min, step]);

  function valueFromClientX(clientX: number): number {
    const el = rulerRef.current;
    if (!el) return min;
    const rect = el.getBoundingClientRect();
    const k = rect.width / (el.offsetWidth || 1);
    const ratio =
      (clientX - rect.left - INSET * k) /
      Math.max(1, rect.width - INSET * 2 * k);
    return Math.max(0, Math.min(1, ratio)) * scaleMax;
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* scripted pointer */
    }
    setDragging(true);
    commit(valueFromClientX(e.clientX));
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging || disabled) return;
    commit(valueFromClientX(e.clientX));
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
  }

  const endClock = hasValue ? scale.clock(current) : '—';

  return (
    <div
      ref={rootRef}
      className={styles.rulerCard}
      data-control="time-ruler"
      data-answered={hasValue ? 'true' : 'false'}
    >
      {/* Spring-floating duration pill above ruler (upstream TimeRuler badge) */}
      <div ref={badgeLaneRef} className={styles.trBadgeLane} dir="ltr">
        <div
          ref={badgeRef}
          className={styles.trSpringBadge}
          data-answered={hasValue ? 'true' : 'false'}
          aria-live="polite"
        >
          <bdi dir="auto">
            {hasValue
              ? durationText(current, locale)
              : locale === 'ar'
                ? 'اختر المدة'
                : 'Pick duration'}
          </bdi>
        </div>
      </div>

      <div className={styles.trMainRow} dir="ltr">
        {/* Fixed Start Chip: zero, in the ruler's own unit */}
        <div className={styles.trChip} dir="ltr">
          <span className={styles.trChipLabel}>
            {locale === 'ar' ? 'البداية' : 'Start'}
          </span>
          <span className={styles.trChipVal}>{scale.clock(0)}</span>
        </div>

        {/* Interactive Ruler Track */}
        <div
          ref={rulerRef}
          dir="ltr"
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={hasValue ? current : undefined}
          aria-valuetext={
            hasValue
              ? durationText(current, locale)
              : locale === 'ar'
                ? 'لم يتم الاختيار'
                : 'Not selected'
          }
          className={styles.trRulerTrack}
          style={{ cursor: dragging ? 'grabbing' : 'grab' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={(e) => {
            if (disabled) return;
            const big = e.shiftKey ? Math.max(15, scale.major / 2) : step;
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              commit((hasValue ? current : min - big) + big);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              commit((hasValue ? current : min) - big);
            } else if (e.key === 'Home') {
              e.preventDefault();
              commit(min);
            } else if (e.key === 'End') {
              e.preventDefault();
              commit(max);
            }
          }}
        >
          <div className={styles.trTicksLayer} aria-hidden>
            {ticks.map((v, i) => {
              const isMajor = v % scale.major === 0;
              const isPassed = hasValue && v <= current + 0.5;
              const leftPct = (v / scaleMax) * 100;
              return (
                <span
                  key={v}
                  ref={(el) => {
                    tickRefs.current[i] = el;
                  }}
                  className={styles.trTick}
                  data-major={isMajor ? 'true' : undefined}
                  data-passed={isPassed ? 'true' : undefined}
                  style={{
                    left: `calc(${INSET}px + ${leftPct / 100} * (100% - ${INSET * 2}px))`,
                  }}
                />
              );
            })}
            <div
              ref={cursorRef}
              className={styles.trCursor}
              data-active={hasValue ? 'true' : 'false'}
            />
          </div>
          <div className={styles.trAxis} aria-hidden>
            {scale.axis.map((mark) => (
              <span key={mark}>{mark}</span>
            ))}
          </div>
        </div>

        {/* Rolling End Duration Chip */}
        <div className={styles.trChip} dir="ltr">
          <span className={styles.trChipLabel}>
            {locale === 'ar' ? 'المدة' : 'Total'}
          </span>
          <span className={styles.trChipVal}>
            {hasValue ? <RollText text={endClock} /> : '—'}
          </span>
        </div>
      </div>

      {/* Presets row (45 / 60 / 90 / 120) — @ddoemonn/segmented-control (id 23552) */}
      <PresetSegmentedControl
        label={label}
        value={
          hasValue && presets.includes(current) ? String(current) : undefined
        }
        disabled={disabled}
        options={presets.map((minutes) => ({
          value: String(minutes),
          label: durationText(minutes, locale),
        }))}
        onValueChange={(next) => {
          const parsed = Number(next);
          if (Number.isFinite(parsed)) onChange(parsed);
        }}
      />
    </div>
  );
}
