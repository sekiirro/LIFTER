import 'server-only';
import type { Out } from '../../components/po/leaderboard/model';
import type { DeckWorkspace } from '../../components/po/deck/core';
import { finishOf } from '../../components/po/deck/core';
import { getActor } from '../auth/actor';
import { canDecideLeaderboard } from '../leaderboard/authorization';
import type { LeftOut } from '../leaderboard/candidate';
import { isUuid } from '../registration-links/validation';
import { createSessionClient } from '../supabase/server';
import { formatWorkspaceLabel } from '../workspaces/switcher';
import { readFinishes } from './deck.server';
import {
  ledgerFrom,
  overviewFrom,
  type LedgerRead,
  type OverviewRow,
} from './leaderboard';

export type LeaderboardFirst = {
  today: string;
  rows: (OverviewRow & Pick<DeckWorkspace, 'label' | 'finish'>)[];
};

/** The signed-in Platform Owner's own database session, or null. The database checks again. */
async function owner() {
  const actor = await getActor();
  return canDecideLeaderboard(actor) ? createSessionClient() : null;
}

/** Every month of one workspace. null: it could not be read. `missing`: there is no such workspace. */
export async function readLedger(
  workspaceId: string,
): Promise<LedgerRead | 'missing' | null> {
  if (!isUuid(workspaceId)) return 'missing';
  try {
    const client = await owner();
    if (!client) return null;
    const { data, error } = await client.rpc('po_leaderboard_ledger', {
      p_workspace_id: workspaceId,
    });
    if (error) return null;
    return (data as { status?: string } | null)?.status === 'not_found'
      ? 'missing'
      : ledgerFrom(data);
  } catch {
    return null;
  }
}

export async function readLeaderboards(
  ironGym: string,
): Promise<LeaderboardFirst | null> {
  try {
    const client = await owner();
    if (!client) return null;
    const [{ data, error }, finishes] = await Promise.all([
      client.rpc('po_leaderboard_overview'),
      readFinishes(client),
    ]);
    const read = error ? null : overviewFrom(data);
    return (
      read && {
        today: read.today,
        rows: read.rows.map((r) => ({
          ...r,
          label: formatWorkspaceLabel(r.name, ironGym),
          finish: finishes.get(r.id) ?? finishOf(r.id),
        })),
      }
    );
  } catch {
    return null;
  }
}

/** Usernames for clients who were left out of a month that could not be prepared. */
export async function namesOf(ws: string, left: LeftOut[]): Promise<Out[]> {
  const names = new Map<string, string | null>();
  try {
    const client = await owner();
    if (!client) return [];
    for (let i = 0; i < left.length; i += 1000) {
      const { data, error } = await client
        .from('clients')
        .select('id,username_normalized')
        .eq('workspace_id', ws)
        .eq('approval_state', 'approved')
        .is('deactivated_at', null)
        .order('id')
        .range(i, i + 999);
      if (error) return [];
      for (const c of data as {
        id: string;
        username_normalized: string | null;
      }[])
        names.set(c.id, c.username_normalized);
    }
  } catch {
    return [];
  }
  return left
    .map((l) => ({
      id: l.clientId,
      name: names.get(l.clientId) ?? null,
      why: l.reason,
      ...(l.days === undefined ? {} : { days: l.days }),
    }))
    .sort((a, b) => (a.name ?? '~').localeCompare(b.name ?? '~'));
}
