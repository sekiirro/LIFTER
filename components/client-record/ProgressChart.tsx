'use client';

/*
 * Measured-width time chart. X is real time (never equal spacing), one point draws a dot and no line,
 * gaps over 21 days are dashed instead of interpolated, and the y axis starts where the data does.
 * The axis stays left-to-right in Arabic. Pointer, touch and arrow keys all move the inspected point.
 */
import {
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';

type Point = { id: string; on: string; value: number };

const GAP_DAYS = 21;

const PAD = { l: 48, r: 16, t: 16, b: 30 };

function niceTicks(lo: number, hi: number, count = 4) {
  const span = hi - lo || Math.abs(hi) || 1;
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const start = Math.floor(lo / step) * step;
  const out: number[] = [];
  for (let v = start; v <= hi + step * 0.999; v += step)
    out.push(Number(v.toFixed(6)));
  return out;
}

export function ProgressChart({
  points,
  label,
  fmt,
  dateFmt,
  unit,
  colDate,
  colValue,
  colUnit,
}: {
  points: readonly Point[];
  label: string;
  fmt: (n: number) => string;
  dateFmt: (on: string) => string;
  unit: string | null;
  colDate: string;
  colValue: string;
  colUnit: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [measured, setMeasured] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const gradient = useId();
  const [height, setHeight] = useState(260);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const read = () => {
      setWidth(el.clientWidth);
      setHeight(el.clientHeight);
      setMeasured(true);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(() => {
    const times = points.map((p) => Date.parse(p.on.slice(0, 10)));
    const t0 = times[0]!;
    const t1 = times[times.length - 1]!;
    const values = points.map((p) => p.value);
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    const pad = (hi - lo || Math.abs(hi) * 0.1 || 1) * 0.15;
    lo -= pad;
    hi += pad;
    const ticks = niceTicks(lo, hi);
    const yLo = Math.min(lo, ticks[0]!);
    const yHi = Math.max(hi, ticks[ticks.length - 1]!);
    const inner = width - PAD.l - PAD.r;
    const x = (t: number) =>
      t1 === t0 ? PAD.l + inner / 2 : PAD.l + ((t - t0) / (t1 - t0)) * inner;
    const y = (v: number) =>
      PAD.t + (1 - (v - yLo) / (yHi - yLo)) * (height - PAD.t - PAD.b);
    const coords = points.map((p, i) => [x(times[i]!), y(p.value)] as const);
    const count = t1 === t0 ? 1 : Math.min(5, points.length);
    const xTicks = Array.from({ length: count }, (_, i) =>
      Math.round(t0 + ((t1 - t0) * i) / Math.max(1, count - 1)),
    );
    return { times, ticks, coords, x, y, xTicks, t0, t1 };
  }, [points, width, height]);

  const { times, ticks, coords, x, y, xTicks } = geometry;
  const inspected = Math.min(active ?? points.length - 1, points.length - 1);
  const current = points[inspected]!;
  const [cx, cy] = coords[inspected]!;

  const segments: { d: string; dashed: boolean }[] = [];
  for (let i = 1; i < coords.length; i += 1) {
    const [x0, y0] = coords[i - 1]!;
    const [x1, y1] = coords[i]!;
    segments.push({
      d: `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`,
      dashed: (times[i]! - times[i - 1]!) / 86_400_000 > GAP_DAYS,
    });
  }
  const area =
    coords.length > 1
      ? `M${coords[0]![0].toFixed(1)} ${height - PAD.b}` +
        coords
          .map(([px, py]) => `L${px.toFixed(1)} ${py.toFixed(1)}`)
          .join('') +
        `L${coords[coords.length - 1]![0].toFixed(1)} ${height - PAD.b}Z`
      : null;

  function nearest(clientX: number, rect: DOMRect) {
    const px = clientX - rect.left;
    let best = 0;
    for (let i = 1; i < coords.length; i += 1)
      if (Math.abs(coords[i]![0] - px) < Math.abs(coords[best]![0] - px))
        best = i;
    return best;
  }
  const move = (event: PointerEvent<SVGSVGElement>) =>
    setActive(
      nearest(event.clientX, event.currentTarget.getBoundingClientRect()),
    );
  const keys = (event: KeyboardEvent<SVGSVGElement>) => {
    const step =
      event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (event.key === 'Home') setActive(0);
    else if (event.key === 'End') setActive(points.length - 1);
    else if (step) {
      event.preventDefault();
      setActive(Math.min(points.length - 1, Math.max(0, inspected + step)));
    }
  };

  const tooltipLeft = Math.min(Math.max(cx, 70), width - 70);
  const text = `${fmt(current.value)}${unit ? ` ${unit}` : ''}`;

  return (
    <figure className="m-0 min-w-0" dir="ltr">
      <div ref={wrap} className="relative h-[clamp(260px,38vh,420px)] w-full">
        <svg
          width={width}
          height={height}
          className="block touch-pan-y select-none overflow-visible"
          style={{ visibility: measured ? 'visible' : 'hidden' }}
          role="group"
          tabIndex={0}
          aria-label={`${label}: ${points.length}`}
          onPointerMove={move}
          onPointerDown={move}
          onPointerLeave={() => setActive(null)}
          onKeyDown={keys}
          onFocus={() => setActive((point) => point ?? points.length - 1)}
          onBlur={() => setActive(null)}
        >
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop
                offset="0"
                stopColor="var(--record-chart, var(--tint))"
                stopOpacity="0.10"
              />
              <stop
                offset="1"
                stopColor="var(--record-chart, var(--tint))"
                stopOpacity="0.10"
              />
            </linearGradient>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={PAD.l}
                x2={width - PAD.r}
                y1={y(tick)}
                y2={y(tick)}
                stroke="var(--separator)"
                strokeWidth="0.5"
              />
              <text
                x={PAD.l - 8}
                y={y(tick) + 4}
                textAnchor="end"
                fontSize="12"
                fill="var(--label-2-solid, var(--label-2))"
              >
                {fmt(tick)}
              </text>
            </g>
          ))}
          {xTicks.map((t, i) => (
            <text
              key={t}
              x={x(t)}
              y={height - 8}
              textAnchor={
                xTicks.length === 1
                  ? 'middle'
                  : i === 0
                    ? 'start'
                    : i === xTicks.length - 1
                      ? 'end'
                      : 'middle'
              }
              fontSize="12"
              fill="var(--label-2-solid, var(--label-2))"
            >
              {dateFmt(new Date(t).toISOString())}
            </text>
          ))}
          {area && <path d={area} fill={`url(#${gradient})`} />}
          {segments.map((segment, i) => (
            <path
              key={i}
              d={segment.d}
              fill="none"
              stroke="var(--record-chart, var(--tint))"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={segment.dashed ? '2 6' : undefined}
            />
          ))}
          {active !== null && (
            <line
              x1={cx}
              x2={cx}
              y1={PAD.t}
              y2={height - PAD.b}
              stroke="var(--label-3)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}
          {coords.map(([px, py], i) => (
            <circle
              key={points[i]!.id}
              cx={px}
              cy={py}
              r={active !== null && i === inspected ? 6 : 4}
              fill="var(--record-chart, var(--tint))"
              stroke="var(--bg)"
              strokeWidth="2"
              style={{ transition: 'r 120ms' }}
            />
          ))}
        </svg>
        {active !== null && (
          <div
            aria-live="polite"
            className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-lg continuous bg-bg px-2.5 py-1.5 text-footnote shadow-popover"
            style={{
              left: tooltipLeft,
              top: Math.max(0, cy - 52),
              transition: 'left 120ms, top 120ms',
            }}
          >
            <span className="block text-caption-1 text-label-secondary">
              {dateFmt(current.on)}
            </span>
            <span className="font-semibold tabular-nums text-label">
              {text}
            </span>
          </div>
        )}
      </div>
      <figcaption className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">{colDate}</th>
              <th scope="col">{colValue}</th>
              {unit && <th scope="col">{colUnit}</th>}
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.id}>
                <td>{dateFmt(p.on)}</td>
                <td>{fmt(p.value)}</td>
                {unit && <td>{unit}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}
