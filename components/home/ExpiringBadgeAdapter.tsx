'use client';

/*
 * C33 Expiring Badge (dhxwhy) adapted from components/vendor/dhxwhy__expiring-badge/expiring-badge.tsx.
 * Preserved upstream: countdown clock, rimPath SVG progress, RollText character roll (ROLL_MS 360),
 * width morph (MORPH_MS 240), rim entry (ENTER_MS 360), EASE cubic-bezier(0.22, 1, 0.36, 1).
 * Permitted deltas: WCAG 1.4.13 collision-aware tooltip (Escape closes while preserving focus,
 * hoverable pointer bridge onto tooltip, touch toggle + outside dismiss) (P03-09),
 * canonical Apple typography roles (home-cap / t-caption-2 instead of text-xs / text-[11px]) (P03-17),
 * coarse-pointer touch target hit area (P03-08).
 */
import * as React from 'react';
import { CircleOff, Clock } from 'lucide-react';
import type {
  ExpiringBadgePhase,
  ExpiringBadgeProps,
  ExpiringBadgeRemaining,
  ExpiringBadgeTime,
  ExpiringBadgeTone,
} from '../vendor/dhxwhy__expiring-badge/expiring-badge';
import {
  describeRemaining,
  rimPath,
} from '../vendor/dhxwhy__expiring-badge/expiring-badge';

export type { ExpiringBadgeRemaining };

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ENTER_MS = 360;
const MORPH_MS = 240;
const ROLL_MS = 360;
const FRAME_WINDOW_MS = 3 * MINUTE;

const TONE_VAR: { [tone in ExpiringBadgeTone]: string } = {
  'chart-1': 'var(--color-chart-1)',
  'chart-2': 'var(--color-chart-2)',
  'chart-3': 'var(--color-chart-3)',
  'chart-4': 'var(--color-chart-4)',
  'chart-5': 'var(--color-chart-5)',
  muted: 'var(--color-muted-foreground)',
};

const COLOR_VAR: { [phase in ExpiringBadgePhase]: string } = {
  ok: 'var(--eb-tone)',
  warn: 'var(--eb-warn)',
  danger: 'var(--color-destructive)',
  expired:
    'color-mix(in oklab, var(--color-muted-foreground) 70%, var(--color-foreground))',
};

const SURFACE: { [phase in ExpiringBadgePhase]: string } = {
  ok: 'var(--eb-surface)',
  warn: 'color-mix(in oklch, var(--eb-warn) 9%, var(--eb-surface))',
  danger:
    'color-mix(in oklch, var(--color-destructive) 10%, var(--eb-surface))',
  expired: 'var(--eb-expired-surface)',
};

