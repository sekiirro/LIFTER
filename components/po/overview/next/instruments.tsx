'use client';

import { useState, type ReactNode } from 'react';
import type {
  ClientState,
  CoachData,
  DueData,
  JoinedData,
  MoneyData,
} from '../../../../lib/platform-owner/command-center-overview';
import {
  edges,
  JOURNEY,
  share,
  sideOf,
} from '../../../../lib/platform-owner/command-center-next';
import { amount, day, useAxis, useOverview } from '../command/shared';
import { integer, monthLabel } from '../format';
import { short } from './charts';
import { css, pct, useNext } from './parts';

export type Axis = ReturnType<typeof useAxis>;

/**
 * A reading that floats over a chart at `x` (0 to 1). It takes no room, so nothing around it moves, and
 * it leans inwards at the ends, so it never leaves the chart.
 */
export function Readout({
  x,
  y,
  children,
}: {
  x: number | null;
  y?: number;
  children: ReactNode;
}) {
  // The last reading stays while it fades, so it does not empty itself on the way out.
  const [last, setLast] = useState({ x: x ?? 0.5, y, children });
  if (
    x !== null &&
    (x !== last.x || y !== last.y || children !== last.children)
  )
    setLast({ x, y, children });
  return (
    <span
      className="ccn-read"
      data-on={x !== null || undefined}
      aria-hidden
      style={css({ '--x': last.x, '--y': last.y ?? 0 })}
    >
      <span dir="auto">{last.children}</span>
    </span>
  );
}

/* ---- clients ------------------------------------------------------------------------------------- */

export type FanPart = {
  id: string;
  tone: ClientState;
  label: string;
  count: number;
};

/**
 * Every client in one true-to-scale strip, and each part of it poured into a space of its own, wide
 * enough to read. Only the strip is to scale; below it the colour thins out on purpose.
 */
export function Fan({
  parts,
  picked,
  onPick,
}: {
  parts: readonly FanPart[];
  picked?: string | null;
  onPick?: (id: string | null) => void;
}) {
  const { locale } = useOverview();
  const [hot, setHot] = useState<string | null>(null);
  const total = parts.reduce((n, part) => n + part.count, 0);
  const spans = edges(parts.map((part) => part.count));
  const lit = hot ?? picked ?? null;
  const say = (part: FanPart) => (
    <>
      <strong className="tabular-nums">{integer(part.count, locale)}</strong>
      <span>{part.label}</span>
    </>
  );
  return (
    <span
      className="ccn-fan"
      data-lit={lit ?? undefined}
      data-none={total === 0 || undefined}
      style={css({ '--cells': parts.length })}
      onPointerLeave={() => setHot(null)}
    >
      <span className="ccn-fan-strip" aria-hidden>
        {parts.map((part, i) =>
          part.count ? (
            <i
              key={part.id}
              data-state={part.tone}
              data-on={lit === part.id || undefined}
              style={{
                inlineSize: `${(spans[i]!.to - spans[i]!.from) * 100}%`,
              }}
              onPointerEnter={() => setHot(part.id)}
              onClick={() => onPick?.(picked === part.id ? null : part.id)}
            />
          ) : null,
        )}
      </span>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden>
        {parts.map((part, i) => {
          if (!part.count) return null;
          const a = spans[i]!.from * 1000;
          const b = spans[i]!.to * 1000;
          const cell = 1000 / parts.length;
          const c = (i + 0.06) * cell;
          const d = (i + 0.94) * cell;
          return (
            <path
              key={part.id}
              data-state={part.tone}
              data-on={lit === part.id || undefined}
              d={`M${a} 0C${a} 56 ${c} 40 ${c} 100L${d} 100C${d} 40 ${b} 56 ${b} 0Z`}
              onPointerEnter={() => setHot(part.id)}
              onClick={() => onPick?.(picked === part.id ? null : part.id)}
            />
          );
        })}
      </svg>
      <span className="ccn-fan-cells">
        {parts.map((part) =>
          onPick ? (
            <button
              key={part.id}
              type="button"
              data-state={part.tone}
              data-on={lit === part.id || undefined}
              data-zero={part.count === 0 || undefined}
              aria-pressed={picked === part.id}
              onPointerEnter={() => setHot(part.id)}
              onClick={() => onPick(picked === part.id ? null : part.id)}
            >
              {say(part)}
            </button>
          ) : (
            <span
              key={part.id}
              data-state={part.tone}
              data-zero={part.count === 0 || undefined}
            >
              {say(part)}
            </span>
          ),
        )}
      </span>
    </span>
  );
}

export function useFanParts(
  states: Record<ClientState, number> | undefined,
): FanPart[] {
  const { t } = useOverview();
  return JOURNEY.map((state) => ({
    id: state,
    tone: state,
    label: t.lens[state],
    count: states?.[state] ?? 0,
  }));
}

