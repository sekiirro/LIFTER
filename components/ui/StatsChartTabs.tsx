'use client';

/*
 * C56 infiniterraetincelle/stats-chart-tabs (21st id 47779, PrequelUI Animate, MIT), Commit B (P13W).
 * Upstream: components/vendor/infiniterraetincelle__stats-chart-tabs/commit-a/upstream/component.tsx. Delta table: DELTA-P13W.md.
 * Kept: tab pill layoutId spring, AnimatedValue counter, self-drawing paths, bars, marker/goal/average/peak, hover + keyboard
 * tooltip, loading and empty states, arrow/Home/End tab keys.
 * Deltas: Apple semantic tokens and type scale, flat plain surface (card/glass frames and glow filters removed), optional delta
 * badge (hidden when no comparison data), localisable copy via the copy prop, chart plot forced LTR (Arabic time axis left to right).
 */

/**
 * PrequelUI Animate — MIT — https://prequeluianimate.terravidhal.me
 */

import * as React from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  AreaChart,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  LineChart,
  Sparkles,
} from 'lucide-react';

export type StatsChartCopy = {
  /** aria-label of the tab list. */
  periodTabs: (title: string) => string;
  /** aria-label of the plot group. */
  chartGroup: (title: string) => string;
  /** Screen-reader hint for keyboard inspection. */
  keyboardHint: (title: string) => string;
  /** Fallback tooltip label for unlabelled samples. */
  point: (n: number) => string;
  vsPrevious: string;
  noChange: string;
  increase: string;
  decrease: string;
  peak: (
    value: string,
    label: string | undefined,
    versusAverage: string,
    average: string,
  ) => string;
  summary: (
    label: string,
    value: string,
    change: string,
    from: string,
    to: string,
    goal: string | null,
  ) => string;
};

const DEFAULT_COPY: StatsChartCopy = {
  periodTabs: (title) => `${title} period`,
  chartGroup: (title) => `${title} chart`,
  keyboardHint: (title) =>
    `Use the arrow keys to inspect each point of the ${title} chart. Press Home or End to jump to the first or last point.`,
  point: (n) => `Point ${n}`,
  vsPrevious: 'vs previous',
  noChange: 'no change',
  increase: 'increase',
  decrease: 'decrease',
  peak: (value, label, versusAverage, average) =>
    `Peak ${value}${label ? ` on ${label}` : ''} — ${versusAverage} above the ${average} daily average (including zero days).`,
  summary: (label, value, change, from, to, goal) =>
    `${label}: ${value}. ${change} The plot runs from ${from} to ${to}.${goal ? ` The goal is ${goal}.` : ''}`,
};

const CopyContext = React.createContext<StatsChartCopy>(DEFAULT_COPY);

type ClassValue = string | number | null | false | undefined;

function cn(...inputs: ClassValue[]): string {
  return inputs.filter(Boolean).join(' ');
}

const subscribe = () => () => {};

function useHydratedReducedMotion() {
  const reduce = useReducedMotion() ?? false;
  const mounted = React.useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return mounted ? reduce : false;
}

const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

type Point = { x: number; y: number };

function smoothPath(points: Point[]) {
  if (points.length === 0) return '';
  const first = points[0]!;
  if (points.length === 1) return `M ${first.x} ${first.y}`;
  let d = `M ${first.x} ${first.y}`;
  for (let index = 0; index < points.length - 1; index++) {
    const current = points[index]!;
    const next = points[index + 1]!;
    const midX = (current.x + next.x) / 2;
    d += ` C ${midX} ${current.y}, ${midX} ${next.y}, ${next.x} ${next.y}`;
  }
  return d;
}

export type StatsSummaryItem = {
  /** Short label for the figure. */
  label: string;
  /** Preformatted figure shown under the chart. */
  value: string;
};

export type StatsSeriesTone =
  'primary' | 'sky' | 'violet' | 'emerald' | 'amber' | 'rose' | 'muted';

export type StatsMarkerTone = 'primary' | 'amber' | 'emerald' | 'rose';

export type StatsSeries = {
  /** Stable identifier used as the React key. */
  id?: string;
  /** Legend label for the series. */
  label: string;
  /** Samples drawn for the series. */
  points: number[];
  /** Accent used for the stroke, fill, legend dot and bars. @default the tab accent */
  tone?: StatsSeriesTone;
  /** Draw the series as a dashed line. @default false */
  dashed?: boolean;
  /** Fill the area under this series in area mode. @default true for the first series */
  area?: boolean;
};

export type StatsMarker = {
  /** Sample index the annotation is anchored to. */
  index: number;
  /** Short caption shown over the marker line. */
  label: string;
  /** Accent used by the line and the caption. @default "primary" */
  tone?: StatsMarkerTone;
};

export type StatsPeriod = {
  /** Stable identifier used by the tabs. */
  id: string;
  /** Label shown inside the tab. */
  label: string;
  /** Headline value for the period. */
  value: number;
  /** Optional preformatted exact headline string (avoids Number precision loss and count-up). */
  exactValue?: string;
  /** Optional preformatted exact sample strings aligned 1:1 with `points`. */
  exactPoints?: string[];
  /** Percentage change versus the previous period. */
  delta?: number;
  /** Samples used to draw the headline metric, the peak and the average. */
  points: number[];
  /** Additional series drawn on the same plot, e.g. revenue by channel. */
  series?: StatsSeries[];
  /** Optional previous-period samples drawn as a dashed comparison line. */
  previous?: number[];
  /** Optional labels for each sample, used by the axis and the tooltip. */
  labels?: string[];
  /** Optional caption under the metric row. */
  hint?: string;
  /** Per-period goal, overriding the top-level `goal` prop. */
  goal?: number;
  /** Per-period annotations, overriding the top-level `markers` prop. */
  markers?: StatsMarker[];
  /** Per-period summary figures, overriding the top-level `footer` prop. */
  footer?: StatsSummaryItem[];
};

export type StatsChartTabsVariant = 'card' | 'plain';

export type StatsChartTabsChart = 'area' | 'line' | 'bars';

const CHART_TYPES: StatsChartTabsChart[] = ['area', 'line', 'bars'];

const CHART_LABELS: Record<StatsChartTabsChart, string> = {
  area: 'Area',
  line: 'Line',
  bars: 'Bars',
};

function ChartTypeIcon({
  chart,
  className,
}: {
  chart: StatsChartTabsChart;
  className?: string;
}) {
  if (chart === 'bars') {
    return <BarChart3 className={className} aria-hidden="true" />;
  }
  if (chart === 'line') {
    return <LineChart className={className} aria-hidden="true" />;
  }
  return <AreaChart className={className} aria-hidden="true" />;
}

