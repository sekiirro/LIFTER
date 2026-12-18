/*
 * Client Details → Subscription writes (TP-PO-1 #2/#3). Validation, authorization and
 * result mapping around the existing F13 writers; the database re-checks everything.
 */
import { authorize, type Actor } from '../auth/authorize';
import { recordRenewal, type RenewalRpcClient } from './renewal-service';

export type SubscriptionActionResult = {
  status: 'ok' | 'conflict' | 'invalid' | 'forbidden' | 'unavailable';
};
export type SubscriptionDeps = {
  actor: Actor | null;
  client: RenewalRpcClient | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string =>
  typeof value === 'string' && UUID.test(value);
const isRevision = (value: unknown): value is number =>
  Number.isSafeInteger(value) &&
  (value as number) >= 0 &&
  (value as number) < 1_000_000_000;

type Row = Record<string, unknown>;
const asRow = (value: unknown): Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Row)
    : {};

/** These actions belong to the coaching record: platform owner, workspace owner, trainer. */
function allowed(actor: Actor, capability: string, workspaceId: string) {
  return (
    authorize(actor, 'coaching_work', workspaceId) &&
    authorize(actor, capability, workspaceId)
  );
}

export async function freezeOperation(
  action: 'apply' | 'stop' | 'remove',
  input: unknown,
  deps: SubscriptionDeps,
): Promise<SubscriptionActionResult> {
  try {
    const data = asRow(input);
    if (!isId(data.workspaceId)) return { status: 'invalid' };
    const workspaceId = data.workspaceId.toLowerCase();
    if (!deps.actor || !allowed(deps.actor, 'manage_freeze', workspaceId))
      return { status: 'forbidden' };
    const days = data.days as number;
    if (
      !isId(data.clientId) ||
      !isId(data.subscriptionId) ||
      !isId(data.requestKey) ||
      !isRevision(data.expectedRevision) ||
      (action === 'apply'
        ? !Number.isSafeInteger(days) || days < 1 || days > 30
        : !isId(data.freezeId))
    )
      return { status: 'invalid' };
    if (!deps.client) return { status: 'unavailable' };
    const response = await deps.client.rpc('subscription_freeze_operation', {
      request: {
        action,
        workspace_id: workspaceId,
        client_id: data.clientId.toLowerCase(),
        subscription_id: data.subscriptionId.toLowerCase(),
        request_key: data.requestKey.toLowerCase(),
        expected_revision: data.expectedRevision,
        ...(action === 'apply'
          ? { duration_days: days }
          : { freeze_id: (data.freezeId as string).toLowerCase() }),
      },
    });
    if (response.error)
      // Overlap, repeated stop/remove and out-of-window events are constraint errors.
      return {
        status: ['23505', '23514'].includes(response.error.code ?? '')
          ? 'conflict'
          : 'unavailable',
      };
    switch (asRow(response.data).status) {
      case 'applied':
      case 'stopped':
      case 'removed':
        return { status: 'ok' };
      case 'stale_state':
      case 'key_conflict':
        return { status: 'conflict' };
      case 'invalid_input':
        return { status: 'invalid' };
      case 'not_permitted':
        return { status: 'forbidden' };
      default:
        return { status: 'unavailable' };
    }
  } catch {
    return { status: 'unavailable' };
  }
}

/** Confirms one externally received full renewal payment; never schedules installments. */
export async function confirmRenewal(
  input: unknown,
  deps: SubscriptionDeps,
): Promise<SubscriptionActionResult> {
  const data = asRow(input);
  if (!isId(data.workspaceId)) return { status: 'invalid' };
  if (
    !deps.actor ||
    !allowed(
      deps.actor,
      'confirm_renewal_payment',
      data.workspaceId.toLowerCase(),
    )
  )
    return { status: 'forbidden' };
  if (!deps.client) return { status: 'unavailable' };
  const result = await recordRenewal(
    {
      workspaceId: data.workspaceId,
      clientId: data.clientId,
      predecessorSubscriptionId: data.subscriptionId,
      packageOfferId: data.offerId,
      requestKey: data.requestKey,
      expectedRevision: data.expectedRevision,
      renewalConfirmed: data.paymentReceived,
      installments: null,
      paymentReceived: data.paymentReceived === true,
    },
    { actor: deps.actor, client: deps.client },
  );
  switch (result.status) {
    case 'ok':
      return { status: 'ok' };
    case 'conflict':
    case 'stale_state':
      return { status: 'conflict' };
    case 'invalid_input':
      return { status: 'invalid' };
    case 'not_permitted':
      return { status: 'forbidden' };
    default:
      return { status: 'unavailable' };
  }
}
