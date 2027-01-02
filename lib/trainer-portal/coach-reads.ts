/** The answers of the coach's reads, checked. Anything not whole is null: a number or a row is never guessed. */
type Raw = Record<string, unknown>;
const raw = (x: unknown): Raw | null =>
  typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Raw) : null;
const count = (x: unknown): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
const text = (x: unknown): x is string => typeof x === 'string';
const orNull = (x: unknown): x is string | null => x === null || text(x);
/** Every item read, or null: a list with somebody missing would be wrong without saying so. */
function all<T>(x: unknown, one: (v: Raw) => T | null): T[] | null {
  if (!Array.isArray(x)) return null;
  const out: T[] = [];
  for (const v of x) {
    const r = raw(v);
    const item = r && one(r);
    if (!item) return null;
    out.push(item);
  }
  return out;
}

export type Title = { en?: string; ar?: string } | null;
export type OverdueForm = {
  assignment: string;
  client: {
    id: string;
    name: string;
    telegram: string | null;
    drawing: string | null;
  };
  title: Title;
  required: boolean;
  deadlineAt: string;
};
export type OverdueForms = {
  ws: string;
  total: number;
  matched: number;
  rows: OverdueForm[];
  next: string | null;
};
export function overdueFormsFrom(x: unknown): OverdueForms | null {
  const d = raw(x);
  if (!d || d.status !== 'ok') return null;
  const rows = all(d.rows, (r): OverdueForm | null => {
    const c = raw(r.client);
    return c &&
      text(c.id) &&
      text(c.name) &&
      orNull(c.telegram) &&
      orNull(c.drawing) &&
      text(r.assignment) &&
      text(r.deadline_at) &&
      typeof r.required === 'boolean'
      ? {
          assignment: r.assignment,
          client: {
            id: c.id,
            name: c.name,
            telegram: c.telegram,
            drawing: c.drawing,
          },
          title: raw(r.title) as Title,
          required: r.required,
          deadlineAt: r.deadline_at,
        }
      : null;
  });
  return rows &&
    text(d.ws) &&
    count(d.total) &&
    count(d.matched) &&
    orNull(d.next)
    ? { ws: d.ws, total: d.total, matched: d.matched, rows, next: d.next }
    : null;
}

export type Place = { n: number; name: string; drawing: string | null };
export type Ranking =
  | { status: 'off' | 'empty' }
  | { status: 'no_month'; months: string[] }
  | {
      status: 'ok';
      month: string;
      months: string[];
      current: boolean;
      named: number;
      places: Place[];
      next: number | null;
    };
export function rankingFrom(x: unknown): Ranking | null {
  const d = raw(x);
  if (!d) return null;
  if (d.status === 'off' || d.status === 'empty') return { status: d.status };
  const months = d.months;
  if (!Array.isArray(months) || !months.every(text)) return null;
  if (d.status === 'no_month') return { status: 'no_month', months };
  const places = all(d.places, (p): Place | null =>
    count(p.n) && text(p.name)
      ? { n: p.n, name: p.name, drawing: text(p.drawing) ? p.drawing : null }
      : null,
  );
  return d.status === 'ok' &&
    places &&
    text(d.month) &&
    typeof d.current === 'boolean' &&
    count(d.named) &&
    (d.next === null || count(d.next))
    ? {
        status: 'ok',
        month: d.month,
        months,
        current: d.current,
        named: d.named,
        places,
        next: d.next,
      }
    : null;
}

export type Adjustment = {
  amountMinor: string;
  currency: string;
  reason: string | null;
  on: string;
};
export type SalaryMonth =
  | { month: string; status: 'failed' }
  | {
      month: string;
      status: 'ok';
      basic: string | null;
      currency: string | null;
      approved: boolean;
      approvedTotal: string | null;
      incentives: string | null;
      deductions: string | null;
      pointsFrom: string;
      /** Where those points stand. Absent from a database without the key. */
      pointsStatus?:
        'open' | 'waiting' | 'ready' | 'paid' | 'no_value' | 'elsewhere';
      /** The day the salary was marked as paid. Not the day of a transfer. */
      markedPaidOn?: string | null;
      pointsAmount: string | null;
      /** N2: authoritative pre-approval points estimate for closed months pending approval. */
      pointsExpected?: string | null;
      adjustments: Adjustment[];
    };
export function salaryFrom(x: unknown): SalaryMonth[] | null {
  const d = raw(x);
  if (!d || d.status !== 'ok') return null;
  return all(d.months, (m): SalaryMonth | null => {
    if (!text(m.month)) return null;
    if (m.status === 'failed') return { month: m.month, status: 'failed' };
    const adjustments = all(m.adjustments, (a): Adjustment | null =>
      text(a.amount_minor) && text(a.currency) && orNull(a.reason) && text(a.on)
        ? {
            amountMinor: a.amount_minor,
            currency: a.currency,
            reason: a.reason,
            on: a.on,
          }
        : null,
    );
    return m.status === 'ok' &&
      adjustments &&
      orNull(m.basic) &&
      orNull(m.currency) &&
      typeof m.approved === 'boolean' &&
      orNull(m.approved_total) &&
      orNull(m.incentives) &&
      orNull(m.deductions) &&
      text(m.points_from) &&
      orNull(m.points_amount)
      ? {
          month: m.month,
          status: 'ok',
          basic: m.basic,
          currency: m.currency,
          approved: m.approved,
          approvedTotal: m.approved_total,
          incentives: m.incentives,
          deductions: m.deductions,
          pointsFrom: m.points_from,
          ...(text(m.points_status)
            ? {
                pointsStatus: m.points_status as Extract<
                  SalaryMonth,
                  { status: 'ok' }
                >['pointsStatus'],
              }
            : {}),
          ...(m.marked_paid_on !== undefined && orNull(m.marked_paid_on)
            ? { markedPaidOn: m.marked_paid_on }
            : {}),
          pointsAmount: m.points_amount,
          ...(m.points_expected !== undefined && orNull(m.points_expected)
            ? { pointsExpected: m.points_expected }
            : {}),
          adjustments,
        }
      : null;
  });
}
