'use client';

/*
 * LIFTER product port of ravikatiyar162's 21st.dev Donut Chart.
 * Source: components/vendor/ravikatiyar162__donut-chart/component.tsx.txt
 * The SVG arc geometry, animated stroke reveal, hover glow/scale and animated
 * center content are retained. Product deltas: design tokens, real package
 * counts, active-client denominator, keyboard/tap activation and RTL-safe copy.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useMemo, useState } from 'react';
import { formatMoneyMinor } from '../../lib/owner-operations/collection-series';
import type { Locale } from '../../lib/design/preferences';
import { formatCount } from './home-format';

export type PackageSegment = {
  id: string;
  label: string;
  value: number;
};

export function ByPackageDonut({
  locale,
  title,
  totalLabel,
  amountLabel,
  activeClients,
  totalMinor,
  pendingCount,
  available,
  emptyLabel,
  unavailableLabel,
  conversionPendingLabel,
  segments,
  totalValue,
}: {
  locale: Locale;
  title: string;
  totalLabel: string;
  amountLabel: string;
  activeClients: number | null;
  totalMinor: string | null;
  pendingCount: number;
  available: boolean;
  emptyLabel: string;
  unavailableLabel: string;
  conversionPendingLabel: string;
  segments: PackageSegment[];
  /** Denominator includes active clients without a recorded package purchase. */
  totalValue: number;
}) {
  const reduce = Boolean(useReducedMotion());
  const [activeId, setActiveId] = useState<string | null>(null);
  const chartSegments = useMemo(() => {
    const radius = 84;
    const circumference = 2 * Math.PI * radius;
    return segments.map((segment, index) => {
      const percentage =
        totalValue > 0 ? (segment.value / totalValue) * 100 : 0;
      const precedingValue = segments
        .slice(0, index)
        .reduce((total, item) => total + item.value, 0);
      const offset =
        totalValue > 0 ? (precedingValue / totalValue) * circumference : 0;
      return {
        ...segment,
        percentage,
        circumference,
        offset,
        index,
      };
    });
  }, [segments, totalValue]);
  const active = chartSegments.find((segment) => segment.id === activeId);
  const count = (value: number) => formatCount(value, locale);
  const amount =
    totalMinor === null
      ? unavailableLabel
      : formatMoneyMinor(totalMinor, 'EGP', locale);

  const activate = (id: string | null) => setActiveId(id);
  const percent = (value: number) =>
    new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', {
      maximumFractionDigits: 1,
    }).format(value);

  return (
    <section aria-labelledby="home-package-title" className="min-w-0">
      <header className="flex min-h-6 items-center justify-between gap-3">
        <h2 id="home-package-title" className="home-section m-0">
          {title}
        </h2>
      </header>
      {!available ? (
        <p className="home-body m-0 mt-3 py-4 text-label-secondary">
          {unavailableLabel}
        </p>
      ) : activeClients === null || totalMinor === null ? (
        <p className="home-body m-0 mt-3 py-4 text-label-secondary">
          {unavailableLabel}
        </p>
      ) : segments.length === 0 ? (
        <p className="home-body m-0 mt-3 py-4 text-label-secondary">
          {emptyLabel}
        </p>
      ) : (
        <div className="mt-4 flex min-w-0 flex-col items-center gap-3">
          <div
            className="relative flex size-56 shrink-0 items-center justify-center"
            dir="ltr"
          >
            <svg
              width="224"
              height="224"
              viewBox="0 0 192 192"
              className="-rotate-90 overflow-visible"
              role="group"
              aria-label={`${title}: ${count(totalValue)}`}
            >
              <circle
                cx="96"
                cy="96"
                r="84"
                fill="none"
                stroke="var(--color-separator)"
                strokeWidth="18"
              />
              <AnimatePresence>
                {chartSegments.map((segment) => {
                  if (segment.value === 0 || segment.percentage <= 0)
                    return null;
                  const isActive = activeId === segment.id;
                  const color = `var(--color-chart-${(segment.index % 5) + 1})`;
                  const accessible = `${segment.label}, ${count(segment.value)}, ${percent(segment.percentage)}%`;
                  return (
                    <motion.circle
                      key={segment.id}
                      cx="96"
                      cy="96"
                      r="84"
                      fill="none"
                      stroke={color}
                      strokeWidth="18"
                      strokeDasharray={`${(segment.percentage / 100) * segment.circumference} ${segment.circumference}`}
                      strokeDashoffset={-segment.offset}
                      strokeLinecap="round"
                      initial={
                        reduce
                          ? { opacity: 1, strokeDashoffset: -segment.offset }
                          : {
                              opacity: 0,
                              strokeDashoffset: segment.circumference,
                            }
                      }
                      animate={{
                        opacity: 1,
                        strokeDashoffset: -segment.offset,
                        scale: isActive ? 1.03 : 1,
                      }}
                      transition={
                        reduce
                          ? { duration: 0 }
                          : {
                              opacity: {
                                duration: 0.3,
                                delay: segment.index * 0.05,
                              },
                              strokeDashoffset: {
                                duration: 1,
                                delay: segment.index * 0.05,
                                ease: 'easeOut',
                              },
                              scale: { duration: 0.2, ease: 'easeOut' },
                            }
                      }
                      className="origin-center cursor-pointer outline-none focus-visible:stroke-[22px]"
                      style={{
                        opacity: activeId && !isActive ? 0.35 : 1,
                        transition: reduce ? 'none' : 'opacity 200ms ease-out',
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={accessible}
                      aria-pressed={isActive}
                      onPointerEnter={(event) => {
                        if (event.pointerType !== 'touch') activate(segment.id);
                      }}
                      onFocus={() => activate(segment.id)}
                      onBlur={() => activate(null)}
                      onClick={() =>
                        activate(activeId === segment.id ? null : segment.id)
                      }
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          activate(activeId === segment.id ? null : segment.id);
                        } else if (event.key === 'Escape') {
                          activate(null);
                        }
                      }}
                    />
                  );
                })}
              </AnimatePresence>
            </svg>
            <div className="pointer-events-none absolute inset-7 flex flex-col items-center justify-center text-center">
              <span className="home-cap text-label-secondary">
                {active ? active.label : totalLabel}
              </span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={active?.id ?? 'total'}
                  initial={reduce ? { opacity: 1 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 1 } : { opacity: 0, y: -4 }}
                  transition={{ duration: reduce ? 0 : 0.16 }}
                  className="home-kpi max-w-full break-words text-label"
                >
                  {active
                    ? `${percent(active.percentage)}%`
                    : count(totalValue)}
                </motion.span>
              </AnimatePresence>
            </div>
          </div>

          <div className="text-center">
            <p className="home-cap m-0 text-label-secondary">{amountLabel}</p>
            <p className="home-section home-num m-0 mt-0.5 text-label">
              <bdi>{amount}</bdi>
            </p>
          </div>
          {pendingCount > 0 ? (
            <p className="home-cap m-0 text-center text-label-secondary">
              {conversionPendingLabel}
            </p>
          ) : null}
          <ul
            className="m-0 grid w-full min-w-0 list-none grid-cols-1 gap-0.5 p-0"
            aria-label={title}
          >
            {segments.map((segment, index) => (
              <li key={segment.id} className="min-w-0">
                <button
                  type="button"
                  className="home-body flex min-h-9 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-[var(--radius-lg)] px-2.5 text-start text-label outline-offset-2 hover:bg-fill-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-tint pointer-coarse:min-h-[var(--hit-min)]"
                  onPointerEnter={(event) => {
                    if (event.pointerType !== 'touch') activate(segment.id);
                  }}
                  onFocus={() => activate(segment.id)}
                  onBlur={() => activate(null)}
                  onClick={() =>
                    activate(activeId === segment.id ? null : segment.id)
                  }
                  aria-pressed={activeId === segment.id}
                >
                  <span
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor: `var(--color-chart-${(index % 5) + 1})`,
                    }}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {segment.label}
                  </span>
                  <span className="home-num shrink-0 text-label-secondary">
                    {count(segment.value)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
