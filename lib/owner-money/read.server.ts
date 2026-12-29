import 'server-only';

import type { Actor } from '../auth/authorize';
import { roleHasCapability } from '../auth/capabilities';
import { createSessionClient } from '../supabase/server';

type Name =
  | 'wo_money_month'
  | 'wo_money_months'
  | 'wo_money_open'
  | 'wo_money_open_page'
  | 'wo_money_lines'
  | 'wo_money_plan'
  | 'staff_upgrade_options'
  | 'po_finance_upgrade';

/** Only an owner, and only in a gym that is theirs now. The database asks once more. */
export const mayRead = (actor: Actor, workspace: string) =>
  actor.role === 'workspace_owner' &&
  roleHasCapability(actor.role, 'record_payment') &&
  actor.activeWorkspaceIds.includes(workspace);

/** A bigger package for one client: the gym's owner, and the platform owner in any gym. */
export const mayUpgrade = (actor: Actor, workspace: string) =>
  actor.role === 'platform_owner' || mayRead(actor, workspace);

/** One bounded question in the reader's own session. null: no answer. */
export async function askMoney(
  name: Name,
  args: Record<string, unknown>,
): Promise<unknown> {
  try {
    const client = await createSessionClient();
    if (!client) return null;
    const { data, error } = await client.rpc(name, args);
    return error ? null : (data as unknown);
  } catch {
    return null;
  }
}
/** The same, with the reason of a refusal: an upgrade says why it was not saved. */
export async function tellMoney(name: Name, args: Record<string, unknown>) {
  try {
    const client = await createSessionClient();
    if (!client) return { data: null, code: 'none', message: '' };
    const { data, error } = await client.rpc(name, args);
    return {
      data: data as unknown,
      code: error?.code ?? null,
      message: error?.message ?? '',
    };
  } catch {
    return { data: null, code: 'none', message: '' };
  }
}
