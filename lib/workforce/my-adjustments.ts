/** What was added to or taken off somebody's own salary, and why. The database answers only about whoever is signed in. */
export type SalaryAdjustment = {
  /** Minor units with a sign: below zero was taken off. */
  amountMinor: string;
  currency: string;
  /** Null for the ones written before a reason was asked for. */
  reason: string | null;
  /** The day it was written, 2026-12-25. */
  on: string;
};
type Rpc = {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: unknown }>;
};
const row = (v: unknown): SalaryAdjustment | null => {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  return typeof r.amount_minor === 'string' &&
    /^-?\d{1,19}$/.test(r.amount_minor) &&
    typeof r.currency === 'string' &&
    /^[A-Z]{3}$/.test(r.currency) &&
    (r.reason === null || typeof r.reason === 'string') &&
    typeof r.on === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(r.on)
    ? {
        amountMinor: r.amount_minor,
        currency: r.currency,
        reason: r.reason,
        on: r.on,
      }
    : null;
};
/** All of them, or null: half a list would make the total look wrong. */
export function parseAdjustments(data: unknown): SalaryAdjustment[] | null {
  const d = data as { status?: unknown; adjustments?: unknown } | null;
  if (d?.status !== 'ok' || !Array.isArray(d.adjustments)) return null;
  const list = d.adjustments.map(row);
  return list.every((r): r is SalaryAdjustment => r !== null) ? list : null;
}
/** `month` = `YYYY-MM-01`. */
export async function readMyAdjustments(
  client: Rpc,
  month: string,
): Promise<SalaryAdjustment[] | null> {
  if (!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(month)) return null;
  const { data, error } = await client.rpc('my_salary_adjustments', {
    p_month: month,
  });
  return error ? null : parseAdjustments(data);
}
/** "250" or "250.50", without a sign. */
export const adjustmentAmount = (minor: string) => {
  const n = minor.replace('-', '').padStart(3, '0');
  return `${n.slice(0, -2)}.${n.slice(-2)}`;
};
