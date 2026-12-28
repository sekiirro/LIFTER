'use server';

/**
 * The owner's Home asks and decides here. Reads are the three bounded ones; decisions go through the service that already
 * owns them, whose request key is what makes asking twice safe. No other page is refreshed on the way: they read again when
 * they are opened, and redrawing Home for every payment is what made a slow phone stand still.
 */
import type { Answer, Day, Item } from '../../components/home/day/model';
import type { After } from '../../components/home/day/store';

/* What only a server has is brought in when it is needed, so a test of the page never meets it. */
const server = async () => {
  const [{ getActor }, day] = await Promise.all([
    import('../../lib/auth/actor'),
    import('../../lib/owner-operations/home-day.server'),
  ]);
  return { getActor, ...day };
};
/** `who`: the account the page was opened with. Nothing is read or recorded in another one's name. */
async function mine(who: string, ws: string) {
  const s = await server();
  const actor = await s.getActor();
  return actor &&
    !actor.deleted &&
    actor.userId === who &&
    typeof ws === 'string' &&
    s.mayRead(actor, ws)
    ? s
    : null;
}

export async function readHomeAction(
  who: string,
  ws: string,
): Promise<Day | null> {
  return (await mine(who, ws))?.readHomeDay(ws) ?? null;
}
export async function readHomeAfterAction(
  who: string,
  ws: string,
): Promise<After | null> {
  return (await mine(who, ws))?.readHomeAfter(ws) ?? null;
}
/** `known: false`: nobody could say. */
export async function lookHomeAction(
  who: string,
  ws: string,
  item: Item,
): Promise<{ known: boolean; item: Item | null }> {
  const got = await (await mine(who, ws))?.readHomeItem(ws, item);
  return { known: got !== undefined, item: got ?? null };
}

async function decide(
  who: string,
  ws: string,
  item: Item,
  how: 'approve' | 'collect',
  input: Record<string, unknown>,
): Promise<Answer> {
  const s = await mine(who, ws);
  if (!s) return 'denied';
  const [{ executeRegistrationApprovalAction }, { answerOf }] =
    await Promise.all([
      import('../../lib/registration-approval/service'),
      import('../../lib/owner-operations/home-day'),
    ]);
  const got = await executeRegistrationApprovalAction(how, input);
  const answer = answerOf(got.status);
  if (answer !== 'stale') return answer;
  /* Somebody was first, or something about it changed. Only the first may be called done. */
  return (await s.readHomeItem(ws, item)) === null ? 'already' : 'changed';
}
export async function approveFromHomeAction(
  who: string,
  ws: string,
  item: Item,
  on: string,
  key: string,
): Promise<Answer> {
  if (item?.kind !== 'approval') return 'changed';
  return decide(who, ws, item, 'approve', {
    workspaceId: ws,
    clientId: item.client,
    requestKey: key,
    expectedAmountMinor: item.amountMinor,
    currency: item.currency,
    collectedOn: on,
    paymentConfirmed: true,
  });
}
export async function recordFromHomeAction(
  who: string,
  ws: string,
  item: Item,
  on: string,
  key: string,
): Promise<Answer> {
  if (item?.kind !== 'payment' || !item.pay) return 'changed';
  return decide(who, ws, item, 'collect', {
    workspaceId: ws,
    clientId: item.client,
    subscriptionId: item.pay.subscription,
    obligationId: item.id,
    requestKey: key,
    expectedInstallmentSeq: item.part?.[0],
    expectedRevision: item.pay.revision,
    expectedPreviousEventId: item.pay.event,
    expectedAmountMinor: item.amountMinor,
    currency: item.currency,
    collectedOn: on,
    paymentConfirmed: true,
  });
}
