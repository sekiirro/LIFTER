import { createSessionClient } from '../supabase/server';

export type FinalizeStatus =
  | 'finalized'
  | 'already_finalized'
  | 'not_permitted'
  | 'invalid_period'
  | 'stale'
  | 'error';

export type FinalizeResult = {
  status: FinalizeStatus;
  snapshotId?: string;
  effectiveMonth?: string;
  /** Overdue check-ins the closing could not settle in time; they count in the open month. */
  unsettled?: number;
  /** Recorded follow-ups of that month without the platform owner's answer. Rejected later, they count in the open month. */
  waiting?: number;
  message?: string;
};

/**
 * Returns current Cairo month in YYYY-MM format.
 */
export function getCurrentCairoMonth(referenceDate = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(referenceDate);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  return `${year}-${month}`;
}

/**
 * Validates YYYY-MM string.
 */
export function isValidMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/**
 * Calls public.p7_finalize_month(p_workspace_id, p_month) via Supabase RPC.
 */
export async function finalizeMonthRpc(
  workspaceId: string,
  month: string,
): Promise<FinalizeResult> {
  if (!isValidMonth(month)) {
    return { status: 'invalid_period' };
  }

  const client = await createSessionClient();
  if (!client) {
    return { status: 'error' };
  }

  const { data, error } = await client.rpc('p7_finalize_month', {
    p_workspace_id: workspaceId,
    p_month: `${month}-01`,
  });

  if (error || !data) {
    return { status: 'error' };
  }

  if (data.status === 'not_permitted') {
    return { status: 'not_permitted' };
  }
  if (data.status === 'invalid_period') {
    return { status: 'invalid_period' };
  }
  if (data.status === 'finalized') {
    return {
      status: 'finalized',
      snapshotId: data.snapshot_id,
      effectiveMonth: data.effective_month,
      unsettled: Number(data.unsettled ?? 0),
      waiting: Number(data.waiting ?? 0),
    };
  }

  return { status: 'error' };
}
