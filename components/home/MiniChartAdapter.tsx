'use client';

/*
 * C28 Mini Chart (jatin-yadav05/mini-chart) adapted from components/vendor/jatin-yadav05__mini-chart/commit-a/upstream/component.tsx.
 * Preserved upstream: hoveredIndex/activeIndex, displayValue with 150ms leave reset, anchored local hover tooltip
 * (duration-200, opacity/translate-y), bar hover transform (scaleX 1.15 scaleY 1.02 active, scaleX 1.05 neighbor, duration-300 ease-out),
 * neighbor dimming, header readout transition (duration-300 ease-out).
 * Permitted deltas: Apple solid surface (glass backdrop-blur & hover glow removed per DS-09), real 12-month collections binding,
 * zero baseline vs positive minimum height disclosure (P03-11), unambiguous localized ticks + >=44px touch targets (P03-08/P03-12),
 * keyboard roving tabindex, reduced motion, accessible data table.
 */
import * as React from 'react';
import { useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';

export type MiniChartBar = {
  key: string;
  shortLabel: string;
  fullLabel: string;
  amountMinor: bigint;
  formattedValue: string;
};

const PLOT_HEIGHT_PX = 200;
const TICK_PX = 36;
const MIN_POSITIVE_PX = 6;

export function MiniChartAdapter({
  totalLabel,
  totalFormatted,
  peakLabel,
  minHeightNote,
  chartAriaLabel,
  tableCaption,
  monthColLabel,
  valueColLabel,
  bars,
  headerRight,
  footerNote,
}: {
  totalLabel: string;
  totalFormatted: string;
  peakLabel: string;
  minHeightNote: string;
  chartAriaLabel: string;
  tableCaption: string;
  monthColLabel: string;
  valueColLabel: string;
  bars: readonly MiniChartBar[];
  headerRight?: React.ReactNode;
  footerNote?: React.ReactNode;
}) {
  const reduce = Boolean(useReducedMotion());
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null);
  const [displayIndex, setDisplayIndex] = React.useState<number | null>(null);
  const [isHovering, setIsHovering] = React.useState(false);
  const leaveTimer = React.useRef<number | null>(null);
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  const maxMinor = bars.reduce(
    (acc, bar) => (bar.amountMinor > acc ? bar.amountMinor : acc),
    0n,
  );

  const activate = React.useCallback((index: number | null) => {
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setActiveIndex(index);
    if (index !== null) {
      setDisplayIndex(index);
      setIsHovering(true);
    }
  }, []);

  React.useEffect(
    () => () => {
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    },
    [],
  );

  const handleContainerEnter = () => {
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setIsHovering(true);
  };

  const handleContainerLeave = () => {
    setIsHovering(false);
    setActiveIndex(null);
    leaveTimer.current = window.setTimeout(
      () => {
        setDisplayIndex(null);
      },
      reduce ? 0 : 150,
    );
  };

  function moveFocus(to: number) {
    const clamped = Math.max(0, Math.min(bars.length - 1, to));
    activate(clamped);
    refs.current[clamped]?.focus();
  }

  const activeBar = displayIndex !== null ? bars[displayIndex] : null;

  const computedBars = bars.map((bar) => {
    if (bar.amountMinor <= 0n || maxMinor <= 0n) {
      return { ...bar, heightPx: 0, isZero: true, clamped: false };
    }
    const rawPx =
      Number((bar.amountMinor * BigInt(PLOT_HEIGHT_PX * 10)) / maxMinor) / 10;
    if (rawPx < MIN_POSITIVE_PX) {
      return {
        ...bar,
        heightPx: MIN_POSITIVE_PX,
        isZero: false,
        clamped: true,
      };
    }
    return {
      ...bar,
      heightPx: Math.round(rawPx),
      isZero: false,
      clamped: false,
    };
  });
  const hasClampedPositive = computedBars.some((b) => b.clamped);

  return (
    <div
      onMouseEnter={handleContainerEnter}
      onMouseLeave={handleContainerLeave}
      className="group relative flex flex-1 flex-col justify-between gap-3 rounded-[var(--radius-xl)]"
    >
      {/* Header: mirrors upstream MiniChart header with live readout */}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div aria-live="polite" className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full bg-tint-fill"
            />
            <span className="home-body text-label-secondary">
              {activeBar ? activeBar.fullLabel : totalLabel}
            </span>
          </div>
          <p
            className={cn(
              'home-kpi m-0 mt-1 min-h-[var(--type-title-1-leading)] break-words transition-opacity duration-300 ease-out motion-reduce:transition-none',
              isHovering && activeBar !== null
                ? 'text-label opacity-100'
                : 'text-label opacity-90',
            )}
          >
            <bdi>{activeBar ? activeBar.formattedValue : totalFormatted}</bdi>
          </p>
        </div>
        <div className="flex items-center gap-3">
          {maxMinor > 0n ? (
            <span className="home-body home-num text-label-secondary">
              <bdi>{peakLabel}</bdi>
            </span>
          ) : null}
          {headerRight}
        </div>
      </div>

      {/* Plot area: chronological LTR even in Arabic (BIZ-02). Horizontally scrollable with >=44px hit targets on narrow/coarse viewports (P03-08/P03-12). */}
      <div className="mini-chart-scroll -mx-1 overflow-x-auto px-1 pt-14 pb-1">
        <div
          dir="ltr"
          role="group"
          aria-label={chartAriaLabel}
          className="mini-chart-plot relative flex min-w-[528px] items-end gap-1.5 sm:min-w-0 sm:gap-2"
          style={{ height: `${PLOT_HEIGHT_PX + TICK_PX}px` }}
        >
          {computedBars.map((item, index) => {
            const isHovered = activeIndex === index;
            const isAnyHovered = activeIndex !== null;
            const isNeighbor =
              activeIndex !== null &&
              (index === activeIndex - 1 || index === activeIndex + 1);
            const isFirst = index === 0;
            const isLast = index === computedBars.length - 1;

            return (
              <div
                key={item.key}
                className="mini-chart-column relative flex h-full min-w-[44px] flex-1 flex-col items-center justify-end sm:min-w-0"
              >
                <button
                  type="button"
                  ref={(node) => {
                    refs.current[index] = node;
                  }}
                  tabIndex={
                    activeIndex === null
                      ? index === 0
                        ? 0
                        : -1
                      : isHovered
                        ? 0
                        : -1
                  }
                  aria-label={`${item.shortLabel}, ${item.fullLabel}: ${item.formattedValue}`}
                  onMouseEnter={() => activate(index)}
                  onFocus={() => activate(index)}
                  onBlur={(event) => {
                    if (
                      !event.currentTarget.parentElement?.parentElement?.contains(
                        event.relatedTarget as Node | null,
                      )
                    ) {
                      handleContainerLeave();
                    }
                  }}
                  onClick={() => {
                    if (activeIndex === index) {
                      activate(null);
                    } else {
                      activate(index);
                    }
                  }}
                  onKeyDown={(event) => {
                    const keys: Record<string, number> = {
                      ArrowLeft: index - 1,
                      ArrowRight: index + 1,
                      Home: 0,
                      End: computedBars.length - 1,
                    };
                    if (event.key in keys) {
                      event.preventDefault();
                      moveFocus(keys[event.key] as number);
                    } else if (event.key === 'Escape') {
                      setActiveIndex(null);
                      setIsHovering(false);
                    }
                  }}
                  className="flex h-full w-full cursor-pointer flex-col items-center justify-end rounded-[var(--radius-sm)] pb-1 outline-offset-2"
                >
                  {/* Bar or exact zero baseline marker (P03-11) */}
                  <span
                    aria-hidden
                    className={cn(
                      'home-grow-y block w-full max-w-10 origin-bottom transition-[transform,background-color] duration-300 ease-out motion-reduce:transition-none',
                      item.isZero
                        ? 'h-[2px] rounded-full bg-separator-opaque'
                        : cn(
                            'rounded-t-[var(--radius-sm)] rounded-b-[2px]',
                            isHovered
                              ? 'bg-tint-fill'
                              : isNeighbor
                                ? 'bg-tint-fill/45'
                                : isAnyHovered
                                  ? 'bg-fill-secondary'
                                  : 'bg-tint-fill/75 group-hover:bg-tint-fill/85',
                          ),
                    )}
                    style={{
                      animationDelay: `${index * 30}ms`,
                      height: item.isZero ? '2px' : `${item.heightPx}px`,
                      transform:
                        reduce || item.isZero
                          ? undefined
                          : isHovered
                            ? 'scaleX(1.15) scaleY(1.02)'
                            : isNeighbor
                              ? 'scaleX(1.05)'
                              : 'scaleX(1)',
                    }}
                  />

                  {/* Unambiguous localized month tick (P03-12); aria-hidden because the button aria-label announces the full month, year, and amount */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'home-body mt-2 block truncate transition-colors duration-300 motion-reduce:transition-none',
                      isHovered
                        ? 'font-semibold text-label'
                        : 'text-label-secondary',
                    )}
                  >
                    {item.shortLabel}
                  </span>
                </button>

                {/* Upstream anchored hover/focus readout pill (collision-clamped on edge columns) */}
                <div
                  aria-hidden
                  className={cn(
                    'home-note home-num pointer-events-none absolute z-10 whitespace-nowrap rounded-[var(--radius-md)] bg-foreground px-2.5 py-1.5 text-start text-background shadow-popover transition-[transform,opacity] duration-200 motion-reduce:transition-none',
                    isFirst
                      ? 'left-0'
                      : isLast
                        ? 'right-0'
                        : 'left-1/2 -translate-x-1/2',
                    isHovered
                      ? 'translate-y-0 opacity-100'
                      : 'translate-y-1 opacity-0',
                  )}
                  style={{ bottom: `${item.heightPx + TICK_PX + 8}px` }}
                  dir="auto"
                >
                  <span className="block opacity-70">{item.fullLabel}</span>
                  <bdi className="block font-semibold">
                    {item.formattedValue}
                  </bdi>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Optional clamping/FX disclosures */}
      {hasClampedPositive ? (
        <span className="home-cap text-label-secondary">{minHeightNote}</span>
      ) : null}
      {footerNote}

      {/* Accessible data table */}
      <table className="sr-only">
        <caption>{tableCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{monthColLabel}</th>
            <th scope="col">{valueColLabel}</th>
          </tr>
        </thead>
        <tbody>
          {bars.map((bar) => (
            <tr key={bar.key}>
              <th scope="row">{bar.fullLabel}</th>
              <td>{bar.formattedValue}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
