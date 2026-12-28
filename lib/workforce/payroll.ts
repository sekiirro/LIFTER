import 'server-only';
import { randomUUID } from 'node:crypto';
import { getActor } from '../auth/actor';
import { createSessionClient } from '../supabase/server';

export type ApprovePayrollParams = {
  employeeId: string;
  effectiveMonth: string;
  snapshotId: string;
  snapshotVersion: number;
  amountMinor: string;
  currency: string;
  idempotencyKey?: string;
};

export type ApprovePayrollResult =
  | { status: 'ok'; id: string }
  | {
      status:
        | 'denied'
        | 'invalid_input'
        | 'already_approved'
        | 'stale'
        | 'binding_mismatch'
        | 'salary_required'
        | 'currency_mismatch'
        | 'points_month_open'
        | 'points_currency'
        | 'not_eligible'
        | 'error';
      message?: string;
    };

function normalizeEffectiveMonth(month: string): string | null {
  const trimmed = month.trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(trimmed)) {
    return `${trimmed}-01`;
  }
  if (/^\d{4}-(0[1-9]|1[0-2])-01$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export async function approveExternalPayroll(
  params: ApprovePayrollParams,
): Promise<ApprovePayrollResult> {
  const actor = await getActor();
  if (!actor || actor.role !== 'platform_owner') {
    return { status: 'denied' };
  }

  const client = await createSessionClient();
  if (!client) return { status: 'error' };

  const effectiveMonth = normalizeEffectiveMonth(params.effectiveMonth);
  if (!effectiveMonth) {
    return { status: 'invalid_input' };
  }

  const idempotencyKey = params.idempotencyKey || randomUUID();

  const { data, error } = await client.rpc('p7_approve_external_payroll', {
    p_employee_id: params.employeeId,
    p_effective_month: effectiveMonth,
    p_snapshot_id: params.snapshotId,
    p_snapshot_version: params.snapshotVersion,
    p_amount_minor: params.amountMinor,
    p_currency: params.currency,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    const msg = error.message || '';
    if (msg.includes('p7_platform_owner_required')) return { status: 'denied' };
    if (msg.includes('payroll_already_approved'))
      return { status: 'already_approved' };
    if (msg.includes('stale_payroll_snapshot')) return { status: 'stale' };
    if (msg.includes('snapshot_binding_mismatch'))
      return { status: 'binding_mismatch' };
    if (msg.includes('salary_required')) return { status: 'salary_required' };
    if (msg.includes('points_month_open'))
      return { status: 'points_month_open' };
    if (msg.includes('payroll_currency_mismatch'))
      return {
        status:
          error.details === 'points' ? 'points_currency' : 'currency_mismatch',
      };
    if (msg.includes('payroll_employee_not_eligible'))
      return { status: 'not_eligible' };
    if (msg.includes('invalid_payroll_approval'))
      return { status: 'invalid_input' };
    return { status: 'error' };
  }

  return { status: 'ok', id: data as string };
}