export type StatsChartTabsProps = Omit<
  React.ComponentProps<'div'>,
  'onChange'
> & {
  /** Chart title. */
  title: string;
  /** Optional sentence under the title. */
  description?: string;
  /** Accent used by the default series, the tabs and the glow. @default "primary" */
  accent?: StatsSeriesTone;
  /** Legend label for the headline series. @default "Current" */
  currentLabel?: string;
  /** Periods rendered as tabs. At least one is required. */
  periods: StatsPeriod[];
  /** Period selected on first render. @default the first period */
  defaultPeriod?: string;
  /** Controlled period id. Leave undefined to let the component own the state. */
  period?: string;
  /** Rendered before the headline value. */
  prefix?: string;
  /** Rendered after the headline value. */
  suffix?: string;
  /** Decimal places for the value and axis labels. @default 0 */
  decimals?: number;
  /** Format large values with compact notation. @default false */
  compact?: boolean;
  /** BCP 47 locale used by the number formatter. @default "en-US" */
  locale?: string;
  /** Reference value drawn as a dashed line. */
  goal?: number;
  /** Caption shown over the goal line. @default "Goal" */
  goalLabel?: string;
  /** Chart treatment on first render. @default "area" */
  chart?: StatsChartTabsChart;
  /** Height of the plot, in pixels. @default 180 */
  chartHeight?: number;
  /** Small figures rendered under the plot. */
  footer?: StatsSummaryItem[];
  /** Override the headline formatter. */
  valueFormatter?: (value: number) => string;
  /** Override the axis tick formatter. Defaults to compact notation. */
  axisFormatter?: (value: number) => string;
  /** Called when the visitor chooses another period. */
  onPeriodChange?: (period: StatsPeriod) => void;
  /** Render a skeleton while data is loading. @default false */
  loading?: boolean;
  /** Render an empty state instead of the metric and chart. @default false */
  empty?: boolean;
  /** Text shown in the empty state. @default "No data for this period" */
  emptyLabel?: string;
  /** Surface treatment. @default "plain" */
  variant?: StatsChartTabsVariant;
  /** Draw the previous-period samples when a period provides them. @default true */
  showComparison?: boolean;
  /** Caption for the comparison series. @default "Previous" */
  comparisonLabel?: string;
  /** Draw horizontal grid lines and tick labels. @default true */
  showGrid?: boolean;
  /** Draw the y-axis labels. @default true */
  showAxis?: boolean;
  /** Draw the current/previous legend when a comparison exists. @default true */
  showLegend?: boolean;
  /** Ring the highest sample and show the peak insight. @default true */
  showPeak?: boolean;
  /** Show a hover and keyboard tooltip over the plot. @default true */
  showTooltip?: boolean;
  /** Sample inspected on first render, so a static capture shows the tooltip. */
  defaultActiveIndex?: number;
  /** Event annotations drawn as labelled vertical lines. */
  markers?: StatsMarker[];
  /** Draw the annotations provided by the period or the `markers` prop. @default true */
  showMarkers?: boolean;
  /** Draw a dashed line for the period average. @default false */
  showAverage?: boolean;
  /** Caption shown over the average line. @default "Average" */
  averageLabel?: string;
  /** Show the computed peak sentence under the metric. @default true */
  showInsight?: boolean;
  /** Let the visitor switch between area, line and bars. @default false */
  showChartSwitcher?: boolean;
  /** Called when the visitor switches the chart treatment. */
  onChartChange?: (chart: StatsChartTabsChart) => void;
  /** Unit appended to the delta badge. @default "%" */
  deltaSuffix?: string;
  /**
   * Treat a falling value as positive, for metrics where lower is better.
   * @default false
   */
  invertDelta?: boolean;
  /** Localised strings. Defaults to English. */
  copy?: Partial<StatsChartCopy>;
  /** Disable numeric count-up interpolation (required for financial totals per AR-P13W-7). */
  disableCountUp?: boolean;
  /** Unit label shown above the y-axis ticks (e.g. "EGP / day"). */
  axisUnit?: string;
};

function AnimatedValue({
  value,
  exactValue,
  formatter,
  reduce,
  disableCountUp = false,
  className,
}: {
  value: number;
  exactValue?: string;
  formatter: (value: number) => string;
  reduce: boolean;
  disableCountUp?: boolean;
  className?: string;
}) {
  const motionValue = useMotionValue(value);
  const text = useTransform(motionValue, (latest) => formatter(latest));

  React.useEffect(() => {
    if (reduce || disableCountUp || exactValue !== undefined) {
      motionValue.jump(value);
      return;
    }
    const controls = animate(motionValue, value, {
      duration: 0.7,
      ease: EASE,
    });
    return () => controls.stop();
  }, [disableCountUp, exactValue, motionValue, reduce, value]);

  if (disableCountUp || exactValue !== undefined) {
    return (
      <span className={cn('tabular-nums', className)}>
        <bdi>{exactValue ?? formatter(value)}</bdi>
      </span>
    );
  }

  return (
    <motion.span className={cn('tabular-nums', className)}>{text}</motion.span>
  );
}

type Coordinate = { x: number; y: number; value: number; index: number };

type SeriesGeometry = {
  id: string;
  label: string;
  tone: StatsSeriesTone;
  dashed: boolean;
  area: boolean;
  points: number[];
  coords: Coordinate[];
  line: string;
  areaPath: string;
  /** Bar heights in pixels measured from the shared baseline (0 for zero-value samples). */
  barsPx: number[];
};

type Geometry = {
  series: SeriesGeometry[];
  ticks: { value: number; y: number }[];
  padBottom: number;
  goalY: number | null;
  averageY: number | null;
  average: number;
  peakIndex: number;
  peak: Coordinate;
  last: Coordinate;
};

function niceCeiling(max: number): number {
  if (!Number.isFinite(max) || max <= 0) return 1;
  const rawStep = max / 4;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const niceNorm =
    norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return niceNorm * mag * 4;
}

