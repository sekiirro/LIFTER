'use server';

/**
 * The Priorities page's decisions. Each one goes through the service that already owns it, one person at a time, so
 * some can go through while others are refused. A request key makes asking twice safe.
 */
import { getActor } from '../../lib/auth/actor';
import type {
  OverdueLine,
  RegistrationLine,
  SeatLine,
} from '../../lib/platform-owner/priority-details';
import { readPriorityDetails } from '../../lib/platform-owner/priority-details.server';
import { isUuid } from '../../lib/platform-owner/team';
import { executeRegistrationApprovalAction } from '../../lib/registration-approval/service';
import { createSessionClient } from '../../lib/supabase/server';

/** `unsure`: nobody can say whether it was saved. */
export type Refusal = 'seats' | 'changed' | 'intake' | 'unsure';
export type Outcome = { id: string; refused: Refusal | null };
type Keyed<T> = T & { requestKey: string };

/** One request stays short. The page sends the next ten when these are done. */
const MOST = 10;
async function allowed() {
  const actor = await getActor();
  return !!actor && !actor.deleted && actor.role === 'platform_owner';
}
const few = (v: unknown): v is Record<string, unknown>[] =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.length <= MOST &&
  v.every((x) => x && typeof x === 'object' && !Array.isArray(x));

const reason = (status: unknown): Refusal | null => {
  switch (status) {
    case 'ok':
      return null;
    case 'capacity_reached':
      return 'seats';
    case 'missing_intake':
      return 'intake';
    case 'stale_state':
    case 'key_conflict':
    case 'invalid_input':
      return 'changed';
    default:
      return 'unsure';
  }
};

export async function readPriorityDetailsAction() {
  return readPriorityDetails();
}

export async function approveClientsAction(
  workspaceId: string,
  rows: Keyed<
    Pick<RegistrationLine, 'clientId' | 'amountMinor' | 'currency'>
  >[],
  collectedOn: string,
): Promise<Outcome[] | null> {
  if (!few(rows) || !(await allowed())) return null;
  const out: Outcome[] = [];
  for (const r of rows) {
    /* The amount is the one that was on the screen. If it has changed since, the approval refuses it. */
    const { status } = await executeRegistrationApprovalAction('approve', {
      workspaceId,
      clientId: r.clientId,
      requestKey: r.requestKey,
      expectedAmountMinor: r.amountMinor,
      currency: r.currency,
      collectedOn,
      paymentConfirmed: true,
    });
    out.push({ id: r.clientId, refused: reason(status) });
  }
  return out;
}

export async function recordPaymentsAction(
  workspaceId: string,
  rows: Keyed<
    Pick<
      OverdueLine,
      | 'obligationId'
      | 'clientId'
      | 'subscriptionId'
      | 'seq'
      | 'revision'
      | 'previousEventId'
      | 'amountMinor'
      | 'currency'
    >
  >[],
  collectedOn: string,
): Promise<Outcome[] | null> {
  if (!few(rows) || !(await allowed())) return null;
  const out: Outcome[] = [];
  for (const r of rows) {
    const { status } = await executeRegistrationApprovalAction('collect', {
      workspaceId,
      clientId: r.clientId,
      subscriptionId: r.subscriptionId,
      obligationId: r.obligationId,
      requestKey: r.requestKey,
      expectedInstallmentSeq: r.seq,
      expectedRevision: r.revision,
      expectedPreviousEventId: r.previousEventId,
      expectedAmountMinor: r.amountMinor,
      currency: r.currency,
      collectedOn,
      paymentConfirmed: true,
    });
    out.push({ id: r.obligationId, refused: reason(status) });
  }
  return out;
}

/** Marks salaries as paid, one person at a time, for exactly the amount that was on the screen. The same function the salary page uses. */
export async function approveSalariesAction(
  month: string,
  rows: {
    employeeId: string;
    amountMinor: string;
    currency: string;
    requestKey: string;
  }[],
): Promise<Outcome[] | null> {
  if (
    typeof month !== 'string' ||
    !/^\d{4}-\d{2}-01$/.test(month) ||
    !few(rows) ||
    !(await allowed())
  )
    return null;
  const client = await createSessionClient();
  if (!client) return null;
  const out: Outcome[] = [];
  for (const r of rows) {
    const valid =
      isUuid(r.employeeId) &&
      isUuid(r.requestKey) &&
      typeof r.amountMinor === 'string' &&
      /^-?\d{1,19}$/.test(r.amountMinor) &&
      typeof r.currency === 'string' &&
      /^[A-Z]{3}$/.test(r.currency);
    let refused: Refusal | null = valid ? 'unsure' : 'changed';
    if (valid)
      try {
        const { error } = await client.rpc('po_finance_pay', {
          p_month: month,
          p_people: [
            {
              id: r.employeeId,
              minor: r.amountMinor,
              cur: r.currency,
              key: r.requestKey,
            },
          ],
        });
        /* Refused by name or by a rule: something about this salary is not as it was. Anything else, nobody can say. */
        refused = !error
          ? null
          : /^(22|23|40|P0)/.test(error.code ?? '')
            ? 'changed'
            : 'unsure';
      } catch {
        refused = 'unsure';
      }
    out.push({ id: r.employeeId, refused });
  }
  return out;
}

/** One seat limit, from the number on the screen to the one chosen. null: it changed. */
export async function changeSeatsAction(input: {
  workspaceId: string;
  kind: SeatLine['kind'];
  from: number;
  to: number;
}): Promise<Refusal | null> {
  if (
    !input ||
    !isUuid(input.workspaceId) ||
    !Number.isSafeInteger(input.from) ||
    !Number.isSafeInteger(input.to) ||
    !(await allowed())
  )
    return 'unsure';
  try {
    const client = await createSessionClient();
    if (!client) return 'unsure';
    const { data, error } = await client.rpc('po_change_workspace_limit', {
      p_workspace_id: input.workspaceId,
      p_kind: input.kind,
      p_expected: input.from,
      p_limit: input.to,
    });
    if (error) return 'unsure';
    switch ((data as { status?: unknown } | null)?.status) {
      case 'ok':
        return null;
      case 'stale_state':
        return 'changed';
      case 'review_required':
        return 'seats';
      default:
        return 'unsure';
    }
  } catch {
    return 'unsure';
  }
}
