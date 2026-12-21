'use client';

import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Locale } from '../../../lib/design/preferences';
import type { TrendPoint } from '../../../lib/platform-owner/command-center';
import type { PoCopy } from '../../../lib/platform-owner/copy';
import { compact, money, monthLabel, toMajor } from './format';

type Datum = TrendPoint & {
  value: number;
  label: string;
  /** Selective direct label: only the selected (or latest) month carries one. */
  labelValue: number | null;
};

function TrendTooltip({
  active,
  payload,
  locale,
}: {
  active?: boolean;
  payload?: { payload: Datum }[];
  locale: Locale;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const others = Object.entries(point.byCurrency).filter(
    ([currency]) => currency !== 'EGP',
  );
  return (
    <div
      className="min-w-44 rounded-lg border border-separator bg-grouped-secondary px-3 py-2 text-footnote shadow-lg"
      dir={locale === 'ar' ? 'rtl' : 'ltr'}
    >
      <div className="font-semibold text-label">
        {monthLabel(point.month, locale, 'long')}
      </div>
      <div className="mt-1 tabular-nums text-label">
        {money(point.convertedEgp, 'EGP', locale)}
      </div>
      {others.length ? (
        <ul className="mt-1 grid gap-0.5 p-0 text-label-secondary">
          {others.map(([currency, amount]) => (
            <li key={currency} className="list-none tabular-nums">
              {money(amount, currency, locale)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function TrendChart({
  points,
  selected,
  locale,
  t,
}: {
  points: readonly TrendPoint[];
  selected: string | null;
  locale: Locale;
  t: PoCopy;
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const focus = selected ?? points[points.length - 1]?.month;
  const data: Datum[] = points.map((point) => {
    const value = toMajor(point.convertedEgp, 'EGP');
    return {
      ...point,
      value,
      label: monthLabel(point.month, locale),
      labelValue: point.month === focus && value !== 0 ? value : null,
    };
  });
  const empty = data.every((point) => point.value === 0);

  return (
    <section aria-labelledby="po-cc-trend" className="po-cc-chart-panel">
      <div className="po-cc-card-head">
        <h2 id="po-cc-trend" className="po-cc-title">
          {t.ccTrendTitle}
        </h2>
        <button
          type="button"
          className="po-link-btn"
          onClick={() => setView(view === 'chart' ? 'table' : 'chart')}
        >
          {view === 'chart' ? t.ccShowTable : t.ccShowChart}
        </button>
      </div>
      {view === 'chart' && empty ? (
        <p className="m-0 py-10 text-center text-subheadline text-label-secondary">
          {t.ccTrendEmpty}
        </p>
      ) : view === 'chart' ? (
        <div dir="ltr" className="po-cc-plot">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              accessibilityLayer
              aria-label={t.ccTrendTitle}
              margin={{ top: 24, right: 16, bottom: 0, left: 0 }}
              barCategoryGap="22%"
            >
              <CartesianGrid
                vertical={false}
                stroke="var(--separator)"
                syncWithTicks
                strokeOpacity={0.5}
              />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tick={{ fill: 'var(--label-2)', fontSize: 12 }}
                interval="preserveStartEnd"
                minTickGap={6}
              />
              <YAxis
                width={52}
                tickCount={3}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--label-2)', fontSize: 12 }}
                tickFormatter={(value: number) => compact(value, locale)}
              />
              <ReferenceLine y={0} stroke="var(--separator)" />
              <Tooltip
                cursor={{ fill: 'var(--fill-4)' }}
                content={<TrendTooltip locale={locale} />}
                isAnimationActive={false}
              />
              <Bar
                dataKey="value"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
                maxBarSize={36}
              >
                {data.map((point) => (
                  <Cell
                    key={point.month}
                    fill={
                      point.month === focus ? 'var(--tint-text)' : 'var(--tint)'
                    }
                  />
                ))}
                <LabelList
                  dataKey="labelValue"
                  position="top"
                  offset={6}
                  fill="var(--label)"
                  fontSize={12}
                  fontWeight={600}
                  formatter={(value: unknown) =>
                    value == null ? '' : compact(Number(value), locale)
                  }
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div
          className="po-cc-partitions po-cc-trend-table"
          role="region"
          aria-label={t.ccTrendTitle}
          tabIndex={0}
        >
          <table className="po-table">
            <thead>
              <tr>
                <th scope="col">{t.ccMonth}</th>
                <th scope="col" className="num">
                  {t.ccConverted}
                </th>
                <th scope="col" className="num">
                  {t.ccOtherCurrencies}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((point) => (
                <tr key={point.month}>
                  <th scope="row">{monthLabel(point.month, locale, 'long')}</th>
                  <td className="num">
                    {money(point.convertedEgp, 'EGP', locale)}
                  </td>
                  <td className="num">
                    {Object.entries(point.byCurrency)
                      .filter(([currency]) => currency !== 'EGP')
                      .map(([currency, amount]) =>
                        money(amount, currency, locale),
                      )
                      .join(' · ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
