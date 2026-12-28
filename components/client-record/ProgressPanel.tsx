'use client';

/*
 * C29 abushaidislam7 fitness-bento-grid + C27 deepraj21 glass-date-picker (R3/R4/S07/S08/S15).
 * Upstream C29: components/vendor/abushaidislam7__fitness-bento-grid/commit-a/upstream/component.tsx
 * Kept: asymmetric bento arrangement (top hero card with nested embedded chart tile + bottom two-column
 * bento grid with nested inner Stats card for monthly bars + stacked right column).
 * Removed (DELTA-P05): demo/marketing cards (Multisport rings/badges, "Always something new" sparkles,
 * "World's top trainers" portraits), Lime neon glow, Satoshi CDN font.
 */
import { isolatedDateFormat } from '../../lib/i18n/isolated-date';
import { useMemo, useState, type ReactNode } from 'react';
import { SegmentedControl } from '../ds/SegmentedControl';
import {
  RANGE_KEYS,
  filterRange,
  monthlyCounts,
  seriesSummary,
  type MetricSeries,
  type RangeKey,
} from '../../lib/client-record/shape';
import { RecordDatePicker } from './RecordDatePicker';
import { ProgressChart } from './ProgressChart';
import '../ds/ds.css';
import './record.css';

export type ProgressCopy = {
  title: string;
  range: string;
  from: string;
  to: string;
  clearDates: string;
  prevMonth: string;
  nextMonth: string;
  ranges: Record<RangeKey, string>;
  metric: string;
  latest: string;
  change: string;
  noChange: string;
  entries: string;
  changeSub: string;
  entriesSub: string;
  vsPrev: string;
  last12: string;
  perMonth: string;
  scopeMonthly: string;
  scopeLatest: string;
  colDate: string;
  colValue: string;
  colSource: string;
  sources: Record<'checkin' | 'manual', string>;
  colUnit: string;
  chart: string;
  empty: string;
  emptyRange: string;
  measurements: string;
  heroCopy: string;
  months: string[];
};

export type ProgressSeriesView = Omit<
  MetricSeries,
  'label' | 'unitEn' | 'unitAr'
> & {
  name: string;
  unit: string | null;
};

