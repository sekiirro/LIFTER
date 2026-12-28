'use client';

import {
  CLIENT_STATES,
  type ClientState,
  type DueData,
} from '../../../../lib/platform-owner/command-center-overview';
import { allot } from '../../../../lib/platform-owner/command-center-next';
import { day, useAxis, useOverview } from '../command/shared';
import { compact, toMajor } from '../format';
import { css, pct, useNext } from './parts';

/* One rule runs through every mark on the page: solid has happened, faint is still to come or is there
   to compare with, and the small upright line is today. */

/** Every client as a band of fine ticks. Choosing a state lowers the others. */
export function TickBand({
  states,
  picked,
  ticks,
  onPick,
}: {
  states: Record<ClientState, number>;
  picked: ClientState | null;
  ticks: number;
  onPick?: (state: ClientState | null) => void;
}) {
  const marks = allot(
    CLIENT_STATES.map((state) => states[state]),
    ticks,
  );
  const starts = marks.map((_, i) =>
    marks.slice(0, i).reduce((sum, v) => sum + v, 0),
  );
  const empty = marks.every((v) => v === 0);
  return (
    <div
      className="ccn-band"
      data-picked={picked ?? undefined}
      aria-hidden
      style={css({ '--ticks': ticks })}
    >
      {empty ? (
        <span data-state="none">
          {Array.from({ length: ticks }, (_, i) => (
            <i key={i} style={css({ '--i': i / ticks })} />
          ))}
        </span>
      ) : (
        CLIENT_STATES.map((state, s) =>
          marks[s] ? (
            <span
              key={state}
              data-state={state}
              data-on={picked === state || undefined}
              style={css({ '--n': marks[s]! })}
              onPointerDown={
                onPick
                  ? () => onPick(picked === state ? null : state)
                  : undefined
              }
            >
              {Array.from({ length: marks[s]! }, (_, i) => (
                <i key={i} style={css({ '--i': (starts[s]! + i) / ticks })} />
              ))}
            </span>
          ) : null,
        )
      )}
    </div>
  );
}

/** Two weeks, one track per day, filled by how many payments fall on it. */
export function DayTracks({
  data,
  axis,
  wide,
}: {
  data: DueData;
  axis: ReturnType<typeof useAxis>;
  wide?: boolean;
}) {
  const { t, locale } = useOverview();
  const { n } = useNext();
  const counts = data.days.map((d) => d.count);
  const peak = Math.max(1, ...counts);
  const at = data.days[axis.at ?? 0]!;
  const known = (date: string) =>
    !data.loadedThrough || date <= data.loadedThrough;
  return (
    <div
      dir="ltr"
      className="ccn-days"
      data-wide={wide || undefined}
      {...axis.props}
      aria-label={t.dueAxis}
      aria-valuetext={`${day(at.date, locale, { weekday: 'long', day: 'numeric', month: 'long' })}: ${known(at.date) ? t.dueOnDay(at.count) : t.cutOff(data.loadedThrough ?? '')}`}
    >
      {data.days.map((d, i) => {
        const weekday = day(d.date, locale, {
          // Arabic short names are whole words, too wide for a day's column.
          weekday: wide && locale === 'en' ? 'short' : 'narrow',
        });
        return (
          <span
            key={d.date}
            data-step={i}
            data-on={axis.at === i || undefined}
            data-today={i === 0 || undefined}
            data-unknown={!known(d.date) || undefined}
            style={css({ '--h': counts[i]! / peak, '--i': i / 15 })}
          >
            {wide ? (
              <em>
                {counts[i] || ''}
                {counts[i] && !known(d.date) ? '+' : ''}
              </em>
            ) : null}
            <i>{counts[i] ? <b /> : null}</i>
            <small aria-hidden>
              {wide && i === 0 && locale === 'en'
                ? n.today
                : wide
                  ? weekday
                  : i % 7 === 0
                    ? day(d.date, locale, { day: 'numeric' })
                    : ''}
            </small>
            {wide ? (
              <small aria-hidden>
                {day(d.date, locale, { day: 'numeric' })}
              </small>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}

/** A share of the month before, with the line it should be read against. */
export function Pace({
  place,
  line,
  side,
}: {
  place: number;
  /** null when nobody knows where the month before was by now: then nothing is marked or judged. */
  line: number | null;
  side?: 'ahead' | 'near' | 'behind';
}) {
  const { locale } = useOverview();
  const top = Math.max(1, place, line ?? 0);
  const at = (part: number) => `${(Math.max(0, part) / top) * 100}%`;
  return (
    <span className="ccn-pace" data-side={side}>
      <span dir="ltr" aria-hidden>
        <i style={{ inlineSize: at(place) }} />
        {line === null ? null : <b style={{ insetInlineStart: at(line) }} />}
      </span>
      <bdi className="tabular-nums">{pct(place, locale)}</bdi>
    </span>
  );
}

/** Seats as a ring that closes when the workspace is full. */
export function SeatRing({ used, limit }: { used: number; limit: number }) {
  const part = Math.min(1, limit ? used / limit : 0);
  return (
    <svg
      className="ccn-ring"
      viewBox="0 0 24 24"
      aria-hidden
      data-full={part >= 0.95 || undefined}
    >
      <circle cx="12" cy="12" r="9" pathLength="100" />
      <circle
        cx="12"
        cy="12"
        r="9"
        pathLength="100"
        strokeDasharray={`${part * 100} 100`}
      />
    </svg>
  );
}

export const short = (minor: string, locale: 'en' | 'ar') =>
  compact(toMajor(minor, 'EGP'), locale);
