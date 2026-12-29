/** One published month as its gym's owner may read it (20270330017000). Safe for the browser. */
export const RULES = [
  'score',
  'adherence',
  'date',
  'registration',
  'kept',
] as const;
/** What put a place ahead of the next one. */
export type Rule = (typeof RULES)[number];
export const WHYS = [
  'checkin',
  'weight',
  'goal',
  'days',
  'frozen',
  'overdue',
] as const;
export type Why = (typeof WHYS)[number];
export type Row = {
  /** Its position in this month and nothing else: it says nothing about the same person in another one. */
  key: string;
  /** null: whoever holds it is not shown now. The place stays, without a number and without a word about why. */
  name: string | null;
  /** The number clients see. It counts only the names shown. */
  n: number | null;
  /** Which ready-made drawing. Several people share one. */
  drawing: string | null;
  /** Told only between two names that are both shown. */
  how: Rule | null;
};
export type Out = { why: Why; count: number; named: number; names: string[] };
export type Month = {
  /** YYYY-MM */
  month: string;
  /** All published ones, newest first. */
  months: string[];
  /** What clients see now. */
  current: boolean;
  /** All places, and how many of them have a name. */
  total: number;
  named: number;
  rows: Row[];
  /** null: it was not kept for this month. */
  out: Out[] | null;
  hidden: number;
};
export type Read =
  | { status: 'ok'; month: Month }
  /** off: the gym has no leaderboard. empty: nothing was published yet. no_month: not that month. */
  | { status: 'off' | 'empty' }
  | { status: 'no_month'; months: string[] };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (x: unknown): x is string =>
  typeof x === 'string' && MONTH.test(x);
const object = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
const count = (x: unknown): x is number =>
  Number.isSafeInteger(x) && (x as number) >= 0;
const words = (x: unknown): x is string[] =>
  Array.isArray(x) && x.every((y) => typeof y === 'string' && y);

/** `after`: how many places came before this page. null: not an answer this page can show. */
export function monthFrom(value: unknown, after = 0): Read | null {
  if (!object(value)) return null;
  const { status } = value;
  if (status === 'off' || status === 'empty') return { status };
  const { months } = value;
  if (!Array.isArray(months) || !months.length || !months.every(isMonth))
    return null;
  if (status === 'no_month') return { status, months };
  const { month, places, total, named, out, hidden } = value;
  if (
    status !== 'ok' ||
    !isMonth(month) ||
    !Array.isArray(places) ||
    !count(total) ||
    !count(named)
  )
    return null;
  const rows: Row[] = [];
  for (const [i, p] of places.entries()) {
    if (!object(p)) return null;
    const key = `${month}-${after + i}`;
    if (p.name === undefined) {
      rows.push({ key, name: null, n: null, drawing: null, how: null });
      continue;
    }
    if (typeof p.name !== 'string' || !count(p.n)) return null;
    rows.push({
      key,
      name: p.name,
      n: p.n,
      drawing: typeof p.drawing === 'string' ? p.drawing : null,
      how: RULES.find((r) => r === p.rule) ?? null,
    });
  }
  const outside: Out[] = [];
  for (const o of Array.isArray(out) ? out : []) {
    const why = object(o) ? WHYS.find((w) => w === o.why) : undefined;
    if (!why || !count(o.count) || !count(o.named) || !words(o.names))
      return null;
    outside.push({ why, count: o.count, named: o.named, names: o.names });
  }
  return {
    status: 'ok',
    month: {
      month,
      months,
      current: value.current === true,
      total,
      named,
      rows,
      out: Array.isArray(out) ? outside : null,
      hidden: count(hidden) ? hidden : 0,
    },
  };
}