export function ProgressPanel({
  series,
  allEntries,
  copy,
  locale,
  nowIso,
  rowActions,
  addAction,
  story = {},
  timeline,
}: {
  series: readonly ProgressSeriesView[];
  allEntries: readonly {
    id: string;
    recordedOn: string;
    sourceKind: 'checkin' | 'manual';
  }[];
  copy: ProgressCopy;
  locale: 'en' | 'ar';
  nowIso: string;
  /** per-point correction control rendered on the server (MeasurementCorrection). */
  rowActions: Record<string, ReactNode>;
  /** Writes a new reading down, also when there is none yet. */
  addAction?: ReactNode;
  /** Who added or changed a reading, oldest first, by its id. */
  story?: Record<string, readonly string[]>;
  timeline: readonly { id: string; label: string; date: string }[];
}) {
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const [range, setRange] = useState<RangeKey>('90');
  const [from, setFrom] = useState<Date | undefined>();
  const [to, setTo] = useState<Date | undefined>();
  const custom = from !== undefined || to !== undefined;
  const [key, setKey] = useState(series[0]?.key ?? '');
  const current = series.find((s) => s.key === key) ?? series[0];
  const num = useMemo(
    () =>
      new Intl.NumberFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
        maximumFractionDigits: 2,
      }),
    [locale],
  );
  const dateFmt = useMemo(
    () =>
      isolatedDateFormat(
        new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          timeZone: 'Africa/Cairo',
        }),
        locale,
      ),
    [locale],
  );
  const monthly = useMemo(
    () => monthlyCounts(allEntries, now, 12),
    [allEntries, now],
  );

  const sourceById = useMemo(
    () => new Map(allEntries.map((entry) => [entry.id, entry.sourceKind])),
    [allEntries],
  );

  if (!current)
    return (
      <div className="grid justify-items-start gap-3 py-8">
        <p role="status" className="m-0 text-subheadline text-label-secondary">
          {copy.empty}
        </p>
        {addAction}
      </div>
    );

  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const points = custom
    ? current.points.filter((p) => {
        const day = p.on.slice(0, 10);
        return (!from || day >= ymd(from)) && (!to || day <= ymd(to));
      })
    : filterRange(current.points, range, now);
  const summary = seriesSummary(points);
  const signed = (n: number) => `${n > 0 ? '+' : ''}${num.format(n)}`;
  const hasChange = points.length >= 2 && summary !== null;
  const maxMonth = Math.max(1, ...monthly.map((m) => m.value));

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-3">
        <div
          role="group"
          aria-label={copy.metric}
          className="flex min-w-0 flex-wrap gap-2"
        >
          {series.map((s) => {
            const sum = seriesSummary(s.points);
            const active = s.key === current.key;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={active}
                onClick={() => setKey(s.key)}
                className="grid min-h-[60px] w-[150px] shrink-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 rounded-[12px] border-0 bg-grouped-secondary px-3 py-2 text-start text-label aria-pressed:shadow-[0_0_0_2px_var(--tint)] hover:bg-fill-quaternary focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="col-start-1 text-[12.5px] font-semibold text-label-secondary">
                  <bdi>{s.name}</bdi>
                </span>
                <span className="col-start-1 text-[15px] font-semibold tabular-nums">
                  <bdi dir="ltr">{sum ? num.format(sum.latest) : '—'}</bdi>
                  {s.unit ? (
                    <>
                      {' '}
                      <bdi className="font-normal opacity-80">{s.unit}</bdi>
                    </>
                  ) : null}
                </span>
                {s.points.length > 1 && <ChipSpark points={s.points} />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          <SegmentedControl
            aria-label={copy.range}
            value={custom ? ('' as RangeKey) : range}
            onValueChange={(v) => {
              setFrom(undefined);
              setTo(undefined);
              setRange(v);
            }}
            segments={RANGE_KEYS.map((r) => ({
              value: r,
              label: copy.ranges[r],
            }))}
          />
          <div className="flex flex-wrap items-center gap-2">
            <RecordDatePicker
              value={from}
              onChange={setFrom}
              max={to}
              locale={locale}
              label={copy.from}
              placeholder={copy.from}
              prevMonthLabel={copy.prevMonth}
              nextMonthLabel={copy.nextMonth}
            />
            <RecordDatePicker
              value={to}
              onChange={setTo}
              min={from}
              locale={locale}
              label={copy.to}
              placeholder={copy.to}
              prevMonthLabel={copy.prevMonth}
              nextMonthLabel={copy.nextMonth}
            />
            {custom && (
              <button
                type="button"
                onClick={() => {
                  setFrom(undefined);
                  setTo(undefined);
                }}
                className="min-h-[var(--control-md)] cursor-pointer rounded-lg border-0 bg-fill-tertiary px-3 text-subheadline text-label hover:bg-fill-secondary focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-[var(--hit-min)]"
              >
                {copy.clearDates}
              </button>
            )}
          </div>
        </div>
      </div>

      <section
        aria-label={copy.chart.replace('{metric}', current.name)}
        className="grid min-w-0 gap-1.5 rounded-[16px] bg-grouped-secondary px-5 pb-3 pt-[18px]"
      >
        <div className="flex flex-wrap items-start gap-x-10 gap-y-3">
          <Stat
            label={copy.latest}
            value={summary ? num.format(summary.latest) : '—'}
            unit={summary ? current.unit : null}
            sub={
              points.length > 0
                ? dateFmt.format(
                    new Date(
                      `${points[points.length - 1]!.on.slice(0, 10)}T12:00:00Z`,
                    ),
                  )
                : undefined
            }
            large
          />
          {summary && (
            <>
              <Stat
                label={copy.change}
                value={hasChange ? signed(summary.change) : copy.noChange}
                unit={hasChange ? current.unit : null}
                sub={hasChange ? copy.changeSub : undefined}
                large
              />
              <Stat
                label={copy.entries}
                value={num.format(summary.entries)}
                sub={copy.entriesSub}
                large
              />
            </>
          )}
        </div>
        {points.length === 0 ? (
          <p
            role="status"
            className="m-0 py-16 text-center text-subheadline text-label-secondary"
          >
            {copy.emptyRange}
          </p>
        ) : (
          <ProgressChart
            points={points}
            label={copy.chart.replace('{metric}', current.name)}
            fmt={(n) => num.format(n)}
            dateFmt={(on) =>
              dateFmt.format(new Date(`${on.slice(0, 10)}T12:00:00Z`))
            }
            unit={current.unit}
            colDate={copy.colDate}
            colValue={copy.colValue}
            colUnit={copy.colUnit}
          />
        )}
        {points.length > 0 && (
          <p className="m-0 text-[12px] text-label-secondary">
            {copy.heroCopy}
          </p>
        )}
      </section>

      <div className="grid min-w-0 items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <section
          aria-label={copy.measurements}
          className="grid min-w-0 content-start gap-3 rounded-[16px] bg-grouped-secondary px-5 py-[18px]"
        >
          <div className="flex min-h-7 items-center justify-between gap-2">
            <h3 className="m-0 text-[14.5px] font-semibold text-label">
              {copy.measurements}
            </h3>
            <span className="flex items-center gap-3 text-footnote text-label-secondary">
              {num.format(points.length)}
              {addAction}
            </span>
          </div>
          {points.length === 0 ? (
            <p className="m-0 py-2 text-subheadline text-label-secondary">
              {copy.emptyRange}
            </p>
          ) : (
            <>
              <div
                aria-hidden
                className="grid grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))_auto] items-center gap-2 px-2 pt-2 text-caption-1 text-label-secondary sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]"
              >
                <span>{copy.colDate}</span>
                <span>{copy.colValue}</span>
                <span>{copy.vsPrev}</span>
                <span className="hidden sm:block">{copy.colSource}</span>
                <span className="w-8" />
              </div>
              <ul className="m-0 grid max-h-[24rem] list-none gap-0 overflow-y-auto p-0">
                {[...points].reverse().map((p, idx, rev) => {
                  const prev = rev[idx + 1];
                  const delta = prev ? p.value - prev.value : null;
                  const source = sourceById.get(p.id);
                  return (
                    <li
                      key={p.id}
                      className="grid min-h-[46px] grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))_auto] items-center gap-2 border-t border-[var(--fill-3)] px-2 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]"
                    >
                      <time
                        dateTime={p.on}
                        className="text-subheadline text-label-secondary"
                      >
                        {dateFmt.format(
                          new Date(`${p.on.slice(0, 10)}T12:00:00Z`),
                        )}
                      </time>
                      <span className="text-subheadline font-medium tabular-nums">
                        <bdi dir="ltr">{num.format(p.value)}</bdi>
                        {current.unit ? (
                          <>
                            {' '}
                            <bdi className="font-normal text-label-secondary">
                              {current.unit}
                            </bdi>
                          </>
                        ) : null}
                      </span>
                      <span className="text-subheadline tabular-nums text-label-secondary">
                        {delta === null ? (
                          '—'
                        ) : (
                          <>
                            <bdi dir="ltr">{signed(delta)}</bdi>
                            {current.unit ? (
                              <>
                                {' '}
                                <bdi>{current.unit}</bdi>
                              </>
                            ) : null}
                          </>
                        )}
                      </span>
                      <span className="hidden sm:block">
                        {source && (
                          <span className="rounded-md bg-fill-quaternary px-1.5 py-0.5 text-footnote">
                            {copy.sources[source]}
                          </span>
                        )}
                      </span>
                      <span className="flex w-8 justify-end">
                        {rowActions[p.id]}
                      </span>
                      {story[p.id]?.length ? (
                        <span className="col-span-full grid gap-0.5 pb-2 text-caption-1 text-label-secondary">
                          {story[p.id]!.map((line, i) => (
                            <bdi key={i}>{line}</bdi>
                          ))}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>

        <div className="grid min-w-0 content-start gap-4 min-[1101px]:order-first">
          <section
            aria-label={copy.perMonth}
            className="grid min-w-0 gap-3 rounded-[16px] bg-grouped-secondary px-5 py-[18px]"
          >
            <div className="flex min-h-7 items-center justify-between gap-2">
              <h3 className="m-0 text-headline font-semibold text-label">
                {copy.perMonth}
              </h3>
              <span className="text-footnote tabular-nums text-label-secondary">
                {copy.last12}
              </span>
            </div>
            {/* Start at the latest month while keeping the timeline chronological. */}
            <div
              dir="rtl"
              role="group"
              aria-label={copy.last12}
              tabIndex={0}
              className="min-w-0 overflow-x-auto"
            >
              <ul
                className="m-0 flex h-[140px] min-w-max list-none items-end justify-between gap-1.5 p-0 pt-4"
                dir="ltr"
              >
                {monthly.map((m) => {
                  const isZero = m.value === 0;
                  const barHeight = isZero
                    ? 3
                    : Math.max(8, Math.round((m.value / maxMonth) * 80));
                  return (
                    <li
                      key={m.key}
                      aria-label={`${copy.months[m.month]}: ${num.format(m.value)}`}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                    >
                      <span className="text-caption-1 tabular-nums text-label-secondary">
                        {num.format(m.value)}
                      </span>
                      <span
                        className="w-[70%] max-w-6 rounded-t-[4px]"
                        style={{
                          height: `${barHeight}px`,
                          background: isZero
                            ? 'var(--separator)'
                            : 'var(--record-chart, var(--tint))',
                        }}
                      />
                      <span className="text-caption-1 text-label-secondary">
                        {copy.months[m.month]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>

          {timeline.length > 0 && (
            <section aria-label={copy.title} className="grid gap-1">
              <h3 className="m-0 text-headline font-semibold text-label">
                {copy.title}
              </h3>
              <ol className="m-0 grid list-none gap-0 p-0">
                {timeline.slice(0, 4).map((t) => (
                  <li
                    key={t.id}
                    className="flex min-h-8 items-center justify-between gap-3"
                  >
                    <span className="text-footnote text-label">{t.label}</span>
                    <time className="shrink-0 text-caption-1 text-label-secondary">
                      <bdi>{t.date}</bdi>
                    </time>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  unit,
  sub,
  large,
}: {
  label: string;
  value: string;
  unit?: string | null;
  sub?: string;
  large?: boolean;
}) {
  return (
    <div className="grid gap-0.5">
      <p className="m-0 text-caption-1 text-label-secondary">{label}</p>
      <p
        className={`m-0 font-bold tabular-nums text-label ${large ? 'text-title-1' : 'text-headline'}`}
      >
        <bdi dir="ltr">{value}</bdi>
        {unit ? (
          <>
            {' '}
            <bdi className="text-subheadline font-normal text-label-secondary">
              {unit}
            </bdi>
          </>
        ) : null}
      </p>
      {sub ? (
        <p className="m-0 text-caption-1 text-label-secondary">
          <bdi>{sub}</bdi>
        </p>
      ) : null}
    </div>
  );
}

/** Time-scaled sparkline for a metric chip; values sit beside it as text. */
function ChipSpark({ points }: { points: { on: string; value: number }[] }) {
  const times = points.map((p) => Date.parse(p.on.slice(0, 10)));
  const values = points.map((p) => p.value);
  const t0 = times[0]!;
  const span = times[times.length - 1]! - t0 || 1;
  const lo = Math.min(...values);
  const range = Math.max(...values) - lo;
  const d = points
    .map((p, i) => {
      const x = ((times[i]! - t0) / span) * 56 + 2;
      const y = range ? 20 - ((p.value - lo) / range) * 16 : 12;
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg
      viewBox="0 0 60 24"
      className="row-span-2 col-start-2 row-start-1 h-6 w-[3.75rem] justify-self-end"
      aria-hidden
    >
      <path
        d={d}
        fill="none"
        stroke="var(--tint)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