/* ---- months -------------------------------------------------------------------------------------- */

type Month = { key: string; h: number; text: string };

/**
 * A year of months, exact on pointing. A line can mark what the month before reached.
 */
function Columns({
  months,
  line,
  running,
  axis,
  label,
}: {
  months: readonly Month[];
  line: { h: number; text: string } | null;
  running: boolean;
  axis: Axis;
  label: string;
}) {
  const { locale } = useOverview();
  const last = months.length - 1;
  const shown = months[axis.at ?? last];
  if (!shown) return null;
  const SLOTS = 12;
  const blank = Math.max(0, SLOTS - months.length);
  const of = blank + months.length;
  const at = axis.at === null ? null : months[axis.at]!;
  return (
    <div className="ccn-cols">
      <div
        dir="ltr"
        className="ccn-cols-plot"
        {...axis.props}
        aria-label={label}
        aria-valuetext={`${monthLabel(shown.key, locale, 'long')}: ${shown.text}`}
        data-picked={axis.at === null ? undefined : ''}
      >
        {line ? (
          <span
            className="ccn-cols-line"
            style={css({ '--h': line.h })}
            aria-hidden
          >
            <span dir="auto">{line.text}</span>
          </span>
        ) : null}
        {Array.from({ length: blank }, (_, i) => (
          <span key={i} data-blank="" aria-hidden />
        ))}
        {months.map((m, i) => (
          <span
            key={m.key}
            data-step={i}
            data-now={i === last || undefined}
            data-running={(i === last && running) || undefined}
            data-on={axis.at === i || undefined}
            style={css({ '--h': m.h, '--i': i / SLOTS })}
          >
            <i />
          </span>
        ))}
        <Readout
          x={axis.at === null ? null : (blank + axis.at + 0.5) / of}
          y={at?.h ?? 0}
        >
          {at ? (
            <>
              {monthLabel(at.key, locale)}{' '}
              <b dir="ltr" className="tabular-nums">
                {at.text}
              </b>
            </>
          ) : null}
        </Readout>
      </div>
      <p dir="ltr" aria-hidden>
        <span>
          {months.length > 1 ? monthLabel(months[0]!.key, locale) : ''}
        </span>
        <span>{monthLabel(months[last]!.key, locale)}</span>
      </p>
    </div>
  );
}

/** A count is useful before a comparison exists. Group by tens without
 * drawing placeholders for people who have not joined. */
export function Cohort({ data }: { data: JoinedData }) {
  const { t } = useOverview();
  const { n } = useNext();
  const unit = Math.max(1, Math.ceil(data.inPeriod / 50));
  return (
    <div className="ccn-cohort">
      <div className="ccn-people" aria-hidden>
        {Array.from({ length: Math.ceil(data.inPeriod / unit) }, (_, i) => (
          <i key={i} />
        ))}
      </div>
      <p>{n.dot(unit)}</p>
      <strong>{t.started(data.subscriptions)}</strong>
    </div>
  );
}

/** Separate original currencies. Unconverted transactions are not
 * an EGP subtotal and must never be drawn as a share of that total. */
