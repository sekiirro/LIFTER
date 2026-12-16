'use client';

/*
 * Seat meters (P5-4). Structure ported from 21st "Usage Dashboard" (id 31642,
 * @mohammadshehadeh/usage-dashboard: label + used/limit + track per resource), restyled to LIFTER
 * tokens. States: unlimited · ok · approaching (≥80 %) · reached · over (a lowered limit never
 * deletes anything — "over" just blocks new seats). Waiting state until PO-BG-01 exists.
 */
import { useShellCopy } from '../../shell/wo/hooks';
import { fill, poCopy } from '../../../lib/platform-owner/copy';
import {
  seatLevel,
  type CapacityState,
} from '../../../lib/platform-owner/workspaces';
import { integer } from '../overview/format';

export function CapacityMeter({
  capacity,
  compact = false,
}: {
  capacity: CapacityState;
  compact?: boolean;
}) {
  const { locale } = useShellCopy();
  const t = poCopy(locale);
  if (capacity.status === 'waiting_backend')
    return (
      <span className="po-wd-muted text-footnote">{t.wdCapacityWaiting}</span>
    );
  const label = {
    clients: t.clients,
    trainers: t.wsTrainers,
    sales: t.wsSales,
  };
  // Directory rows show only the most constrained seat (highest used/limit ratio).
  const ratio = (seat: (typeof capacity.seats)[number]) =>
    seat.limit === null
      ? -1
      : seat.limit === 0
        ? Infinity
        : seat.used / seat.limit;
  const seats = compact
    ? [...capacity.seats].sort((a, b) => ratio(b) - ratio(a)).slice(0, 1)
    : capacity.seats;
  return (
    <ul className="po-meter-list" data-compact={compact || undefined}>
      {seats.map((seat) => {
        const level = seatLevel(seat.used, seat.limit);
        const pct =
          seat.limit === null || seat.limit === 0
            ? seat.limit === 0 && seat.used > 0
              ? 100
              : 0
            : Math.min(100, (seat.used / seat.limit) * 100);
        return (
          <li key={seat.kind} className="po-meter" data-level={level}>
            <span className="po-meter-label">{label[seat.kind]}</span>
            <span className="po-meter-value tabular-nums">
              {seat.limit === null
                ? `${integer(seat.used, locale)} · ${t.wdUnlimited}`
                : fill(t.wsSeatOf, {
                    used: integer(seat.used, locale),
                    limit: integer(seat.limit, locale),
                  })}
            </span>
            {seat.limit === null ? null : (
              <span
                className="po-meter-track"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={seat.limit}
                aria-valuenow={Math.min(seat.used, seat.limit)}
                aria-label={label[seat.kind]}
              >
                <span style={{ inlineSize: `${pct}%` }} />
              </span>
            )}
            {!compact &&
            (level === 'approaching' ||
              level === 'reached' ||
              level === 'over') ? (
              <span className="po-meter-note">
                {level === 'approaching'
                  ? t.wsApproaching
                  : level === 'reached'
                    ? t.wsReached
                    : fill(t.wsOver, {
                        n: integer(seat.used - (seat.limit ?? 0), locale),
                      })}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
