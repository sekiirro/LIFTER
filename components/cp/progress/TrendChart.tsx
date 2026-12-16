'use client';

import {
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import type { Locale } from '../../../lib/design/preferences';
import { formatUiNumber } from '../../../lib/i18n/format-digits';
import type { TrendPoint } from '../../../lib/client-portal/progress';
import styles from './Progress.module.css';

const W = 640;
const H = 200;
const PAD_TOP = 18;
const PAD_BOTTOM = 14;

const day = (iso: string) =>
  Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

function shortDate(iso: string, locale: Locale) {
  return new Intl.DateTimeFormat(
    locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
    {
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    },
  ).format(new Date(day(iso)));
}

/**
 * Measurement trend (structure from 21st Balance Chart 30538): area line with a
 * fading wash, no y-axis, labels-only time axis, pointer/finger/arrow-key scrub
 * with a readout card; dot and crosshair live in HTML so they stay round. Time
 * runs left→right in both languages (S83-PO-11). Colour is the neutral accent:
 * no goal direction exists to call a change good or bad (CP-BG-11).
 */
export function TrendChart({
  points,
  unit,
  locale,
  label,
}: {
  points: TrendPoint[];
  unit: string | null;
  locale: Locale;
  label: string;
}) {
  const gradient = useId();
  const plot = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    const t0 = day(points[0]!.date);
    const t1 = day(points.at(-1)!.date);
    const tspan = t1 - t0 || 1;
    const vals = points.map((p) => p.value);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.15;
    const vmin = lo - pad;
    const vmax = hi + pad;
    const xy = points.map((p) => ({
      x: points.length === 1 ? W / 2 : ((day(p.date) - t0) / tspan) * W,
      y:
        PAD_TOP +
        (1 - (p.value - vmin) / (vmax - vmin || 1)) *
          (H - PAD_TOP - PAD_BOTTOM),
    }));
    const line = xy
      .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${xy.at(-1)!.x.toFixed(1)},${H} L${xy[0]!.x.toFixed(1)},${H} Z`;
    const ticks =
      points.length <= 1
        ? [0]
        : [
            ...new Set([
              0,
              Math.round((points.length - 1) / 2),
              points.length - 1,
            ]),
          ];
    return { xy, line, area, ticks };
  }, [points]);

  const value = (v: number) =>
    `${formatUiNumber(v, locale)}${unit ? ` ${unit}` : ''}`;
  const last = points.length - 1;
  const active = hover ?? null;
  const at = active !== null ? geo.xy[active]! : null;
  const end = geo.xy[last]!;

  const scrub = (e: PointerEvent<HTMLDivElement>) => {
    const rect = plot.current?.getBoundingClientRect();
    if (!rect || !rect.width) return;
    const x = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    geo.xy.forEach((p, i) => {
      if (Math.abs(p.x - x) < Math.abs(geo.xy[best]!.x - x)) best = i;
    });
    setHover(best);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const cur = hover ?? last;
    // Time always runs left→right, so ArrowRight = later in both languages.
    const next =
      e.key === 'ArrowLeft'
        ? Math.max(0, cur - 1)
        : e.key === 'ArrowRight'
          ? Math.min(last, cur + 1)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (e.key === 'Escape') setHover(null);
    if (next === null) return;
    e.preventDefault();
    setHover(next);
  };

  return (
    <div className={styles.chart} dir="ltr">
      <div
        ref={plot}
        className={styles.plot}
        tabIndex={0}
        role="group"
        aria-label={label}
        onFocus={() => setHover((h) => h ?? last)}
        onBlur={() => setHover(null)}
        onKeyDown={onKey}
        onPointerDown={scrub}
        onPointerMove={scrub}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setHover(null);
        }}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className={styles.svg}
          aria-hidden
        >
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className={styles.washTop} />
              <stop offset="100%" className={styles.washBottom} />
            </linearGradient>
          </defs>
          {points.length > 1 ? (
            <>
              <path
                d={geo.area}
                fill={`url(#${gradient})`}
                className={styles.area}
              />
              <path
                d={geo.line}
                className={styles.line}
                vectorEffect="non-scaling-stroke"
              />
            </>
          ) : null}
        </svg>
        {geo.xy.map((p, i) => (
          <i
            key={points[i]!.id}
            aria-hidden
            className={styles.point}
            data-end={i === last ? '' : undefined}
            style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` }}
          />
        ))}
        {at ? (
          <>
            <i
              aria-hidden
              className={styles.crosshair}
              style={{ left: `${(at.x / W) * 100}%` }}
            />
            <i
              aria-hidden
              className={styles.focusDot}
              style={{
                left: `${(at.x / W) * 100}%`,
                top: `${(at.y / H) * 100}%`,
              }}
            />
          </>
        ) : null}
        <div
          className={styles.readout}
          role="status"
          data-side={at && at.x / W > 0.5 ? 'left' : 'right'}
          hidden={!at}
          style={
            at
              ? {
                  left: `${(at.x / W) * 100}%`,
                  top: `clamp(0px, calc(${(at.y / H) * 100}% - 26px), calc(100% - 52px))`,
                }
              : { left: `${(end.x / W) * 100}%` }
          }
        >
          {active !== null ? (
            <>
              <span className={styles.readValue}>
                {value(points[active]!.value)}
              </span>
              <span className={styles.readDate}>
                {shortDate(points[active]!.date, locale)}
              </span>
            </>
          ) : null}
        </div>
      </div>
      <div className={styles.axis} aria-hidden>
        {geo.ticks.map((i) => (
          <span
            key={i}
            style={
              points.length === 1
                ? { insetInlineStart: '50%', transform: 'translateX(-50%)' }
                : i === 0
                  ? { insetInlineStart: 0 }
                  : i === last
                    ? { insetInlineEnd: 0 }
                    : {
                        insetInlineStart: `${(geo.xy[i]!.x / W) * 100}%`,
                        transform: 'translateX(-50%)',
                      }
            }
          >
            {shortDate(points[i]!.date, locale)}
          </span>
        ))}
      </div>
    </div>
  );
}
