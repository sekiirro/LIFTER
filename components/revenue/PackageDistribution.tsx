'use client';

import { useMemo, useState } from 'react';
import type { Locale } from '../../lib/design/preferences';
import { getMessages } from '../../lib/i18n';
import type { Money, PackageBreakdownRow } from '../../lib/revenue/model';
import { currencySharePct } from '../../lib/revenue/model';
import { moneyText } from './common';

type PackageRow = PackageBreakdownRow & { label: string };
const SEGMENT_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
];

function polar(cx: number, cy: number, radius: number, angle: number) {
  const radians = ((angle - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(radians),
    y: cy + radius * Math.sin(radians),
  };
}

function arcPath(startAngle: number, endAngle: number): string {
  if (endAngle - startAngle >= 359.999) {
    const middle = startAngle + (endAngle - startAngle) / 2;
    return `${arcPath(startAngle, middle)} ${arcPath(middle, endAngle)}`;
  }
  const start = polar(60, 60, 43, startAngle);
  const end = polar(60, 60, 43, endAngle);
  const large = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A 43 43 0 ${large} 1 ${end.x} ${end.y}`;
}

function CurrencyDonut({
  currency,
  total,
  rows,
  locale,
}: {
  currency: string;
  total: Money;
  rows: PackageRow[];
  locale: Locale;
}) {
  const m = getMessages(locale);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId = selectedId ?? hoverId;
  const slices = useMemo(() => {
    const positive = rows
      .map((row) => ({
        row,
        amount:
          row.amounts.find((amount) => amount.currency === currency)
            ?.amountMinor ?? '0',
      }))
      .filter((slice) => BigInt(slice.amount) > 0n);
    const sum = positive.reduce((acc, slice) => acc + BigInt(slice.amount), 0n);
    return positive.map((slice, index) => {
      const start = positive
        .slice(0, index)
        .reduce(
          (angle, prior) =>
            angle + (Number(BigInt(prior.amount)) / Number(sum)) * 360,
          0,
        );
      const value = Number(BigInt(slice.amount)) / Number(sum);
      const end = start + value * 360;
      return {
        ...slice,
        start,
        end,
        color: SEGMENT_COLORS[index % SEGMENT_COLORS.length],
      };
    });
  }, [rows, currency]);
  const selected = slices.find((slice) => slice.row.id === activeId);
  const totalMinor = total.amountMinor;
  return (
    <section
      aria-label={`${m['s93.rev.breakdownTitle']} ${currency}`}
      className="rev-donut-currency"
    >
      <h3 className="m-0 text-subheadline font-semibold text-label">
        <bdi>{currency}</bdi>
      </h3>
      {slices.length === 0 ? (
        <p className="m-0 text-footnote text-label-secondary">
          {m['s93.rev.chartEmpty']}
        </p>
      ) : (
        <>
          <div className="rev-donut-summary">
            <svg
              viewBox="0 0 120 120"
              role="group"
              aria-label={`${currency} ${moneyText(totalMinor, currency, locale)}`}
            >
              <circle
                cx="60"
                cy="60"
                r="43"
                fill="none"
                stroke="var(--fill-tertiary)"
                strokeWidth="13"
              />
              {slices.map((slice) => {
                const pct = currencySharePct(slice.amount, totalMinor);
                const count =
                  slice.row.counts.find((entry) => entry.currency === currency)
                    ?.count ?? 0;
                const label = `${slice.row.label}: ${moneyText(slice.amount, currency, locale)}, ${pct ?? 0}%, ${count} ${m['s93.rev.collectionsMany'].replace('{count}', String(count))}`;
                return (
                  <path
                    key={slice.row.id}
                    d={arcPath(slice.start, slice.end)}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth="13"
                    strokeLinecap="butt"
                    className="rev-donut-segment"
                    data-active={activeId === slice.row.id || undefined}
                    role="button"
                    tabIndex={0}
                    aria-label={label}
                    onPointerEnter={() => setHoverId(slice.row.id)}
                    onPointerLeave={() => setHoverId(null)}
                    onFocus={() => setHoverId(slice.row.id)}
                    onBlur={() => setHoverId(null)}
                    onClick={() =>
                      setSelectedId((current) =>
                        current === slice.row.id ? null : slice.row.id,
                      )
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelectedId((current) =>
                          current === slice.row.id ? null : slice.row.id,
                        );
                      } else if (event.key === 'Escape') {
                        setSelectedId(null);
                      }
                    }}
                  >
                    <title>{label}</title>
                  </path>
                );
              })}
            </svg>
            <div className="rev-donut-center" aria-live="polite">
              <span>{selected ? selected.row.label : m['s93.rev.total']}</span>
              <strong>
                {selected
                  ? `${currencySharePct(selected.amount, totalMinor) ?? 0}%`
                  : moneyText(totalMinor, currency, locale)}
              </strong>
            </div>
          </div>
          <ul className="rev-donut-legend">
            {slices.map((slice) => {
              const count =
                slice.row.counts.find((entry) => entry.currency === currency)
                  ?.count ?? 0;
              const pct = currencySharePct(slice.amount, totalMinor);
              return (
                <li key={slice.row.id}>
                  <button
                    type="button"
                    className="rev-donut-legend-row"
                    aria-pressed={activeId === slice.row.id}
                    onPointerEnter={() => setHoverId(slice.row.id)}
                    onPointerLeave={() => setHoverId(null)}
                    onFocus={() => setHoverId(slice.row.id)}
                    onBlur={() => setHoverId(null)}
                    onClick={() =>
                      setSelectedId((current) =>
                        current === slice.row.id ? null : slice.row.id,
                      )
                    }
                  >
                    <span
                      className="rev-donut-dot"
                      style={{ backgroundColor: slice.color }}
                      aria-hidden="true"
                    />
                    <span className="rev-donut-package">
                      <bdi>{slice.row.label}</bdi>
                    </span>
                    <span className="rev-donut-count">{count}</span>
                    <span className="rev-donut-amount">
                      {moneyText(slice.amount, currency, locale)} · {pct ?? 0}%
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

export function PackageDistribution({
  rows,
  totals,
  locale,
}: {
  rows: PackageRow[];
  totals: Money[];
  locale: Locale;
}) {
  const m = getMessages(locale);
  return (
    <section
      aria-labelledby="rev-packages"
      className="rev-package-distribution"
    >
      <header className="grid gap-1">
        <h2
          id="rev-packages"
          className="m-0 text-headline font-semibold text-label"
        >
          {m['s93.rev.breakdownTitle']}
        </h2>
        <p className="m-0 text-footnote text-label-secondary">
          {m['s93.rev.packageDistributionNote']}
        </p>
      </header>
      <div className="rev-package-currencies">
        {totals.map((total) => (
          <CurrencyDonut
            key={total.currency}
            currency={total.currency}
            total={total}
            rows={rows}
            locale={locale}
          />
        ))}
        {totals.length === 0 ? (
          <p className="m-0 text-subheadline text-label-secondary">
            {m['s93.rev.chartEmpty']}
          </p>
        ) : null}
      </div>
    </section>
  );
}