function buildGeometry(
  series: StatsSeries[],
  averagePoints: number[],
  goal: number | undefined,
  width: number,
  height: number,
  zeroBased: boolean,
): Geometry | null {
  const drawable = series.filter((item) => item.points.length > 1);
  if (drawable.length === 0) return null;
  const domain = drawable.flatMap((item) => item.points);
  if (goal !== undefined && Number.isFinite(goal)) domain.push(goal);
  const rawMin = Math.min(...domain);
  const rawMax = Math.max(...domain);
  const min = zeroBased ? 0 : rawMin;
  const max = zeroBased ? niceCeiling(Math.max(rawMax, 0)) : rawMax;
  const span = max - min || 1;
  const padTop = zeroBased ? 10 : clamp(height * 0.09, 10, 18);
  const padBottom = zeroBased ? 2 : padTop;
  const plotH = Math.max(1, height - padTop - padBottom);

  const toY = (value: number) =>
    height - padBottom - ((value - min) / span) * plotH;

  const geometries: SeriesGeometry[] = drawable.map((item, order) => {
    const coords = item.points.map((value, index) => ({
      x: (index / (item.points.length - 1)) * width,
      y: toY(value),
      value,
      index,
    }));
    const line = smoothPath(coords);
    return {
      id: item.id ?? `series-${order}`,
      label: item.label,
      tone: item.tone ?? 'primary',
      dashed: item.dashed ?? false,
      area: item.area ?? order === 0,
      points: item.points,
      coords,
      line,
      areaPath: `${line} L ${width} ${height} L 0 ${height} Z`,
      barsPx: item.points.map((value) =>
        value <= 0 ? 0 : Math.max(2, ((value - min) / span) * plotH),
      ),
    };
  });

  const ticks = Array.from({ length: 5 }, (_, index) => {
    const value = min + (span * index) / 4;
    return { value, y: toY(value) };
  });

  let peakIndex = 0;
  for (let index = 1; index < averagePoints.length; index++) {
    if (averagePoints[index]! > averagePoints[peakIndex]!) peakIndex = index;
  }

  const average =
    averagePoints.reduce((total, value) => total + value, 0) /
    Math.max(1, averagePoints.length);
  const primary = geometries[0]!;
  const safePeak = clamp(peakIndex, 0, primary.coords.length - 1);

  return {
    series: geometries,
    ticks,
    padBottom,
    goalY: goal === undefined || !Number.isFinite(goal) ? null : toY(goal),
    averageY: toY(average),
    average,
    peakIndex: safePeak,
    peak: primary.coords[safePeak] ?? primary.coords[0]!,
    last: primary.coords[primary.coords.length - 1]!,
  };
}

const SERIES_TONES: Record<
  StatsSeriesTone,
  { text: string; dot: string; bar: string; barPeak: string; pill: string }
> = {
  primary: {
    text: 'text-[var(--tint-text)]',
    dot: 'bg-tint-fill',
    bar: 'bg-tint-fill/65',
    barPeak: 'bg-tint-fill',
    pill: 'bg-tint-fill/10 text-[var(--tint-text)]',
  },
  sky: {
    text: 'text-cyan-text',
    dot: 'bg-cyan',
    bar: 'bg-cyan/65',
    barPeak: 'bg-cyan',
    pill: 'bg-cyan-tinted text-cyan-text',
  },
  violet: {
    text: 'text-purple-text',
    dot: 'bg-purple',
    bar: 'bg-purple/65',
    barPeak: 'bg-purple',
    pill: 'bg-purple-tinted text-purple-text',
  },
  emerald: {
    text: 'text-green-text',
    dot: 'bg-green',
    bar: 'bg-green/65',
    barPeak: 'bg-green',
    pill: 'bg-green-tinted text-green-text',
  },
  amber: {
    text: 'text-orange-text',
    dot: 'bg-orange',
    bar: 'bg-orange/65',
    barPeak: 'bg-orange',
    pill: 'bg-orange-tinted text-orange-text',
  },
  rose: {
    text: 'text-red-text',
    dot: 'bg-red',
    bar: 'bg-red/65',
    barPeak: 'bg-red',
    pill: 'bg-red-tinted text-red-text',
  },
  muted: {
    text: 'text-label-secondary',
    dot: 'bg-gray',
    bar: 'bg-gray/45',
    barPeak: 'bg-gray/75',
    pill: 'bg-fill-tertiary text-label-secondary',
  },
};

const MARKER_TONES: Record<StatsMarkerTone, { line: string; pill: string }> = {
  primary: {
    line: 'border-tint-fill/50',
    pill: 'bg-tint-fill/10 text-[var(--tint-text)]',
  },
  amber: {
    line: 'border-orange/60',
    pill: 'bg-orange-tinted text-orange-text',
  },
  emerald: {
    line: 'border-green/60',
    pill: 'bg-green-tinted text-green-text',
  },
  rose: {
    line: 'border-red/60',
    pill: 'bg-red-tinted text-red-text',
  },
};

/** More samples than fit: show 4 to 7 evenly spaced axis labels (first and last included) by plot width. */
function axisTicks(labels: string[], width: number) {
  const all = labels.map((label, index) => ({ label, index }));
  const max = width < 420 ? 4 : width < 640 ? 5 : 7;
  if (labels.length <= max) return all;
  return Array.from(
    { length: max },
    (_, k) => all[Math.round((k * (labels.length - 1)) / (max - 1))]!,
  );
}

