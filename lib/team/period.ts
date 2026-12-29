/*
 * P14W-R Team period helpers (pure, no server imports). S93-PO-17 / BE16-PD-01: the default /team period is the
 * current calendar month in Africa/Cairo (spec 027 monthly cycle). Periods are whole calendar months so the
 * owner_team_workload_period window (<= 400 days, end >= start) always holds.
 */
export type TeamPeriod = { start: string; end: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Valid YYYY-MM-DD calendar date (round-trips through UTC). */
export function isIsoDate(value: string | undefined | null): value is string {
  return Boolean(
    value &&
    ISO.test(value) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value,
  );
}

/** Today's date in Africa/Cairo as YYYY-MM-DD. */
export function cairoToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** The whole calendar month containing `iso` (YYYY-MM-DD). */
export function monthOf(iso: string): TeamPeriod {
  const year = Number(iso.slice(0, 4));
  const month = Number(iso.slice(5, 7));
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${String(last).padStart(2, '0')}`,
  };
}

/** Default period: the current calendar month in Cairo time. */
export function defaultTeamPeriod(now: Date = new Date()): TeamPeriod {
  return monthOf(cairoToday(now));
}

/** Previous (-1) or next (+1) calendar month of a period. */
export function shiftMonth(period: TeamPeriod, delta: -1 | 1): TeamPeriod {
  const year = Number(period.start.slice(0, 4));
  const month = Number(period.start.slice(5, 7));
  const moved = new Date(Date.UTC(year, month - 1 + delta, 1));
  return monthOf(moved.toISOString().slice(0, 10));
}

/** True when the period is exactly one whole calendar month. */
export function isWholeMonth(period: TeamPeriod): boolean {
  const month = monthOf(period.start);
  return month.start === period.start && month.end === period.end;
}

/**
 * Resolve `?periodStart&periodEnd`. Both must be valid dates, end >= start and within 400 days (the RPC window);
 * anything else falls back to the default current Cairo month.
 */
export function resolveTeamPeriod(
  periodStart: string | undefined,
  periodEnd: string | undefined,
  now: Date = new Date(),
): TeamPeriod {
  if (
    isIsoDate(periodStart) &&
    isIsoDate(periodEnd) &&
    periodEnd >= periodStart
  ) {
    const days =
      (Date.parse(`${periodEnd}T00:00:00Z`) -
        Date.parse(`${periodStart}T00:00:00Z`)) /
      86_400_000;
    if (days <= 400) return { start: periodStart, end: periodEnd };
  }
  return defaultTeamPeriod(now);
}

/** True when the period's last day is on or after today (Cairo): no later month may be selected. */
export function isCurrentOrFuture(
  period: TeamPeriod,
  now: Date = new Date(),
): boolean {
  return period.end >= cairoToday(now);
}