const TEXT: { [phase in ExpiringBadgePhase]: string } = {
  ok: 'var(--color-foreground)',
  warn: 'var(--color-foreground)',
  danger:
    'color-mix(in oklab, var(--color-destructive) 80%, var(--color-foreground))',
  expired:
    'color-mix(in oklab, var(--color-muted-foreground) 70%, var(--color-foreground))',
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const easeOutCubic = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const isDigit = (char: string) => char >= '0' && char <= '9';

function toMs(value: ExpiringBadgeTime | undefined): number | null {
  if (value === undefined) return null;
  const ms =
    value instanceof Date
      ? value.getTime()
      : typeof value === 'number'
        ? value
        : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function useReducedMotion() {
  const [reduced, setReduced] = React.useState(() =>
    typeof window === 'undefined'
      ? true
      : window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  React.useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return reduced;
}

function RollCell({ char, reduced }: { char: string; reduced: boolean }) {
  const [state, setState] = React.useState({
    char,
    leaving: null as string | null,
    down: false,
    turn: 0,
  });
  const inRef = React.useRef<HTMLSpanElement | null>(null);
  const outRef = React.useRef<HTMLSpanElement | null>(null);
  const timer = React.useRef(0);

  if (char !== state.char) {
    const down =
      isDigit(char) && isDigit(state.char)
        ? Number(char) < Number(state.char)
        : false;
    setState({
      char,
      leaving: reduced ? null : state.char,
      down,
      turn: state.turn + 1,
    });
  }

  React.useLayoutEffect(() => {
    if (state.leaving === null) return;
    const enterFrom = state.down ? -100 : 100;
    const exitTo = state.down ? 100 : -100;
    const incoming = inRef.current;
    const outgoing = outRef.current;
    if (incoming && typeof incoming.animate === 'function')
      incoming.animate(
        [
          { transform: `translateY(${enterFrom}%)`, opacity: 0 },
          { transform: 'translateY(0)', opacity: 1 },
        ],
        { duration: ROLL_MS, easing: EASE },
      );
    if (outgoing && typeof outgoing.animate === 'function')
      outgoing.animate(
        [
          { transform: 'translateY(0)', opacity: 1 },
          { transform: `translateY(${exitTo}%)`, opacity: 0 },
        ],
        { duration: ROLL_MS, easing: EASE, fill: 'forwards' },
      );
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => setState((current) => ({ ...current, leaving: null })),
      ROLL_MS + 40,
    );
  }, [state.turn, state.leaving, state.down]);

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <span
      data-cell
      data-rolling={state.leaving !== null ? 'true' : undefined}
      className="relative inline-block overflow-hidden whitespace-pre"
    >
      <span ref={inRef} data-cell-in className="inline-block">
        {state.char}
      </span>
      {state.leaving !== null && (
        <span
          ref={outRef}
          data-cell-out
          aria-hidden="true"
          className="absolute inset-0"
        >
          {state.leaving}
        </span>
      )}
    </span>
  );
}

function RollText({ text, reduced }: { text: string; reduced: boolean }) {
  // Keep cursive Arabic joined as a single shaping run instead of splitting per character.
  if (/[\u0600-\u06FF]/.test(text)) {
    return (
      <span data-roll className="inline-flex whitespace-pre">
        {text}
      </span>
    );
  }
  const chars = [...text];
  return (
    <span data-roll className="inline-flex whitespace-pre">
      {chars.map((char, index) => (
        <RollCell key={index} char={char} reduced={reduced} />
      ))}
    </span>
  );
}

export function ExpiringBadgeAdapter({
  expiresAt,
  startedAt,
  duration,
  label,
  expiredLabel = 'Expired',
  tone = 'chart-1',
  warnAt = 0.15,
  dangerAt = 0.05,
  live = false,
  icon,
  expiredIcon,
  rim = true,
  tooltip,
  name,
  locale = 'en-US',
  onExpire,
  now,
  speed = 1,
  enterDelay = 0,
  className = '',
  style,
  tabIndex = 0,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  onKeyDown,
  onClick,
  ref,
  ...rest
}: ExpiringBadgeProps) {
  const reduced = useReducedMotion();
  const baseId = React.useId();
  const tooltipId = `${baseId}-tooltip`;
  const nowRef = React.useRef(now);
  const onExpireRef = React.useRef(onExpire);
  const anchor = React.useRef<number | null>(null);

  React.useLayoutEffect(() => {
    nowRef.current = now;
    onExpireRef.current = onExpire;
  });

  const clock = React.useCallback(() => {
    const real = nowRef.current ? nowRef.current() : Date.now();
    if (anchor.current === null) anchor.current = real;
    return speed === 1
      ? real
      : anchor.current + (real - anchor.current) * speed;
  }, [speed]);

  const [mountTime] = React.useState(() => (now ? now() : Date.now()));
  const [t, setT] = React.useState(mountTime);

  const endInput = toMs(expiresAt);
  const startInput = toMs(startedAt);
  let end = endInput;
  let start = startInput;
  if (end === null && duration !== undefined) {
    if (start === null) start = mountTime;
    end = start + duration;
  }
  if (start === null && end !== null && duration !== undefined)
    start = end - duration;
  const total =
    end !== null && start !== null && end > start ? end - start : null;
  const expired = end !== null && t >= end;
  const msLeft = end === null ? Infinity : Math.max(0, end - t);
  const fraction =
    total !== null && end !== null ? clamp01((end - t) / total) : null;
  const hasRim = rim && total !== null;
  const phase: ExpiringBadgePhase = expired
    ? 'expired'
    : fraction !== null && fraction <= dangerAt
      ? 'danger'
      : fraction !== null && fraction <= warnAt
        ? 'warn'
        : 'ok';
  const remaining = describeRemaining(msLeft, fraction, expired);
  const content = expired
    ? expiredLabel
    : typeof label === 'function'
      ? label(remaining)
      : label;
  const text =
    typeof content === 'string' || typeof content === 'number'
      ? String(content)
      : null;
  const labelKey = text ?? (expired ? '\u0000expired' : '\u0000node');
  const target = hasRim && fraction !== null && !expired ? 1 - fraction : 1;

  const rootRef = React.useRef<HTMLSpanElement | null>(null);
  const bodyRef = React.useRef<HTMLSpanElement | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const trackRef = React.useRef<SVGPathElement | null>(null);
  const progressRef = React.useRef<SVGPathElement | null>(null);
  const frame = React.useRef(0);
  const tween = React.useRef<Animation | null>(null);
  const widthMorph = React.useRef<Animation | null>(null);
  const lastWidth = React.useRef(0);
  const span = React.useRef({ end, total, speed });
  const enter = React.useRef({ start: 0, end: 0 });
  const [initialOffset] = React.useState(() =>
    !reduced && hasRim ? 1 : target,
  );
  const [didExpireLive, setDidExpireLive] = React.useState(false);
  const wasExpired = React.useRef(expired);

  React.useLayoutEffect(() => {
    span.current = { end, total, speed };
  });

  // WCAG 1.4.13 tooltip state: dismissible via Escape while keeping focus, hoverable, touch toggleable
  const [hover, setHover] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [tapped, setTapped] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const [tipAlign, setTipAlign] = React.useState<'start' | 'center' | 'end'>(
    'center',
  );
  const announcement =
    expired && didExpireLive
      ? `${name ?? (typeof label === 'string' ? label : 'Badge')} expired`
      : '';

  const isTipOpen = (hover || focused || tapped) && !dismissed;

  // Collision-aware horizontal alignment when tooltip opens
  React.useLayoutEffect(() => {
    if (!isTipOpen) return;
    const root = rootRef.current;
    if (!root) return;
    const rect = root.getBoundingClientRect();
    const vw = window.innerWidth;
    if (rect.left < 96) setTipAlign('start');
    else if (vw - rect.right < 96) setTipAlign('end');
    else setTipAlign('center');
  }, [isTipOpen]);

  // Global Escape handler & outside-tap dismissal when open
  React.useEffect(() => {
    if (!isTipOpen) return;
    const onDocKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDismissed(true);
        setTapped(false);
      }
    };
    const onDocPointer = (event: PointerEvent) => {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target as Node | null)
      ) {
        setTapped(false);
        setHover(false);
      }
    };
    document.addEventListener('keydown', onDocKey);
    document.addEventListener('pointerdown', onDocPointer);
    return () => {
      document.removeEventListener('keydown', onDocKey);
      document.removeEventListener('pointerdown', onDocPointer);
    };
  }, [isTipOpen]);

  React.useEffect(() => {
    if (end === null || expired) return;
    const current = clock();
    const left = end - current;
    if (left <= 0) {
      const id = window.setTimeout(() => {
        setT(clock());
        setDidExpireLive(true);
      }, 0);
      return () => window.clearTimeout(id);
    }
    const events = [left];
    if (total !== null) {
      for (const at of [warnAt, dangerAt]) {
        const until = left - at * total;
        if (until > 0) events.push(until);
      }
    }
    if (live) events.push(left % SECOND || SECOND);
    else {
      const unit = left > DAY ? DAY : left > HOUR ? HOUR : MINUTE;
      events.push(left % unit || unit);
    }
    const delay = (Math.min(...events) + 1) / speed;
    const id = window.setTimeout(
      () => {
        const nextNow = clock();
        setT(nextNow);
        if (end !== null && nextNow >= end) setDidExpireLive(true);
      },
      Math.max(16, delay),
    );
    return () => window.clearTimeout(id);
  }, [t, end, total, live, warnAt, dangerAt, speed, clock, expired]);

  React.useEffect(() => {
    if (expired && !wasExpired.current) {
      onExpireRef.current?.();
    }
    wasExpired.current = expired;
  }, [expired]);

  const layout = React.useCallback(() => {
    const root = rootRef.current;
    const svg = svgRef.current;
    if (!root || !svg) return;
    const { width, height } = root.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const d = rimPath(width, height);
    trackRef.current?.setAttribute('d', d);
    progressRef.current?.setAttribute('d', d);
  }, []);

  React.useLayoutEffect(() => {
    layout();
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(layout);
    observer.observe(root);
    return () => observer.disconnect();
  }, [layout, hasRim]);

  const writeOffset = (value: number) => {
    const path = progressRef.current;
    if (path) path.style.strokeDashoffset = String(value);
  };

  const runFrames = React.useCallback(() => {
    if (frame.current) return;
    const step = () => {
      const { end: endAt, total: span0, speed: rate } = span.current;
      const real = performance.now();
      const tNow = clock();
      const f =
        endAt !== null && span0 !== null ? clamp01((endAt - tNow) / span0) : 0;
      const entering = real < enter.current.end;
      const drawn = entering
        ? f * easeOutCubic((real - enter.current.start) / ENTER_MS)
        : f;
      writeOffset(1 - drawn);
      const near =
        endAt !== null &&
        span0 !== null &&
        tNow < endAt &&
        (endAt - tNow) / rate <= FRAME_WINDOW_MS;
      if (entering || near) frame.current = requestAnimationFrame(step);
      else {
        frame.current = 0;
        writeOffset(1 - f);
      }
    };
    frame.current = requestAnimationFrame(step);
  }, [clock]);

  React.useLayoutEffect(() => {
    if (reduced || !hasRim) return;
    const begin = performance.now() + enterDelay;
    enter.current = { start: begin, end: begin + ENTER_MS };
    runFrames();
    return () => {
      if (frame.current) {
        cancelAnimationFrame(frame.current);
        frame.current = 0;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useLayoutEffect(() => {
    const path = progressRef.current;
    if (!path) return;
    const nearEnd =
      end !== null &&
      total !== null &&
      !expired &&
      (end - t) / speed <= FRAME_WINDOW_MS;
    if (!reduced && nearEnd && hasRim) {
      runFrames();
      return;
    }
    if (frame.current) return;
    const current = Number.parseFloat(
      path.style.strokeDashoffset || String(target),
    );
    tween.current?.cancel();
    writeOffset(target);
    if (
      reduced ||
      !Number.isFinite(current) ||
      Math.abs(current - target) < 0.01 ||
      typeof path.animate !== 'function'
    )
      return;
    tween.current = path.animate(
      [
        { strokeDashoffset: String(current) },
        { strokeDashoffset: String(target) },
      ],
      { duration: 380, easing: EASE },
    );
  }, [target, t, end, total, speed, expired, reduced, hasRim, runFrames]);

  React.useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current);
      tween.current?.cancel();
    },
    [],
  );

  React.useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const previous = widthMorph.current;
    const midway =
      previous && previous.playState === 'running'
        ? body.getBoundingClientRect().width
        : null;
    previous?.cancel();
    widthMorph.current = null;
    const next = body.getBoundingClientRect().width;
    const from = midway ?? lastWidth.current;
    lastWidth.current = next;
    if (
      !from ||
      Math.abs(next - from) < 0.5 ||
      reduced ||
      typeof body.animate !== 'function'
    )
      return;
    widthMorph.current = body.animate(
      [{ width: `${from}px` }, { width: `${next}px` }],
      { duration: MORPH_MS, easing: EASE },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [labelKey]);

  const dateText = React.useMemo(() => {
    if (end === null) return null;
    try {
      return new Intl.DateTimeFormat(locale, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(end);
    } catch {
      return new Date(end).toLocaleString();
    }
  }, [end, locale]);

  const tip =
    tooltip === false
      ? null
      : tooltip !== undefined
        ? tooltip
        : dateText === null
          ? null
          : `${expired ? 'Expired' : 'Expires'} ${dateText}`;
  const showIcon = icon !== null && (icon !== undefined || end !== null);

  const alignClass =
    tipAlign === 'start'
      ? 'left-0'
      : tipAlign === 'end'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      {...rest}
      ref={(node) => {
        rootRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref)
          (ref as { current: HTMLSpanElement | null }).current = node;
      }}
      data-slot="expiring-badge"
      suppressHydrationWarning
      data-phase={phase}
      data-expired={expired ? 'true' : 'false'}
      data-fraction={fraction === null ? undefined : fraction.toFixed(3)}
      data-rim={hasRim ? 'true' : 'false'}
      data-live={live ? 'true' : undefined}
      data-ms={Number.isFinite(msLeft) ? Math.round(msLeft) : undefined}
      tabIndex={tabIndex}
      aria-describedby={tip !== null ? tooltipId : undefined}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        if (event.pointerType !== 'touch') {
          setDismissed(false);
          setHover(true);
        }
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event);
        if (event.pointerType !== 'touch') {
          setHover(false);
        }
      }}
      onFocus={(event) => {
        onFocus?.(event);
        setDismissed(false);
        setFocused(true);
      }}
      onBlur={(event) => {
        onBlur?.(event);
        setFocused(false);
        setHover(false);
        setTapped(false);
        setDismissed(false);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.key === 'Escape') {
          event.stopPropagation();
          setDismissed(true);
          setTapped(false);
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          setDismissed(false);
          setTapped((prev) => !prev);
        }
      }}
      onClick={(event) => {
        onClick?.(event);
        setDismissed(false);
        setTapped((prev) => !prev);
      }}
      style={
        {
          ...style,
          '--eb-tone': TONE_VAR[tone],
          '--eb-color': COLOR_VAR[phase],
        } as React.CSSProperties
      }
      className={`group relative inline-flex min-h-[var(--hit-min)] shrink-0 items-center cursor-pointer rounded-full align-middle outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [--eb-expired-surface:var(--color-muted)] [--eb-surface:var(--color-card)] [--eb-warn:var(--color-chart-5)] dark:[--eb-expired-surface:var(--fill-4)] dark:[--eb-surface:var(--color-muted)] dark:[--eb-warn:var(--color-chart-3)] ${className}`}
    >
      <span
        ref={bodyRef}
        data-body
        className="home-cap relative inline-flex min-h-7 items-center gap-1.5 overflow-hidden rounded-full px-2.5 text-xs font-medium tabular-nums transition-[background-color,color] duration-300 motion-reduce:transition-none"
        style={{ backgroundColor: SURFACE[phase], color: TEXT[phase] }}
      >
        {showIcon && (
          <span
            data-icon
            aria-hidden="true"
            className="relative grid size-3 shrink-0 place-items-center transition-colors duration-300 motion-reduce:transition-none [&_svg]:size-3"
            style={{ color: 'var(--eb-color)' }}
          >
            <span
              data-icon-live
              className={`col-start-1 row-start-1 flex transition-opacity duration-300 motion-reduce:transition-none ${expired ? 'opacity-0' : 'opacity-100'}`}
            >
              {icon ?? <Clock />}
            </span>
            <span
              data-icon-expired
              className={`col-start-1 row-start-1 flex transition-opacity duration-300 motion-reduce:transition-none ${expired ? 'opacity-100' : 'opacity-0'}`}
            >
              {expiredIcon ?? <CircleOff />}
            </span>
          </span>
        )}
        <span data-label className="inline-flex whitespace-nowrap">
          {text !== null ? <RollText text={text} reduced={reduced} /> : content}
        </span>
      </span>
      {hasRim && (
        <svg
          ref={svgRef}
          data-rim
          aria-hidden="true"
          preserveAspectRatio="none"
          className={`pointer-events-none absolute inset-0 size-full overflow-visible transition-opacity duration-300 motion-reduce:transition-none ${expired ? 'opacity-0' : 'opacity-100'}`}
        >
          <path
            ref={trackRef}
            data-rim-track
            pathLength={1}
            fill="none"
            stroke="var(--color-border)"
            strokeWidth={1.5}
          />
          <path
            ref={progressRef}
            data-rim-progress
            suppressHydrationWarning
            pathLength={1}
            fill="none"
            stroke="var(--eb-color)"
            strokeWidth={1.5}
            strokeDasharray="1 1"
            style={{
              strokeDashoffset: initialOffset,
              transition: reduced ? 'none' : 'stroke 300ms',
            }}
          />
        </svg>
      )}
      {/* WCAG 1.4.13 hoverable, dismissible (Escape), collision-aware tooltip with hover bridge */}
      {tip !== null && (
        <span
          className={`absolute bottom-full z-20 pb-2 ${alignClass} ${isTipOpen ? 'pointer-events-auto' : 'pointer-events-none'}`}
          onPointerEnter={() => {
            setDismissed(false);
            setHover(true);
          }}
          onPointerLeave={() => setHover(false)}
        >
          <span
            id={tooltipId}
            role="tooltip"
            data-tooltip
            data-shown={isTipOpen ? 'true' : 'false'}
            className={`home-cap block max-w-[calc(100vw-2rem)] whitespace-nowrap rounded-[var(--radius-sm)] bg-foreground px-2.5 py-1 font-medium text-background shadow-[var(--shadow-popover)] transition-opacity duration-150 motion-reduce:transition-none ${isTipOpen ? 'opacity-100' : 'opacity-0'}`}
          >
            {tip}
          </span>
        </span>
      )}
      <span role="status" aria-live="polite" data-announce className="sr-only">
        {announcement}
      </span>
    </span>
  );
}
