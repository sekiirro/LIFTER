'use client';

/*
 * Monthly net collections (converted to EGP). Structure ported from 21st "Revenue Bars Chart"
 * (id 29223, @olewandowski1/charts-1: recharts BarChart + horizontal grid + LabelList), restyled to
 * LIFTER tokens. dataviz skill: one series → one hue, no legend, 4px rounded data end on the
 * baseline, recessive grid, selective direct label (selected month only), hover tooltip, table view.
 * The time axis runs left→right in Arabic too (S83-PO-11).
 */
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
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
    <section aria-labelledby="po-cc-trend" className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="po-cc-trend" className="m-0 text-headline text-label">
          {t.ccTrendTitle}
        </h2>
        <button
          type="button"
          className="po-link-btn"
          onClick={() => setView(view === 'chart' ? 'table' : 'chart')}
          aria-pressed={view === 'table'}
        >
          {view === 'chart' ? t.ccShowTable : t.ccShowChart}
        </button>
      </div>
      {empty ? (
        <p className="m-0 py-10 text-center text-subheadline text-label-secondary">
          {t.ccTrendEmpty}
        </p>
      ) : view === 'chart' ? (
        <div
          dir="ltr"
          className="h-56 w-full"
          role="img"
          aria-label={t.ccTrendTitle}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              margin={{ top: 22, right: 18, bottom: 0, left: 4 }}
              barCategoryGap="22%"
            >
              <CartesianGrid
                vertical={false}
                stroke="var(--separator)"
                strokeDasharray="0"
                strokeOpacity={0.6}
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
                width={44}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--label-3)', fontSize: 11 }}
                tickFormatter={(value: number) => compact(value, locale)}
              />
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
                    fill="var(--tint)"
                    fillOpacity={
                      selected === null || point.month === selected ? 1 : 0.42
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
        <div className="max-h-72 overflow-auto">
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
