import 'server-only';

/** The first answer of Money and Payments for a gym's owner: the month's totals and what is open. No list of payments, no other month. */
import { notFound } from 'next/navigation';
import type { Actor } from '../../lib/auth/authorize';
import { askMoney, mayRead } from '../../lib/owner-money/read.server';
import { monthFrom, openFrom } from '../../lib/owner-money/shape';
import { createSessionClient } from '../../lib/supabase/server';
import { ensureRequestedWorkspace } from '../../lib/workspaces/switcher';
import { LiveMoney } from './LiveMoney';

export type MoneySearch = Record<string, string | string[] | undefined>;
const MONTH = /^20\d\d-(0[1-9]|1[0-2])$/;
const one = (v: string | string[] | undefined) =>
  typeof v === 'string' ? v : undefined;

/** The gym the page is of: the one in the address, or the owner's first. Another one doesn't exist for them. */
export async function gymOf(actor: Actor, query: MoneySearch) {
  const asked = query.workspace;
  if (
    asked !== undefined &&
    (typeof asked !== 'string' || !actor.activeWorkspaceIds.includes(asked))
  )
    notFound();
  if (typeof asked === 'string') return asked;
  const client = await createSessionClient();
  const listed = await client
    ?.from('workspaces')
    .select('id,name')
    .order('name')
    .in('id', [...actor.activeWorkspaceIds]);
  if (!client || !listed || listed.error) throw new Error('money_unavailable');
  const all = await ensureRequestedWorkspace(
    client,
    actor,
    listed.data ?? [],
    undefined,
  );
  if (!all[0]) notFound();
  return all[0].id;
}

export async function OwnerMoney({
  actor,
  query,
  page,
}: {
  actor: Actor;
  query: MoneySearch;
  page: 'money' | 'payments';
}) {
  const ws = await gymOf(actor, query);
  if (!mayRead(actor, ws)) notFound();
  const month = one(query.month);
  const asked = month && MONTH.test(month) ? month : undefined;
  const read = (m?: string) =>
    askMoney('wo_money_month', {
      p_workspace: ws,
      ...(m ? { p_month: `${m}-01` } : {}),
    });
  const [a, b] = await Promise.all([
    read(asked),
    askMoney('wo_money_open', { p_workspace: ws }),
  ]);
  /* A month out of reach in an old link is this month, not an error. */
  const got =
    monthFrom(a) ??
    (asked && (a as { status?: string } | null)?.status === 'invalid_input'
      ? monthFrom(await read())
      : null);
  const open = openFrom(b);
  return (
    <LiveMoney
      key={ws}
      who={actor.userId}
      ws={ws}
      page={page}
      first={got && open ? { ...got, open } : null}
    />
  );
}
