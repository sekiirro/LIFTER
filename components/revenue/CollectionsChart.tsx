'use client';

/*
 * P13W: ONE chart for the collections window. C56 Stats Chart Tabs (21st 47779); the metric tabs are the currencies,
 * so every scale is single-currency. Values are exact minor-unit integers formatted with the shared money formatter.
 */
import { useMemo, useState } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import { formatDay } from '../../lib/registration-approval/cairo-date';
import type { CurrencySeries } from '../../lib/revenue/model';
import { StatsChartTabs, type StatsPeriod } from '../ui/StatsChartTabs';
import { fillText, moneyText } from './common';
import { dayShort } from '../../lib/revenue/format';

export function CollectionsChart({
  series,
  locale,
  empty,
  emptyLabel,
  currency: controlledCurrency,
  onCurrencyChange,
}: {
  series: CurrencySeries[];
  locale: Locale;
  empty: boolean;
  emptyLabel: string;
  currency?: string;
  onCurrencyChange?: (currency: string) => void;
}) {
  const m = getMessages(locale);
  const [view, setView] = useState<'daily' | 'cumulative'>('daily');
  const [uncontrolledCurrency, setUncontrolledCurrency] = useState(
    series[0]?.currency ?? '',
  );
  const currency = controlledCurrency ?? uncontrolledCurrency;
  const setCurrency = (next: string) => {
    setUncontrolledCurrency(next);
    onCurrencyChange?.(next);
  };
  const periods = useMemo<StatsPeriod[]>(
    () =>
      series.map((item) => ({
        id: item.currency,
        label: item.currency,
        value: Number(item.totalMinor),
        exactValue: moneyText(item.totalMinor, item.currency, locale),
        points:
          view === 'cumulative'
            ? item.points.map((_, index) =>
                item.points
                  .slice(0, index + 1)
                  .reduce((sum, point) => sum + point, 0),
              )
            : item.points,
        exactPoints: (view === 'cumulative'
          ? item.exactPoints.map((_, index) =>
              item.exactPoints
                .slice(0, index + 1)
                .reduce((sum, point) => sum + BigInt(point), 0n)
                .toString(),
            )
          : item.exactPoints
        ).map((minor) => moneyText(minor, item.currency, locale)),
        labels: item.days.map((day) => dayShort(day, locale)),
      })),
    [series, locale, view],
  );
  const active =
    series.find((item) => item.currency === currency)?.currency ??
    series[0]?.currency ??
    'EGP';
  const places =
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency: active,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const compact = useMemo(
    () =>
      new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
        notation: 'compact',
        maximumFractionDigits: 1,
      }),
    [locale],
  );
  const copy = useMemo(
    () => ({
      periodTabs: () => m['s93.rev.chartCurrency'],
      chartGroup: (title: string) =>
        fillText(m['s93.rev.chartGroup'], { title }),
      keyboardHint: (title: string) =>
        fillText(m['s93.rev.chartHint'], { title }),
      point: (n: number) => fillText(m['s93.rev.chartPoint'], { n }),
      peak: (
        value: string,
        label: string | undefined,
        pct: string,
        average: string,
      ) =>
        fillText(m['s93.rev.chartPeak'], {
          value: `\u2066${value}\u2069`,
          label: label ?? '',
          pct: `\u2066${pct}\u2069`,
          average: `\u2066${average}\u2069`,
        }),
      summary: (
        label: string,
        value: string,
        _change: string,
        from: string,
        to: string,
      ) => fillText(m['s93.rev.chartSummary'], { label, value, from, to }),
    }),
    [m],
  );
  if (empty || periods.length === 0) {
    return (
      <StatsChartTabs
        title={m['s93.rev.chartTitle']}
        periods={[{ id: 'none', label: '—', value: 0, points: [] }]}
        empty
        emptyLabel={emptyLabel}
        chartHeight={160}
        copy={copy}
      />
    );
  }
  const first = series[0]!;
  return (
    <div id="collections-chart" className="scroll-mt-24">
      <div
        role="group"
        aria-label={m['s93.rev.chartMode']}
        className="rev-chart-mode"
      >
        {(['daily', 'cumulative'] as const).map((next) => (
          <button
            key={next}
            type="button"
            aria-pressed={view === next}
            onClick={() => setView(next)}
          >
            {m[next === 'daily' ? 's93.rev.daily' : 's93.rev.cumulative']}
          </button>
        ))}
      </div>
      <StatsChartTabs
        title={m['s93.rev.chartTitle']}
        description={fillText(m['s93.rev.chartRange'], {
          from: formatDay(first.days[0]!, locale),
          to: formatDay(first.days[first.days.length - 1]!, locale),
        })}
        periods={periods}
        period={active}
        onPeriodChange={(period) => setCurrency(period.id)}
        locale={locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US'}
        chart="bars"
        chartHeight={220}
        emptyLabel={emptyLabel}
        disableCountUp
        axisUnit={fillText(m['s93.rev.chartAxisUnit'], { currency: active })}
        valueFormatter={(value) =>
          moneyText(String(Math.round(value)), active, locale)
        }
        axisFormatter={(value) => compact.format(value / 10 ** places)}
        showInsight
        showAverage={false}
        showComparison={false}
        copy={copy}
      />
    </div>
  );
}
