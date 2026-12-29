'use server';

/**
 * The Registration approvals page asks here. Decisions go through the service that already owns them; its request key is
 * what makes asking twice safe.
 */
import { getActor } from '../../lib/auth/actor';
import {
  decider,
  isQuery,
  type Query,
  type Receipt,
} from '../../lib/platform-owner/registration-approvals';
import {
  readClientRoom,
  readRegistration,
  readRegistrations,
  readReviewAbout,
} from '../../lib/platform-owner/registration-approvals.server';
import { isUuid } from '../../lib/platform-owner/team';
import type { RegistrationApprovalFailure } from '../../lib/registration-approval/results';
import { executeRegistrationApprovalAction } from '../../lib/registration-approval/service';

export type Answer<T> =
  | { status: 'ok'; value: T }
  /** Someone else signed in since the page was opened. */
  | { status: 'switched' }
  | RegistrationApprovalFailure;

export async function readRegistrationsAction(ws: string, query: Query) {
  return isUuid(ws) && isQuery(query) ? readRegistrations(ws, query) : null;
}
export async function readRegistrationAction(ws: string, id: string) {
  return isUuid(ws) && isUuid(id) ? readRegistration(ws, id) : null;
}
export async function readReviewAboutAction(ws: string, id: string) {
  return isUuid(ws) && isUuid(id) ? readReviewAbout(ws, id) : null;
}
export async function readClientRoomAction(ws: string) {
  return isUuid(ws) ? readClientRoom(ws) : null;
}

/** `who`: the account the page was opened with. A decision is never recorded in another one's name. */
async function refused(who: string, ws: string) {
  const actor = await getActor();
  if (!actor || !decider(actor, ws))
    return actor && actor.userId !== who
      ? { status: 'switched' as const }
      : /* Their own gym, suspended since the page was opened: that is what stands in the way, not their rights. */
        actor?.role === 'workspace_owner' &&
          !actor.deleted &&
          actor.suspendedWorkspaceIds?.includes(ws)
        ? { status: 'workspace_suspended' as const }
        : { status: 'not_permitted' as const };
  return actor.userId === who ? null : { status: 'switched' as const };
}

/** `again`: someone who was rejected before. The amount is the one on the screen; if it changed since, this is refused. */
export async function approveRegistrationForAction(
  who: string,
  ws: string,
  a: {
    id: string;
    key: string;
    minor: string;
    currency: string;
    day: string;
    confirmed: true;
    again: boolean;
  },
): Promise<Answer<Receipt>> {
  const no = await refused(who, ws);
  if (no) return no;
  const got = await executeRegistrationApprovalAction(
    a?.again === true ? 'reconsider' : 'approve',
    {
      workspaceId: ws,
      clientId: a?.id,
      requestKey: a?.key,
      expectedAmountMinor: a?.minor,
      currency: a?.currency,
      collectedOn: a?.day,
      paymentConfirmed: a?.confirmed,
    },
  );
  if (got.status !== 'ok') return got as RegistrationApprovalFailure;
  const r = (got as { receipt: Record<string, unknown> }).receipt;
  /* What was recorded, as the database says it. Never what was asked for. */
  if (
    r.outcome !== 'approved' ||
    typeof r.amount_minor !== 'string' ||
    typeof r.currency !== 'string' ||
    typeof r.collected_on !== 'string'
  )
    return { status: 'unavailable' };
  return {
    status: 'ok',
    value: {
      id: String(r.client_id),
      minor: r.amount_minor,
      currency: r.currency,
      day: r.collected_on,
      subscription:
        typeof r.subscription_id === 'string' ? r.subscription_id : null,
      at: Date.parse(String(r.recorded_at)),
    },
  };
}

export async function rejectRegistrationForAction(
  who: string,
  ws: string,
  id: string,
  key: string,
): Promise<Answer<{ id: string }>> {
  const no = await refused(who, ws);
  if (no) return no;
  const got = await executeRegistrationApprovalAction('reject', {
    workspaceId: ws,
    clientId: id,
    requestKey: key,
    reasonCode: 'registration_rejected',
  });
  if (got.status !== 'ok') return got as RegistrationApprovalFailure;
  const r = (got as { receipt: Record<string, unknown> }).receipt;
  return r.outcome === 'rejected'
    ? { status: 'ok', value: { id } }
    : { status: 'unavailable' };
}
