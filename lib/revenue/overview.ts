/*
 * Revenue Overview view-model (pure, no I/O). Amounts are integer minor units carried as safe JS integers
 * (the server mapper rejects anything outside Number.MAX_SAFE_INTEGER so totals stay exact). Currencies are
 * never summed, compared or ranked against each other.
 */
export type RevCollection = {
  id: string;
  /** Cairo calendar day, yyyy-mm-dd. */
  day: string;
  amount: number;
  currency: string;
  pkg: string;
  client: string | null;
  fxReady: boolean;
};

export type RevRefund = {
  id: string;
  day: string;
  amount: number;
  currency: string;
  pkg: string;
  client: string | null;
};

export type RevInstallment = {
  id: string;
  subscriptionId: string;
  clientId: string;
  client: string | null;
  pkg: string;
  currency: string;
  seq: number;
  /** Installments in this subscription's plan. */
  count: number;
  due: string | null;
  amount: number;
  /** Money still open on this installment. */
  remaining: number;
  plan: number;
  planPaid: number;
  /** Why the due date is empty. */
  why: 'first' | 'activation' | null;
};

export const CURRENCY_ORDER = ['EGP', 'USD', 'SAR'] as const;
export const currencyRank = (c: string) => {
  const i = (CURRENCY_ORDER as readonly string[]).indexOf(c);
  return i < 0 ? CURRENCY_ORDER.length : i;
};
export const byCurrency = (a: string, b: string) =>
  currencyRank(a) - currencyRank(b) || a.localeCompare(b);

/** Whole UTC day number of an ISO date. */
export const dayNum = (iso: string) =>
  Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5);
export const daysInMonth = (month: string) =>
  new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
  ).getUTCDate();
export const shiftMonthStr = (month: string, delta: number) => {
  const t =
    Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + delta;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
export const monthIndex = (month: string) =>
  Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1);

export type DayAgg = {
  d: number;
  amt: number;
  n: number;
  ref: number;
  refN: number;
  run: number;
  pk: Record<string, number>;
  rows: RevCollection[];
  refs: RevRefund[];
};
export type PkgAgg = { id: string; amt: number; n: number };
export type PeriodAgg = {
  cur: string;
  month: string;
  n: number;
  /** Elapsed days (whole month for past months). */
  el: number;
  days: DayAgg[];
  total: number;
  count: number;
  active: number;
  peak: DayAgg | null;
  avg: number;
  refunds: number;
  net: number;
  pks: PkgAgg[];
};

export function periodAgg(
  cols: readonly RevCollection[],
  refs: readonly RevRefund[],
  cur: string,
  month: string,
  today: string,
  pkgName: (id: string) => string,
  collator: Intl.Collator,
): PeriodAgg {
  const n = daysInMonth(month);
  const el =
    today.slice(0, 7) === month
      ? Number(today.slice(8, 10))
      : today.slice(0, 7) < month
        ? 0
        : n;
  const days: DayAgg[] = Array.from({ length: n }, (_, i) => ({
    d: i + 1,
    amt: 0,
    n: 0,
    ref: 0,
    refN: 0,
    run: 0,
    pk: {},
    rows: [],
    refs: [],
  }));
  const rows = cols.filter((r) => r.currency === cur);
  for (const r of rows) {
    const x = days[Number(r.day.slice(8, 10)) - 1];
    if (!x) continue;
    x.amt += r.amount;
    x.n += 1;
    x.pk[r.pkg] = (x.pk[r.pkg] ?? 0) + r.amount;
    x.rows.push(r);
  }
  const rf = refs.filter((r) => r.currency === cur);
  for (const r of rf) {
    const x = days[Number(r.day.slice(8, 10)) - 1];
    if (!x) continue;
    x.ref += r.amount;
    x.refN += 1;
    x.refs.push(r);
  }
  let run = 0;
  for (const x of days) {
    run += x.amt;
    x.run = run;
  }
  let peak: DayAgg | null = null;
  for (const x of days) if (x.amt && (!peak || x.amt > peak.amt)) peak = x;
  const pk = new Map<string, PkgAgg>();
  for (const r of rows) {
    const p = pk.get(r.pkg) ?? { id: r.pkg, amt: 0, n: 0 };
    p.amt += r.amount;
    p.n += 1;
    pk.set(r.pkg, p);
  }
  const pks = [...pk.values()].sort(
    (a, b) => b.amt - a.amt || collator.compare(pkgName(a.id), pkgName(b.id)),
  );
  const refunds = rf.reduce((s, r) => s + r.amount, 0);
  return {
    cur,
    month,
    n,
    el,
    days,
    total: run,
    count: rows.length,
    active: days.filter((x) => x.n).length,
    peak,
    avg: el ? Math.round(run / el) : 0,
    refunds,
    net: run - refunds,
    pks,
  };
}

