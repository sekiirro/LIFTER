'use client';

/*
 * 21st kevingirelli Bar Chart (id 35239), adapted for one currency per day of a month.
 * Upstream: components/vendor/kevingirelli__bar-chart/commit-a/upstream/component.tsx
 * Kept: rounded-end barPath, one slider over all bars (arrows/Home/End), nearest-bar
 * pointer tracking, dim-others, gliding tooltip, ResizeObserver sizing, stagger.
 * Deltas: click/Enter filters a day, future days are dashed and unselectable,
 * zero days keep a baseline dot, CSS entrance (upstream hook was not delivered),
 * project tokens, time axis stays left to right in RTL.
 */
import {
  useCallback,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import styles from './board.module.css';

const HEIGHT = 56;

function barPath(x: number, y: number, width: number, height: number) {
  if (width <= 0 || height <= 0) return '';
  const r = Math.max(0, Math.min(3, width / 2, height));
  return `M${x} ${y + height}L${x} ${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}L${x + width - r} ${y}A${r} ${r} 0 0 1 ${x + width} ${y + r}L${x + width} ${y + height}Z`;
}

export function DayBars({
  values,
  lastDay,
  selected,
  onSelect,
  tone,
  label,
  describe,
}: {
  /** One entry per day of the month. */
  values: number[];
  /** Days after this one have not happened yet. */
  lastDay: number;
  selected: number | null;
  onSelect: (day: number | null) => void;
  tone: string;
  label: string;
  describe: (day: number) => string;
}) {
  const [width, setWidth] = useState(300);
  const [active, setActive] = useState<number | null>(null);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry?.contentRect.width) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const band = width / values.length;
  const max = Math.max(1, ...values);
  const clamp = (index: number) =>
    Math.min(Math.max(index, 0), Math.min(lastDay, values.length) - 1);
  const current = active ?? (selected ? selected - 1 : clamp(lastDay - 1));

  const onPointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || lastDay < 1) return;
    setActive(
      clamp(
        Math.floor(((event.clientX - box.left) / box.width) * values.length),
      ),
    );
  };
  const toggle = (index: number) => {
    if (index < 0 || index >= lastDay) return;
    onSelect(selected === index + 1 ? null : index + 1);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (lastDay < 1) return;
    const moves: Record<string, number> = {
      ArrowLeft: current - 1,
      ArrowRight: current + 1,
      Home: 0,
      End: lastDay - 1,
    };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      toggle(current);
      return;
    }
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setActive(clamp(next));
  };

  return (
    <div
      ref={measure}
      dir="ltr"
      className={styles.dayBars}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={values.length}
      aria-valuenow={current + 1}
      aria-valuetext={describe(current + 1)}
      data-tone={tone}
      onPointerMove={onPointer}
      onPointerLeave={() => setActive(null)}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        toggle(
          Math.floor(((event.clientX - box.left) / box.width) * values.length),
        );
      }}
      onFocus={() => setActive(current)}
      onBlur={() => setActive(null)}
      onKeyDown={onKeyDown}
    >
      <svg
        aria-hidden
        viewBox={`0 0 ${width} ${HEIGHT}`}
        preserveAspectRatio="none"
      >
        {values.map((value, index) => {
          const thickness = Math.max(2, band * 0.7);
          const x = index * band + (band - thickness) / 2;
          if (index >= lastDay)
            return (
              <line
                key={index}
                x1={x}
                x2={x + thickness}
                y1={HEIGHT - 1}
                y2={HEIGHT - 1}
                className={styles.future}
              />
            );
          if (value === 0)
            return (
              <circle
                key={index}
                cx={x + thickness / 2}
                cy={HEIGHT - 2}
                r={1.5}
                className={styles.zero}
              />
            );
          const height = Math.max(4, (value / max) * (HEIGHT - 4));
          return (
            <path
              key={index}
              d={barPath(x, HEIGHT - height, thickness, height)}
              className={styles.dayBar}
              data-dimmed={
                (active !== null && active !== index) ||
                (active === null && selected !== null && selected !== index + 1)
                  ? ''
                  : undefined
              }
              style={{ animationDelay: `${index * 12}ms` }}
            />
          );
        })}
      </svg>
      <span
        className={styles.tip}
        data-open={active !== null || undefined}
        data-flip={current > values.length / 2 || undefined}
        style={{ left: `${((current + 0.5) / values.length) * 100}%` }}
        aria-hidden
      >
        {describe(current + 1)}
      </span>
    </div>
  );
}
