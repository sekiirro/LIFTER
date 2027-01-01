/** My work: the months it reads, and the one check of `coach_my_work`. Money and points have their own (coach-reads, points-totals). */

/** `YYYY-MM-01`, by months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + delta, 1));
  return d.toISOString().slice(0, 10);
}

/** What waits for the coach in one gym now, and the month's check-ins that were sent to them there. */
export type MyGymWork = {
  ws: string;
  checkin: number;
  food: number;
  plan: number;
  late: number;
  month: { sent: number; done: number };
};
const raw = (x: unknown) =>
  typeof x === 'object' && x !== null && !Array.isArray(x)
    ? (x as Record<string, unknown>)
    : null;
/** null when the answer is not whole: a number is never guessed. A kind the database does not name has nothing open. */
export function parseMyWork(ws: string, x: unknown): MyGymWork | null {
  const d = raw(x);
  const open = raw(d?.open);
  const month = raw(d?.month);
  if (d?.status !== 'ok' || !open || !month) return null;
  const n = [
    open.checkin,
    open.swap,
    open.plan,
    open.overdue,
    month.sent,
    month.done,
  ].map((v) => v ?? 0);
  if (
    !n.every((v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0)
  )
    return null;
  const [checkin, food, plan, late, sent, done] = n as number[];
  return {
    ws,
    checkin: checkin!,
    food: food!,
    plan: plan!,
    late: late!,
    month: { sent: sent!, done: done! },
  };
}
