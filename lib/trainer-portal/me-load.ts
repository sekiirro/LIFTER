import 'server-only';
/**
 * My work (T10-1, Decision D): one personal page for workload, pay and performance.
 * Sources, all self-scoped by the database:
 *  - coach_my_work: my clients, what is open with them now, and my follow-ups of the chosen month, all counted in the
 *    database for this coach alone. "Now" is by whose coach I am now, as in Today and Mine on Check-ins; done and on time are
 *    by who the coach was when the check-in was sent, as points are;
 *  - p7_get_own_compensation (trainer/sales may read only their own row) for basic salary,
 *    approval and the approved total. No reasons, adjustments or other staff are read.
 *  - trainer_self_performance / trainer_self_payroll (TP-PO-1 B2) for own point totals by
 *    approved category and own incentive/deduction totals for the month (no reasons, no strikes).
 */
import type { Actor } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';
import type { MyLoad } from './model';
import { loadTrainerPerformance } from '../trainer-self/performance';
import { loadTrainerPayroll } from '../trainer-self/payroll';
import {
  readMyAdjustments,
  type SalaryAdjustment,
} from '../workforce/my-adjustments';
import type { TrainerPerformance } from '../trainer-self/parse';

/** Minor units (integer string) → 2-decimal string; no floating point. */
export function minorToDecimal(minor: string | null): string | null {
  if (minor === null || !/^-?\d+$/.test(minor)) return null;
  const negative = minor.startsWith('-');
  const digits = (negative ? minor.slice(1) : minor).padStart(3, '0');
  return `${negative ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export type PayMonth = {
  month: string; // YYYY-MM-01
  status: 'ok' | 'error';
  basic: string | null;
  currency: string | null;
  approved: boolean;
  approvedTotal: string | null;
};

export type FollowupWeek = { start: string; done: number; onTime: number };

export type MeData = {
  now: number;
  month: string; // YYYY-MM-01 (Cairo)
  currentMonth: string;
  /** My clients, and what is open with them now. null: it could not be read. */
  mine: {
    clients: MyLoad;
    open: { plan: number; followup: number; food: number; overdue: number };
  } | null;
  followups:
    | {
        status: 'ok';
        submitted: number;
        done: number;
        onTime: number;
        weeks: FollowupWeek[];
      }
    | { status: 'error' };
  pay: PayMonth[]; // newest first, six months ending at `month`
  /** Own point totals for `month` (TP-BG-09). */
  points: { status: 'ok'; data: TrainerPerformance } | { status: 'error' };
  /** Own incentive / deduction totals for `month` (TP-BG-10), decimal strings. */
  extras:
    | {
        status: 'ok';
        currency: string | null;
        incentives: string | null;
        deductions: string | null;
        /** What points added, once that salary is paid. */
        points: string | null;
      }
    | { status: 'error' };
  /** Each amount added or taken off by hand, with its reason. null: it could not be read. */
  reasons: SalaryAdjustment[] | null;
};

const cairoMonthOf = (instant: number) =>
  `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(instant)}-01`;

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + delta, 1));
  return d.toISOString().slice(0, 10);
}

/** `?month=YYYY-MM` within the last 12 months; otherwise the current Cairo month. */
export function parseMeMonth(
  value: string | undefined,
  now: number = Date.now(),
): string {
  const current = cairoMonthOf(now);
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return current;
  const month = `${value}-01`;
  return month <= current && month >= shiftMonth(current, -11)
    ? month
    : current;
}

const MONEY = /^\d+\.\d{2}$/;

type Raw = Record<string, unknown>;
const isRaw = (x: unknown): x is Raw =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
/** Every count of `keys`; 0 for one that is not named. null: something else came. */
function counts<K extends string>(
  x: unknown,
  keys: readonly K[],
): Record<K, number> | null {
  if (!isRaw(x)) return null;
  const out = {} as Record<K, number>;
  for (const k of keys) {
    const n = x[k] ?? 0;
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) return null;
    out[k] = n;
  }
  return out;
}

/** The answer of coach_my_work, or null when it is not whole: a number is never guessed. */
export function parseMyWork(
  x: unknown,
): Pick<MeData, 'mine' | 'followups'> | null {
  if (!isRaw(x) || x.status !== 'ok' || !Array.isArray(x.weeks)) return null;
  const parts = counts(x.clients, [
    'active',
    'frozen',
    'expiring',
    'waiting',
    'expired',
  ]);
  const open = counts(x.open, ['plan', 'checkin', 'swap', 'overdue']);
  const month = counts(x.month, ['sent', 'done', 'on_time']);
  const start = Date.parse(String(x.opens));
  if (!parts || !open || !month || Number.isNaN(start)) return null;
  // 7-day blocks from the 1st of the month, by follow-up time.
  const weeks: FollowupWeek[] = Array.from({ length: 5 }, (_, i) => ({
    start: new Date(start + i * 7 * 86_400_000).toISOString(),
    done: 0,
    onTime: 0,
  }));
  for (const w of x.weeks) {
    const n = counts(w, ['i', 'done', 'on_time']);
    if (!n || !weeks[n.i]) return null;
    weeks[n.i] = { ...weeks[n.i]!, done: n.done, onTime: n.on_time };
  }
  return {
    mine: {
      clients: {
        ...parts,
        total: Object.values(parts).reduce((a, b) => a + b, 0),
      },
      open: {
        plan: open.plan,
        followup: open.checkin,
        food: open.swap,
        overdue: open.overdue,
      },
    },
    followups: {
      status: 'ok',
      submitted: month.sent,
      done: month.done,
      onTime: month.on_time,
      weeks,
    },
  };
}

export async function loadTrainerMe(
  actor: Actor,
  workspaceId: string,
  month: string,
): Promise<MeData | null> {
  const client = await createSessionClient();
  if (!client) return null;
  const now = Date.now();
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, -i));

  const [work, perf, payroll, reasons, ...pays] = await Promise.all([
    client.rpc('coach_my_work', {
      p_workspace_id: workspaceId,
      p_month: month,
    }),
    loadTrainerPerformance(client, actor, workspaceId, month),
    loadTrainerPayroll(client, actor, workspaceId, month),
    readMyAdjustments(client, month),
    ...months.map((m) =>
      client.rpc('p7_get_own_compensation', {
        p_employee_id: actor.userId,
        p_effective_month: m,
      }),
    ),
  ]);

  const pay: PayMonth[] = months.map((m, i) => {
    const res = pays[i]!;
    const row =
      !res.error && Array.isArray(res.data)
        ? (res.data[0] as Record<string, unknown> | undefined)
        : undefined;
    if (res.error || !row)
      return {
        month: m,
        status: 'error',
        basic: null,
        currency: null,
        approved: false,
        approvedTotal: null,
      };
    const basic =
      typeof row.basic_salary_amount === 'string' &&
      MONEY.test(row.basic_salary_amount)
        ? row.basic_salary_amount
        : null;
    const total =
      typeof row.approved_snapshot_total === 'string' &&
      MONEY.test(row.approved_snapshot_total)
        ? row.approved_snapshot_total
        : null;
    return {
      month: m,
      status: 'ok',
      basic,
      currency:
        typeof row.currency === 'string' && /^[A-Z]{3}$/.test(row.currency)
          ? row.currency
          : null,
      approved: row.approved === true,
      approvedTotal: total,
    };
  });

  const { mine, followups } = (work.error ? null : parseMyWork(work.data)) ?? {
    mine: null,
    followups: { status: 'error' as const },
  };

  const points: MeData['points'] =
    perf.status === 'ok'
      ? { status: 'ok', data: perf.data }
      : { status: 'error' };
  const extras: MeData['extras'] =
    payroll.status === 'ok'
      ? {
          status: 'ok',
          currency: payroll.data.currency,
          incentives: minorToDecimal(payroll.data.incentiveTotalMinor),
          deductions: minorToDecimal(payroll.data.deductionTotalMinor),
          points: minorToDecimal(payroll.data.pointsIncentiveMinor),
        }
      : { status: 'error' };

  return {
    now,
    month,
    currentMonth: cairoMonthOf(now),
    mine,
    followups,
    pay,
    points,
    extras,
    reasons,
  };
}
