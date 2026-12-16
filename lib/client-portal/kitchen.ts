/**
 * Client Portal "kitchen" view model (P6). Pure: no I/O, no clock reads.
 *
 * It never computes a deadline. It only places `now` inside an authoritative
 * D-03 projection ({ startDate, dayFiveDate, deadlineAt } — the shape of
 * lib/forms/cairo-deadline.ts `CairoD03Deadline`, server-owned in
 * app_private.form_submission_slas). Real routes have no client projection
 * yet (CP-BG-01), so they pass `projection: undefined` and the view shows the
 * story without a day counter.
 */

export type KitchenScene = 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'burnt' | 'ready';

export type KitchenProjection = {
  startDate: string; // Cairo calendar date, YYYY-MM-DD (first counted working day)
  dayFiveDate: string; // Cairo calendar date of working day 5
  deadlineAt: string; // ISO instant
};

export type KitchenStatus =
  | { kind: 'cooking'; projection?: KitchenProjection; afterCutoff?: boolean }
  | {
      kind: 'partial';
      ready: 'workout' | 'nutrition';
      projection?: KitchenProjection;
    }
  | { kind: 'ready'; early?: boolean }
  /** Only from an authoritative overdue signal (CP-BG-02); never inferred client-side on real routes. */
  | { kind: 'overdue' }
  | { kind: 'error' };

export type CookingDay =
  | { phase: 'before'; startDate: string }
  | { phase: 'day'; day: 1 | 2 | 3 | 4 | 5; friday: boolean }
  | { phase: 'due' };

const cairoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Cairo calendar date (YYYY-MM-DD) of an instant. */
export function cairoDateOf(instant: Date): string {
  return cairoDate.format(instant);
}

function isFriday(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 5;
}

function nextDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/**
 * Where `now` sits inside the projection: before the first counted day,
 * on working day 1–5 (Friday keeps the last counted day and flags rest), or
 * past the projection's deadline (`due` — the view still waits for the
 * authoritative overdue signal before showing the burnt scene).
 */
export function cookingDay(
  projection: KitchenProjection,
  now: Date,
): CookingDay {
  if (now.getTime() >= Date.parse(projection.deadlineAt))
    return { phase: 'due' };
  const today = cairoDateOf(now);
  if (today < projection.startDate)
    return { phase: 'before', startDate: projection.startDate };
  let day = 0;
  for (
    let cursor = projection.startDate;
    cursor <= today && day < 5;
    cursor = nextDate(cursor)
  ) {
    if (!isFriday(cursor)) day += 1;
  }
  return {
    phase: 'day',
    day: Math.max(1, Math.min(5, day)) as 1 | 2 | 3 | 4 | 5,
    friday: isFriday(today),
  };
}

/** Scene for a status. Real routes without a projection use the steady "on the stove" scene. */
export function kitchenScene(status: KitchenStatus, now: Date): KitchenScene {
  switch (status.kind) {
    case 'ready':
      return 'ready';
    case 'overdue':
      return 'burnt';
    case 'error':
      return 'd1';
    case 'partial':
      return 'd5';
    case 'cooking': {
      if (!status.projection) return 'd2';
      const where = cookingDay(status.projection, now);
      if (where.phase === 'before') return 'd1';
      if (where.phase === 'due') return 'd5';
      return `d${where.day}` as KitchenScene;
    }
  }
}
