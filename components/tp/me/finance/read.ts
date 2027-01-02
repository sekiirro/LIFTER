/** The server's checked answers in the shapes of the page. Totals pass through as they came; nothing is added up here. */
import type { SalaryMonth } from '../../../../lib/trainer-portal/coach-reads';
import type { PointsMonth } from '../../../../lib/trainer-portal/points-totals';
import { halves, type MonthPoints, type Pay } from './model';

const sums = (s: { up: string; down: string; n: number }) => ({
  up: halves(s.up),
  down: halves(s.down),
  n: s.n,
});
const monthOf = (m: PointsMonth): MonthPoints => ({
  month: m.month,
  net: halves(m.net),
  up: halves(m.up),
  down: halves(m.down),
  count: m.count,
  ups: m.ups,
  downs: m.downs,
  closed: m.closed,
  salaryMonth: m.salaryMonth,
  gyms: m.gyms.map((g) => ({
    ws: g.ws,
    name: g.name,
    left: g.left,
    ...sums(g),
  })),
  reasons: m.reasons.map((r) => ({ key: r.key, ...sums(r) })),
  days: m.days.map((d) => ({ d: d.d, net: halves(d.net), n: d.n })),
  /* Totals and lines are two reads: the lines come when a number is opened. */
  events: [],
  pending: m.pending,
});
/** From the first month that has something to say to the running one, always at least that one. */
export function pointsOf(months: readonly PointsMonth[]): MonthPoints[] {
  const all = months.map(monthOf);
  const first = all.findIndex((m) => m.count > 0 || m.pending.length > 0);
  return all.slice(first < 0 ? -1 : first);
}
/** Shown under "could not be loaded" only: it names the month and claims no number. */
export const unread = (month: string): MonthPoints => ({
  month,
  net: 0,
  up: 0,
  down: 0,
  count: 0,
  ups: 0,
  downs: 0,
  closed: false,
  salaryMonth: null,
  gyms: [],
  reasons: [],
  days: [],
  events: [],
  pending: [],
});
/** Oldest first, as the page reads them; the server answers newest first. */
export const salariesOf = (months: readonly SalaryMonth[]): Pay[] =>
  months.map(payOf).sort((a, b) => a.month.localeCompare(b.month));
export const payOf = (m: SalaryMonth): Pay =>
  m.status === 'failed'
    ? {
        month: m.month,
        status: 'failed',
        basic: null,
        currency: '',
        approved: false,
        approvedTotal: null,
        incentives: '0',
        deductions: '0',
        pointsFrom: null,
        pointsStatus: 'waiting',
        pointsAmount: null,
        adjustments: [],
      }
    : {
        month: m.month,
        status: 'ok',
        basic: m.basic,
        currency: m.currency ?? '',
        approved: m.approved,
        approvedTotal: m.approvedTotal,
        markedPaidOn: m.markedPaidOn ?? null,
        incentives: m.incentives ?? '0',
        deductions: m.deductions ?? '0',
        pointsFrom: m.pointsFrom,
        /* A database without the state says nothing about closing, so neither does the page: it waits. */
        pointsStatus: m.pointsStatus ?? 'waiting',
        pointsAmount: m.pointsAmount,
        ...(m.pointsExpected !== undefined
          ? { pointsExpected: m.pointsExpected }
          : {}),
        adjustments: m.adjustments,
      };