export type Status = 'over' | 'up' | 'nod';
export const iStatus = (i: RevInstallment, today: string): Status =>
  i.due == null ? 'nod' : i.due < today ? 'over' : 'up';

export type OpenAgg = {
  cur: string;
  total: number;
  n: number;
  over: number;
  up: number;
  nod: number;
  cOver: number;
  cUp: number;
  cNod: number;
};
export function openAgg(
  list: readonly RevInstallment[],
  cur: string,
  today: string,
): OpenAgg {
  const o: OpenAgg = {
    cur,
    total: 0,
    n: 0,
    over: 0,
    up: 0,
    nod: 0,
    cOver: 0,
    cUp: 0,
    cNod: 0,
  };
  for (const i of list) {
    if (i.currency !== cur) continue;
    o.n += 1;
    o.total += i.remaining;
    const s = iStatus(i, today);
    o[s] += i.remaining;
    if (s === 'over') o.cOver += 1;
    else if (s === 'up') o.cUp += 1;
    else o.cNod += 1;
  }
  return o;
}

export type RailSort = 'due' | 'amt' | 'name';
export function sortRail(
  list: readonly RevInstallment[],
  sort: RailSort,
  collator: Intl.Collator,
): RevInstallment[] {
  const due = (i: RevInstallment) => (i.due ? dayNum(i.due) : 1e9);
  const name = (i: RevInstallment) => i.client ?? '';
  const cmp: Record<
    RailSort,
    (a: RevInstallment, b: RevInstallment) => number
  > = {
    due: (a, b) =>
      due(a) - due(b) ||
      byCurrency(a.currency, b.currency) ||
      b.remaining - a.remaining ||
      collator.compare(name(a), name(b)),
    amt: (a, b) =>
      byCurrency(a.currency, b.currency) ||
      b.remaining - a.remaining ||
      due(a) - due(b),
    name: (a, b) => collator.compare(name(a), name(b)) || due(a) - due(b),
  };
  return [...list].sort(cmp[sort]);
}

/** "Nice" axis maximum (1/2/2.5/5 x 10^n), about three steps. */
export function niceMax(v: number) {
  if (v <= 0) return { max: 1, step: 1 };
  const raw = v / 3.2;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const st =
    [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw) ?? 10 * p;
  return { max: Math.ceil(v / st) * st, step: st };
}

/** Exact minor-unit text with grouping, e.g. 1234567 -> "12,345.67". */
export function fmtMinor(minor: number): { whole: string; frac: string } {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const whole = Math.trunc(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return {
    whole: (neg ? '−' : '') + new Intl.NumberFormat('en-US').format(whole),
    frac: '.' + frac,
  };
}
export const moneyStr = (minor: number) => {
  const f = fmtMinor(minor);
  return f.whole + f.frac;
};
export function compact(minor: number): string {
  const v = minor / 100;
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e6)
    return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e3)
    return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return new Intl.NumberFormat('en-US').format(v);
}
export const pct = (a: number, b: number) => {
  if (!b) return '0%';
  const v = (a * 100) / b;
  return v > 0 && v < 1
    ? '<1%'
    : v < 99.5 || v === 100
      ? Math.round(v) + '%'
      : '>99%';
};

/** Egyptian Arabic counting: 1 قسط, قسطين, 3-10 أقساط, 11+ قسط. */
const AR_PL = [
  ['يوم', 'يومين', 'أيام'],
  ['قسط', 'قسطين', 'أقساط'],
  ['دفعة', 'دفعتين', 'دفعات'],
  ['اشتراك', 'اشتراكين', 'اشتراكات'],
  ['باقة', 'باقتين', 'باقات'],
];
export function arCount(s: string): string {
  return s.replace(
    /(\d[\d,]*) (يوم|أيام|قسط|أقساط|دفعة|دفعات|اشتراك|اشتراكات|باقة|باقات)(?=$|[\s،.])/g,
    (_m, d: string, w: string) => {
      const f = AR_PL.find((x) => x.includes(w));
      if (!f) return `${d} ${w}`;
      const k = Number(d.replace(/,/g, ''));
      if (k === 2) return f[1] ?? w;
      return d + ' ' + ((k >= 3 && k <= 10 ? f[2] : f[0]) ?? w);
    },
  );
}
