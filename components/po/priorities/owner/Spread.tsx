'use client';

/**
 * The bar, opened. On the board a coach's bar says how long the longest wait is; here everybody in it stands at their own
 * day, on the same scale, running into the same now. One forgotten person and a pile that is old look different at once.
 */
import type { CSSProperties } from 'react';
import { usePriorities } from '../context';
import { useLine } from '../use';
import { ownerWords } from './words';

/** Where the board's own dates cut the past: a week, three days, one day. */
const CUTS = [7, 3, 1, 0] as const;
export const zoneOf = (days: number) => CUTS.findIndex((c) => days >= c);
export const zoneCount = (spread: readonly number[], zone: number) => {
  const from = CUTS[zone]!;
  const to = zone ? CUTS[zone - 1]! : Infinity;
  return spread.reduce((n, x, d) => (d >= from && d < to ? n + x : n), 0);
};
/** Marks above this many would be too thin to tell apart; then a column stands for its number. */
const TALL = 10;

export function Spread({
  of,
  zone,
  onZone,
}: {
  of: readonly number[];
  zone: number | null;
  onZone: (zone: number | null) => void;
}) {
  const { locale } = useLine();
  const w = ownerWords(locale);
  usePriorities();
  const last = of.findLastIndex((n) => n > 0);
  const span = Math.max(last + 1, 7);
  /** Recent days get more room, as on the board. */
  const x = (d: number) => 1 - Math.sqrt(Math.min(d, span) / span);
  const most = Math.max(...of);
  return (
    <div
      className="ln-spread"
      dir="ltr"
      role="group"
      aria-label={w.agesPick}
      data-flip
    >
      <div className="ln-spread-days" aria-hidden>
        {of.map((n, d) =>
          n ? (
            <span
              key={d}
              data-zone={zoneOf(d)}
              data-dim={(zone !== null && zone !== zoneOf(d)) || undefined}
              data-lit={zone === zoneOf(d) || undefined}
              style={
                {
                  '--x': x(d + 0.5),
                  '--w': x(d) - x(d + 1),
                } as CSSProperties
              }
            >
              {most > TALL ? (
                <i data-solid style={{ '--h': n / most } as CSSProperties} />
              ) : (
                Array.from({ length: n }, (_, i) => <i key={i} />)
              )}
            </span>
          ) : null,
        )}
        <b />
      </div>
      <div className="ln-spread-zones">
        {/* One light, moving to the stretch that was pressed. */}
        <i
          aria-hidden
          data-on={zone !== null || undefined}
          style={
            {
              '--from': x(zone ? CUTS[zone - 1]! : span),
              '--to': x(zone === null ? span : CUTS[zone]!),
            } as CSSProperties
          }
        />
        {CUTS.map((cut, k) => {
          const n = zoneCount(of, k);
          const to = k ? CUTS[k - 1]! : span;
          if (cut >= span) return null;
          return (
            <button
              key={cut}
              type="button"
              aria-pressed={zone === k}
              disabled={!n}
              style={{ '--w': x(cut) - x(to) } as CSSProperties}
              onClick={() => onZone(zone === k ? null : k)}
            >
              <b>{n.toLocaleString('en')}</b>
              <span dir="auto">{w.ages[k]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
