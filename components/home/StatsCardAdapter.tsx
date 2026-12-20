'use client';

/*
 * C28 Stats Card (kavikatiyar/stats-card-1) adapted from components/vendor/kavikatiyar__stats-card-1/commit-a/upstream/component.tsx.
 * Preserved upstream: useInView + useAnimation + barVariants spring ({ damping: 15, stiffness: 100 }) with 0.1s staggerChildren,
 * card hover spring ({ scale: 1.01, y: -3 }, { stiffness: 300, damping: 20 }), AnimatedValue spring ({ damping: 30, stiffness: 100, mass: 1 }),
 * header ChevronRight hover translate.
 * Permitted deltas: framer-motion -> motion/react, Apple flat surface & semantic tokens (no Card box/shadow per SH-02),
 * integer minor-unit interpolation with exact final string, tab/link semantics, RTL logical properties, reduced motion.
 */
import * as React from 'react';
import Link from 'next/link';
import { motion, useInView, useReducedMotion, useSpring } from 'motion/react';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts';

export type StatsCardBarItem = {
  name: string;
  value: number; // Percentage height 0..100
  displayValue?: string;
  color?: string;
};

type BaseProps = {
  title: string;
  icon?: LucideIcon;
  /** Exact final display text (rendered verbatim on settle and under reduced motion). */
  finalDisplay: string;
  /** Optional integer numeric target for upstream spring count-up (minor units or integer count). */
  numericValue?: number | null;
  /** Formatter for intermediate spring frames; receives integer value. */
  formatNumeric?: (value: number) => string;
  valueIsText?: boolean;
  description?: React.ReactNode;
  chartData?: StatsCardBarItem[];
  chartAriaLabel?: string;
  chartFallback?: string;
  /** Shown in the chart footprint when there is no recorded history. */
  chartEmptyLabel?: string;
  className?: string;
};

export type StatsCardAdapterProps = BaseProps &
  (
    | {
        as: 'tab';
        id: string;
        controls: string;
        selected: boolean;
        onSelect: () => void;
      }
    | {
        as: 'link';
        href: string;
      }
    | {
        as: 'static';
      }
    | {
        as: 'button';
        onClick: () => void;
      }
  );

function AnimatedStatsValue({
  numericValue,
  finalDisplay,
  formatNumeric,
  reduce,
}: {
  numericValue?: number | null;
  finalDisplay: string;
  formatNumeric?: (value: number) => string;
  reduce: boolean;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true });
  const canAnimate =
    !reduce &&
    typeof numericValue === 'number' &&
    Number.isSafeInteger(numericValue) &&
    numericValue > 0 &&
    typeof formatNumeric === 'function';
  const spring = useSpring(canAnimate ? 0 : (numericValue ?? 0), {
    damping: 32,
    stiffness: 280,
    mass: 0.7,
  });

  React.useEffect(() => {
    if (!canAnimate) return;
    if (isInView) {
      spring.set(numericValue);
    }
  }, [spring, isInView, numericValue, canAnimate]);

  React.useEffect(() => {
    if (!canAnimate || !formatNumeric) return;
    const snapThreshold = Math.max(2, Math.abs(numericValue) * 0.01);
    const unsubscribe = spring.on('change', (latest) => {
      if (!ref.current) return;
      const rounded = Math.round(latest);
      ref.current.textContent =
        Math.abs(latest - numericValue) <= snapThreshold
          ? finalDisplay
          : formatNumeric(rounded);
    });
    return () => unsubscribe();
  }, [canAnimate, formatNumeric, finalDisplay, numericValue, spring]);

  return (
    <span ref={ref}>
      <bdi>{finalDisplay}</bdi>
    </span>
  );
}

