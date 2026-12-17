'use server';

import { revalidatePath } from 'next/cache';
import { getActor } from '../../lib/auth/actor';
import { generateClientRecoveryLink } from '../../lib/auth/recovery-link';
import {
  confirmRenewal,
  freezeOperation,
  type SubscriptionActionResult,
  type SubscriptionDeps,
} from '../../lib/subscriptions/staff-operations';
import { createSessionClient } from '../../lib/supabase/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ClientRecoveryResult =
  | { status: 'ok'; link: string }
  | {
      status: 'invalid' | 'forbidden' | 'unavailable';
      reason?: 'rate_limited';
    };

async function run(
  input: unknown,
  operation: (deps: SubscriptionDeps) => Promise<SubscriptionActionResult>,
): Promise<SubscriptionActionResult> {
  try {
    const client = await createSessionClient();
    const result = await operation({
      actor: await getActor(),
      client: client && {
        rpc: async (name, args) => client.rpc(name, args),
      },
    });
    const clientId = (input as { clientId?: unknown } | null)?.clientId;
    // A conflict means the page is stale: refresh it as well.
    if (
      (result.status === 'ok' || result.status === 'conflict') &&
      typeof clientId === 'string' &&
      UUID.test(clientId)
    )
      revalidatePath(`/clients/${clientId}`);
    return result;
  } catch {
    return { status: 'unavailable' };
  }
}

export async function applyFreezeAction(input: unknown) {
  return run(input, (deps) => freezeOperation('apply', input, deps));
}

export async function stopFreezeAction(input: unknown) {
  return run(input, (deps) => freezeOperation('stop', input, deps));
}

export async function removeFreezeAction(input: unknown) {
  return run(input, (deps) => freezeOperation('remove', input, deps));
}

export async function confirmRenewalAction(input: unknown) {
  return run(input, (deps) => confirmRenewal(input, deps));
}

/** The link is returned to this caller once; it is never logged or stored here. */
export async function clientRecoveryLinkAction(
  input: unknown,
): Promise<ClientRecoveryResult> {
  const data = (input ?? {}) as { workspaceId?: unknown; clientId?: unknown };
  if (
    typeof data.workspaceId !== 'string' ||
    !UUID.test(data.workspaceId) ||
    typeof data.clientId !== 'string' ||
    !UUID.test(data.clientId)
  )
    return { status: 'invalid' };
  const result = await generateClientRecoveryLink(
    data.workspaceId,
    data.clientId,
  );
  if (result.status === 'ok') return result;
  if (result.status === 'denied') return { status: 'forbidden' };
  return result.status === 'rate_limited'
    ? { status: 'unavailable', reason: 'rate_limited' }
    : { status: 'unavailable' };
}