export function CurrencyNet({ data }: { data: MoneyData }) {
  const { t, locale } = useOverview();
  const { n } = useNext();
  const rows = data.currencies;
  if (!rows.length) return null;
  return (
    <div className="ccn-currency-net">
      <p>
        {t.money} · {t.ledger}
      </p>
      <ul>
        {rows.map((row) => (
          <li key={row.currency}>
            <bdi dir="ltr" className="tabular-nums">
              {amount(row.net, row.currency, locale)}
            </bdi>
            {row.pendingFx > 0 ? (
              <span>{n.notCountedShort(row.pendingFx)}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function JoinMonths({ data, axis }: { data: JoinedData; axis: Axis }) {
  const { t, locale } = useOverview();
  const { running } = useNext();
  const peak = Math.max(
    1,
    data.previous ?? 0,
    ...data.months.map((m) => m.count),
  );
  return (
    <Columns
      axis={axis}
      label={t.joinedTitle}
      running={running}
      months={data.months.map((m) => ({
        key: m.month,
        h: m.count / peak,
        text: integer(m.count, locale),
      }))}
      line={null}
    />
  );
}

export function PaidMonths({ data, axis }: { data: MoneyData; axis: Axis }) {
  const { t, locale } = useOverview();
  const { before, running } = useNext();
  const peak = [
    data.previous?.egpMinor ?? '0',
    ...data.months.map((m) => m.egpMinor),
  ].reduce((n, minor) => (BigInt(minor) > n ? BigInt(minor) : n), 1n);
  const high = (minor: string) =>
    Math.max(0, share(minor, peak.toString()) ?? 0);
  return (
    <Columns
      axis={axis}
      label={t.history}
      running={running}
      months={data.months.map((m) => ({
        key: m.month,
        h: high(m.egpMinor),
        text: amount(m.egpMinor, 'EGP', locale),
      }))}
      line={
        data.previous
          ? {
              h: high(data.previous.egpMinor),
              text: `${before} ${short(data.previous.egpMinor, locale)}`,
            }
          : null
      }
    />
  );
}

/* ---- collections --------------------------------------------------------------------------------- */

/**
 * How much of the month before has been reached. The stretch between where that month was by now and the
 * reading is what this one is ahead or behind by, so it is drawn on its own.
 */
export function Dial({
  part,
  then,
  closed,
  foot,
}: {
  part: number;
  /** Where the month before was at this day and time; null when that is not known. */
  then: number | null;
  closed: boolean;
  foot: ReactNode;
}) {
  const { locale } = useOverview();
  const { n, before } = useNext();
  const TICKS = 67;
  const FROM = -210;
  const SWEEP = 240;
  // Past the full month the arc grows to fit, and the mark shows where that month ended.
  const scale = Math.max(1, part);
  const mark = then ?? (closed && part > 1 ? 1 : null);
  const at = mark === null ? null : Math.max(0, Math.min(1, mark / scale));
  const reach = Math.max(0, part / scale);
  const turn = (place: number) => ((FROM + place * SWEEP) * Math.PI) / 180;
  const point = (place: number, r: number) =>
    [
      (120 + Math.cos(turn(place)) * r).toFixed(2),
      (112 + Math.sin(turn(place)) * r).toFixed(2),
    ] as const;
  const tick = (place: number, from: number, to: number) => {
    const [x1, y1] = point(place, from);
    const [x2, y2] = point(place, to);
    return { x1, y1, x2, y2 };
  };
  return (
    <div className="ccn-dial">
      <div>
        <svg viewBox="0 0 240 172" aria-hidden>
          {Array.from({ length: TICKS }, (_, i) => {
            const place = i / (TICKS - 1);
            const on = place <= reach + 0.001;
            const gap =
              at !== null &&
              then !== null &&
              place > Math.min(at, reach) + 0.001 &&
              place <= Math.max(at, reach) + 0.001;
            return (
              <line
                key={i}
                {...tick(place, gap ? 86 : 88, 104)}
                data-on={on || undefined}
                data-gap={gap ? (on ? 'ahead' : 'behind') : undefined}
                style={css({ '--i': place })}
              />
            );
          })}
          {at === null ? null : (
            <line className="ccn-dial-now" {...tick(at, 80, 111)} />
          )}
        </svg>
        {at === null || then === null ? null : (
          <span
            className="ccn-dial-tag"
            aria-hidden
            data-beside={
              Math.abs(Math.cos(turn(at))) > 0.5
                ? Math.cos(turn(at)) > 0
                  ? 'right'
                  : 'left'
                : undefined
            }
            data-steep={Math.abs(Math.cos(turn(at))) < 0.75 || undefined}
            style={css({
              '--x': `${(Number(point(at, 119)[0]) / 240) * 100}%`,
              '--y': `${(Number(point(at, 119)[1]) / 172) * 100}%`,
              // At the dial's feet the label stays clear of the total under it, and of the ticks above it.
              '--dx': `calc(${Math.cos(turn(at)) * 50 - 50}% + ${Math.sin(turn(at)) > 0.2 ? Math.sign(Math.cos(turn(at))) * 8 : 0}px)`,
              '--dy': `${Math.sin(turn(at)) > 0.2 ? -100 : Math.sin(turn(at)) * 50 - 50}%`,
            })}
          >
            {n.byNow(before)}
          </span>
        )}
        <p>
          <strong>
            <bdi className="tabular-nums">{pct(part, locale)}</bdi>
          </strong>
          <span>{n.partOf(before)}</span>
          {then === null ? null : (
            <em data-side={sideOf(part, then, 'money')}>
              {n.pace[sideOf(part, then, 'money')](before)}
            </em>
          )}
        </p>
      </div>
      <p className="ccn-dial-foot">{foot}</p>
    </div>
  );
}

/* ---- due days ------------------------------------------------------------------------------------ */

export const isKnown = (data: DueData, date: string) =>
  !data.loadedThrough || date <= data.loadedThrough;

/** Fifteen dates that can be read as dates, each with a stem as tall as what falls on it. */
export function DateRail({ data, axis }: { data: DueData; axis: Axis }) {
  const { t, locale } = useOverview();
  const { n } = useNext();
  const counts = data.days.map((d) => d.count);
  const peak = Math.max(1, ...counts);
  const shown = data.days[axis.at ?? 0]!;
  const over = axis.over === null ? null : data.days[axis.over]!;
  const count = (d: DueData['days'][number]) =>
    isKnown(data, d.date)
      ? d.count
        ? n.payments(d.count)
        : t.dueNoneDay
      : `${n.payments(d.count)}+`;
  return (
    <div
      dir="ltr"
      className="ccn-rail"
      {...axis.props}
      aria-label={t.dueAxis}
      aria-valuetext={`${day(shown.date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}: ${count(shown)}`}
    >
      {data.days.map((d, i) => (
        <span
          key={d.date}
          data-step={i}
          data-today={i === 0 || undefined}
          data-over={axis.over === i || undefined}
          data-kept={axis.kept === i || undefined}
          data-some={counts[i]! > 0 || undefined}
          data-unknown={!isKnown(data, d.date) || undefined}
          style={css({ '--h': counts[i]! / peak, '--i': i / 15 })}
        >
          <i aria-hidden />
          <b className="tabular-nums">
            {day(d.date, locale, { day: 'numeric' })}
          </b>
          <small aria-hidden>
            {day(d.date, locale, { weekday: 'narrow' })}
          </small>
        </span>
      ))}
      <Readout
        x={axis.over === null ? null : (axis.over + 0.5) / data.days.length}
      >
        {over ? (
          <>
            {day(over.date, locale, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            })}{' '}
            <b>{count(over)}</b>
          </>
        ) : null}
      </Readout>
    </div>
  );
}

/* ---- coaches ------------------------------------------------------------------------------------- */

/** A small team keeps a low scale, so one coach never fills the chart. */
const scaleOf = (data: CoachData) =>
  Math.max(4, ...data.bands.map((band) => band.coaches));

export const bandRange = (band: CoachData['bands'][number]) =>
  band.max === null
    ? `${band.min}+`
    : band.min === band.max
      ? `${band.min}`
      : `${band.min}–${band.max}`;

/**
 * Coaches in groups by how many clients they follow: how many coaches stands on the column, how many
 * clients stands under it, and pointing at a group says both in words. The group most coaches are in is
 * the solid one. That is a place to start reading and not a warning: no limit is set anywhere.
 */
export function Loads({ data }: { data: CoachData }) {
  const { t, locale } = useOverview();
  const { n } = useNext();
  const { bands, coaches } = data;
  const rtl = locale === 'ar';
  const axis = useAxis(bands.length, null, undefined, rtl);
  const scale = scaleOf(data);
  const peak = Math.max(...bands.map((band) => band.coaches));
  const alone = bands.filter((band) => band.coaches === peak).length === 1;
  const say = (i: number) => {
    const band = bands[i]!;
    const group = { ...band, most: band.max === null ? data.most : null };
    return {
      who: band.coaches
        ? n.coachesPart(band.coaches, pct(band.coaches / coaches, locale))
        : null,
      what: n.load(group),
    };
  };
  const line = (i: number) => {
    const { who, what } = say(i);
    return [who, what].filter(Boolean).join(': ');
  };
  const at = axis.at === null ? null : say(axis.at);
  const place = axis.at === null ? null : (axis.at + 0.5) / bands.length;
  return (
    <div className="ccn-loads-box">
      <div
        className="ccn-loads"
        {...axis.props}
        aria-label={t.bands}
        aria-valuetext={line(axis.at ?? 0)}
        data-picked={axis.at === null ? undefined : ''}
      >
        {bands.map((band, i) => (
          <span
            key={band.min}
            data-step={i}
            data-on={axis.at === i || undefined}
            data-most={(alone && band.coaches === peak) || undefined}
            data-none={band.coaches === 0 || undefined}
            style={css({
              '--h': band.coaches / scale,
              '--i': i / bands.length,
            })}
          >
            <span>
              <b className="tabular-nums">{integer(band.coaches, locale)}</b>
              <i />
            </span>
            <small className="tabular-nums">
              <bdi dir="ltr">{bandRange(band)}</bdi>
            </small>
          </span>
        ))}
        <Readout
          x={place === null ? null : rtl ? 1 - place : place}
          y={axis.at === null ? 0 : bands[axis.at]!.coaches / scale}
        >
          {at ? (
            <>
              {at.who ? <b>{at.who}</b> : null}
              <span>{at.what}</span>
            </>
          ) : null}
        </Readout>
      </div>
      <ul className="ccn-sr">
        {bands.map((band, i) => (
          <li key={band.min}>{line(i)}</li>
        ))}
      </ul>
    </div>
  );
}

/** The same columns without words, for a tile. */
export function LoadsArt({ data }: { data: CoachData }) {
  const scale = scaleOf(data);
  return (
    <span className="ccn-mini-bars" data-even="">
      {data.bands.map((band) => (
        <i
          key={band.min}
          data-now={band.coaches > 0 || undefined}
          style={{ blockSize: `${(band.coaches / scale) * 100}%` }}
        />
      ))}
    </span>
  );
}