export function StatsCardAdapter(props: StatsCardAdapterProps) {
  const {
    title,
    icon: Icon,
    finalDisplay,
    numericValue,
    formatNumeric,
    valueIsText = false,
    description,
    chartData,
    chartAriaLabel,
    chartFallback,
    chartEmptyLabel,
    className,
  } = props;
  const reduce = Boolean(useReducedMotion());
  const contentRef = React.useRef<HTMLDivElement>(null);
  const isInView = useInView(contentRef, { once: true, amount: 0.4 });
  const gradientId = React.useId().replace(/:/g, '');

  const inner = (
    <div
      ref={contentRef}
      className="home-dashboard-card flex h-full min-h-[9rem] flex-col"
    >
      <div className="home-body flex items-center justify-between gap-2 text-label-secondary">
        <span className="flex min-w-0 items-center gap-2 break-words font-medium text-label">
          {Icon ? (
            <Icon
              aria-hidden
              className="size-4 shrink-0 text-label-secondary"
            />
          ) : null}
          {title}
        </span>
        {props.as === 'link' || props.as === 'button' ? (
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 text-label-secondary transition-transform group-hover:translate-x-1 rtl:-scale-x-100 rtl:group-hover:-translate-x-1"
          />
        ) : null}
      </div>
      <div className="mt-auto flex min-w-0 flex-1 flex-wrap items-end justify-between gap-x-3 gap-y-2 pt-2">
        <div className="min-w-[min(100%,max-content)] flex-1">
          <span
            className={cn(
              'block min-h-[var(--type-title-2-leading)] break-words text-label',
              valueIsText ? 'home-body' : 'home-kpi',
            )}
          >
            <AnimatedStatsValue
              key={finalDisplay}
              numericValue={numericValue}
              finalDisplay={finalDisplay}
              formatNumeric={formatNumeric}
              reduce={reduce}
            />
          </span>
          <span className="home-note mt-0.5 block min-h-[var(--type-footnote-leading)] text-label-secondary">
            {description ?? '\u00A0'}
          </span>
        </div>
        {chartData && chartData.length > 0 ? (
          <motion.div
            dir="ltr"
            className="ms-auto h-16 w-32 shrink-0 sm:w-36"
            initial={reduce ? { opacity: 1 } : { opacity: 0 }}
            animate={isInView || reduce ? { opacity: 1 } : { opacity: 0 }}
            transition={reduce ? { duration: 0 } : { duration: 0.18 }}
            role="img"
            aria-label={chartAriaLabel}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 5, right: 5, left: 5, bottom: 2 }}
              >
                <defs>
                  <linearGradient
                    id={`${gradientId}-area`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor="var(--tint)"
                      stopOpacity={0.28}
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--tint)"
                      stopOpacity={0.02}
                    />
                  </linearGradient>
                </defs>
                <Tooltip
                  cursor={{
                    stroke: 'var(--tint)',
                    strokeWidth: 1,
                    strokeDasharray: '2 2',
                  }}
                  content={({ active, payload, label }) => {
                    const point = payload?.[0]?.payload as
                      StatsCardBarItem | undefined;
                    return active && point ? (
                      <div className="rounded-[var(--radius-sm)] border border-separator bg-grouped-secondary px-2.5 py-1.5 text-label shadow-popover">
                        <p className="home-cap m-0 text-label-secondary">
                          {label}
                        </p>
                        <p className="home-note home-num m-0 font-semibold text-label">
                          {point.displayValue ?? point.value}
                        </p>
                      </div>
                    ) : null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  stroke="var(--tint)"
                  fill={`url(#${gradientId}-area)`}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{
                    r: 4,
                    fill: 'var(--tint)',
                    stroke: 'var(--background)',
                    strokeWidth: 2,
                  }}
                  isAnimationActive={!reduce}
                  animationDuration={650}
                />
              </AreaChart>
            </ResponsiveContainer>
          </motion.div>
        ) : chartEmptyLabel ? (
          <div className="flex w-32 shrink-0 flex-col items-center gap-1 sm:w-36">
            <svg
              aria-hidden
              viewBox="0 0 144 44"
              preserveAspectRatio="none"
              className="h-11 w-full"
            >
              <defs>
                <linearGradient
                  id={`${gradientId}-empty`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor="var(--tint)"
                    stopOpacity={0.14}
                  />
                  <stop offset="100%" stopColor="var(--tint)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <rect
                y="28"
                width="144"
                height="16"
                fill={`url(#${gradientId}-empty)`}
              />
              <motion.path
                d="M2 28H142"
                fill="none"
                stroke="var(--tint)"
                strokeOpacity={0.55}
                strokeWidth={2}
                strokeLinecap="round"
                strokeDasharray="1 7"
                vectorEffect="non-scaling-stroke"
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: isInView || reduce ? 1 : 0 }}
                transition={{ duration: reduce ? 0 : 0.65 }}
              />
            </svg>
            <span className="home-cap text-center text-label-secondary">
              {chartEmptyLabel}
            </span>
          </div>
        ) : chartFallback ? (
          <p className="home-cap m-0 flex h-12 w-20 shrink-0 items-center justify-center text-center text-label-secondary">
            {chartFallback}
          </p>
        ) : null}
      </div>
    </div>
  );

  const shellClass = cn(
    'group home-press block h-full min-h-[var(--hit-min)] w-full min-w-0 text-start no-underline rounded-[var(--radius-2xl)] outline-offset-4',
    className,
  );

  if (props.as === 'static') {
    return (
      <div className={cn('h-full min-w-0', props.className)}>
        <motion.div
          className={cn(shellClass, 'col-span-auto')}
          whileHover={reduce ? undefined : { scale: 1.01, y: -3 }}
          transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        >
          {inner}
        </motion.div>
      </div>
    );
  }

  if (props.as === 'button') {
    return (
      <motion.div
        whileHover={reduce ? undefined : { scale: 1.01, y: -3 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        className={cn('h-full min-w-0', props.className)}
      >
        <button
          type="button"
          onClick={props.onClick}
          className={cn(
            shellClass,
            'cursor-pointer border-0 bg-transparent col-span-auto',
          )}
        >
          {inner}
        </button>
      </motion.div>
    );
  }

  if (props.as === 'link') {
    return (
      <motion.div
        whileHover={reduce ? undefined : { scale: 1.01, y: -3 }}
        transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        className={cn('h-full min-w-0', props.className)}
      >
        <Link
          href={props.href}
          className={cn(
            shellClass,
            // Remove duplicate grid span class from inner link since motion.div holds it
            'col-span-auto',
          )}
        >
          {inner}
        </Link>
      </motion.div>
    );
  }

  return (
    <motion.button
      type="button"
      role="tab"
      id={props.id}
      aria-selected={props.selected}
      aria-controls={props.controls}
      tabIndex={props.selected ? 0 : -1}
      onClick={props.onSelect}
      whileHover={reduce ? undefined : { scale: 1.01, y: -3 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      onKeyDown={(event) => {
        if (
          !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(
            event.key,
          )
        )
          return;
        const list = event.currentTarget.parentElement;
        const tabs = [
          ...(list?.querySelectorAll<HTMLElement>('[role=tab]') ?? []),
        ];
        const next =
          tabs[(tabs.indexOf(event.currentTarget) + 1) % tabs.length];
        event.preventDefault();
        next?.focus();
        next?.click();
      }}
      className={cn(
        shellClass,
        'relative cursor-pointer after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full',
        props.selected ? 'after:bg-tint' : 'after:bg-separator',
      )}
    >
      {inner}
    </motion.button>
  );
}
