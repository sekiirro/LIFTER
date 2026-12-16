'use client';

import Link from 'next/link';
import {
  CircleDollarSign,
  ClipboardCheck,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useId } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useShouldReduceMotion } from '@animate-ui/react/utils/motion';
import type { Locale } from '../../../../lib/design/preferences';
import { Surface } from '../../../../components/ui/Surface';
import {
  formatMoneyMinor,
  type DailyCollectionPoint,
} from '../../../../lib/owner-operations/collection-series';

export type KpiIcon = 'clients' | 'checkins' | 'collections';
export type KpiValueState = 'ready' | 'empty' | 'loading' | 'unavailable';

export type KpiCopy = {
  valueLoading: string;
  valueUnavailable: string;
  valueEmpty: string;
  historyUnavailable: string;
  historyTableLabel: string;
  dayLabel: string;
  amountLabel: string;
};

export function AreaKpiCard({
  id,
  label,
  period,
  value,
  valueState,
  icon,
  locale,
  currency,
  history,
  copy,
  href,
  stack = false,
}: {
  id: string;
  label: string;
  period: string;
  value: string;
  valueState: KpiValueState;
  icon: KpiIcon;
  locale: Locale;
  currency?: string;
  history: DailyCollectionPoint[] | null;
  copy: KpiCopy;
  href?: string;
  /** Stack the value above the chart (wide single values such as EGP totals). */
  stack?: boolean;
}) {
  const Icon: LucideIcon =
    icon === 'clients'
      ? UsersRound
      : icon === 'checkins'
        ? ClipboardCheck
        : CircleDollarSign;
  const reduceMotion = useShouldReduceMotion();
  const uniqueId = useId().replaceAll(':', '');
  const gradientId = `kpi-gradient-${id}-${uniqueId}`;
  const titleId = `kpi-title-${id}-${uniqueId}`;
  const valueText =
    valueState === 'loading'
      ? copy.valueLoading
      : valueState === 'unavailable'
        ? copy.valueUnavailable
        : valueState === 'empty'
          ? copy.valueEmpty
          : value;

  const stacked = valueState === 'ready' && (stack || value.includes('\n'));
  const chart = (
    <div
      className={
        stacked
          ? 'min-h-16 min-w-0 relative w-full'
          : 'max-w-40 min-h-16 min-w-0 relative w-[40%]'
      }
    >
      {history && history.length > 0 ? (
        <ResponsiveContainer width="100%" height={64}>
          <AreaChart
            data={history}
            margin={{ top: 5, right: 5, left: 5, bottom: 5 }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--brand-text)"
                  stopOpacity={0.3}
                />
                <stop
                  offset="100%"
                  stopColor="var(--brand-text)"
                  stopOpacity={0.05}
                />
              </linearGradient>
              <filter
                id={`${gradientId}-dot-shadow`}
                x="-50%"
                y="-50%"
                width="200%"
                height="200%"
              >
                <feDropShadow
                  dx="2"
                  dy="2"
                  stdDeviation="3"
                  floodColor="var(--color-text)"
                  floodOpacity={0.5}
                />
              </filter>
            </defs>
            <Tooltip
              cursor={{
                stroke: 'var(--brand-text)',
                strokeWidth: 1,
                strokeDasharray: '2 2',
              }}
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as
                  DailyCollectionPoint | undefined;
                if (!active || !point) return null;
                const day = new Intl.DateTimeFormat(
                  locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB',
                  {
                    day: 'numeric',
                    month: 'short',
                    timeZone: 'Africa/Cairo',
                  },
                ).format(new Date(`${point.day}T12:00:00+02:00`));
                return (
                  <div className="pointer-events-none rounded-lg border border-border bg-background/95 p-2 shadow-lg backdrop-blur-sm">
                    <p className="m-0 type-meta font-semibold text-muted-foreground">
                      {day}
                    </p>
                    <p className="m-0 type-body font-semibold text-foreground">
                      {currency
                        ? formatMoneyMinor(point.amountMinor, currency, locale)
                        : point.amountMinor}
                    </p>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              stroke="var(--brand-text)"
              fill={`url(#${gradientId})`}
              strokeWidth={2}
              dot={false}
              isAnimationActive={!reduceMotion}
              activeDot={{
                r: 6,
                fill: 'var(--brand-text)',
                stroke: 'var(--color-background)',
                strokeWidth: 2,
                filter: `url(#${gradientId}-dot-shadow)`,
              }}
            />
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <div className="type-body flex min-h-16 items-center justify-center rounded-md border border-dashed border-border px-2 text-center leading-6 text-muted-foreground">
          {copy.historyUnavailable}
        </div>
      )}
    </div>
  );

  return (
    <Surface
      as="section"
      aria-labelledby={titleId}
      className="surface-hover min-w-0 p-4 sm:p-6"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className="space-y-5">
        <div className="flex items-center gap-2">
          <Icon
            className="size-5 shrink-0"
            style={{ color: 'var(--brand-text)' }}
            aria-hidden="true"
          />
          <span
            id={titleId}
            className="text-base type-card-title min-w-0 font-semibold"
          >
            {label}
          </span>
        </div>
        <div
          className={
            stacked
              ? 'flex flex-col items-stretch gap-3'
              : 'flex items-end gap-2.5 justify-between'
          }
        >
          {href ? (
            <Link
              href={href}
              className="flex min-w-0 flex-1 flex-col gap-1 rounded-[inherit] text-inherit no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              aria-label={`${label}: ${valueText}`}
            >
              <div className="text-sm type-meta text-muted-foreground">
                {period}
              </div>
              <div
                className={`${valueState === 'ready' ? 'text-3xl type-kpi-value font-bold' : 'type-body font-normal'} whitespace-pre-line text-foreground tracking-tight rtl:tracking-normal`}
                aria-live={valueState === 'loading' ? 'polite' : undefined}
              >
                {valueText}
              </div>
            </Link>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="text-sm type-meta text-muted-foreground">
                {period}
              </div>
              <div
                className={`${valueState === 'ready' ? 'text-3xl type-kpi-value font-bold' : 'type-body font-normal'} whitespace-pre-line text-foreground tracking-tight rtl:tracking-normal`}
                aria-live={valueState === 'loading' ? 'polite' : undefined}
              >
                {valueText}
              </div>
            </div>
          )}
          {chart}
        </div>
      </div>

      {history && history.length > 0 && (
        <table className="sr-only">
          <caption>{`${copy.historyTableLabel}: ${label} Â· ${period}`}</caption>
          <thead>
            <tr>
              <th scope="col">{copy.dayLabel}</th>
              <th scope="col">{copy.amountLabel}</th>
            </tr>
          </thead>
          <tbody>
            {history.map((point) => (
              <tr key={point.day}>
                <th scope="row">{point.day}</th>
                <td>
                  {currency
                    ? formatMoneyMinor(point.amountMinor, currency, locale)
                    : point.amountMinor}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Surface>
  );
}
