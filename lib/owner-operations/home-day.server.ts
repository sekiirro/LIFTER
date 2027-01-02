import 'server-only';

import type { Day, Item } from '../../components/home/day/model';
import type { After } from '../../components/home/day/store';
import type { Actor } from '../auth/authorize';
import { canReadDirectory } from '../client-directory/query';
import {
  readRegistrationApprovalReview,
  readSubscriptionPaymentStatus,
} from '../registration-approval/read';
import { createSessionClient } from '../supabase/server';
import { cairoDateAt } from '../time/cairo-calendar';
import { joinDay, parseMonth, parseTurns } from './home-day';

type Client = NonNullable<Awaited<ReturnType<typeof createSessionClient>>>;
type Read = 'wo_home_turns' | 'wo_home_month' | 'wo_home_clients';

/** Only an owner, and only in a gym that is theirs now. The database checks it again. */
export const mayRead = (actor: Actor, workspace: string) =>
  actor.role === 'workspace_owner' &&
  actor.activeWorkspaceIds.includes(workspace) &&
  canReadDirectory(actor, workspace);

async function ask(client: Client, name: Read, workspace: string) {
  try {
    const { data, error } = await client.rpc(name, {
      p_workspace_id: workspace,
    });
    return error ? null : (data as unknown);
  } catch {
    return null;
  }
}

/** Three bounded questions at once (DATA-LOADING-STANDARD): no list is ever read to its end here. */
export async function readHomeDay(workspace: string): Promise<Day> {
  const now = new Date();
  const client = await createSessionClient();
  const [turns, month, clients] = client
    ? await Promise.all([
        ask(client, 'wo_home_turns', workspace),
        ask(client, 'wo_home_month', workspace),
        ask(client, 'wo_home_clients', workspace),
      ])
    : [null, null, null];
  return joinDay(workspace, now.toISOString(), cairoDateAt(now), {
    turns,
    month,
    clients,
  });
}

/** What a decision changed: who waits, and the month as the ledger has it now. */
export async function readHomeAfter(workspace: string): Promise<After | null> {
  const client = await createSessionClient();
  if (!client) return null;
  const [a, b] = await Promise.all([
    ask(client, 'wo_home_turns', workspace),
    ask(client, 'wo_home_month', workspace),
  ]);
  const turns = parseTurns(a);
  const month = parseMonth(b);
  return {
    ...(turns ? { you: turns.you, team: turns.team } : {}),
    ...(month?.money ? { money: month.money } : {}),
  };
}

const object = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x);

/** One thing as it is now. null: it does not wait any more. undefined: nobody could say. */
export async function readHomeItem(
  workspace: string,
  item: Item,
): Promise<Item | null | undefined> {
  if (item.kind === 'approval') {
    const got = await readRegistrationApprovalReview({
      workspaceId: workspace,
      clientId: item.client,
    });
    const now = (got as { item?: unknown }).item;
    if (got.status !== 'ok' || !object(now)) return undefined;
    if (now.approval_state === 'approved') return null;
    const first = Array.isArray(now.installments)
      ? now.installments.find((x: unknown) => object(x) && x.seq === 1)
      : null;
    if (
      now.approval_state !== 'pending-approval' ||
      !object(first) ||
      typeof first.amount_minor !== 'string' ||
      typeof first.currency !== 'string'
    )
      return undefined;
    return {
      ...item,
      amountMinor: first.amount_minor,
      currency: first.currency,
    };
  }
  if (item.kind !== 'payment' || !item.pay) return undefined;
  const got = await readSubscriptionPaymentStatus({
    workspaceId: workspace,
    clientId: item.client,
    subscriptionId: item.pay.subscription,
  });
  const all = (got as { obligations?: unknown }).obligations;
  if (got.status !== 'ok' || !Array.isArray(all)) return undefined;
  const now = all.find((x) => object(x) && x.obligation_id === item.id);
  if (!object(now)) return undefined;
  if (now.paid === true || now.cancelled === true) return null;
  if (
    typeof now.amount_minor !== 'string' ||
    typeof now.currency !== 'string' ||
    !Number.isSafeInteger(now.revision) ||
    !Number.isSafeInteger(now.seq)
  )
    return undefined;
  return {
    ...item,
    amountMinor: now.amount_minor,
    currency: now.currency,
    pay: {
      ...item.pay,
      seq: now.seq as number,
      revision: now.revision as number,
      event: typeof now.tail_event_id === 'string' ? now.tail_event_id : null,
    },
  };
}
