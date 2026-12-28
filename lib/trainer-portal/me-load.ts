import 'server-only';
/**
 * My work (T10-1, Decision D): one personal page for workload, pay and performance.
 * Sources, all self-scoped by the database:
 *  - loadTrainerToday (directory "mine" + assignment-scoped check-ins + open food requests) for
 *    current responsibilities and client load;
 *  - get_trainer_checkins for the chosen month (follow-ups done, on time, still open);
 *  - p7_get_own_compensation (trainer/sales may read only their own row) for basic salary,
 *    approval and the approved total. No reasons, adjustments or other staff are read.
 *  - trainer_self_performance / trainer_self_payroll (TP-PO-1 B2) for own point totals by
 *    approved category and own incentive/deduction totals for the month (no reasons, no strikes).
 */
import type { Actor } from '../auth/authorize';
import { createSessionClient } from '../supabase/server';
import type { TrainerCheckinRow } from '../workforce/types';
import { markRejected } from '../workforce/checkins';
import type { TodayData } from './model';
import { loadTrainerToday } from './today-load';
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
  today: TodayData | null;
  followups:
    | {
        status: 'ok';
        submitted: number;
        done: number;
        onTime: number;
        open: number;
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

type SessionClient = NonNullable<
  Awaited<ReturnType<typeof createSessionClient>>
>;

/** get_trainer_checkins caps p_limit at 100: page through (bounded at 500 rows). */
async function readMonthCheckins(
  client: SessionClient,
  workspaceId: string,
  from: string,
  to: string,
): Promise<TrainerCheckinRow[] | null> {
  const rows: TrainerCheckinRow[] = [];
  for (let offset = 0; offset < 500; offset += 100) {
    const { data, error } = await client.rpc('get_trainer_checkins', {
      p_workspace_id: workspaceId,
      p_from: from,
      p_to: to,
      p_limit: 100,
      p_offset: offset,
    });
    if (error || !Array.isArray(data)) return null;
    const page = await markRejected(
      client,
      workspaceId,
      data as TrainerCheckinRow[],
    );
    if (!page) return null;
    rows.push(...page);
    if (data.length < 100) break;
  }
  return rows;
}

export async function loadTrainerMe(
  actor: Actor,
  workspaceId: string,
  month: string,
): Promise<MeData | null> {
  const client = await createSessionClient();
  if (!client) return null;
  const now = Date.now();
  const lastDay = new Date(
    Date.parse(`${shiftMonth(month, 1)}T00:00:00Z`) - 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, -i));

  const [today, checkins, perf, payroll, reasons, ...pays] = await Promise.all([
    loadTrainerToday(actor, workspaceId, ''),
    readMonthCheckins(client, workspaceId, month, lastDay),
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

  let followups: MeData['followups'] = { status: 'error' };
  if (checkins) {
    const rows = checkins;
    const submitted = rows.filter((r) => r.submitted_at);
    const done = submitted.filter((r) => r.followup_status === 'Followed Up');
    const onTime = done.filter(
      (r) =>
        r.followup_at &&
        r.followup_due_at &&
        // One the platform owner did not accept cost the same as a late one.
        r.rejected_reason === undefined &&
        Date.parse(r.followup_at) <= Date.parse(r.followup_due_at),
    );
    const open = submitted.filter(
      (r) => r.followup_status === 'Pending' || r.followup_status === 'Late',
    );
    // Weekly buckets (7-day blocks from the 1st of the month), by follow-up time.
    const start = Date.parse(`${month}T00:00:00+02:00`);
    const weeks: FollowupWeek[] = Array.from({ length: 5 }, (_, i) => ({
      start: new Date(start + i * 7 * 86_400_000).toISOString(),
      done: 0,
      onTime: 0,
    }));
    for (const r of done) {
      if (!r.followup_at) continue;
      const idx = Math.min(
        4,
        Math.max(
          0,
          Math.floor((Date.parse(r.followup_at) - start) / (7 * 86_400_000)),
        ),
      );
      weeks[idx]!.done += 1;
      if (onTime.includes(r)) weeks[idx]!.onTime += 1;
    }
    followups = {
      status: 'ok',
      submitted: submitted.length,
      done: done.length,
      onTime: onTime.length,
      open: open.length,
      weeks,
    };
  }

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
    today,
    followups,
    pay,
    points,
    extras,
    reasons,
  };
}