function Chart({
  title,
  series,
  points,
  exactPoints,
  labels,
  goal,
  goalLabel,
  averageLabel,
  axisUnit,
  chart,
  height,
  reduce,
  gradientId,
  formatValue,
  formatAxis,
  showGrid,
  showAxis,
  showAverage,
  showPeak,
  showTooltip,
  defaultActiveIndex,
  markers,
  showMarkers,
}: {
  title: string;
  series: StatsSeries[];
  points: number[];
  exactPoints?: string[];
  labels?: string[];
  goal?: number;
  goalLabel: string;
  averageLabel: string;
  axisUnit?: string;
  chart: StatsChartTabsChart;
  height: number;
  reduce: boolean;
  gradientId: string;
  formatValue: (value: number) => string;
  formatAxis: (value: number) => string;
  showGrid: boolean;
  showAxis: boolean;
  showAverage: boolean;
  showPeak: boolean;
  showTooltip: boolean;
  defaultActiveIndex?: number;
  markers?: StatsMarker[];
  showMarkers: boolean;
}) {
  const plotRef = React.useRef<HTMLDivElement>(null);
  const copy = React.useContext(CopyContext);
  const hintId = `${gradientId}-hint`;
  const [width, setWidth] = React.useState(560);
  const [activeIndex, setActiveIndex] = React.useState<number | null>(() =>
    typeof defaultActiveIndex === 'number' && points.length > 0
      ? clamp(Math.round(defaultActiveIndex), 0, points.length - 1)
      : null,
  );

  React.useEffect(() => {
    const node = plotRef.current;
    if (!node) return;
    const measure = () => {
      const next = node.getBoundingClientRect().width;
      if (next > 0) setWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (activeIndex === null) return;
    const onDocPointerDown = (event: PointerEvent) => {
      if (
        plotRef.current &&
        event.target instanceof Node &&
        !plotRef.current.contains(event.target)
      ) {
        setActiveIndex(null);
      }
    };
    document.addEventListener('pointerdown', onDocPointerDown);
    return () => document.removeEventListener('pointerdown', onDocPointerDown);
  }, [activeIndex]);

  const geometry = React.useMemo(
    () => buildGeometry(series, points, goal, width, height, chart === 'bars'),
    [chart, goal, height, points, series, width],
  );

  if (!geometry) return null;

  const primary = geometry.series[0]!;
  const lastIndex = primary.points.length - 1;
  const safeActive =
    activeIndex === null ? null : clamp(activeIndex, 0, lastIndex);
  const active =
    safeActive === null ? null : (primary.coords[safeActive] ?? null);
  const previousSeries = geometry.series.find(
    (item) => item.id === '__previous',
  );
  const activePrevious =
    safeActive === null ? null : (previousSeries?.points[safeActive] ?? null);
  const activeLabel =
    safeActive === null
      ? ''
      : (labels?.[safeActive] ?? copy.point(safeActive + 1));
  const activeValue =
    safeActive === null ? null : (primary.points[safeActive] ?? null);
  const activeTotal =
    safeActive === null
      ? null
      : geometry.series
          .filter((item) => item.id !== '__previous')
          .reduce((total, item) => total + (item.points[safeActive] ?? 0), 0);
  const headlineValue =
    geometry.series.length > 1 && activeTotal !== null
      ? activeTotal
      : activeValue;
  const activeDelta =
    headlineValue !== null && activePrevious !== null && activePrevious !== 0
      ? ((headlineValue - activePrevious) / Math.abs(activePrevious)) * 100
      : null;

  const markerPoints =
    showMarkers && markers && markers.length > 0
      ? markers
          .filter((marker) => Number.isFinite(marker.index))
          .map((marker) => {
            const index = clamp(Math.round(marker.index), 0, lastIndex);
            const ratio =
              chart === 'bars'
                ? primary.points.length === 0
                  ? 0
                  : (index + 0.5) / primary.points.length
                : lastIndex === 0
                  ? 0
                  : index / lastIndex;
            return { ...marker, index, ratio };
          })
      : [];

  const slotCount = Math.max(
    1,
    ...geometry.series.map((item) => item.points.length),
  );

  const indexFromClientX = (clientX: number, rect: DOMRect) => {
    if (rect.width <= 0) return 0;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return chart === 'bars'
      ? clamp(Math.floor(ratio * slotCount), 0, lastIndex)
      : Math.round(ratio * lastIndex);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!showTooltip || event.pointerType === 'touch') return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    setActiveIndex(indexFromClientX(event.clientX, rect));
  };

  const handlePointerLeave = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'touch') return;
    if (plotRef.current?.contains(document.activeElement)) return;
    setActiveIndex(null);
  };

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!showTooltip) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const next = indexFromClientX(event.clientX, rect);
    setActiveIndex((cur) => (cur === next ? null : next));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!showTooltip || points.length === 0) return;
    let next = safeActive ?? lastIndex;
    if (event.key === 'ArrowRight') next = clamp(next + 1, 0, lastIndex);
    else if (event.key === 'ArrowLeft') next = clamp(next - 1, 0, lastIndex);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = lastIndex;
    else if (event.key === 'Escape') {
      event.preventDefault();
      setActiveIndex(null);
      return;
    } else return;
    event.preventDefault();
    setActiveIndex(next);
  };

  const tooltipX =
    chart === 'bars'
      ? ((safeActive ?? 0) + 0.5) / Math.max(1, primary.points.length)
      : lastIndex === 0
        ? 0
        : (safeActive ?? 0) / lastIndex;
  const tooltipY = (active?.y ?? 0) / height;
  const tooltipTranslateX =
    tooltipX <= 0.08 ? '0%' : tooltipX >= 0.92 ? '-100%' : '-50%';
  const tooltipTranslateY = tooltipY < 0.32 ? '10px' : 'calc(-100% - 10px)';

  const grid = showGrid ? (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full text-label-secondary"
      aria-hidden="true"
    >
      {geometry.ticks.map((tick) => (
        <line
          key={`grid-${tick.value}`}
          x1="0"
          x2={width}
          y1={tick.y}
          y2={tick.y}
          stroke="currentColor"
          strokeOpacity="0.12"
          strokeWidth="1"
        />
      ))}
    </svg>
  ) : null;

  const references =
    geometry.goalY !== null || (showAverage && geometry.averageY !== null) ? (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {showAverage && geometry.averageY !== null ? (
          <line
            x1="0"
            x2={width}
            y1={geometry.averageY}
            y2={geometry.averageY}
            stroke="currentColor"
            strokeOpacity="0.55"
            strokeWidth="1"
            strokeDasharray="2 5"
            className="text-label-secondary"
          />
        ) : null}
        {geometry.goalY !== null ? (
          <line
            x1="0"
            x2={width}
            y1={geometry.goalY}
            y2={geometry.goalY}
            stroke="currentColor"
            strokeOpacity="0.9"
            strokeWidth="1.5"
            strokeDasharray="6 5"
            className="text-orange-text"
          />
        ) : null}
      </svg>
    ) : null;

  const barWidthClass =
    slotCount > 45
      ? 'w-[max(2px,75%)] max-w-[6px]'
      : slotCount > 20
        ? 'w-[max(3px,72%)] max-w-[10px]'
        : 'w-[max(6px,60%)] max-w-[16px]';

  const bars =
    chart === 'bars' ? (
      <div
        className="absolute inset-x-0 top-0 flex items-end gap-0"
        style={{ bottom: `${geometry.padBottom}px` }}
        aria-hidden="true"
      >
        {Array.from({ length: slotCount }, (_, index) => (
          <div
            key={`bar-${index}`}
            data-slot-index={index}
            className="flex h-full min-w-0 flex-1 items-end justify-center"
          >
            {geometry.series.map((item) => {
              const barPx = item.barsPx[index] ?? 0;
              if (barPx <= 0) return null;
              const tone = SERIES_TONES[item.tone];
              const isActive = safeActive === index;
              const isPeak =
                showPeak &&
                item.id === primary.id &&
                geometry.peakIndex === index;
              return (
                <motion.span
                  key={item.id}
                  data-bar-value={item.points[index]}
                  data-peak={isPeak ? 'true' : undefined}
                  className={cn(
                    barWidthClass,
                    'origin-bottom rounded-t-[var(--radius-xs)]',
                    tone.text,
                    isPeak || isActive ? tone.barPeak : tone.bar,
                    item.dashed ? 'opacity-40' : null,
                  )}
                  style={{ height: `${barPx}px` }}
                  initial={reduce ? false : { scaleY: 0.4, opacity: 0 }}
                  animate={{ scaleY: 1, opacity: 1 }}
                  transition={{
                    duration: 0.5,
                    delay: reduce ? 0 : Math.min(index, 30) * 0.015,
                    ease: EASE,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
    ) : null;

  const lineChart =
    chart !== 'bars' ? (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {geometry.series.map((item, seriesIndex) => {
          const tone = SERIES_TONES[item.tone];
          const fillId = `${gradientId}-fill-${seriesIndex}`;
          const lineId = `${gradientId}-line-${seriesIndex}`;
          return (
            <g key={item.id} className={tone.text}>
              <defs>
                <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="currentColor"
                    stopOpacity="0.38"
                  />
                  <stop
                    offset="55%"
                    stopColor="currentColor"
                    stopOpacity="0.12"
                  />
                  <stop
                    offset="100%"
                    stopColor="currentColor"
                    stopOpacity="0"
                  />
                </linearGradient>
                <linearGradient id={lineId} x1="0" y1="0" x2="1" y2="0">
                  <stop
                    offset="0%"
                    stopColor="currentColor"
                    stopOpacity="0.3"
                  />
                  <stop
                    offset="35%"
                    stopColor="currentColor"
                    stopOpacity="0.9"
                  />
                  <stop
                    offset="100%"
                    stopColor="currentColor"
                    stopOpacity="1"
                  />
                </linearGradient>
              </defs>
              {chart === 'area' && item.area && !item.dashed ? (
                <path
                  d={item.areaPath}
                  fill={`url(#${fillId})`}
                  stroke="none"
                />
              ) : null}
              {item.dashed ? (
                <path
                  d={item.line}
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.42"
                  strokeWidth="1.8"
                  strokeDasharray="5 5"
                  strokeLinecap="round"
                />
              ) : (
                <>
                  <path
                    d={item.line}
                    fill="none"
                    stroke={`url(#${lineId})`}
                    strokeOpacity="0.4"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <motion.path
                    d={item.line}
                    fill="none"
                    stroke={`url(#${lineId})`}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={reduce ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{
                      duration: reduce ? 0 : 1.1,
                      delay: reduce ? 0 : seriesIndex * 0.12,
                      ease: EASE,
                    }}
                  />
                </>
              )}
              {item.coords.map((point) => (
                <circle
                  key={`dot-${item.id}-${point.index}`}
                  cx={point.x}
                  cy={point.y}
                  r={item.dashed ? 1.8 : 2.2}
                  fill="currentColor"
                  fillOpacity={item.dashed ? 0.35 : 0.55}
                />
              ))}
            </g>
          );
        })}
        <g className={SERIES_TONES[primary.tone].text}>
          {showPeak && geometry.peakIndex !== lastIndex ? (
            <g>
              <circle
                cx={geometry.peak.x}
                cy={geometry.peak.y}
                r="5.5"
                fill="currentColor"
                fillOpacity="0.12"
              />
              <circle
                cx={geometry.peak.x}
                cy={geometry.peak.y}
                r="4.5"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.55"
                strokeWidth="1.5"
              />
            </g>
          ) : null}
          <circle
            cx={geometry.last.x}
            cy={geometry.last.y}
            r="4"
            fill="currentColor"
          />
          {active ? (
            <g>
              <line
                x1={active.x}
                x2={active.x}
                y1="0"
                y2={height}
                stroke="currentColor"
                strokeOpacity="0.2"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle cx={active.x} cy={active.y} r="4.5" fill="currentColor" />
            </g>
          ) : null}
        </g>
      </svg>
    ) : null;

  const activeFormatted =
    safeActive !== null && exactPoints?.[safeActive] !== undefined
      ? exactPoints[safeActive]!
      : formatValue(headlineValue ?? active?.value ?? 0);

  return (
    <div dir="ltr" className="flex flex-col gap-2">
      {showAxis && axisUnit ? (
        <div className="text-caption-2 font-medium text-label-secondary">
          {axisUnit}
        </div>
      ) : null}
      <div className="flex gap-2">
        {showAxis ? (
          <div
            className="relative w-11 shrink-0 text-right text-caption-2 font-medium tabular-nums text-label-secondary"
            style={{ height }}
            aria-hidden="true"
          >
            {geometry.ticks.map((tick) => (
              <span
                key={`tick-${tick.value}`}
                className="absolute right-0 -translate-y-1/2 truncate leading-none"
                style={{ top: `${tick.y}px` }}
              >
                {formatAxis(tick.value)}
              </span>
            ))}
          </div>
        ) : null}

        <div className="relative min-w-0 flex-1">
          {showAverage && geometry.averageY !== null ? (
            <span
              className="pointer-events-none absolute left-1 z-10 -translate-y-1/2 rounded border border-separator-opaque bg-bg-secondary px-1.5 py-0.5 text-caption-2 font-medium text-label-secondary"
              style={{
                top: `${clamp((geometry.averageY / height) * 100, 5, 95)}%`,
              }}
            >
              {averageLabel}
            </span>
          ) : null}

          {geometry.goalY !== null ? (
            <span
              className="pointer-events-none absolute right-1 z-10 -translate-y-1/2 rounded border border-separator-opaque bg-bg-secondary px-1.5 py-0.5 text-caption-2 font-semibold uppercase tracking-wide text-orange-text"
              style={{
                top: `${clamp((geometry.goalY / height) * 100, 5, 95)}%`,
              }}
            >
              {goalLabel}
            </span>
          ) : null}

          <div
            ref={plotRef}
            role="group"
            aria-label={copy.chartGroup(title)}
            aria-describedby={showTooltip ? hintId : undefined}
            tabIndex={showTooltip ? 0 : undefined}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            onClick={handleClick}
            onFocus={
              showTooltip
                ? () => setActiveIndex((current) => current ?? lastIndex)
                : undefined
            }
            onBlur={showTooltip ? () => setActiveIndex(null) : undefined}
            onKeyDown={handleKeyDown}
            className={cn(
              'relative w-full touch-pan-y rounded-md outline-none',
              showTooltip &&
                'cursor-crosshair focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            )}
            style={{ height }}
          >
            {grid}
            {lineChart}
            {bars}
            {references}

            {markerPoints.length > 0 ? (
              <div
                className="pointer-events-none absolute inset-0 z-10"
                aria-hidden="true"
              >
                {markerPoints.map((marker, index) => {
                  const tone = MARKER_TONES[marker.tone ?? 'primary'];
                  const shift =
                    marker.ratio <= 0.08
                      ? '0%'
                      : marker.ratio >= 0.92
                        ? '-100%'
                        : '-50%';
                  return (
                    <React.Fragment key={`marker-${marker.label}-${index}`}>
                      <span
                        className={cn(
                          'absolute inset-y-0 border-l border-dashed',
                          tone.line,
                        )}
                        style={{ left: `${marker.ratio * 100}%` }}
                      />
                      <span
                        className={cn(
                          'absolute top-0 rounded border border-separator-opaque bg-bg-secondary px-1.5 py-0.5 text-caption-2 font-semibold uppercase tracking-wide',
                          tone.pill,
                        )}
                        style={{
                          left: `${marker.ratio * 100}%`,
                          transform: `translateX(${shift})`,
                        }}
                      >
                        {marker.label}
                      </span>
                    </React.Fragment>
                  );
                })}
              </div>
            ) : null}

            {markerPoints.length > 0 ? (
              <ul className="sr-only">
                {markerPoints.map((marker, index) => (
                  <li key={`marker-sr-${marker.label}-${index}`}>
                    {marker.label} at{' '}
                    {labels?.[marker.index] ?? copy.point(marker.index + 1)}
                  </li>
                ))}
              </ul>
            ) : null}

            {showTooltip && active ? (
              <>
                <motion.div
                  key={`tooltip-${active.index}`}
                  initial={reduce ? false : { opacity: 0, y: 4, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: reduce ? 0 : 0.16, ease: EASE }}
                  className="pointer-events-none absolute z-20 min-w-[8.5rem] rounded-lg border border-separator-opaque bg-popover px-2.5 py-2 text-label shadow-popover"
                  style={{
                    left: `${tooltipX * 100}%`,
                    top: `${tooltipY * 100}%`,
                    transform: `translate(${tooltipTranslateX}, ${tooltipTranslateY})`,
                    transformOrigin:
                      tooltipTranslateX === '-100%'
                        ? 'top right'
                        : tooltipTranslateX === '0%'
                          ? 'top left'
                          : 'top center',
                  }}
                  aria-hidden="true"
                >
                  <span className="block text-caption-2 font-medium uppercase tracking-wide text-label-secondary">
                    {activeLabel}
                  </span>
                  <span className="block text-subheadline font-semibold tabular-nums">
                    <bdi>{activeFormatted}</bdi>
                  </span>
                  {geometry.series.length > 1 ? (
                    <span className="mt-1 flex flex-col gap-0.5">
                      {geometry.series.map((item) => {
                        const value =
                          safeActive === null
                            ? undefined
                            : item.points[safeActive];
                        if (value === undefined) return null;
                        const tone = SERIES_TONES[item.tone ?? 'primary'];
                        return (
                          <span
                            key={item.id}
                            className="flex items-center justify-between gap-3 text-[11px]"
                          >
                            <span className="flex items-center gap-1.5 text-label-secondary">
                              <span
                                className={cn(
                                  'size-1.5 rounded-full',
                                  tone.dot,
                                )}
                                aria-hidden="true"
                              />
                              {item.label}
                            </span>
                            <span className="tabular-nums">
                              {formatValue(value)}
                            </span>
                          </span>
                        );
                      })}
                    </span>
                  ) : activePrevious !== null ? (
                    <span className="mt-0.5 flex items-center justify-between gap-3 text-[11px] text-label-secondary">
                      <span>{previousSeries?.label ?? 'Previous'}</span>
                      <span className="tabular-nums">
                        {formatValue(activePrevious)}
                      </span>
                    </span>
                  ) : null}
                  {activeDelta !== null ? (
                    <span
                      className={cn(
                        'mt-1 inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-caption-2 font-medium tabular-nums',
                        activeDelta >= 0
                          ? 'bg-green-tinted text-green-text'
                          : 'bg-red-tinted text-red-text',
                      )}
                    >
                      {activeDelta >= 0 ? '+' : ''}
                      {activeDelta.toFixed(1)}% vs{' '}
                      {(previousSeries?.label ?? 'previous').toLowerCase()}
                    </span>
                  ) : null}
                </motion.div>
                <p className="sr-only" aria-live="polite">
                  {activeLabel}: {activeFormatted}.
                  {geometry.series
                    .map((item) => {
                      const value =
                        safeActive === null
                          ? undefined
                          : item.points[safeActive];
                      return value === undefined
                        ? ''
                        : ` ${item.label}: ${formatValue(value)}.`;
                    })
                    .join('')}
                </p>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {showTooltip ? (
        <p id={hintId} className="sr-only">
          {copy.keyboardHint(title)}
        </p>
      ) : null}

      {labels && labels.length > 0 ? (
        <div className="flex gap-2">
          {showAxis ? (
            <span className="w-11 shrink-0" aria-hidden="true" />
          ) : null}
          <div
            className="flex flex-1 justify-between gap-1 text-caption-2 font-medium text-label-secondary"
            aria-hidden="true"
          >
            {axisTicks(labels, width).map(({ label, index }) => (
              <span key={`${label}-${index}`} className="truncate">
                {label}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * An analytics panel with a headline metric, a segmented period switcher and a
 * self-drawing area, line or bar chart. Each period can carry several series
 * (for example revenue by channel), each with its own accent, dashed treatment
 * and optional area fill; a previous period is drawn as a dashed comparison.
 * The panel also supports goal and average references, labelled event
 * annotations, multi-series hover and keyboard tooltips, peak insight, axis
 * labels and a row of summary figures. Visitors can switch the chart treatment,
 * and every period animates the counter, cross-fades the plot and re-draws each
 * path. The plot measures its own width so curves, dots and annotations stay
 * undistorted on any breakpoint. The tab list supports arrow keys, Home and
 * End, and ships as a card, glass surface or borderless panel with loading and
 * empty states.
 *
 * @requires react, motion/react, lucide-react
 */
function StatsChartTabsInner({
  title,
  description,
  accent = 'primary',
  currentLabel = 'Current',
  periods,
  defaultPeriod,
  period: controlledPeriod,
  prefix,
  suffix,
  decimals = 0,
  compact = false,
  locale = 'en-US',
  goal,
  goalLabel = 'Goal',
  chart = 'area',
  chartHeight = 180,
  footer,
  valueFormatter,
  axisFormatter,
  onPeriodChange,
  loading = false,
  empty = false,
  emptyLabel = 'No data for this period',
  variant = 'plain',
  showComparison = true,
  comparisonLabel = 'Previous',
  showGrid = true,
  showAxis = true,
  showLegend = true,
  showPeak = true,
  showTooltip = true,
  defaultActiveIndex,
  markers: markerList,
  showMarkers = true,
  showAverage = false,
  averageLabel = 'Average',
  showInsight = true,
  showChartSwitcher = false,
  onChartChange,
  deltaSuffix = '%',
  invertDelta = false,
  disableCountUp = false,
  axisUnit,
  className,
  ...props
}: StatsChartTabsProps) {
  const reduce = useHydratedReducedMotion();
  const copy = React.useContext(CopyContext);
  const reactId = React.useId().replace(/[^a-zA-Z0-9-]/g, '');
  const panelId = `stats-panel-${reactId}`;
  const tabBaseId = `stats-tab-${reactId}`;
  const gradientId = `stats-gradient-${reactId}`;
  const firstPeriod = periods[0];
  const [uncontrolledId, setUncontrolledId] = React.useState(
    defaultPeriod ?? firstPeriod?.id ?? '',
  );
  const [activeChart, setActiveChart] =
    React.useState<StatsChartTabsChart>(chart);
  const activeId = controlledPeriod ?? uncontrolledId;
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const current =
    periods.find((period) => period.id === activeId) ?? firstPeriod;

  // Re-sync when the chart prop changes (derived during render, not in an effect).
  const [seenChart, setSeenChart] = React.useState(chart);
  if (seenChart !== chart) {
    setSeenChart(chart);
    setActiveChart(chart);
  }

  const formatter = React.useMemo(() => {
    const numberFormat = new Intl.NumberFormat(locale, {
      notation: compact ? 'compact' : 'standard',
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    return (value: number) =>
      valueFormatter ? valueFormatter(value) : numberFormat.format(value);
  }, [compact, decimals, locale, valueFormatter]);

  const axis = React.useMemo(() => {
    if (axisFormatter) return axisFormatter;
    const compactFormat = new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    return (value: number) => compactFormat.format(value);
  }, [axisFormatter, locale]);

  const chartSeries = React.useMemo<StatsSeries[]>(() => {
    if (!current) return [];
    const base: StatsSeries[] =
      current.series && current.series.length > 0
        ? current.series.map((item, index) => ({
            ...item,
            id: item.id ?? `series-${index}`,
            tone: item.tone ?? (index === 0 ? accent : 'muted'),
            area: item.area ?? index === 0,
          }))
        : [
            {
              id: '__current',
              label: currentLabel,
              points: current.points,
              tone: accent,
              area: true,
            },
          ];
    if (showComparison && current.previous && current.previous.length > 1) {
      base.push({
        id: '__previous',
        label: comparisonLabel,
        points: current.previous,
        tone: 'muted',
        dashed: true,
        area: false,
      });
    }
    return base;
  }, [accent, comparisonLabel, current, currentLabel, showComparison]);

  const choose = React.useCallback(
    (period: StatsPeriod) => {
      setUncontrolledId(period.id);
      onPeriodChange?.(period);
    },
    [onPeriodChange],
  );

  const chooseChart = React.useCallback(
    (next: StatsChartTabsChart) => {
      setActiveChart(next);
      onChartChange?.(next);
    },
    [onChartChange],
  );

  const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (periods.length < 2) return;
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % periods.length;
    else if (event.key === 'ArrowLeft')
      nextIndex = (index - 1 + periods.length) % periods.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = periods.length - 1;
    else return;
    event.preventDefault();
    const next = periods[nextIndex];
    if (!next) return;
    choose(next);
    tabRefs.current[next.id]?.focus();
  };

  const frame =
    variant === 'plain'
      ? 'text-label'
      : 'rounded-2xl bg-fill-quaternary p-5 text-label sm:p-6';
  const maxWidth = 'max-w-none';

  if (loading) {
    return (
      <div
        data-slot="stats-chart-tabs"
        data-variant={variant}
        data-accent={accent}
        data-state="loading"
        aria-busy="true"
        className={cn('flex w-full flex-col gap-6', maxWidth, frame, className)}
        {...props}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="block h-4 w-36 rounded bg-fill-tertiary motion-safe:animate-pulse" />
            <span className="block h-3 w-52 rounded bg-fill-tertiary motion-safe:animate-pulse" />
          </div>
          <span className="block h-9 w-44 rounded-lg bg-fill-tertiary motion-safe:animate-pulse" />
        </div>
        <span className="block h-10 w-48 rounded-lg bg-fill-tertiary motion-safe:animate-pulse" />
        <span
          className="block w-full rounded-xl bg-fill-tertiary motion-safe:animate-pulse"
          style={{ height: Math.max(96, chartHeight) }}
        />
        <div className="grid grid-cols-3 gap-4 border-t border-separator-opaque pt-4">
          {[0, 1, 2].map((item) => (
            <span
              key={item}
              className="block h-8 rounded bg-fill-tertiary motion-safe:animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (empty || !current || current.points.length < 2) {
    return (
      <div
        data-slot="stats-chart-tabs"
        data-variant={variant}
        data-accent={accent}
        data-state="empty"
        className={cn('flex w-full flex-col gap-2', maxWidth, frame, className)}
        {...props}
      >
        <div className="flex flex-col gap-1">
          <h3 className="text-body font-semibold tracking-[-0.01em]">
            {title}
          </h3>
          {description ? (
            <p className="text-subheadline leading-5 text-label-secondary">
              {description}
            </p>
          ) : null}
        </div>
        <p className="m-0 py-2 text-subheadline text-label-secondary">
          {emptyLabel}
        </p>
      </div>
    );
  }

  const goalValue = current.goal ?? goal;
  const summary = current.footer ?? footer;
  const markerListValue = current.markers ?? markerList;
  const hasComparison = chartSeries.length > 1;
  const hasDelta = typeof current.delta === 'number';
  const delta = current.delta ?? 0;
  const up = delta >= 0;
  const flat = delta === 0;
  const good = invertDelta ? !up : up;
  const tone = flat ? 'neutral' : good ? 'positive' : 'negative';
  const badgeTone =
    tone === 'neutral'
      ? 'bg-fill-tertiary text-label-secondary'
      : tone === 'positive'
        ? 'bg-green-tinted text-green-text'
        : 'bg-red-tinted text-red-text';

  let peakIndex = 0;
  for (let index = 1; index < current.points.length; index++) {
    if (current.points[index]! > current.points[peakIndex]!) peakIndex = index;
  }
  const peakValue = current.points[peakIndex]!;
  const peakExact = current.exactPoints?.[peakIndex];
  const peakLabel = current.labels?.[peakIndex];
  const averageValue =
    current.points.reduce((total, value) => total + value, 0) /
    current.points.length;
  const aboveAverage =
    averageValue === 0
      ? 0
      : ((peakValue - averageValue) / Math.abs(averageValue)) * 100;
  const pctFormatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  });
  const formattedPct = `${aboveAverage >= 0 ? '+' : ''}${pctFormatter.format(Math.round(aboveAverage))}%`;

  return (
    <div
      data-slot="stats-chart-tabs"
      data-variant={variant}
      data-accent={accent}
      data-chart={activeChart}
      data-state="default"
      className={cn('flex w-full flex-col gap-5', maxWidth, frame, className)}
      {...props}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-body font-semibold tracking-[-0.01em]">
            {title}
          </h3>
          {description ? (
            <p className="text-subheadline leading-5 text-label-secondary">
              {description}
            </p>
          ) : null}
        </div>

        <div
          role="tablist"
          aria-label={copy.periodTabs(title)}
          aria-orientation="horizontal"
          className="relative inline-flex shrink-0 self-start rounded-lg bg-fill-tertiary p-1"
        >
          {periods.map((period, index) => {
            const selected = period.id === current.id;
            return (
              <button
                key={period.id}
                ref={(node) => {
                  tabRefs.current[period.id] = node;
                }}
                type="button"
                role="tab"
                id={`${tabBaseId}-${period.id}`}
                aria-selected={selected}
                aria-controls={panelId}
                tabIndex={selected ? 0 : -1}
                onClick={() => choose(period)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                className={cn(
                  'relative rounded-md px-3 py-1.5 text-subheadline font-medium transition-colors outline-none',
                  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                  selected
                    ? 'text-label'
                    : 'text-label-secondary hover:text-label',
                )}
              >
                {selected ? (
                  <motion.span
                    layoutId={`stats-pill-${reactId}`}
                    className="absolute inset-0 rounded-md bg-background shadow-sm"
                    transition={
                      reduce
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 420, damping: 34 }
                    }
                  />
                ) : null}
                <span className="relative z-10">{period.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`${tabBaseId}-${current.id}`}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
              <span className="flex items-baseline gap-0.5 text-title-1 font-semibold leading-none tracking-[-0.04em] sm:text-large-title">
                {prefix ? (
                  <span className="text-[0.55em] font-medium text-label-secondary">
                    {prefix}
                  </span>
                ) : null}
                <AnimatedValue
                  value={current.value}
                  exactValue={current.exactValue}
                  formatter={formatter}
                  reduce={reduce}
                  disableCountUp={disableCountUp}
                />
                {suffix ? (
                  <span className="text-[0.38em] font-normal text-label-secondary">
                    {suffix}
                  </span>
                ) : null}
              </span>

              {hasDelta ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-md px-2 py-1 text-subheadline font-medium tabular-nums',
                    badgeTone,
                  )}
                >
                  {flat ? null : up ? (
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  ) : (
                    <ArrowDownRight className="size-4" aria-hidden="true" />
                  )}
                  <span className="sr-only">
                    {flat
                      ? copy.noChange
                      : up
                        ? copy.increase
                        : copy.decrease}{' '}
                  </span>
                  <span aria-hidden="true">
                    {Math.abs(delta)}
                    {deltaSuffix}{' '}
                    <span className="font-normal opacity-70">
                      {copy.vsPrevious}
                    </span>
                  </span>
                </span>
              ) : null}
            </div>

            {current.hint ? (
              <motion.p
                key={`${current.id}-hint`}
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: EASE }}
                className="text-subheadline text-label-secondary"
              >
                {current.hint}
              </motion.p>
            ) : null}

            {showInsight ? (
              <p className="flex items-center gap-1.5 text-footnote text-label-secondary">
                <Sparkles
                  className={cn('size-3.5 shrink-0', SERIES_TONES[accent].text)}
                  aria-hidden="true"
                />
                <span>
                  {copy.peak(
                    peakExact ?? formatter(peakValue),
                    peakLabel,
                    formattedPct,
                    formatter(averageValue),
                  )}
                </span>
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-footnote text-label-secondary">
            {showLegend && hasComparison
              ? chartSeries.map((item) => {
                  const tone = SERIES_TONES[item.tone ?? accent];
                  return (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1.5"
                    >
                      {item.dashed ? (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'h-px w-4 border-t border-dashed',
                            tone.text,
                          )}
                          style={{ borderColor: 'currentColor' }}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className={cn('size-2 rounded-full', tone.dot)}
                        />
                      )}
                      {item.label}
                    </span>
                  );
                })
              : null}
          </div>

          {showChartSwitcher ? (
            <div
              role="group"
              aria-label={`${title} chart type`}
              className="inline-flex items-center gap-0.5 rounded-lg border bg-fill-quaternary p-0.5"
            >
              {CHART_TYPES.map((type) => {
                const selected = type === activeChart;
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={selected}
                    aria-label={`${CHART_LABELS[type]} chart`}
                    title={`${CHART_LABELS[type]} chart`}
                    onClick={() => chooseChart(type)}
                    className={cn(
                      'relative inline-flex size-7 items-center justify-center rounded-md transition-colors outline-none',
                      'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                      selected
                        ? 'bg-background text-label shadow-sm'
                        : 'text-label-secondary hover:text-label',
                    )}
                  >
                    <ChartTypeIcon chart={type} className="size-3.5" />
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <div className="relative w-full">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${current.id}-${activeChart}`}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: reduce ? 0 : 0.28, ease: EASE }}
              className="w-full"
            >
              <Chart
                title={title}
                series={chartSeries}
                points={current.points}
                exactPoints={current.exactPoints}
                labels={current.labels}
                goal={goalValue}
                goalLabel={goalLabel}
                averageLabel={averageLabel}
                axisUnit={axisUnit}
                chart={activeChart}
                height={Math.max(96, chartHeight)}
                reduce={reduce}
                gradientId={gradientId}
                formatValue={formatter}
                formatAxis={axis}
                showGrid={showGrid}
                showAxis={showAxis}
                showAverage={showAverage}
                showPeak={showPeak}
                showTooltip={showTooltip}
                defaultActiveIndex={defaultActiveIndex}
                markers={markerListValue}
                showMarkers={showMarkers}
              />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {copy.summary(
          current.label,
          `${prefix ?? ''}${formatter(current.value)}${suffix ?? ''}`,
          !hasDelta
            ? ''
            : flat
              ? copy.noChange
              : `${up ? copy.increase : copy.decrease} ${Math.abs(delta)}${deltaSuffix} ${copy.vsPrevious}.`,
          formatter(current.points[0]!),
          formatter(current.points[current.points.length - 1]!),
          goalValue !== undefined ? formatter(goalValue) : null,
        )}
      </p>

      {summary && summary.length > 0 ? (
        <dl
          className="grid gap-3 border-t border-separator-opaque pt-4"
          style={{
            gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))',
          }}
        >
          {summary.map((item) => (
            <div key={item.label} className="flex flex-col gap-1">
              <dt className="truncate text-footnote text-label-secondary">
                {item.label}
              </dt>
              <dd className="text-headline font-semibold tabular-nums tracking-[-0.02em]">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

export function StatsChartTabs({ copy, ...rest }: StatsChartTabsProps) {
  const value = React.useMemo(() => ({ ...DEFAULT_COPY, ...copy }), [copy]);
  return (
    <CopyContext.Provider value={value}>
      <StatsChartTabsInner {...rest} />
    </CopyContext.Provider>
  );
}

export default StatsChartTabs;
