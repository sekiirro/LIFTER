import 'server-only';
/** The coach's own reads (20270331010100-010300). The database checks who asks and for which gym; nothing is checked twice here. */
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';
import { overdueFormsFrom, rankingFrom, salaryFrom } from './coach-reads';
import { parseMyWork } from './me-load';
import {
  pointLinesFrom,
  pointsMonthsFrom,
  type PointReason,
} from './points-totals';

/** null: it could not be read, which is never the same as nothing there. */
async function ask<T>(
  name: string,
  args: Record<string, unknown>,
  from: (x: unknown) => T | null,
): Promise<T | 'denied' | 'signed_out' | null> {
  try {
    if (!(await getActor())) return 'signed_out';
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client.rpc(name, args);
    if (error) return error.code === '42501' ? 'denied' : null;
    return from(data);
  } catch {
    return null;
  }
}

export const readOverdueForms = (
  ws: string,
  q: { search: string; after: string | null; limit: number },
) =>
  ask(
    'coach_overdue_forms',
    {
      p_workspace_id: ws,
      p_search: q.search || null,
      p_after: q.after,
      p_limit: q.limit,
    },
    overdueFormsFrom,
  );

export const readCoachRanking = (
  ws: string,
  q: { month: string | null; after: number; limit: number },
) =>
  ask(
    'coach_leaderboard_month',
    {
      p_workspace_id: ws,
      p_month: q.month,
      p_after: q.after,
      p_limit: q.limit,
    },
    rankingFrom,
  );

/** What waits for the coach in one gym. `denied` for a gym they do not coach in. */
export const readMyGymWork = (ws: string, month: string) =>
  ask('coach_my_work', { p_workspace_id: ws, p_month: month }, (x) =>
    parseMyWork(ws, x),
  );

/** `from` and `to` are the first days of months. */
export const readCoachSalary = (from: string, to: string) =>
  ask('coach_my_salary', { p_from: from, p_to: to }, salaryFrom);

/** My Work's totals, month by month, counted over all lines. */
export const readPointsMonths = (from: string, to: string) =>
  ask('coach_points_months', { p_from: from, p_to: to }, pointsMonthsFrom);

/** One page of the lines behind a number. */
export const readPointLines = (q: {
  month: string;
  ws: string | null;
  reason: PointReason | null;
  sign: 1 | -1 | null;
  day: number | null;
  after: string | null;
  limit: number;
}) =>
  ask(
    'coach_point_lines',
    {
      p_month: q.month,
      p_workspace_id: q.ws,
      p_reason: q.reason,
      p_sign: q.sign,
      p_day: q.day,
      p_after: q.after,
      p_limit: q.limit,
    },
    pointLinesFrom,
  );
